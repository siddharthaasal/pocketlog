import { Fragment, useMemo, useState } from 'react'
import { Link } from 'wouter'
import { CalendarGlyph, NumberGlyph, Table, TextGlyph, Td, Th, Tr } from '../../components/table'
import { ChevronRightIcon } from '../../components/icons'
import { Button, EmptyState, Loading, Money } from '../../components/ui'
import {
  useAccounts,
  useAllTransactions,
  useHoldings,
  useLoanBalances,
  useLoans,
  useSnapshots,
  useValuations,
} from '../../data/hooks'
import { reopenMonth, saveSnapshot, useInvestedBefore } from '../../data/networth'
import {
  WORTH_GROUP_LABELS,
  computeLines,
  itemsFromLines,
  savingsRate,
  snapshotRows,
  type SnapshotRow,
} from '../../domain/networth'
import { WORTH_GROUPS, type WorthGroup, type WorthItem } from '../../domain/types'
import { cx } from '../../lib/cx'
import { formatMonth, shiftMonth } from '../../lib/dates'
import { useMonthParam } from '../shared/useMonthParam'
import { AreaShell } from '../shared/AreaShell'
import { WEALTH_AREA } from '../shared/areas'
import { StatStrip, percent } from '../shared/StatStrip'

const tone = (n: number) => (n > 0 ? 'text-positive' : n < 0 ? 'text-negative' : undefined)
const total = (items: readonly WorthItem[]) => items.reduce((sum, i) => sum + i.paise, 0)

export function NetWorthPage() {
  const accounts = useAccounts()
  const transactions = useAllTransactions()
  const holdings = useHoldings()
  const valuations = useValuations()
  const loans = useLoans()
  const loanBalances = useLoanBalances()
  const snapshots = useSnapshots()
  const investedBefore = useInvestedBefore()
  const [month, setMonth] = useMonthParam()

  const rows = useMemo(() => (snapshots ? snapshotRows(snapshots) : []), [snapshots])
  // An open month shows what PocketLog works out from today's records; a closed one, what was kept.
  const computed = useMemo(
    () =>
      accounts && transactions && holdings && valuations && loans && loanBalances
        ? computeLines(month, { accounts, transactions, holdings, valuations, loans, loanBalances })
        : null,
    [month, accounts, transactions, holdings, valuations, loans, loanBalances],
  )

  if (
    !computed ||
    !accounts ||
    !transactions ||
    !holdings ||
    !loans ||
    !snapshots ||
    investedBefore === undefined
  ) {
    return (
      <AreaShell area={WEALTH_AREA}>
        <Loading />
      </AreaShell>
    )
  }

  const existing = snapshots.find((s) => s.month === month)
  const items = existing ? (existing.items ?? itemsFromLines(existing.lines)) : computed.items
  const worth = total(items)
  const before = rows.find((r) => r.month === shiftMonth(month, -1))?.summary.netWorth
  const change = before === undefined ? null : worth - before
  const rate = savingsRate(transactions, month, 12)
  const monthName = formatMonth(month).split(' ')[0] ?? ''

  // Rows link to the account, holding or loan they came from, while it still exists.
  const ids = {
    accounts: new Set(accounts.map((a) => a.id)),
    holdings: new Set(holdings.map((h) => h.id)),
    loans: new Set(loans.map((l) => l.id)),
  }
  const hrefOf = (item: WorthItem): string | null => {
    if (item.group === 'accounts' || item.group === 'cards') {
      return ids.accounts.has(item.id) ? `/accounts/${item.id}` : null
    }
    if (item.group === 'investments' || item.group === 'other') {
      return ids.holdings.has(item.id) ? `/wealth/investments/${item.id}` : null
    }
    return ids.loans.has(item.id) ? `/wealth/loans/${item.id}` : null
  }

  const stale = existing ? 0 : computed.staleHoldings.length + computed.staleLoans.length

  return (
    <AreaShell area={WEALTH_AREA} month={month} onMonth={setMonth}>
      <StatStrip
        lead={{
          label: 'Net worth',
          value: <Money paise={worth} />,
          hint: existing ? `${monthName} is closed` : 'Worked out from your records so far',
        }}
        items={[
          {
            label: `${monthName.slice(0, 3)} change`,
            value: change === null ? '-' : <Money paise={change} signed className={tone(change)} />,
            hint: change === null ? 'Last month not closed' : undefined,
          },
          {
            label: 'Savings rate',
            value:
              rate.rate === null
                ? '-'
                : rate.rate < -1
                  ? 'Below −100%'
                  : percent(rate.rate * 100, 0).replace('+', ''),
            hint:
              rate.months > 0
                ? `Over ${rate.months} month${rate.months === 1 ? '' : 's'}`
                : undefined,
          },
        ]}
      />

      {stale > 0 && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl border border-border bg-surface px-4 py-3 text-[14px]">
          <span className="min-w-0 flex-1 basis-64">
            {computed.staleHoldings.length > 0 &&
              `${computed.staleHoldings.length} holding${computed.staleHoldings.length === 1 ? '' : 's'} not updated for ${monthName}. `}
            {computed.staleLoans.length > 0 &&
              `${computed.staleLoans.length} loan${computed.staleLoans.length === 1 ? '' : 's'} without a balance. `}
            Their last known figures are used.
          </span>
          <span className="flex gap-3">
            {computed.staleHoldings.length > 0 && (
              <Link href={`/wealth/investments?month=${month}`} className="text-accent">
                Update investments
              </Link>
            )}
            {computed.staleLoans.length > 0 && (
              <Link href={`/wealth/loans?month=${month}`} className="text-accent">
                Update loans
              </Link>
            )}
          </span>
        </div>
      )}

      <section className="space-y-3">
        {items.length === 0 ? (
          <EmptyState title="Add an account, investment or loan to see your net worth." />
        ) : (
          <WorthTable items={items} hrefOf={hrefOf} />
        )}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <Button
            className="h-10 px-5"
            onClick={() =>
              void saveSnapshot(
                month,
                computed.lines,
                computed.items,
                investedBefore + computed.invested,
              )
            }
          >
            {existing ? `Update ${monthName}` : `Close ${monthName}`}
          </Button>
          {existing && (
            <Button variant="ghost" onClick={() => void reopenMonth(month)}>
              Reopen
            </Button>
          )}
          <span className="text-[13px] text-muted">
            {existing
              ? `Closed ${new Date(existing.closedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}. Later edits don’t change these figures; Update keeps today’s instead.`
              : 'Closing keeps a copy of these figures that later edits won’t change.'}
          </span>
        </div>
      </section>

      {rows.length > 0 && <History rows={rows} onOpen={setMonth} />}
    </AreaShell>
  )
}

/** Everything you have and owe, one row per group; open a group to see what is in it. */
function WorthTable({
  items,
  hrefOf,
}: {
  items: readonly WorthItem[]
  hrefOf: (item: WorthItem) => string | null
}) {
  const [open, setOpen] = useState<ReadonlySet<WorthGroup>>(() => new Set())
  const toggle = (group: WorthGroup) =>
    setOpen((groups) => {
      const next = new Set(groups)
      if (next.has(group)) next.delete(group)
      else next.add(group)
      return next
    })
  const groups = WORTH_GROUPS.flatMap((group) => {
    const members = items.filter((i) => i.group === group)
    return members.length > 0 ? [{ group, members }] : []
  })
  const worth = total(items)

  return (
    <Table minWidth={300}>
      <thead>
        <tr>
          <Th icon={<TextGlyph />}>What you have and owe</Th>
          <Th className="w-32 sm:w-44" icon={<NumberGlyph />}>
            Amount
          </Th>
        </tr>
      </thead>
      <tbody>
        {groups.map(({ group, members }) => {
          const sum = total(members)
          return (
            <Fragment key={group}>
              <Tr onClick={() => toggle(group)}>
                <Td className="font-medium">
                  <button
                    type="button"
                    aria-expanded={open.has(group)}
                    className="flex items-center gap-1.5 text-left"
                  >
                    <ChevronRightIcon
                      width={14}
                      height={14}
                      color="currentColor"
                      className={cx(
                        'shrink-0 text-muted transition-transform',
                        open.has(group) && 'rotate-90',
                      )}
                    />
                    {WORTH_GROUP_LABELS[group]}
                    <span className="text-[12.5px] font-normal text-muted">{members.length}</span>
                  </button>
                </Td>
                <Td className={cx('text-right font-medium', sum < 0 && 'text-negative')}>
                  <Money paise={sum} />
                </Td>
              </Tr>
              {open.has(group) &&
                members.map((item) => {
                  const href = hrefOf(item)
                  return (
                    <Tr key={item.id}>
                      <Td className="max-w-0">
                        <div className="flex items-center gap-2 pl-6">
                          {href ? (
                            <Link href={href} className="min-w-0 truncate hover:underline">
                              {item.name}
                            </Link>
                          ) : (
                            <span className="min-w-0 truncate">{item.name}</span>
                          )}
                          {item.asOf && (
                            <span className="shrink-0 text-[12.5px] text-muted">
                              as of {formatMonth(item.asOf).slice(0, 3)}
                            </span>
                          )}
                        </div>
                      </Td>
                      <Td className="text-right text-muted">
                        <Money paise={item.paise} />
                      </Td>
                    </Tr>
                  )
                })}
            </Fragment>
          )
        })}
        <Tr>
          <Td className="font-semibold">Net worth</Td>
          <Td className={cx('text-right font-semibold', worth < 0 && 'text-negative')}>
            <Money paise={worth} />
          </Td>
        </Tr>
      </tbody>
    </Table>
  )
}

function History({ rows, onOpen }: { rows: SnapshotRow[]; onOpen: (month: string) => void }) {
  const newest = [...rows].reverse()
  return (
    <section className="space-y-2">
      <h2 className="px-1 text-[17px] font-semibold tracking-tight">Closed months</h2>
      <Table minWidth={860}>
        <thead>
          <tr>
            <Th className="w-32" icon={<CalendarGlyph />}>
              Month
            </Th>
            <Th icon={<NumberGlyph />}>Net worth</Th>
            <Th icon={<NumberGlyph />}>Change</Th>
            <Th icon={<NumberGlyph />}>Assets</Th>
            <Th icon={<NumberGlyph />}>Liabilities</Th>
            <Th icon={<NumberGlyph />}>Investments</Th>
            <Th icon={<NumberGlyph />}>Put in</Th>
            <Th icon={<NumberGlyph />}>Growth</Th>
          </tr>
        </thead>
        <tbody>
          {newest.map((r) => (
            <Tr key={r.month} onClick={() => onOpen(r.month)}>
              <Td>{formatMonth(r.month)}</Td>
              <Td className="text-right font-medium">
                <Money paise={r.summary.netWorth} />
              </Td>
              <Td className="text-right">
                {r.change === null ? (
                  '-'
                ) : (
                  <Money paise={r.change} signed className={tone(r.change)} />
                )}
              </Td>
              <Td className="text-right">
                <Money paise={r.summary.assets} />
              </Td>
              <Td className="text-right">
                <Money paise={r.summary.liabilities} />
              </Td>
              <Td className="text-right">
                <Money paise={r.summary.investments} />
              </Td>
              <Td className="text-right">
                <Money paise={r.totalInvested} />
              </Td>
              <Td className="text-right">
                <Money paise={r.growth} signed className={tone(r.growth)} />
              </Td>
            </Tr>
          ))}
        </tbody>
      </Table>
    </section>
  )
}
