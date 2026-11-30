/** 右侧生成结果：展示当前选中的一次生成，点击图片打开大图。 */

import type { ImagegenGeneration } from '@fangcun/contracts'
import { Button } from '@fangcun/ui'
import { ImagegenIcon } from './icons'
import { qualityText, sizeText } from './options'

export interface ResultPanelProps {
  readonly item: ImagegenGeneration | null
  readonly busy: boolean
  readonly onPreview: (item: ImagegenGeneration, index: number) => void
  readonly onOpenFile: (item: ImagegenGeneration, index: number) => void
  readonly onReveal: (item: ImagegenGeneration, index: number) => void
  readonly onChangeDir: () => void
}

/** 结果区；生成中保持上一批结果，避免画面闪烁。 */
export function ResultPanel({
  item,
  busy,
  onPreview,
  onOpenFile,
  onReveal,
  onChangeDir,
}: ResultPanelProps) {
  return (
    <section className="imagegen-result">
      <header className="imagegen-result-head">
        <div>
          <h2>生成结果</h2>
          <p>
            {item === null
              ? '生成后在这里查看图片'
              : `${item.model || '未记录模型'} · ${sizeText(item.size)} · ${qualityText(item.quality)}`}
          </p>
        </div>
        <div className="imagegen-result-actions">
          {item !== null ? (
            <>
              <Button size="sm" variant="ghost" onClick={() => onReveal(item, 0)}>
                <ImagegenIcon name="folder" />
                所在文件夹
              </Button>
              <Button size="sm" variant="ghost" onClick={() => onOpenFile(item, 0)}>
                <ImagegenIcon name="external" />
                打开原图
              </Button>
            </>
          ) : null}
          <Button size="sm" variant="ghost" onClick={onChangeDir}>
            <ImagegenIcon name="folder" />
            更改目录
          </Button>
        </div>
      </header>

      <div className="imagegen-result-body">
        {busy && item === null ? (
          <div className="imagegen-result-empty">
            <ImagegenIcon name="sparkle" className="imagegen-result-empty-icon" />
            <p>正在生成，请稍候…</p>
            <span>生成完成后会自动保存到本地并出现在左侧记录里。</span>
          </div>
        ) : item === null ? (
          <div className="imagegen-result-empty">
            <ImagegenIcon name="sparkle" className="imagegen-result-empty-icon" />
            <p>还没有生成图片</p>
            <span>在中间写下提示词，点击「开始生成」。</span>
          </div>
        ) : (
          <>
            <div className={`imagegen-result-grid is-count-${Math.min(item.images.length, 4)}`}>
              {item.images.map((image) => (
                <button
                  key={image.index}
                  type="button"
                  className="imagegen-result-thumb"
                  aria-label={`查看第 ${image.index + 1} 张图片`}
                  onClick={() => onPreview(item, image.index)}
                >
                  <img
                    src={image.url}
                    alt={`生成结果：${item.prompt}`}
                    loading="lazy"
                    onError={(event) => {
                      event.currentTarget.classList.add('is-broken')
                    }}
                  />
                </button>
              ))}
            </div>
          </>
        )}
      </div>
    </section>
  )
}
