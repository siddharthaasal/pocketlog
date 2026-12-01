import { useEffect, useRef, type ReactNode } from 'react'
import { Link, useLocation, useSearchParams } from 'wouter'
import { cx } from '../../lib/cx'
import { activePage, type Area, type AreaPage } from './areas'
import { MonthStepper } from './MonthSwitcher'

/** A page's link, keeping the month you were looking at when the page follows the month too. */
export const pageHref = (page: AreaPage, month: string | null) =>
  page.monthly && month ? `${page.href}?month=${month}` : page.href

/**
 * The frame of every page in an area with more than one page (Transactions, Plan, Wealth).
 * The area's name, then its pages as a tab bar, which scrolls sideways when a phone is too
 * narrow for it. The sidebar only lists areas, so this tab bar is the way between pages.
 * Pages that follow a month pass `month`, which puts the month control in the same spot on each.
 */
export function AreaShell({
  area,
  action,
  month,
  onMonth,
  children,
}: {
  area: Area
  action?: ReactNode
  month?: string
  onMonth?: (month: string) => void
  children: ReactNode
}) {
  const [location] = useLocation()
  const page = activePage(area, location)
  return (
    <>
      <header className="mb-3 flex min-h-11 items-center gap-2">
        <h1 className="min-w-0 flex-1 truncate text-[30px] leading-tight font-bold tracking-[-0.03em]">
          {area.label}
        </h1>
        {action}
      </header>
      <SubTabs area={area} active={page} />
      {month && onMonth && <MonthStepper month={month} onChange={onMonth} className="mt-2" />}
      <div className="mt-5 space-y-6">{children}</div>
    </>
  )
}

function SubTabs({ area, active }: { area: Area; active: AreaPage | undefined }) {
  const [params] = useSearchParams()
  const month = params.get('month')
  const ref = useRef<HTMLElement>(null)

  // Bring the current tab into view when the row is wider than the screen.
  useEffect(() => {
    const nav = ref.current
    const current = nav?.querySelector<HTMLElement>('[aria-current="page"]')
    if (nav && current) nav.scrollLeft = current.offsetLeft - 16
  }, [active])

  return (
    <nav
      ref={ref}
      aria-label={`${area.label} pages`}
      className="no-scrollbar relative -mx-4 flex gap-5 overflow-x-auto border-b border-border px-4 md:mx-0 md:px-0"
    >
      {area.pages.map((p) => {
        const on = p === active
        return (
          <Link
            key={p.href}
            href={pageHref(p, month)}
            aria-current={on ? 'page' : undefined}
            className={cx(
              '-mb-px shrink-0 border-b-2 py-2.5 text-[14.5px] whitespace-nowrap',
              on ? 'border-text font-medium text-text' : 'border-transparent text-muted',
            )}
          >
            {p.label}
          </Link>
        )
      })}
    </nav>
  )
}
