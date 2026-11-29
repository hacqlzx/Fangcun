/**
 * 本地文件夹阅读会话：授权根目录、目录监听与文档读写。
 * 根目录一旦打开，所有读写都必须落在根目录内；文件变化经 250 ms 去抖后通知页面。
 */

import { type FSWatcher, promises as fs, watch } from 'node:fs'
import path from 'node:path'
import {
  type ReaderDocument,
  type ReaderError,
  type ReaderFile,
  type ReaderOpenResult,
  type ReaderResource,
  type ReaderResult,
  type ReaderState,
  type ReaderTree,
  readerErrorText,
  readerFail,
  readerOk,
} from '@fangcun/contracts'
import type { OpenDialogOptions } from 'electron'
import { BrowserWindow, dialog, shell } from 'electron'
import { listDirectory, readDocument, readDocumentLink, readResource, toggleTask } from './files'
import { ReaderPathError } from './paths'

type OpenResult = ReaderOpenResult | null

export interface ReaderServiceHooks {
  /** 根目录内文件变化，已经过 250ms 去抖。 */
  readonly onChanged?: (rootPath: string) => void
  /** 任意窗口读到文档后广播给所有阅读窗口，保证主窗与小窗同步。 */
  readonly onDocumentRead?: (document: ReaderDocument) => void
  /** 授权根目录被替换时，旧小窗里的路径已失效。 */
  readonly onRootReplaced?: () => void
  /** 主动打开文件夹会清空当前文档，小窗也应收回。 */
  readonly onFolderOpened?: () => void
}

/** 本地文件夹阅读会话：根目录一旦打开，所有读写都必须落在根目录内。 */
export class ReaderService {
  private rootPath: string | null = null
  private rootName = ''
  private watcher: FSWatcher | null = null
  private watchTimer: NodeJS.Timeout | null = null

  constructor(private readonly hooks: ReaderServiceHooks = {}) {}

  getState(): ReaderState {
    return this.rootPath === null ? null : { rootPath: this.rootPath, rootName: this.rootName }
  }

  async openFolder(): Promise<ReaderResult<OpenResult>> {
    try {
      const folderPath = await this.showOpenDialog({
        title: '打开文件夹',
        properties: ['openDirectory'],
      })
      return folderPath === null ? readerOk(null) : await this.openFolderPath(folderPath)
    } catch (error) {
      return this.failure(error)
    }
  }

  async openFolderPath(folderPath: string): Promise<ReaderResult<ReaderOpenResult>> {
    try {
      const root = await this.setRoot(folderPath)
      this.hooks.onFolderOpened?.()
      const tree = await listDirectory(root.rootPath, root.rootPath)
      return readerOk({ ...root, file: null, tree })
    } catch (error) {
      return this.failure(error)
    }
  }

  async openFile(): Promise<ReaderResult<OpenResult>> {
    try {
      const filePath = await this.showOpenDialog({
        title: '打开文档',
        properties: ['openFile'],
        filters: [
          { name: '可阅读的文档', extensions: ['md', 'markdown', 'txt', 'text', 'log', 'pdf'] },
          { name: 'Markdown', extensions: ['md', 'markdown'] },
          { name: '文本', extensions: ['txt', 'text', 'log'] },
          { name: 'PDF', extensions: ['pdf'] },
        ],
      })
      if (filePath === null) return readerOk(null)

      const root = await this.setRoot(path.dirname(filePath))
      const tree = await listDirectory(root.rootPath, root.rootPath)
      const document = await readDocument(root.rootPath, filePath)
      this.hooks.onDocumentRead?.(document)
      return readerOk({ ...root, file: document, tree })
    } catch (error) {
      return this.failure(error)
    }
  }

  async list(directoryPath: string): Promise<ReaderResult<ReaderTree>> {
    try {
      return readerOk(await listDirectory(this.requireRoot(), directoryPath))
    } catch (error) {
      return this.failure(error)
    }
  }

  async read(filePath: string): Promise<ReaderResult<ReaderDocument>> {
    try {
      const document = await readDocument(this.requireRoot(), filePath)
      this.hooks.onDocumentRead?.(document)
      return readerOk(document)
    } catch (error) {
      return this.failure(error)
    }
  }

  async readLink(documentPath: string, href: string): Promise<ReaderResult<ReaderDocument>> {
    try {
      const document = await readDocumentLink(this.requireRoot(), documentPath, href)
      this.hooks.onDocumentRead?.(document)
      return readerOk(document)
    } catch (error) {
      return this.failure(error)
    }
  }

  /** 勾选待办后写回文件，并把更新后的文档广播给主窗与小窗。 */
  async toggleTask(
    filePath: string,
    lineNumber: number,
    current: boolean,
  ): Promise<ReaderResult<ReaderFile>> {
    try {
      const file = await toggleTask(this.requireRoot(), filePath, lineNumber, current)
      this.hooks.onDocumentRead?.(file)
      return readerOk(file)
    } catch (error) {
      return this.failure(error)
    }
  }

  async readResource(
    documentPath: string,
    resourcePath: string,
  ): Promise<ReaderResult<ReaderResource>> {
    try {
      return readerOk(await readResource(this.requireRoot(), documentPath, resourcePath))
    } catch (error) {
      return this.failure(error)
    }
  }

  async openExternal(url: string): Promise<ReaderResult<null>> {
    try {
      const parsed = new URL(url)
      if (!['http:', 'https:', 'mailto:'].includes(parsed.protocol)) {
        throw new ReaderPathError('UNSUPPORTED')
      }
      await shell.openExternal(url)
      return readerOk(null)
    } catch (error) {
      return this.failure(error)
    }
  }

  dispose(): void {
    this.stopWatching()
    this.rootPath = null
    this.rootName = ''
  }

  private async setRoot(folderPath: string): Promise<{ rootPath: string; rootName: string }> {
    const previousRoot = this.rootPath
    const real = await fs.realpath(folderPath)
    const stat = await fs.stat(real)
    if (!stat.isDirectory()) throw new ReaderPathError('NOT_DIRECTORY')

    if (previousRoot !== null && previousRoot !== real) this.hooks.onRootReplaced?.()
    this.rootPath = real
    this.rootName = path.basename(real) || real
    this.startWatching(real)
    return { rootPath: real, rootName: this.rootName }
  }

  /** 监听根目录内的变更；Windows 支持递归监听，失败时降级为手动刷新。 */
  private startWatching(rootPath: string): void {
    this.stopWatching()
    try {
      this.watcher = watch(rootPath, { recursive: true }, () => {
        if (this.watchTimer !== null) clearTimeout(this.watchTimer)
        this.watchTimer = setTimeout(() => {
          this.watchTimer = null
          if (this.rootPath !== null) this.hooks.onChanged?.(this.rootPath)
        }, 250)
      })
      this.watcher.on('error', () => this.stopWatching())
    } catch {
      this.watcher = null
    }
  }

  private stopWatching(): void {
    if (this.watchTimer !== null) {
      clearTimeout(this.watchTimer)
      this.watchTimer = null
    }
    if (this.watcher !== null) {
      this.watcher.close()
      this.watcher = null
    }
  }

  private requireRoot(): string {
    if (this.rootPath === null) throw new ReaderPathError('NO_FOLDER')
    return this.rootPath
  }

  private async showOpenDialog(options: OpenDialogOptions): Promise<string | null> {
    const window = BrowserWindow.getFocusedWindow()
    const result =
      window === null
        ? await dialog.showOpenDialog(options)
        : await dialog.showOpenDialog(window, options)
    if (result.canceled || result.filePaths.length === 0) return null
    return result.filePaths[0] ?? null
  }

  private failure(error: unknown): { readonly ok: false; readonly error: ReaderError } {
    if (error instanceof ReaderPathError) {
      const detail = error.message === readerErrorText[error.code] ? undefined : error.message
      return readerFail(error.code, detail)
    }

    const code = (error as NodeJS.ErrnoException | undefined)?.code
    if (code === 'ENOENT') return readerFail('NOT_FOUND')
    if (code === 'EACCES' || code === 'EPERM') {
      return readerFail('PATH_INVALID', error instanceof Error ? error.message : undefined)
    }
    return readerFail('UNKNOWN', error instanceof Error ? error.message : undefined)
  }
}
