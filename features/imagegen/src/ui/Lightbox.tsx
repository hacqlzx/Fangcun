/** 生图结果大图预览：点击遮罩或按 Esc 关闭。 */

import type { ImagegenGeneration } from '@fangcun/contracts'
import { Button } from '@fangcun/ui'
import { ImagegenIcon } from './icons'
import { qualityText, sizeText } from './options'

export interface LightboxProps {
  readonly item: ImagegenGeneration
  readonly index: number
  readonly onClose: () => void
  readonly onOpenFile: (item: ImagegenGeneration, index: number) => void
  readonly onReveal: (item: ImagegenGeneration, index: number) => void
}

/** 大图预览：保留提示词与参数，方便直接打开原图或定位文件。 */
export function Lightbox({ item, index, onClose, onOpenFile, onReveal }: LightboxProps) {
  const image = item.images[index]
  if (image === undefined) return null

  return (
    <div className="imagegen-lightbox" role="dialog" aria-modal="true" aria-label="图片预览">
      <button
        type="button"
        className="imagegen-lightbox-backdrop"
        aria-label="关闭预览"
        onClick={onClose}
      />
      <div className="imagegen-lightbox-card">
        <button
          type="button"
          className="imagegen-lightbox-close"
          aria-label="关闭预览"
          onClick={onClose}
        >
          <ImagegenIcon name="close" />
        </button>
        <img src={image.url} alt={`生成结果：${item.prompt}`} />
        <div className="imagegen-lightbox-foot">
          <p className="imagegen-lightbox-prompt">{item.prompt}</p>
          <p className="imagegen-lightbox-meta">
            {item.model || '未记录模型'} · {sizeText(item.size)} · {qualityText(item.quality)}
          </p>
          <div className="imagegen-lightbox-actions">
            <Button size="sm" onClick={() => onOpenFile(item, index)}>
              <ImagegenIcon name="external" />
              打开原图
            </Button>
            <Button size="sm" onClick={() => onReveal(item, index)}>
              <ImagegenIcon name="folder" />
              所在文件夹
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}
