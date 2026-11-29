/** 纯文本只读视图：保留换行、缩进与空白，长行自动折行，可选中复制。 */

import type { ReaderFile } from '@fangcun/contracts'

interface TextViewProps {
  readonly file: ReaderFile
}

/** 纯文本阅读：等宽字体展示已解码正文，编码信息由工具栏展示。 */
export function TextView({ file }: TextViewProps) {
  return <pre className="reader-text">{file.content}</pre>
}
