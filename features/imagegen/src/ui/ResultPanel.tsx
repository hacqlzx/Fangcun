/** 右侧生成结果：展示当前选中的一次生成，点击图片打开大图。 */

import type { ImagegenGeneration } from '@fangcun/contracts'
import { Button } from '@fangcun/ui'
import { ImagegenIcon } from './icons'
import { formatDuration, formatTime, qualityText, sizeText } from './options'

export interface ResultPanelProps {
  readonly item: ImagegenGeneration | null
  readonly busy: boolean
  readonly onPreview: (item: ImagegenGeneration, index: number) => void
  readonly onOpenFile: (item: ImagegenGeneration, index: number) => void
  readonly onReveal: (item: ImagegenGeneration, index: number) => void
  readonly onReuse: (item: ImagegenGeneration) => void
  readonly onChangeDir: () => void
}

/** 结果区；生成中保持上一批结果，避免画面闪烁。 */
export function ResultPanel({
  item,
  busy,
  onPreview,
  onOpenFile,
  onReveal,
  onReuse,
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
              <Button size="sm" variant="ghost" onClick={() => onReuse(item)} disabled={busy}>
                <ImagegenIcon name="clipboard" />
                复用参数
              </Button>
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
            <div className="imagegen-result-detail">
              <p className="imagegen-result-prompt">{item.prompt}</p>
              {item.revisedPrompt !== null && item.revisedPrompt !== item.prompt ? (
                <p className="imagegen-result-revised">服务端改写：{item.revisedPrompt}</p>
              ) : null}
              <div className="imagegen-result-facts">
                <span>
                  模型 <b>{item.model || '未记录'}</b>
                </span>
                <span>
                  尺寸 <b>{sizeText(item.size)}</b>
                </span>
                <span>
                  质量 <b>{qualityText(item.quality)}</b>
                </span>
                <span>
                  背景 <b>{item.background ? '透明' : '不透明'}</b>
                </span>
                <span>
                  张数 <b>{item.count}</b>
                  {item.count < item.requestedCount ? `（请求 ${item.requestedCount}）` : ''}
                </span>
                <span>
                  耗时 <b>{formatDuration(item.latencyMs)}</b>
                </span>
                <span>
                  时间 <b>{formatTime(item.createdAt)}</b>
                </span>
              </div>
              {item.references.length > 0 ? (
                <div className="imagegen-result-refs">
                  <span className="imagegen-result-refs-title">
                    参考图 {item.references.length}
                  </span>
                  <div className="imagegen-result-refs-list">
                    {item.references.map((reference) => (
                      <figure className="imagegen-result-ref" key={reference.index}>
                        <img
                          src={reference.url}
                          alt={reference.name}
                          title={reference.name}
                          loading="lazy"
                        />
                      </figure>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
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
