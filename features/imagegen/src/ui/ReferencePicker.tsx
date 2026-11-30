/** 参考图选择：上传、剪贴板与拖拽；最多 4 张，图片以 base64 留在渲染层。 */

import type { ImagegenReference } from '@fangcun/contracts'
import { Button, IconButton } from '@fangcun/ui'
import { type DragEvent, useRef, useState } from 'react'
import { ImagegenIcon } from './icons'

const MAX_REFERENCE_BYTES = 16 * 1024 * 1024

export interface ReferencePickerProps {
  readonly references: readonly ImagegenReference[]
  readonly busy: boolean
  readonly onAdd: (files: readonly ImagegenReference[]) => void
  readonly onRemove: (index: number) => void
  readonly onClipboard: () => void
  readonly onError: (message: string) => void
}

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error ?? new Error('读取图片失败'))
    reader.readAsDataURL(file)
  })
}

async function fileToReference(file: File): Promise<ImagegenReference | null> {
  if (!file.type.startsWith('image/')) return null
  if (file.size <= 0 || file.size > MAX_REFERENCE_BYTES) return null
  const dataUrl = await readAsDataUrl(file)
  const comma = dataUrl.indexOf(',')
  if (comma < 0) return null
  return {
    name: file.name || 'reference.png',
    mime: file.type,
    data: dataUrl.slice(comma + 1),
  }
}

/** 参考图区域：没有图片时显示拖拽区，有图片时显示缩略图。 */
export function ReferencePicker({
  references,
  busy,
  onAdd,
  onRemove,
  onClipboard,
  onError,
}: ReferencePickerProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)

  const addFiles = async (files: readonly File[]) => {
    const accepted: ImagegenReference[] = []
    for (const file of files) {
      try {
        const reference = await fileToReference(file)
        if (reference === null) {
          onError(`「${file.name}」不是图片或超过 16 MiB，已跳过。`)
          continue
        }
        accepted.push(reference)
      } catch {
        onError(`读取「${file.name}」失败，已跳过。`)
      }
    }
    if (accepted.length > 0) onAdd(accepted)
  }

  const handleDrop = (event: DragEvent<HTMLButtonElement>) => {
    event.preventDefault()
    setDragging(false)
    if (busy) return
    void addFiles([...event.dataTransfer.files])
  }

  return (
    <section className="imagegen-references">
      <div className="imagegen-section-head">
        <span className="imagegen-section-title">参考图</span>
        <div className="imagegen-section-actions">
          <Button size="sm" variant="ghost" onClick={onClipboard} disabled={busy}>
            <ImagegenIcon name="clipboard" />
            剪贴板
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => inputRef.current?.click()}
            disabled={busy}
          >
            <ImagegenIcon name="upload" />
            上传
          </Button>
        </div>
      </div>

      {references.length === 0 ? (
        <button
          type="button"
          className={dragging ? 'imagegen-dropzone is-dragging' : 'imagegen-dropzone'}
          onClick={() => inputRef.current?.click()}
          onDragEnter={() => setDragging(true)}
          onDragLeave={() => setDragging(false)}
          onDragOver={(event) => event.preventDefault()}
          onDrop={handleDrop}
          disabled={busy}
        >
          暂无参考图，可将图片拖到这里
        </button>
      ) : (
        <div className="imagegen-reference-list">
          {references.map((reference, index) => (
            <figure className="imagegen-reference" key={`${reference.name}-${index}`}>
              <img
                src={`data:${reference.mime};base64,${reference.data}`}
                alt={`参考图 ${index + 1}`}
              />
              <IconButton
                className="imagegen-reference-remove"
                label={`移除参考图 ${index + 1}`}
                onClick={() => onRemove(index)}
                disabled={busy}
              >
                <ImagegenIcon name="close" />
              </IconButton>
            </figure>
          ))}
          <span className="imagegen-reference-hint">继续上传，最多 4 张</span>
        </div>
      )}

      <input
        ref={inputRef}
        className="imagegen-file-input"
        type="file"
        accept="image/*"
        multiple
        aria-label="上传参考图"
        onChange={(event) => {
          const files = [...(event.target.files ?? [])]
          event.target.value = ''
          if (files.length > 0) void addFiles(files)
        }}
      />
    </section>
  )
}
