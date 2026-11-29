/**
 * 文本预览解码：复用平台层的 BOM / UTF-8 / GB18030 解码与二进制判定，
 * 把失败原因映射成服务器契约的错误码。
 */

import { type ServersErrorCode, serversErrorText } from '@fangcun/contracts'
import { decodeText, TextDecodeError } from '@fangcun/platform'

/** 预览读取上限：1 MB，超出由存储层提前拒绝。 */
export const MAX_PREVIEW_BYTES = 1024 * 1024

/** 预览解码失败（过大 / 二进制 / 未知编码），code 直接交给渲染层。 */
export class TextPreviewError extends Error {
  readonly code: ServersErrorCode

  constructor(code: ServersErrorCode) {
    super(serversErrorText[code])
    this.name = 'TextPreviewError'
    this.code = code
  }
}

export interface TextPreview {
  readonly content: string
  readonly encodingName: string
  readonly byteCount: number
}

/** 文本预览解码：BOM 优先（UTF-32 / UTF-8 / UTF-16），无 BOM 先严格 UTF-8、失败回退 GB18030。 */
export function decodeTextPreview(input: Uint8Array): TextPreview {
  try {
    return decodeText(input, MAX_PREVIEW_BYTES)
  } catch (error) {
    if (error instanceof TextDecodeError) throw new TextPreviewError(error.code)
    throw error
  }
}
