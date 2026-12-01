import { ChevronLeftIcon, ChevronRightIcon } from '../../components/icons'
import { currentMonth, formatMonth, shiftMonth } from '../../lib/dates'
import { cx } from '../../lib/cx'

export function MonthSwitcher({
  month,
  onChange,
  as: Heading = 'h1',
}: {
  month: string
  onChange: (month: string) => void
  as?: 'h1' | 'h2'
}) {
  const isCurrent = month >= currentMonth()
  return (
    <div className="flex items-center justify-between">
      <Heading
        className={
          Heading === 'h1'
            ? 'text-[30px] leading-tight font-bold tracking-[-0.03em]'
            : 'text-[17px] font-semibold tracking-tight'
        }
      >
        {formatMonth(month)}
      </Heading>
      <div className="flex">
        <MonthButton label="Previous month" onClick={() => onChange(shiftMonth(month, -1))}>
          <ChevronLeftIcon />
        </MonthButton>
        <MonthButton
          label="Next month"
          disabled={isCurrent}
          onClick={() => onChange(shiftMonth(month, 1))}
        >
          <ChevronRightIcon />
        </MonthButton>
      </div>
    </div>
  )
}

/** A one-line month control for the top of an area page: ‹ November 2026 ›. */
export function MonthStepper({
  month,
  onChange,
  className,
}: {
  month: string
  onChange: (month: string) => void
  className?: string
}) {
  return (
    <div className={cx('-ml-2.5 flex items-center', className)}>
      <MonthButton label="Previous month" onClick={() => onChange(shiftMonth(month, -1))}>
        <ChevronLeftIcon width={18} height={18} />
      </MonthButton>
      <span className="min-w-36 text-center text-[15px] font-semibold tracking-tight tabular-nums">
        {formatMonth(month)}
      </span>
      <MonthButton
        label="Next month"
        disabled={month >= currentMonth()}
        onClick={() => onChange(shiftMonth(month, 1))}
      >
        <ChevronRightIcon width={18} height={18} />
      </MonthButton>
    </div>
  )
}

function MonthButton({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string
  disabled?: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="flex h-10 w-10 items-center justify-center rounded-md text-muted hover:bg-surface-2 hover:text-text disabled:text-muted disabled:opacity-40"
    >
      {children}
    </button>
  )
}
