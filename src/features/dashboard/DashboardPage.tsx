import { useMemo } from 'react'
import { Link } from 'wouter'
import { ChevronRightIcon } from '../../components/icons'
import { Card, Loading, Money, SectionTitle } from '../../components/ui'
import { useCategories, useLookups, useTransactionsInMonth } from '../../data/hooks'
import { budgetRows } from '../../domain/budgets'
import { summarize, type PeriodSummary } from '../../domain/summary'
import { cx } from '../../lib/cx'
import { currentMonth, formatMonth, shiftMonth, todayISO } from '../../lib/dates'
import { AlertRows } from './AlertRows'
import { useHomeAlerts } from './homeAlerts'
import { MonthSoFar } from './MonthSoFar'
import { WhereYouStand } from './WhereYouStand'

/** Days at the start of a month when Home also sums up the month before. */
const REVIEW_DAYS = 7

/**
 * Home is always about now: where you stand, this month so far, and the chores that need you.
 * Each alert sits under the figure it is about. Past months are on Budgets and Transactions.
 */
export function DashboardPage() {
  const today = todayISO()
  const month = currentMonth()
  const previous = shiftMonth(month, -1)
  const transactions = useTransactionsInMonth(month)
  const lastMonthTransactions = useTransactionsInMonth(previous)
  const categories = useCategories()
  const lookups = useLookups()
  const alerts = useHomeAlerts()
  const summary = useMemo(() => summarize(transactions ?? []), [transactions])
  const budgets = useMemo(
    () => (categories ? budgetRows(categories, summary.expenseByCategory) : []),
    [categories, summary],
  )
  const lastMonth = useMemo(
    () =>
      Number(today.slice(8, 10)) <= REVIEW_DAYS && lastMonthTransactions?.length
        ? summarize(lastMonthTransactions)
        : null,
    [today, lastMonthTransactions],
  )

  return (
    <>
      <header className="mb-5 flex min-h-11 items-center">
        <h1 className="text-[30px] leading-tight font-bold tracking-[-0.03em]">
          {formatMonth(month)}
        </h1>
      </header>

      {!transactions || !lastMonthTransactions || !categories || !lookups || !alerts ? (
        <Loading />
      ) : (
        <div className="space-y-7">
          <WhereYouStand alerts={alerts} />

          <div className="grid grid-cols-1 gap-7 md:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] md:gap-x-11">
            <MonthSoFar
              month={month}
              today={today}
              summary={summary}
              budgets={budgets}
              categories={lookups.categories}
              alerts={alerts.month}
            />

            <div className="space-y-7">
              {lastMonth && <LastMonth month={previous} summary={lastMonth} />}
              <section>
                <SectionTitle>Housekeeping</SectionTitle>
                {alerts.housekeeping.length > 0 ? (
                  <Card className="overflow-hidden">
                    <AlertRows alerts={alerts.housekeeping} />
                  </Card>
                ) : (
                  <p className="px-1 text-[14px] text-muted">All caught up.</p>
                )}
              </section>
            </div>
          </div>
        </div>
      )}
    </>
  )
}

/** In the first days of a month, a look back at the month that just ended. */
function LastMonth({ month, summary }: { month: string; summary: PeriodSummary }) {
  return (
    <section>
      <SectionTitle>{formatMonth(month).split(' ')[0]}</SectionTitle>
      <Link href={`/plan/budgets?month=${month}`} className="block">
        <Card className="flex items-center gap-4 px-5 py-3.5 hover:bg-surface-2/40">
          <div className="grid flex-1 grid-cols-2 gap-4">
            <div>
              <div className="text-[13px] text-muted">Spent</div>
              <Money paise={summary.expense} className="text-[18px] font-semibold" />
            </div>
            <div>
              <div className="text-[13px] text-muted">Saved</div>
              <Money
                paise={summary.net}
                className={cx('text-[18px] font-semibold', summary.net < 0 && 'text-negative')}
              />
            </div>
          </div>
          <ChevronRightIcon
            width={15}
            height={15}
            color="currentColor"
            className="shrink-0 text-muted"
          />
        </Card>
      </Link>
    </section>
  )
}
