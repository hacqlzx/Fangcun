/**
 * Base64 / URL 工具的纯逻辑：UTF-8 安全的 Base64 编解码、URI 组件编解码与 URL 参数解析。
 * 与 React 无关，便于单测；不发起网络请求、不读写持久化数据。
 */

export type ConvertMode = 'base64' | 'url'

export type ConvertDirection = 'encode' | 'decode'

export interface ConvertResult {
  /** 转换成功时的结果；失败时为空字符串。 */
  readonly output: string
  /** 面向用户的中文错误；成功时为 null。 */
  readonly error: string | null
}

export interface UrlParam {
  /** 参数名，保持输入中的原始顺序。 */
  readonly key: string
  /** 参数值，空值保留为空字符串。 */
  readonly value: string
}

export type UrlParamsResult =
  | { readonly ok: true; readonly params: readonly UrlParam[] }
  | { readonly ok: false; readonly error: string }

const BASE64_PATTERN = /^[A-Za-z0-9+/]*={0,2}$/
const ABSOLUTE_URL_PATTERN = /^[a-z][a-z\d+.-]*:/i

const BASE64_FORMAT_ERROR = 'Base64 格式无效，请检查字符与 padding'
const BASE64_UTF8_ERROR = '解码结果不是有效的 UTF-8 文本'
const URL_ENCODE_ERROR = '文本包含无法进行 URL 编码的字符'
const URL_INVALID_ENCODING = '包含无效的 URL 编码，请检查 % 后的十六进制字符'
const URL_INVALID = '请检查 URL 格式后重试'

/** 把文本按 UTF-8 编码后转成标准 Base64，中文与 emoji 可正确还原。 */
export function encodeBase64(text: string): string {
  const bytes = new TextEncoder().encode(text)
  // btoa 只接受 latin1 字符串，先按字节拼成二进制串；分块避免大文本触发参数上限。
  let binary = ''
  const chunkSize = 0x8000
  for (let index = 0; index < bytes.length; index += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunkSize))
  }
  return btoa(binary)
}

/**
 * 解码 Base64 并要求结果是合法 UTF-8。
 * 先校验字符集与 padding，再用 atob 转字节、TextDecoder 严格解码，失败统一转成可读错误。
 */
export function decodeBase64(text: string): ConvertResult {
  // 允许用户粘贴带换行或空格的 Base64。
  const cleaned = text.replace(/\s+/g, '')
  if (cleaned === '') return { output: '', error: null }
  if (!BASE64_PATTERN.test(cleaned)) return { output: '', error: BASE64_FORMAT_ERROR }

  const dataLength = cleaned.replace(/=+$/, '').length
  const padCount = cleaned.length - dataLength
  // 余 1 个字符无法组成字节；带 padding 时总长度必须是 4 的倍数。
  if (dataLength % 4 === 1 || (padCount > 0 && cleaned.length % 4 !== 0)) {
    return { output: '', error: BASE64_FORMAT_ERROR }
  }

  let binary: string
  try {
    binary = atob(cleaned)
  } catch {
    return { output: '', error: BASE64_FORMAT_ERROR }
  }

  try {
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0))
    return { output: new TextDecoder('utf-8', { fatal: true }).decode(bytes), error: null }
  } catch {
    return { output: '', error: BASE64_UTF8_ERROR }
  }
}

/** 按 URI 组件编码；空格转 %20，加号转 %2B，不按表单语义处理。 */
export function encodeUrlComponent(text: string): ConvertResult {
  try {
    return { output: encodeURIComponent(text), error: null }
  } catch {
    // 孤立代理项无法编码，encodeURIComponent 会抛 URIError。
    return { output: '', error: URL_ENCODE_ERROR }
  }
}

/** 按 URI 组件解码；`+` 保持为加号，只有参数解析才按 query 语义转空格。 */
export function decodeUrlComponent(text: string): ConvertResult {
  try {
    return { output: decodeURIComponent(text), error: null }
  } catch {
    return { output: '', error: URL_INVALID_ENCODING }
  }
}

/** 按模式与方向转换文本；空输入返回空结果，不视为错误。 */
export function convertText(
  text: string,
  mode: ConvertMode,
  direction: ConvertDirection,
): ConvertResult {
  if (mode === 'base64') {
    return direction === 'encode' ? { output: encodeBase64(text), error: null } : decodeBase64(text)
  }
  return direction === 'encode' ? encodeUrlComponent(text) : decodeUrlComponent(text)
}

/**
 * 解析完整 URL 或裸 query 的参数，按输入顺序保留重复键与空值。
 * 裸 query 交给 URLSearchParams，因此 `+` 会按 query 语义还原成空格。
 */
export function parseUrlParams(text: string): UrlParamsResult {
  const trimmed = text.trim()
  if (trimmed === '') return { ok: true, params: [] }

  let searchParams: URLSearchParams
  if (ABSOLUTE_URL_PATTERN.test(trimmed)) {
    try {
      searchParams = new URL(trimmed).searchParams
    } catch {
      return { ok: false, error: URL_INVALID }
    }
  } else {
    // 裸 query 允许带 `?` 与末尾 fragment，fragment 不参与参数解析。
    const query = trimmed.replace(/^\?/, '').split('#')[0] ?? ''
    searchParams = new URLSearchParams(query)
  }

  return {
    ok: true,
    params: Array.from(searchParams.entries(), ([key, value]) => ({ key, value })),
  }
}
