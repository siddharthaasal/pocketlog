import type { ReactNode } from 'react'
import { Link } from 'wouter'
import { Card, Money, SectionTitle } from '../../components/ui'
import { useBalances, useSnapshots } from '../../data/hooks'
import { totalBalance } from '../../domain/balances'
import { snapshotRows } from '../../domain/networth'
import { formatMonth } from '../../lib/dates'
import { monthsText, useEmergencyFund } from '../plan/emergencyFund'
import { AlertRows } from './AlertRows'
import type { Alert, HomeAlerts } from './homeAlerts'

/** Whole rupees: these are glances, not ledgers. */
const rupees = (paise: number) => Math.round(paise / 100) * 100

/** Where your money stands today: three figures, each with what needs doing about it. */
export function WhereYouStand({ alerts }: { alerts: HomeAlerts }) {
  const balances = useBalances()
  const snapshots = useSnapshots()
  const fund = useEmergencyFund()
  if (!balances || !snapshots || fund === undefined) return null

  const rows = snapshotRows(snapshots)
  const latest = rows[rows.length - 1]
  const gap = fund ? fund.cover.months - fund.target : 0

  return (
    <section>
      <SectionTitle>Where you stand</SectionTitle>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3 md:gap-4">
        <StandCard
          href="/accounts"
          label="In accounts"
          hint="Today"
          alerts={alerts.accounts}
          value={<Money paise={rupees(totalBalance(balances))} />}
        />
        <StandCard
          href="/wealth/net-worth"
          label="Net worth"
          hint={
            latest ? `End of ${formatMonth(latest.month).slice(0, 3)}` : 'Close a month to start'
          }
          alerts={alerts.wealth}
          value={latest ? <Money paise={rupees(latest.summary.netWorth)} /> : '-'}
        />
        <StandCard
          href="/plan/emergency-fund"
          label="Emergency fund"
          hint={fund ? `Target ${fund.target} months` : 'Needs a month of spending'}
          alerts={[]}
          value={fund ? monthsText(fund.cover.months) : '-'}
          note={
            fund
              ? gap >= 0
                ? `${monthsText(gap)} above target`
                : `${monthsText(-gap)} short of target`
              : undefined
          }
        />
      </div>
    </section>
  )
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
