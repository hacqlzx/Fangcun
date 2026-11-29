/**
 * 左右分栏拖拽条：指针拖动调整左侧面板宽度，方向键微调，双击 / Enter 复位。
 * 只负责交互与无障碍语义，宽度状态与边界由调用方持有。
 */

import {
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react'

export interface SplitterProps {
  /** 左侧面板当前宽度（px）。 */
  readonly value: number
  readonly min: number
  readonly max: number
  /** 键盘方向键的调整步长，默认 16px。 */
  readonly step?: number
  readonly label: string
  readonly onChange: (value: number) => void
  /** 指针按下开始拖动时触发，调用方可用它暂停昂贵布局重排。 */
  readonly onDragStart?: () => void
  /** 拖动结束或键盘调整后触发，参数是最新宽度，适合在这里持久化。 */
  readonly onCommit?: (value: number) => void
  /** 双击或按 Enter 时复位；持久化由调用方在 onReset 内完成。 */
  readonly onReset?: () => void
  readonly className?: string
}

/** 左右分栏拖拽条；`value` 是左侧面板宽度。 */
export function Splitter({
  value,
  min,
  max,
  step = 16,
  label,
  onChange,
  onDragStart,
  onCommit,
  onReset,
  className,
}: SplitterProps) {
  const drag = useRef<{ pointerId: number; startX: number; startValue: number } | null>(null)
  const latestValue = useRef(value)
  const [dragging, setDragging] = useState(false)

  useEffect(() => {
    latestValue.current = value
  }, [value])

  const clamp = useCallback(
    (next: number) => Math.min(max, Math.max(min, Math.round(next))),
    [max, min],
  )

  const finish = useCallback(
    (event: ReactPointerEvent<HTMLHRElement>) => {
      const state = drag.current
      if (state === null || state.pointerId !== event.pointerId) return
      drag.current = null
      setDragging(false)
      document.body.style.cursor = ''
      document.body.style.userSelect = ''
      onCommit?.(latestValue.current)
    },
    [onCommit],
  )

  // 拖动中组件被卸载时恢复全局光标与选择。
  useEffect(
    () => () => {
      document.body.style.cursor = ''
      document.body.style.userSelect = ''
    },
    [],
  )

  const nudge = (delta: number) => {
    const next = clamp(value + delta)
    latestValue.current = next
    onChange(next)
    onCommit?.(next)
  }

  const reset = () => {
    onReset?.()
  }

  return (
    <hr
      aria-label={label}
      aria-orientation="vertical"
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={Math.round(value)}
      tabIndex={0}
      title={label}
      className={['fc-splitter', dragging ? 'is-dragging' : '', className]
        .filter(Boolean)
        .join(' ')}
      onPointerDown={(event) => {
        if (event.button !== 0) return
        event.currentTarget.setPointerCapture(event.pointerId)
        drag.current = {
          pointerId: event.pointerId,
          startX: event.clientX,
          startValue: value,
        }
        setDragging(true)
        onDragStart?.()
        document.body.style.cursor = 'col-resize'
        document.body.style.userSelect = 'none'
      }}
      onPointerMove={(event) => {
        const state = drag.current
        if (state === null || state.pointerId !== event.pointerId) return
        const next = clamp(state.startValue + event.clientX - state.startX)
        latestValue.current = next
        onChange(next)
      }}
      onPointerUp={finish}
      onPointerCancel={finish}
      onLostPointerCapture={finish}
      onDoubleClick={reset}
      onKeyDown={(event) => {
        if (event.key === 'ArrowLeft') {
          event.preventDefault()
          nudge(-step)
        } else if (event.key === 'ArrowRight') {
          event.preventDefault()
          nudge(step)
        } else if (event.key === 'Enter') {
          event.preventDefault()
          reset()
        }
      }}
    />
  )
}
