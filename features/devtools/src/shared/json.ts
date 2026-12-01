/**
 * JSON 查看器的纯逻辑：解析与错误定位、排序、序列化、转义、统计与路径。
 * 与 React 无关，便于单测；渲染层只负责展示这些结果。
 */

export type JsonValue = null | boolean | number | string | JsonValue[] | JsonObject

export interface JsonObject {
  readonly [key: string]: JsonValue
}

export interface JsonParseError {
  /** 面向用户的中文摘要。 */
  readonly message: string
  /** 浏览器原始错误，保留给开发者排查。 */
  readonly detail: string
  readonly line: number
  readonly column: number
}

export type JsonParseResult =
  | { readonly ok: true; readonly value: JsonValue }
  | { readonly ok: false; readonly error: JsonParseError }

export type JsonIndent = '2' | '4' | 'tab'

export interface JsonSerializeOptions {
  readonly indent: JsonIndent
  readonly sortKeys: boolean
  readonly escapeUnicode: boolean
}

export interface JsonStats {
  readonly nodes: number
  readonly depth: number
  readonly objects: number
  readonly arrays: number
}

const POSITION_PATTERN = /at position (\d+)/
const LINE_COLUMN_PATTERN = /line (\d+) column (\d+)/
const IDENTIFIER_PATTERN = /^[A-Za-z_$][\w$]*$/

/** 解析 JSON；失败时把 V8 的 position / line-column 统一换算成行列号。 */
export function parseJson(text: string): JsonParseResult {
  try {
    return { ok: true, value: JSON.parse(text) as JsonValue }
  } catch (cause) {
    const detail = cause instanceof Error ? cause.message : 'JSON 解析失败'
    return { ok: false, error: describeParseError(detail, text) }
  }
}

function describeParseError(detail: string, text: string): JsonParseError {
  // 新版 V8 对部分错误不再给位置，用一个只定位不判定的扫描器补上。
  const scanned = scanJson(text)
  const message = scanned === null ? translateError(detail) : scanned.message
  const lineColumn = LINE_COLUMN_PATTERN.exec(detail)
  if (lineColumn !== null) {
    return {
      message,
      detail,
      line: Number(lineColumn[1]),
      column: Number(lineColumn[2]),
    }
  }
  const position = POSITION_PATTERN.exec(detail)
  const offset = position !== null ? Number(position[1]) : scanned?.position
  if (offset !== undefined) {
    return { message, detail, ...positionToLineColumn(text, offset) }
  }
  return { message, detail, line: 1, column: 1 }
}

interface ScanError {
  readonly position: number
  readonly message: string
}

/**
 * 轻量 JSON 语法扫描：只负责找到第一个出错位置与可读原因，
 * 合法性仍以 JSON.parse 为准，因此不校验数字边界等细节。
 */
function scanJson(text: string): ScanError | null {
  let index = 0

  const fail = (message: string, at = index): ScanError => ({ position: at, message })

  const skipSpace = () => {
    while (index < text.length && /\s/.test(text[index] ?? '')) index += 1
  }

  const scanString = (): ScanError | null => {
    const start = index
    index += 1
    while (index < text.length) {
      const char = text[index]
      if (char === '\\') {
        index += 2
        continue
      }
      if (char === '"') {
        index += 1
        return null
      }
      index += 1
    }
    return fail('字符串缺少右引号', start)
  }

  const scanNumber = (): ScanError | null => {
    const match = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/.exec(text.slice(index))
    if (match === null) return fail('数字格式不正确')
    index += match[0].length
    return null
  }

  const scanLiteral = (word: string): ScanError | null => {
    if (text.startsWith(word, index)) {
      index += word.length
      return null
    }
    return fail('存在无法解析的字符')
  }

  const scanObject = (): ScanError | null => {
    index += 1
    skipSpace()
    if (text[index] === '}') {
      index += 1
      return null
    }
    while (true) {
      skipSpace()
      if (text[index] !== '"') return fail('对象的键必须是带双引号的字符串')
      const keyError = scanString()
      if (keyError !== null) return keyError
      skipSpace()
      if (text[index] !== ':') return fail('键后缺少冒号')
      index += 1
      const valueError = scanValue()
      if (valueError !== null) return valueError
      skipSpace()
      if (text[index] === ',') {
        index += 1
        continue
      }
      if (text[index] === '}') {
        index += 1
        return null
      }
      return fail(index >= text.length ? 'JSON 提前结束，可能缺少右花括号' : '缺少逗号或右花括号')
    }
  }

  const scanArray = (): ScanError | null => {
    index += 1
    skipSpace()
    if (text[index] === ']') {
      index += 1
      return null
    }
    while (true) {
      const valueError = scanValue()
      if (valueError !== null) return valueError
      skipSpace()
      if (text[index] === ',') {
        index += 1
        continue
      }
      if (text[index] === ']') {
        index += 1
        return null
      }
      return fail(index >= text.length ? 'JSON 提前结束，可能缺少右方括号' : '缺少逗号或右方括号')
    }
  }

  const scanValue = (): ScanError | null => {
    skipSpace()
    if (index >= text.length) return fail('JSON 提前结束，可能缺少值或右括号')
    const char = text[index]
    if (char === '{') return scanObject()
    if (char === '[') return scanArray()
    if (char === '"') return scanString()
    if (char === 't') return scanLiteral('true')
    if (char === 'f') return scanLiteral('false')
    if (char === 'n') return scanLiteral('null')
    if (char === '-' || (char !== undefined && char >= '0' && char <= '9')) return scanNumber()
    return fail('存在无法解析的字符')
  }

  const error = scanValue()
  if (error !== null) return error
  skipSpace()
  if (index < text.length) return fail('JSON 结束后还有多余内容')
  return null
}

function translateError(detail: string): string {
  if (/Unexpected end of JSON input|unterminated/i.test(detail)) {
    return 'JSON 提前结束，可能缺少右括号、右引号或值'
  }
  if (/property name/i.test(detail)) {
    return '对象的键必须是带双引号的字符串'
  }
  if (/Unexpected token|Unexpected non-whitespace/i.test(detail)) {
    return '存在无法解析的字符'
  }
  if (/Expected/i.test(detail)) {
    return '缺少必要的分隔符或值'
  }
  return 'JSON 语法错误'
}

function positionToLineColumn(text: string, position: number): { line: number; column: number } {
  let line = 1
  let column = 1
  for (let index = 0; index < position && index < text.length; index += 1) {
    if (text[index] === '\n') {
      line += 1
      column = 1
    } else {
      column += 1
    }
  }
  return { line, column }
}

/** 递归排序对象键，数组顺序保持不变。 */
export function sortKeysDeep(value: JsonValue): JsonValue {
  if (Array.isArray(value)) return value.map(sortKeysDeep)
  if (value !== null && typeof value === 'object') {
    // 用 fromEntries 而不是逐项赋值，避免 "__proto__" 键改写原型。
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((key) => [key, sortKeysDeep(value[key] ?? null)] as const),
    )
  }
  return value
}

/** 缩进档位对应的实际空白。 */
export function indentText(indent: JsonIndent): string {
  return indent === 'tab' ? '\t' : ' '.repeat(Number(indent))
}

/** 非 ASCII 字符（含表情的代理对）逐码元转成 \uXXXX。 */
export function escapeNonAscii(text: string): string {
  let escaped = ''
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index] ?? ''
    const code = text.charCodeAt(index)
    escaped += code > 0x7f ? `\\u${code.toString(16).padStart(4, '0')}` : char
  }
  return escaped
}

/** 按当前选项序列化；minify 时忽略缩进但保留排序与转义。 */
export function serializeJson(
  value: JsonValue,
  options: JsonSerializeOptions,
  minify = false,
): string {
  const ordered = options.sortKeys ? sortKeysDeep(value) : value
  const text = minify
    ? JSON.stringify(ordered)
    : JSON.stringify(ordered, null, indentText(options.indent))
  return options.escapeUnicode ? escapeNonAscii(text) : text
}

/** 统计节点数、最大深度（根为 1）以及对象 / 数组个数。 */
export function collectStats(value: JsonValue): JsonStats {
  if (Array.isArray(value)) {
    let nodes = 1
    let depth = 1
    let objects = 0
    let arrays = 1
    for (const item of value) {
      const stats = collectStats(item)
      nodes += stats.nodes
      depth = Math.max(depth, stats.depth + 1)
      objects += stats.objects
      arrays += stats.arrays
    }
    return { nodes, depth, objects, arrays }
  }
  if (value !== null && typeof value === 'object') {
    let nodes = 1
    let depth = 1
    let objects = 1
    let arrays = 0
    for (const key of Object.keys(value)) {
      const stats = collectStats(value[key] ?? null)
      nodes += stats.nodes
      depth = Math.max(depth, stats.depth + 1)
      objects += stats.objects
      arrays += stats.arrays
    }
    return { nodes, depth, objects, arrays }
  }
  return { nodes: 1, depth: 1, objects: 0, arrays: 0 }
}

/** 把父路径与键拼成 JSONPath 风格路径；非标识符键用方括号加引号。 */
export function nodePath(parent: string, key: string | number): string {
  if (typeof key === 'number') return `${parent}[${key}]`
  return IDENTIFIER_PATTERN.test(key) ? `${parent}.${key}` : `${parent}[${JSON.stringify(key)}]`
}

/** 复制值时的文本：字符串去掉外层引号，容器保留格式化 JSON。 */
export function copyValueText(value: JsonValue): string {
  if (typeof value === 'string') return value
  if (value === null) return 'null'
  if (Array.isArray(value) || typeof value === 'object') return JSON.stringify(value, null, 2)
  return String(value)
}

/** 人类可读的字节数。 */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  const units = ['KB', 'MB', 'GB'] as const
  let size = bytes / 1024
  let unit = 0
  while (size >= 1024 && unit < units.length - 1) {
    size /= 1024
    unit += 1
  }
  return `${size >= 100 ? Math.round(size) : size.toFixed(1)} ${units[unit]}`
}

/** 按 UTF-8 计算字节数，中文与表情不会被低估。 */
export function byteLength(text: string): number {
  return new TextEncoder().encode(text).length
}

/** 文本行数，空文本也按 1 行显示。 */
export function countLines(text: string): number {
  return text.split('\n').length
}
