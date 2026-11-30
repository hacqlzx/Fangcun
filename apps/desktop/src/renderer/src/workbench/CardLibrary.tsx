/** 工作台卡片库：按工具分组的尺寸缩略图，支持拖入与点击放入 / 调整。 */

import { type WidgetSize, widgetSizeDims } from '@fangcun/contracts'
import type { PointerEvent } from 'react'
import { useEffect, useRef } from 'react'
import { Icon, type IconName } from '../icons'
import type { DragStart } from './use-widget-drag'
import type { WidgetGroup, WorkbenchWidgetDefinition } from './widget-defs'

export interface CardLibraryProps {
  readonly open: boolean
  readonly dragging: boolean
  readonly groups: readonly WidgetGroup[]
  readonly placedSizes: ReadonlyMap<string, WidgetSize>
  readonly onClose: () => void
  readonly onPlace: (key: string, size: WidgetSize) => void
  readonly onBeginDrag: (key: string, size: WidgetSize, start: DragStart) => void
}

const CORE_ICONS = {
  'quick-actions': 'zap',
  recent: 'history',
} as const

const CORE_TONES = {
  'quick-actions': 'sage',
  recent: 'slate',
} as const

/** 缩略图 1×1 格的基准尺寸与格间距。 */
const UNIT = 20
const GAP = 2

function iconOf(definition: WorkbenchWidgetDefinition): IconName {
  return definition.kind === 'feature' ? definition.tool.icon : CORE_ICONS[definition.kind]
}

function toneOf(definition: WorkbenchWidgetDefinition): string {
  return definition.kind === 'feature' ? definition.tool.tone : CORE_TONES[definition.kind]
}

function shapeSize(size: WidgetSize): { width: number; height: number } {
  const dims = widgetSizeDims[size]
  return {
    width: dims.w * UNIT + (dims.w - 1) * GAP,
    height: dims.h * UNIT + (dims.h - 1) * GAP,
  }
}

interface SizeTileProps {
  readonly definition: WorkbenchWidgetDefinition
  readonly size: WidgetSize
  readonly placedAny: boolean
  readonly current: boolean
  readonly onPlace: (key: string, size: WidgetSize) => void
  readonly onBeginDrag: (key: string, size: WidgetSize, start: DragStart) => void
}

/** 单个尺寸缩略卡：未放置时可拖入；已放置时点击其他尺寸可直接调整。 */
function SizeTile({ definition, size, placedAny, current, onPlace, onBeginDrag }: SizeTileProps) {
  const cleanupRef = useRef<(() => void) | null>(null)
  const suppressClickRef = useRef(false)
  const shape = shapeSize(size)
  const label = size.replace('x', '×')

  useEffect(() => () => cleanupRef.current?.(), [])

  const startPointer = (event: PointerEvent<HTMLButtonElement>): void => {
    if (placedAny || current || event.button !== 0) return
    const startX = event.clientX
    const startY = event.clientY
    const pointerId = event.pointerId
    let started = false

    const cleanup = (): void => {
      window.removeEventListener('pointermove', handleMove)
      window.removeEventListener('pointerup', handleUp)
      window.removeEventListener('pointercancel', handleCancel)
      cleanupRef.current = null
    }
    const handleMove = (moveEvent: globalThis.PointerEvent): void => {
      if (moveEvent.pointerId !== pointerId) return
      if (started) return
      if (Math.hypot(moveEvent.clientX - startX, moveEvent.clientY - startY) < 5) return
      started = true
      onBeginDrag(definition.key, size, {
        clientX: moveEvent.clientX,
        clientY: moveEvent.clientY,
        pointerId: moveEvent.pointerId,
      })
    }
    const handleUp = (upEvent: globalThis.PointerEvent): void => {
      if (upEvent.pointerId !== pointerId) return
      cleanup()
      if (!started) return
      suppressClickRef.current = true
      window.setTimeout(() => {
        suppressClickRef.current = false
      }, 0)
    }
    const handleCancel = (cancelEvent: globalThis.PointerEvent): void => {
      if (cancelEvent.pointerId !== pointerId) return
      cleanup()
    }

    window.addEventListener('pointermove', handleMove)
    window.addEventListener('pointerup', handleUp)
    window.addEventListener('pointercancel', handleCancel)
    cleanupRef.current = cleanup
  }

  const handleClick = (): void => {
    if (current) return
    if (suppressClickRef.current) {
      suppressClickRef.current = false
      return
    }
    onPlace(definition.key, size)
  }

  const action = current ? '当前尺寸' : placedAny ? `点击调整为 ${label}` : '拖入工作台'

  return (
    <button
      type="button"
      className={`wb-lib-size${current ? ' is-current' : ''}${placedAny ? ' is-placed' : ''}`}
      data-frame={definition.frame}
      disabled={current}
      aria-label={`${definition.name}，${label}，${action}`}
      onPointerDown={startPointer}
      onClick={handleClick}
    >
      <span className={`wb-lib-shape tone-${toneOf(definition)}`} style={shape}>
        <Icon name={iconOf(definition)} />
      </span>
      <span className="wb-lib-size-label">{label}</span>
      {current ? <span className="wb-lib-current">当前</span> : null}
    </button>
  )
}

/** 非模态卡片库：不压暗背景、不改变网格尺寸，拖拽时整体淡出。 */
export function CardLibrary({
  open,
  dragging,
  groups,
  placedSizes,
  onClose,
  onPlace,
  onBeginDrag,
}: CardLibraryProps) {
  const closeRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return
    const previous = document.activeElement
    closeRef.current?.focus()
    return () => {
      if (previous instanceof HTMLElement) previous.focus()
    }
  }, [open])

  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: globalThis.KeyboardEvent): void => {
      if (event.key !== 'Escape' || dragging || event.defaultPrevented) return
      event.preventDefault()
      onClose()
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [dragging, onClose, open])

  if (!open) return null

  return (
    <aside className={`wb-library${dragging ? ' is-dragging' : ''}`} aria-label="卡片库">
      <header className="wb-library-head">
        <div>
          <span className="wb-library-kicker">布局</span>
          <h2>卡片库</h2>
        </div>
        <button
          ref={closeRef}
          type="button"
          className="wb-library-close"
          aria-label="关闭卡片库"
          onClick={onClose}
        >
          <Icon name="close" />
        </button>
      </header>

      <div className="wb-library-body">
        {groups.length === 0 ? (
          <p className="wb-library-empty">还没有可用卡片。启用带卡片的工具后会自动出现在这里。</p>
        ) : (
          groups.map((group) => (
            <section className="wb-lib-group" key={group.name}>
              <h3>{group.name}</h3>
              {group.definitions.map((definition) => {
                const currentSize = placedSizes.get(definition.key)
                return (
                  <div className="wb-lib-card" key={definition.key}>
                    <div className="wb-lib-card-head">
                      <span className={`wb-lib-card-icon tone-${toneOf(definition)}`}>
                        <Icon name={iconOf(definition)} />
                      </span>
                      <div className="wb-lib-card-copy">
                        <strong>{definition.name}</strong>
                        <span>{definition.desc}</span>
                      </div>
                      {currentSize === undefined ? null : (
                        <span className="wb-lib-placed">已放置</span>
                      )}
                    </div>
                    <div className="wb-lib-size-list">
                      {definition.sizes.map((size) => (
                        <SizeTile
                          key={size}
                          definition={definition}
                          size={size}
                          placedAny={currentSize !== undefined}
                          current={currentSize === size}
                          onPlace={onPlace}
                          onBeginDrag={onBeginDrag}
                        />
                      ))}
                    </div>
                  </div>
                )
              })}
            </section>
          ))
        )}
      </div>

      <footer className="wb-library-foot">
        拖动尺寸缩略图到九宫格；已放置的卡片点击其他尺寸可直接调整。
      </footer>
    </aside>
  )
}
