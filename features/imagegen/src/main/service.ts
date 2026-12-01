/**
 * 生图服务：调用基座 `ai.config` 的生图代理，落盘后维护历史与设置。
 * API Key 与接口地址只存在于主进程；渲染层拿到的是 `fangcun-image://` 地址。
 */

import { randomUUID } from 'node:crypto'
import { access, mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import {
  type aiConfigService,
  type ImagegenConfig,
  type ImagegenConfigInput,
  type ImagegenError,
  type ImagegenGenerateInput,
  type ImagegenHistory,
  type ImagegenReference,
  imagegenFail,
  imagegenOk,
  ServiceCallError,
  type ServiceClient,
} from '@fangcun/contracts'
import { readConfig, writeConfig } from '@fangcun/platform'
import { app, clipboard, dialog, shell } from 'electron'
import {
  appendGeneration,
  appendPrompt,
  extensionForMime,
  generationDirectoryName,
  IMAGEGEN_CONFIG_FILE,
  IMAGEGEN_HISTORY_FILE,
  mergeConfig,
  parseConfig,
  parseHistory,
  type StoredGeneration,
  type StoredHistory,
  type StoredImageFile,
  type StoredImagegenConfig,
  type StoredReference,
  toConfig,
  toGeneration,
  toHistory,
} from './store'

const SERVICE_IMAGES_TIMEOUT_MS = 170_000

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function defaultSaveDir(): string {
  return join(app.getPath('pictures'), '方寸生图')
}

/** 单进程内只允许一个生成任务，避免同一目录并发写入与额度浪费。 */
export class ImagegenService {
  private config: StoredImagegenConfig
  private history: StoredHistory = { Items: [] }
  private abort: AbortController | null = null
  private busy = false

  constructor(
    private readonly ai: ServiceClient<typeof aiConfigService>,
    private readonly logger: (message: string, detail?: unknown) => void = () => undefined,
    private readonly now: () => Date = () => new Date(),
  ) {
    this.config = parseConfig(null, defaultSaveDir())
  }

  /** 启动时读取设置与历史；损坏文件由纯函数层回落默认值。 */
  async load(): Promise<void> {
    const rawConfig = await readConfig<unknown>(IMAGEGEN_CONFIG_FILE, null)
    this.config = parseConfig(rawConfig, defaultSaveDir())
    const rawHistory = await readConfig<unknown>(IMAGEGEN_HISTORY_FILE, null)
    this.history = parseHistory(rawHistory)
  }

  getConfig(): ImagegenConfig {
    return toConfig(this.config)
  }

  async saveConfig(
    input: ImagegenConfigInput,
  ): Promise<
    | { readonly ok: true; readonly config: ImagegenConfig }
    | { readonly ok: false; readonly message: string }
  > {
    const next = mergeConfig(this.config, input, defaultSaveDir())
    try {
      await writeConfig(IMAGEGEN_CONFIG_FILE, next)
      this.config = next
      return { ok: true, config: toConfig(next) }
    } catch (error) {
      this.logger('保存生图设置失败', { message: messageOf(error) })
      return { ok: false, message: `保存设置失败：${messageOf(error)}` }
    }
  }

  async pickDirectory(): Promise<string | null> {
    const result = await dialog.showOpenDialog({
      title: '选择生图保存目录',
      defaultPath: this.config.SaveDir,
      properties: ['openDirectory', 'createDirectory'],
    })
    return result.canceled ? null : (result.filePaths[0] ?? null)
  }

  getHistory(): ImagegenHistory {
    return toHistory(this.history)
  }

  /** 取消当前生成；没有进行中的任务时也按成功处理。 */
  cancel(): { readonly ok: true } {
    this.abort?.abort()
    return imagegenOk()
  }

  /**
   * 调用生图接口并保存图片。
   * 会话服务调用超时上限在应用内核里放宽到 180s，这里给 170s，留出落盘余量。
   */
  async generate(input: ImagegenGenerateInput): Promise<
    | {
        readonly ok: true
        readonly value: {
          readonly item: ReturnType<typeof toGeneration>
          readonly history: ImagegenHistory
          readonly config: ImagegenConfig
        }
      }
    | { readonly ok: false; readonly error: ImagegenError }
  > {
    if (this.busy) return imagegenFail('BUSY')

    this.busy = true
    const controller = new AbortController()
    this.abort = controller
    try {
      const baseRequest = {
        ...(input.aiConfigId === '' ? {} : { configId: input.aiConfigId }),
        prompt: input.prompt,
        model: input.model,
        ...(input.size === '' ? {} : { size: input.size }),
        ...(input.quality === '' ? {} : { quality: input.quality }),
        ...(input.background ? { background: 'transparent' as const } : {}),
        ...(input.references.length === 0 ? {} : { references: input.references }),
      }
      const requestImages = (n: number) =>
        this.ai.images(
          { ...baseRequest, n },
          { timeoutMs: SERVICE_IMAGES_TIMEOUT_MS, signal: controller.signal },
        )

      const first = await requestImages(input.count)
      const images = [...first.images].slice(0, input.count)
      let latencyMs = first.latencyMs
      let revisedPrompt = first.revisedPrompt

      // 部分中转站/模型会忽略 n、只返回 1 张；按剩余数量继续补，最多到用户请求的张数。
      while (images.length < input.count && !controller.signal.aborted) {
        const remaining = input.count - images.length
        try {
          const next = await requestImages(remaining)
          latencyMs += next.latencyMs
          if (revisedPrompt === null) revisedPrompt = next.revisedPrompt
          for (const image of next.images) {
            if (images.length >= input.count) break
            images.push(image)
          }
        } catch (error) {
          this.logger('补生成图片失败', { message: messageOf(error) })
          break
        }
      }

      const id = randomUUID().replace(/-/g, '').slice(0, 12)
      const createdAt = this.now()
      const dir = join(this.config.SaveDir, generationDirectoryName(createdAt, id))
      await mkdir(dir, { recursive: true })

      const files: { Path: string; Mime: string }[] = []
      for (const [index, image] of images.entries()) {
        const path = join(dir, `${index + 1}.${extensionForMime(image.mime)}`)
        await writeFile(path, Buffer.from(image.data, 'base64'))
        files.push({ Path: path, Mime: image.mime })
      }

      // 参考图与结果图放在同一目录，文件名加 ref- 前缀避免和编号结果图冲突。
      // 单张参考图写入失败不影响本次生成，历史里只登记成功落盘的部分。
      const references: StoredReference[] = []
      for (const [index, reference] of input.references.entries()) {
        const path = join(dir, `ref-${index + 1}.${extensionForMime(reference.mime)}`)
        try {
          await writeFile(path, Buffer.from(reference.data, 'base64'))
          references.push({ Path: path, Mime: reference.mime, Name: reference.name })
        } catch (error) {
          this.logger('保存参考图失败', { message: messageOf(error) })
        }
      }

      const item: StoredGeneration = {
        Id: id,
        Prompt: input.prompt,
        RevisedPrompt: revisedPrompt,
        Model: first.model,
        Size: input.size,
        Quality: input.quality,
        Background: input.background,
        Align16: input.align16,
        RequestedCount: input.count,
        References: references,
        Files: files,
        LatencyMs: latencyMs,
        CreatedAt: createdAt.toISOString(),
      }
      const nextHistory = appendGeneration(this.history, item)
      const nextConfig: StoredImagegenConfig = {
        ...this.config,
        Model: input.model,
        Size: input.size,
        Quality: input.quality,
        Background: input.background,
        Align16: input.align16,
        Count: input.count,
        PromptHistory: appendPrompt(this.config.PromptHistory, input.prompt),
      }

      try {
        await writeConfig(IMAGEGEN_HISTORY_FILE, nextHistory)
      } catch (error) {
        this.logger('写入生图历史失败', { message: messageOf(error) })
        return imagegenFail('SAVE_FAILED', `图片已保存，但历史写入失败：${messageOf(error)}`)
      }
      this.history = nextHistory

      // 设置写入失败不影响本次结果，下次生成仍会按当前内存值继续。
      try {
        await writeConfig(IMAGEGEN_CONFIG_FILE, nextConfig)
        this.config = nextConfig
      } catch (error) {
        this.logger('保存生图设置失败', { message: messageOf(error) })
      }

      return imagegenOk({
        item: toGeneration(item),
        history: toHistory(nextHistory),
        config: toConfig(this.config),
      })
    } catch (error) {
      return this.failureOf(error)
    } finally {
      this.busy = false
      this.abort = null
    }
  }

  private failureOf(error: unknown): { readonly ok: false; readonly error: ImagegenError } {
    if (error instanceof ServiceCallError) {
      const { code, message } = error.error
      if (code === 'cancelled') return imagegenFail('CANCELLED')
      if (code === 'timeout') return imagegenFail('TIMEOUT')
      if (code === 'service_unavailable') return imagegenFail('AI_UNCONFIGURED', message)
      return imagegenFail('REQUEST_FAILED', message)
    }
    this.logger('生图失败', { message: messageOf(error) })
    return imagegenFail('UNKNOWN', messageOf(error))
  }

  private entryOf(id: string, index: number): StoredImageFile | null {
    const item = this.history.Items.find((entry) => entry.Id === id)
    return item?.Files[index] ?? null
  }

  private referenceOf(id: string, index: number): StoredReference | null {
    const item = this.history.Items.find((entry) => entry.Id === id)
    return item?.References[index] ?? null
  }

  private async removeIds(
    ids: ReadonlySet<string>,
  ): Promise<
    | { readonly ok: true; readonly value: ImagegenHistory }
    | { readonly ok: false; readonly error: ImagegenError }
  > {
    const next: StoredHistory = {
      Items: this.history.Items.filter((item) => !ids.has(item.Id)),
    }
    if (next.Items.length === this.history.Items.length) return imagegenFail('NOT_FOUND')
    try {
      await writeConfig(IMAGEGEN_HISTORY_FILE, next)
      this.history = next
      return imagegenOk(toHistory(next))
    } catch (error) {
      this.logger('删除生图历史失败', { message: messageOf(error) })
      return imagegenFail('SAVE_FAILED', `移除历史失败：${messageOf(error)}`)
    }
  }

  remove(
    id: string,
  ): Promise<
    | { readonly ok: true; readonly value: ImagegenHistory }
    | { readonly ok: false; readonly error: ImagegenError }
  > {
    return this.removeIds(new Set([id]))
  }

  removeMany(
    ids: readonly string[],
  ): Promise<
    | { readonly ok: true; readonly value: ImagegenHistory }
    | { readonly ok: false; readonly error: ImagegenError }
  > {
    return this.removeIds(new Set(ids))
  }

  /** 打开当前保存目录；目录不存在时先创建，避免首次点击报错。 */
  async openDir(): Promise<
    { readonly ok: true } | { readonly ok: false; readonly error: ImagegenError }
  > {
    try {
      await mkdir(this.config.SaveDir, { recursive: true })
    } catch (error) {
      return imagegenFail('OPEN_FAILED', `无法创建保存目录：${messageOf(error)}`)
    }
    const failure = await shell.openPath(this.config.SaveDir)
    return failure === '' ? imagegenOk() : imagegenFail('OPEN_FAILED', failure)
  }

  /** 读取剪贴板图片并转 base64；Electron 45 的 clipboard 是异步 W3C 风格 API。 */
  async readClipboard(): Promise<{ readonly image: ImagegenReference | null }> {
    try {
      const items = await clipboard.read()
      for (const item of items) {
        const type = item.types.find((value) => value.startsWith('image/'))
        if (type === undefined) continue
        const payload = await item.getType(type)
        if (!(payload instanceof Blob)) continue
        if (payload.size === 0 || payload.size > 24 * 1024 * 1024) continue
        const bytes = Buffer.from(await payload.arrayBuffer())
        const mime = type.split(';')[0]?.trim() || 'image/png'
        const ext = mime === 'image/jpeg' ? 'jpg' : mime === 'image/webp' ? 'webp' : 'png'
        return {
          image: {
            name: `clipboard.${ext}`,
            mime,
            data: bytes.toString('base64'),
          },
        }
      }
    } catch {
      // 剪贴板没有图片、读取被系统拒绝或格式不受支持时，交给页面提示改用上传。
    }
    return { image: null }
  }

  async openFile(
    id: string,
    index: number,
  ): Promise<{ readonly ok: true } | { readonly ok: false; readonly error: ImagegenError }> {
    const entry = this.entryOf(id, index)
    if (entry === null) return imagegenFail('NOT_FOUND')
    const failure = await shell.openPath(entry.Path)
    return failure === '' ? imagegenOk() : imagegenFail('OPEN_FAILED', failure)
  }

  async revealFile(
    id: string,
    index: number,
  ): Promise<{ readonly ok: true } | { readonly ok: false; readonly error: ImagegenError }> {
    const entry = this.entryOf(id, index)
    if (entry === null) return imagegenFail('NOT_FOUND')
    try {
      await access(entry.Path)
    } catch {
      return imagegenFail('NOT_FOUND')
    }
    shell.showItemInFolder(entry.Path)
    return imagegenOk()
  }

  /** 复用历史参数时按需读取参考图；文件已被移动或删除时返回 null。 */
  async loadReference(
    id: string,
    index: number,
  ): Promise<{ readonly image: ImagegenReference | null }> {
    const entry = this.referenceOf(id, index)
    if (entry === null) return { image: null }
    try {
      const data = await readFile(entry.Path)
      return {
        image: { name: entry.Name, mime: entry.Mime, data: data.toString('base64') },
      }
    } catch (error) {
      this.logger('读取历史参考图失败', { message: messageOf(error) })
      return { image: null }
    }
  }

  /** 自定义协议只服务历史里登记过的图片，渲染层无法借此读取任意路径。 */
  async serve(url: string): Promise<Response> {
    try {
      const parsed = new URL(url)
      const segments = parsed.pathname.split('/').filter((segment) => segment !== '')
      const id = segments[0]
      const index = Number(segments[1])
      if (id === undefined || !Number.isInteger(index) || index < 0) {
        return new Response('', { status: 404 })
      }
      const entry =
        parsed.hostname === 'media'
          ? this.entryOf(decodeURIComponent(id), index)
          : parsed.hostname === 'reference'
            ? this.referenceOf(decodeURIComponent(id), index)
            : null
      if (entry === null) return new Response('', { status: 404 })
      const data = await readFile(entry.Path)
      return new Response(new Uint8Array(data), {
        headers: {
          'Content-Type': entry.Mime,
          'Cache-Control': 'public, max-age=31536000, immutable',
        },
      })
    } catch {
      return new Response('', { status: 404 })
    }
  }
}
