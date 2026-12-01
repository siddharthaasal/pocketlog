import { Link } from 'wouter'
import { ChevronRightIcon } from '../../components/icons'
import { Card, Money, SectionTitle } from '../../components/ui'
import { monthProgress, type BudgetRow } from '../../domain/budgets'
import type { PeriodSummary } from '../../domain/summary'
import type { Category } from '../../domain/types'
import { cx } from '../../lib/cx'
import { formatMonth } from '../../lib/dates'
import { BudgetBar } from '../budgets/BudgetBar'
import { BUDGET_COLORS, leftText } from '../budgets/budgetStyle'
import { AlertRows } from './AlertRows'
import type { Alert } from './homeAlerts'

/** How many budgets the card lists; any that are over are added on top. */
const TOP = 5

/**
 * This month so far: what you spent, split into what sits outside your budgets (rent and the
 * like) and what counts against them, then each budget you have spent from.
 */
export function MonthSoFar({
  month,
  today,
  summary,
  budgets,
  categories,
  alerts,
}: {
  month: string
  today: string
  summary: PeriodSummary
  budgets: readonly BudgetRow[]
  categories: ReadonlyMap<string, Category>
  alerts: readonly Alert[]
}) {
  const budgeted = budgets.reduce((sum, b) => sum + b.budget, 0)
  const used = budgets.reduce((sum, b) => sum + b.spent, 0)
  const left = budgeted - used
  const status = used > budgeted ? 'over' : used >= budgeted * 0.8 ? 'near' : 'ok'
  const pace = monthProgress(month, today)
  const daysInMonth = new Date(
    Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)), 0),
  ).getUTCDate()
  const daysLeft = daysInMonth - Number(today.slice(8, 10)) + 1

  const inBudgets = new Set(budgets.map((b) => b.category.id))
  const outside = summary.expenseByCategory.filter(
    (s) => !inBudgets.has(s.categoryId) && s.amount > 0,
  )
  const outsideTotal = outside.reduce((sum, s) => sum + s.amount, 0)
  const outsideNames = outside.map((s) => categories.get(s.categoryId)?.name ?? 'Uncategorised')

  const spentFrom = [...budgets].filter((b) => b.spent > 0).sort((a, b) => b.spent - a.spent)
  const shown = [
    ...spentFrom.slice(0, TOP),
    ...spentFrom.slice(TOP).filter((b) => b.status === 'over'),
  ]
  const monthName = formatMonth(month).split(' ')[0] ?? ''

  return (
    <section>
      <SectionTitle
        action={
          <Link href="/plan/budgets" className="text-[14px] text-accent">
            Budgets
          </Link>
        }
      >
        {monthName} so far
      </SectionTitle>
      <Card className="overflow-hidden">
        <div className="px-5 py-4">
          <div className="flex flex-wrap items-end gap-x-8 gap-y-3">
            <div>
              <div className="text-[13.5px] text-muted">Spent</div>
              <div className="text-[34px] leading-tight font-bold tracking-[-0.02em] tabular-nums">
                <Money paise={summary.expense} />
              </div>
            </div>
            {outsideTotal > 0 && (
              <Figure
                label={`Fixed · ${outsideNames.length <= 2 ? outsideNames.join(', ') : `${outsideNames.length} categories`}`}
                title={outsideNames.join(', ')}
              >
                <Money paise={outsideTotal} />
              </Figure>
            )}
            {budgeted > 0 && (
              <Figure label="From budgets">
                <Money paise={used} />
                <span className="font-normal text-muted">
                  {' '}
                  of <Money paise={budgeted} />
                </span>
              </Figure>
            )}
          </div>

          {budgeted > 0 ? (
            <div className="mt-4 space-y-2">
              <BudgetBar used={used / budgeted} status={status} pace={pace} />
              <div className="flex items-baseline justify-between gap-3 text-[13.5px] text-muted">
                <span className="min-w-0">
                  {left > 0 && daysLeft > 1 && (
                    <>
                      About <Money paise={Math.floor(left / daysLeft / 100) * 100} /> a day for the{' '}
                      {daysLeft} days left.
                    </>
                  )}
                </span>
                <span className={cx('shrink-0', status === 'over' && 'text-negative')}>
                  {leftText(left)}
                </span>
              </div>
            </div>
          ) : (
            <Link
              href="/plan/budgets"
              className="mt-4 flex items-center gap-2 text-[14px] text-accent"
            >
              Set monthly budgets for your categories
              <ChevronRightIcon width={15} height={15} color="currentColor" />
            </Link>
          )}
        </div>

        {summary.expense === 0 && summary.income === 0 ? (
          <div className="flex items-center justify-between gap-3 border-t border-border px-5 py-3 text-[14px]">
            <span className="text-muted">Nothing logged in {monthName} yet.</span>
            <Link href="/add" className="font-medium text-accent">
              Add a transaction
            </Link>
          </div>
        ) : (
          shown.length > 0 && (
            <div className="space-y-2.5 border-t border-border px-5 py-3.5">
              {shown.map((b) => (
                <div
                  key={b.category.id}
                  className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-4 text-[14.5px] sm:grid-cols-[8.5rem_minmax(0,1fr)_auto_6.5rem]"
                >
                  <span className="truncate">{b.category.name}</span>
                  <BudgetBar used={b.used} status={b.status} className="hidden sm:block" />
                  <Money paise={b.spent} className="text-right font-medium tabular-nums" />
                  <span
                    className={cx(
                      'text-right text-[13.5px] tabular-nums',
                      b.status === 'ok' && 'text-muted',
                    )}
                    style={b.status === 'ok' ? undefined : { color: BUDGET_COLORS[b.status] }}
                  >
                    {leftText(b.left)}
                  </span>
                </div>
              ))}
            </div>
          )
        )}

        {alerts.length > 0 && (
          <div className="border-t border-border">
            <AlertRows alerts={alerts} />
          </div>
        )}
      </Card>
    </section>
  )
}

function Figure({
  label,
  title,
  children,
}: {
  label: string
  title?: string
  children: React.ReactNode
}) {
  return (
    <div className="min-w-0 pb-1" title={title}>
      <div className="truncate text-[12.5px] text-muted">{label}</div>
      <div className="text-[18px] font-semibold tabular-nums">{children}</div>
    </div>
  )
}
