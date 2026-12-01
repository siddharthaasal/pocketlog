import type { ReactNode } from 'react'
import { cx } from '../../lib/cx'

export interface StatItem {
  label: string
  value: ReactNode
  /** One short muted line under the value. Longer explanations go in `title`. */
  hint?: ReactNode
  /** Shown on hover. */
  title?: string
}

/**
 * The figures at the top of a page: one main figure, then up to three more in a row,
 * split by hairlines rather than boxed. A phone stacks the main figure above the row;
 * a Mac puts all four side by side.
 */
export function StatStrip({ lead, items }: { lead: StatItem; items: readonly StatItem[] }) {
  return (
    <div className="grid grid-cols-3 md:grid-cols-[1.4fr_repeat(3,minmax(0,1fr))]">
      <div className="col-span-3 min-w-0 pb-3 md:col-span-1 md:pb-0" title={lead.title}>
        <div className="truncate text-[13px] text-muted">{lead.label}</div>
        <div className="truncate text-[28px] leading-tight font-semibold tracking-tight tabular-nums">
          {lead.value}
        </div>
        {lead.hint && <div className="truncate text-[12.5px] text-muted">{lead.hint}</div>}
      </div>
      {items.map((item, i) => (
        <div
          key={item.label}
          title={item.title}
          className={cx(
            'min-w-0 border-t border-border pt-2.5 md:border-t-0 md:border-l md:pt-0 md:pl-4',
            i > 0 ? 'border-l pl-3' : 'pr-1',
          )}
        >
          <div className="truncate text-[12.5px] text-muted">{item.label}</div>
          <div className="truncate text-[15.5px] font-semibold tabular-nums md:mt-1.5 md:text-[17px]">
            {item.value}
          </div>
          {item.hint && <div className="truncate text-[12px] text-muted">{item.hint}</div>}
        </div>
      ))}
    </div>
  )
}

export const percent = (value: number | null, digits = 1) =>
  value === null ? '-' : `${value >= 0 ? '+' : '−'}${Math.abs(value).toFixed(digits)}%`

export const bpsText = (bps: number | null) =>
  bps === null ? '-' : `${(bps / 100).toFixed(bps % 100 === 0 ? 0 : 1)}%`
