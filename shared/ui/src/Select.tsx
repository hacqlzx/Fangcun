/** 共享下拉选择控件：portal 浮层、搜索与键盘导航都集中在这里。 */

import type { KeyboardEvent as ReactKeyboardEvent } from 'react'
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

export interface SelectOption {
  readonly value: string
  readonly label: string
  readonly description?: string
}

export interface SelectProps {
  readonly options: readonly SelectOption[]
  readonly value: string
  readonly onChange: (value: string) => void
  /** 用于读屏与测试定位。 */
  readonly ariaLabel: string
  readonly placeholder?: string
  readonly disabled?: boolean
  /** 不传时选项超过 7 个自动开启。 */
  readonly searchable?: boolean
  readonly searchLabel?: string
  readonly searchPlaceholder?: string
  readonly emptyText?: string
  readonly className?: string
  readonly minPanelWidth?: number
  readonly maxPanelWidth?: number
  readonly maxPanelHeight?: number
}

interface PopoverPosition {
  readonly left: number
  readonly width: number
  readonly top: number | null
  readonly bottom: number | null
  readonly maxHeight: number
}

const PANEL_GAP = 6
const VIEWPORT_MARGIN = 10
const DEFAULT_MIN_WIDTH = 220
const DEFAULT_MAX_WIDTH = 560
const DEFAULT_MAX_HEIGHT = 420

/**
 * 全站统一的下拉选择：按钮 + portal 浮层，避免原生 select 由系统绘制、
 * 无法跟随主题与宽度的问题。选项多时自动带搜索，支持上下键 / Enter / Esc / Tab。
 */
export function Select({
  options,
  value,
  onChange,
  ariaLabel,
  placeholder = '请选择',
  disabled = false,
  searchable,
  searchLabel = '搜索选项',
  searchPlaceholder = '搜索选项…',
  emptyText = '没有匹配的选项',
  className,
  minPanelWidth = DEFAULT_MIN_WIDTH,
  maxPanelWidth = DEFAULT_MAX_WIDTH,
  maxPanelHeight = DEFAULT_MAX_HEIGHT,
}: SelectProps) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const rootRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const popoverRef = useRef<HTMLDivElement>(null)
  const searchRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const listId = useId()
  const optionId = (index: number): string => `${listId}-option-${index}`
  const canSearch = searchable ?? options.length > 7

  const displayOptions = useMemo(() => {
    if (value === '' || options.some((option) => option.value === value)) return [...options]
    return [{ value, label: value }, ...options]
  }, [options, value])

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase()
    if (needle === '') return displayOptions
    return displayOptions.filter(
      (option) =>
        option.label.toLowerCase().includes(needle) ||
        option.value.toLowerCase().includes(needle) ||
        (option.description?.toLowerCase().includes(needle) ?? false),
    )
  }, [displayOptions, query])

  const selected = displayOptions.find((option) => option.value === value)
  const selectedLabel = selected?.label ?? (value === '' ? '' : value)

  function measure(): PopoverPosition | null {
    const trigger = triggerRef.current
    if (trigger === null) return null
    const rect = trigger.getBoundingClientRect()
    const availableWidth = window.innerWidth - VIEWPORT_MARGIN * 2
    const width = Math.min(
      Math.max(rect.width, minPanelWidth),
      maxPanelWidth,
      Math.max(120, availableWidth),
    )
    const left = Math.min(
      Math.max(VIEWPORT_MARGIN, rect.left),
      Math.max(VIEWPORT_MARGIN, window.innerWidth - width - VIEWPORT_MARGIN),
    )
    const below = window.innerHeight - rect.bottom - PANEL_GAP - VIEWPORT_MARGIN
    const above = rect.top - PANEL_GAP - VIEWPORT_MARGIN
    if (below < 240 && above > below) {
      return {
        left,
        width,
        top: null,
        bottom: window.innerHeight - rect.top + PANEL_GAP,
        maxHeight: Math.min(maxPanelHeight, Math.max(180, above)),
      }
    }
    return {
      left,
      width,
      top: rect.bottom + PANEL_GAP,
      bottom: null,
      maxHeight: Math.min(maxPanelHeight, Math.max(180, below)),
    }
  }

  const openPicker = (): void => {
    if (disabled) return
    const index = displayOptions.findIndex((option) => option.value === value)
    setQuery('')
    setActive(Math.max(index, 0))
    setOpen(true)
  }

  const closePicker = (focusTrigger = false): void => {
    setOpen(false)
    setQuery('')
    if (focusTrigger) triggerRef.current?.focus()
  }

  /**
   * 滚动时直接改浮层的 fixed 坐标，不走 React state：
   * 否则每帧要等一次 render，视觉上会慢半拍、像没有吸住触发器。
   */
  useLayoutEffect(() => {
    if (!open) return
    const apply = (): void => {
      const trigger = triggerRef.current
      const popover = popoverRef.current
      if (trigger === null || popover === null) return
      const rect = trigger.getBoundingClientRect()
      if (rect.bottom < -8 || rect.top > window.innerHeight + 8) {
        setOpen(false)
        setQuery('')
        return
      }
      const next = measure()
      if (next === null) return
      popover.style.left = `${next.left}px`
      popover.style.width = `${next.width}px`
      popover.style.maxHeight = `${next.maxHeight}px`
      if (next.top === null && next.bottom !== null) {
        popover.style.top = ''
        popover.style.bottom = `${next.bottom}px`
      } else if (next.top !== null) {
        popover.style.bottom = ''
        popover.style.top = `${next.top}px`
      }
      popover.style.visibility = 'visible'
    }
    const onScroll = (event: Event): void => {
      const target = event.target
      if (target instanceof Node && popoverRef.current?.contains(target) === true) return
      apply()
    }
    apply()
    window.addEventListener('scroll', onScroll, { capture: true, passive: true })
    window.addEventListener('resize', apply)
    return () => {
      window.removeEventListener('scroll', onScroll, true)
      window.removeEventListener('resize', apply)
    }
  }, [open, minPanelWidth, maxPanelWidth, maxPanelHeight])

  useEffect(() => {
    if (!open) return
    const frame = requestAnimationFrame(() => {
      if (canSearch) searchRef.current?.focus()
      else listRef.current?.focus()
    })
    return () => cancelAnimationFrame(frame)
  }, [canSearch, open])

  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: PointerEvent): void => {
      const target = event.target as Node
      if (rootRef.current?.contains(target) === true) return
      if (popoverRef.current?.contains(target) === true) return
      closePicker()
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [open])

  useEffect(() => {
    if (!open) return
    const list = listRef.current
    const item = list?.querySelector<HTMLElement>(`[data-index="${active}"]`)
    item?.scrollIntoView({ block: 'nearest' })
  }, [active, open, filtered])

  useEffect(() => {
    if (filtered.length === 0) return
    if (active > filtered.length - 1) setActive(filtered.length - 1)
  }, [active, filtered])

  const moveActive = (delta: number): void => {
    if (filtered.length === 0) return
    setActive((current) => {
      const next = current + delta
      if (next < 0) return filtered.length - 1
      if (next >= filtered.length) return 0
      return next
    })
  }

  const choose = (next: string): void => {
    onChange(next)
    closePicker(true)
  }

  const onPanelKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>): void => {
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      closePicker(true)
      return
    }
    if (event.key === 'Tab') {
      event.preventDefault()
      closePicker(true)
      return
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      moveActive(1)
      return
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault()
      moveActive(-1)
      return
    }
    if (event.key === 'Home') {
      event.preventDefault()
      setActive(0)
      return
    }
    if (event.key === 'End') {
      event.preventDefault()
      setActive(Math.max(0, filtered.length - 1))
      return
    }
    if (event.key === 'Enter') {
      const option = filtered[active]
      if (option !== undefined) {
        event.preventDefault()
        choose(option.value)
      }
      return
    }
    if (!canSearch && event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      const needle = event.key.toLowerCase()
      const index = filtered.findIndex((option) => option.label.toLowerCase().startsWith(needle))
      if (index >= 0) setActive(index)
    }
  }

  const popover = open ? (
    <div
      ref={popoverRef}
      className="fc-select-popover"
      role="dialog"
      aria-label={ariaLabel}
      onKeyDown={onPanelKeyDown}
    >
      {canSearch ? (
        <div className="fc-select-search">
          <SelectIcon name="search" />
          <input
            ref={searchRef}
            value={query}
            aria-label={searchLabel}
            placeholder={searchPlaceholder}
            spellCheck={false}
            autoComplete="off"
            onChange={(event) => {
              setQuery(event.target.value)
              setActive(0)
            }}
          />
          <span className="fc-select-count">
            {query.trim() === ''
              ? displayOptions.length
              : `${filtered.length}/${displayOptions.length}`}
          </span>
        </div>
      ) : null}

      <div
        className="fc-select-list"
        role="listbox"
        aria-label={`${ariaLabel}选项`}
        id={listId}
        ref={listRef}
        tabIndex={-1}
      >
        {filtered.length === 0 ? (
          <p className="fc-select-empty">{emptyText}</p>
        ) : (
          filtered.map((option, index) => {
            const isSelected = option.value === value
            const isActive = index === active
            return (
              <button
                key={option.value}
                type="button"
                id={optionId(index)}
                data-index={index}
                role="option"
                aria-selected={isSelected}
                tabIndex={-1}
                title={option.label}
                className={`fc-select-option${isSelected ? ' selected' : ''}${isActive ? ' active' : ''}`}
                onMouseEnter={() => setActive(index)}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => choose(option.value)}
              >
                <span className="fc-select-option-copy">
                  <span className="fc-select-option-label">{option.label}</span>
                  {option.description === undefined ? null : (
                    <span className="fc-select-option-description">{option.description}</span>
                  )}
                </span>
                {isSelected ? <SelectIcon name="check" /> : null}
              </button>
            )
          })
        )}
      </div>

      {canSearch ? (
        <div className="fc-select-foot">
          <span>↑↓ 选择 · Enter 确认</span>
          <span>共 {displayOptions.length} 个选项</span>
        </div>
      ) : null}
    </div>
  ) : null

  return (
    <div className={className === undefined ? 'fc-select' : `fc-select ${className}`} ref={rootRef}>
      <button
        ref={triggerRef}
        type="button"
        className="fc-select-trigger"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        disabled={disabled}
        onClick={() => (open ? closePicker(true) : openPicker())}
        onKeyDown={(event) => {
          if (!open && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
            event.preventDefault()
            openPicker()
          }
        }}
      >
        <span className={value === '' ? 'fc-select-placeholder' : 'fc-select-value'}>
          {selectedLabel === '' ? placeholder : selectedLabel}
        </span>
        <SelectIcon
          name="chevron"
          className={open ? 'fc-select-chevron open' : 'fc-select-chevron'}
        />
      </button>
      {popover === null ? null : createPortal(popover, document.body)}
    </div>
  )
}

function SelectIcon({
  name,
  className,
}: {
  readonly name: 'chevron' | 'check' | 'search'
  readonly className?: string
}) {
  const path =
    name === 'check' ? 'm5 12.5 4.2 4.2L19 7' : name === 'chevron' ? 'm6 9.5 6 6 6-6' : undefined
  return (
    <svg
      className={className === undefined ? 'fc-select-icon' : `fc-select-icon ${className}`}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {name === 'search' ? (
        <>
          <circle cx="10.6" cy="10.6" r="6.4" />
          <path d="m15.4 15.4 4.4 4.4" />
        </>
      ) : (
        <path d={path} />
      )}
    </svg>
  )
}
