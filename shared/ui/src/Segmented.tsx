/** 共享分段控件：少量互斥选项的高频切换，不用于长列表。 */

import type { ReactNode } from 'react'

export interface SegmentedOption<T extends string> {
  readonly value: T
  readonly label: ReactNode
}

export interface SegmentedProps<T extends string> {
  readonly options: readonly SegmentedOption<T>[]
  readonly value: T
  readonly onChange: (value: T) => void
  readonly ariaLabel: string
  readonly className?: string
  readonly disabled?: boolean
}

/** 分段控件：2–5 个互斥选项，高度 26–30，不用于长列表。 */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  className,
  disabled = false,
}: SegmentedProps<T>) {
  const classes = ['fc-seg', className].filter(Boolean).join(' ')

  return (
    <fieldset className={classes}>
      <legend className="fc-sr-only">{ariaLabel}</legend>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={value === option.value}
          disabled={disabled}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </fieldset>
  )
}
