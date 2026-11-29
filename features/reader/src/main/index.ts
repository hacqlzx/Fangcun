/**
 * 阅读器主进程装配：本地文件夹会话、IPC 通道与独立小窗。
 * 文件读写全部交给 ReaderService，handler 只做契约解析与转发。
 */

import { join } from 'node:path'
import {
  type FeatureHandle,
  type FeatureMainContext,
  readerChangedSchema,
  readerChannels,
  readerDocumentSchema,
  readerFileActivatedSchema,
  readerFileSchema,
  readerListInputSchema,
  readerOk,
  readerOpenExternalInputSchema,
  readerOpenResultSchema,
  readerOutcomeSchema,
  readerPopoutAlwaysOnTopInputSchema,
  readerPopoutChangedSchema,
  readerPopoutInputSchema,
  readerPopoutStateSchema,
  readerReadInputSchema,
  readerReadLinkInputSchema,
  readerResourceInputSchema,
  readerResourceSchema,
  readerStateSchema,
  readerToggleTaskInputSchema,
  readerTreeSchema,
  readerVoidOutcomeSchema,
} from '@fangcun/contracts'
import { emit, handle } from '@fangcun/ipc/main'
import { ReaderPopoutManager, resolveReaderPopoutRenderer } from './popout'
import { ReaderService } from './service'

/** 注册阅读器：本地文件夹树 + Markdown 读取 + 相对资源、外链与独立小窗。 */
export async function registerReaderFeature(_context: FeatureMainContext): Promise<FeatureHandle> {
  const popout = new ReaderPopoutManager({
    preloadPath: join(__dirname, '../preload/index.js'),
    rendererFile: resolveReaderPopoutRenderer(__dirname),
    devUrl: process.env.ELECTRON_RENDERER_URL,
    onOpenChanged: (open) => {
      emit(readerChannels.popoutChanged, readerPopoutChangedSchema, { open })
    },
  })

  const service = new ReaderService({
    onChanged: (rootPath) => {
      emit(readerChannels.changed, readerChangedSchema, { rootPath })
    },
    onDocumentRead: (document) => {
      emit(readerChannels.fileActivated, readerFileActivatedSchema, { document })
    },
    onRootReplaced: () => popout.close(),
    onFolderOpened: () => popout.close(),
  })

  handle(readerChannels.state, readerStateSchema, () => service.getState())

  handle(readerChannels.openFolder, readerOutcomeSchema(readerOpenResultSchema.nullable()), () =>
    service.openFolder(),
  )

  handle(
    readerChannels.openFolderPath,
    readerListInputSchema,
    readerOutcomeSchema(readerOpenResultSchema),
    ({ path }) => service.openFolderPath(path),
  )

  handle(readerChannels.openFile, readerOutcomeSchema(readerOpenResultSchema.nullable()), () =>
    service.openFile(),
  )

  handle(
    readerChannels.list,
    readerListInputSchema,
    readerOutcomeSchema(readerTreeSchema),
    ({ path }) => service.list(path),
  )

  handle(
    readerChannels.read,
    readerReadInputSchema,
    readerOutcomeSchema(readerDocumentSchema),
    ({ path }) => service.read(path),
  )

  handle(
    readerChannels.readLink,
    readerReadLinkInputSchema,
    readerOutcomeSchema(readerDocumentSchema),
    ({ documentPath, href }) => service.readLink(documentPath, href),
  )

  handle(
    readerChannels.toggleTask,
    readerToggleTaskInputSchema,
    readerOutcomeSchema(readerFileSchema),
    ({ path, line, current }) => service.toggleTask(path, line, current),
  )

  handle(
    readerChannels.resource,
    readerResourceInputSchema,
    readerOutcomeSchema(readerResourceSchema),
    ({ documentPath, resourcePath }) => service.readResource(documentPath, resourcePath),
  )

  handle(
    readerChannels.openExternal,
    readerOpenExternalInputSchema,
    readerVoidOutcomeSchema,
    ({ url }) => service.openExternal(url),
  )

  handle(
    readerChannels.popoutOpen,
    readerPopoutInputSchema,
    readerOutcomeSchema(readerPopoutStateSchema),
    ({ path, theme }) => {
      // 页面只会对已打开的文档请求小窗；读取失败由小窗自己的加载流程提示。
      popout.open(path, theme)
      return readerOk(true)
    },
  )

  handle(readerChannels.popoutClose, readerVoidOutcomeSchema, () => {
    popout.close()
    return readerOk()
  })

  handle(readerChannels.popoutState, readerPopoutStateSchema, () => popout.isOpen())

  handle(
    readerChannels.popoutSetAlwaysOnTop,
    readerPopoutAlwaysOnTopInputSchema,
    readerPopoutStateSchema,
    ({ on }) => popout.setAlwaysOnTop(on),
  )

  return {
    dispose: () => {
      popout.dispose()
      service.dispose()
    },
  }
}
