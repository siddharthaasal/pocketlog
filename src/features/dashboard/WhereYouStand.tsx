import type { ReactNode } from 'react'
import { Link } from 'wouter'
import { Card, Money, SectionTitle } from '../../components/ui'
import { useMemo } from 'react'
import {
  useAccounts,
  useAllTransactions,
  useBalances,
  useHoldings,
  useLoanBalances,
  useLoans,
  useValuations,
} from '../../data/hooks'
import { totalBalance } from '../../domain/balances'
import { valuationAt } from '../../domain/investments'
import { computeLines, summarizeLines } from '../../domain/networth'
import { currentMonth, formatMonth } from '../../lib/dates'
import { AlertRows } from './AlertRows'
import type { Alert, HomeAlerts } from './homeAlerts'

/** Whole rupees: these are glances, not ledgers. */
const rupees = (paise: number) => Math.round(paise / 100) * 100

/** Where your money stands today: two figures, each with what needs doing about it. */
export function WhereYouStand({ alerts }: { alerts: HomeAlerts }) {
  const accounts = useAccounts()
  const balances = useBalances()
  const today = useNetWorthToday()
  if (!accounts || !balances || !today) return null

  // Money moved into an investment account is counted in Investments at its value there,
  // so the account's running balance isn't money you hold in accounts.
  const inAccounts = totalBalance(
    new Map(
      accounts.filter((a) => a.type !== 'investment').map((a) => [a.id, balances.get(a.id) ?? 0]),
    ),
  )

  return (
    <section>
      <SectionTitle>Where you stand</SectionTitle>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 md:gap-4">
        <StandCard
          href="/accounts"
          label="In accounts"
          hint="Today"
          alerts={alerts.accounts}
          value={<Money paise={rupees(inAccounts)} />}
        />
        <StandCard
          href="/wealth/net-worth"
          label="Net worth"
          hint={
            today.valuesFrom
              ? `Today · investments as of ${formatMonth(today.valuesFrom).slice(0, 3)}`
              : 'Today'
          }
          alerts={alerts.wealth}
          value={<Money paise={rupees(today.netWorth)} />}
        />
      </div>
    </section>
  )
}

/**
 * Net worth worked out now, the way the Net worth page does for a month that isn't closed:
 * account balances today, the latest value of each investment and the latest loan balances.
 * `valuesFrom` is the oldest month an investment value comes from, when one is older.
 */
function useNetWorthToday() {
  const accounts = useAccounts()
  const transactions = useAllTransactions()
  const holdings = useHoldings()
  const valuations = useValuations()
  const loans = useLoans()
  const loanBalances = useLoanBalances()
  return useMemo(() => {
    if (!accounts || !transactions || !holdings || !valuations || !loans || !loanBalances) {
      return undefined
    }
    const month = currentMonth()
    const { lines } = computeLines(month, {
      accounts,
      transactions,
      holdings,
      valuations,
      loans,
      loanBalances,
    })
    const months = holdings
      .filter((h) => !h.deletedAt && !h.archived)
      .flatMap((h) => valuationAt(h.id, valuations, month)?.month ?? [])
    const oldest = months.reduce<string | null>((a, m) => (a === null || m < a ? m : a), null)
    return {
      netWorth: summarizeLines(lines).netWorth,
      valuesFrom: oldest !== null && oldest < month ? oldest : null,
    }
  }, [accounts, transactions, holdings, valuations, loans, loanBalances])
}

function StandCard({
  href,
  label,
  value,
  hint,
  alerts,
  note,
}: {
  href: string
  label: string
  value: ReactNode
  hint: string
  alerts: readonly Alert[]
  /** A line at the foot of the card when there is nothing to do. */
  note?: string | undefined
}) {
  return (
    <Card className="flex flex-col overflow-hidden">
      <Link href={href} className="block flex-1 px-5 py-4 hover:bg-surface-2/40">
        <div className="text-[13.5px] text-muted">{label}</div>
        <div className="mt-0.5 truncate text-[30px] leading-tight font-bold tracking-[-0.02em] tabular-nums">
          {value}
        </div>
        <div className="mt-0.5 text-[13.5px] text-muted">{hint}</div>
      </Link>
      {alerts.length > 0 ? (
        <div className="border-t border-border">
          <AlertRows alerts={alerts} />
        </div>
      ) : (
        note && (
          <div className="border-t border-border px-5 py-3 text-[14px] text-muted">{note}</div>
        )
      )}
    </Card>
  )
}
