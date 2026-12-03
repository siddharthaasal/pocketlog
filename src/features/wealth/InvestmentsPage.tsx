import { Fragment, useMemo, useState, type ReactNode } from 'react'
import { Link, useLocation } from 'wouter'
import {
  CalendarGlyph,
  CellInput,
  NumberGlyph,
  SelectGlyph,
  Table,
  Tag,
  TagSelect,
  TextGlyph,
  Td,
  Th,
  Tr,
} from '../../components/table'
import { useColumns, type ColumnDef } from '../../components/columns'
import { Button, EmptyState, Loading, Money } from '../../components/ui'
import {
  useAccounts,
  useAllocationGroups,
  useAllTransactions,
  useHoldings,
  useValuations,
} from '../../data/hooks'
import { saveValuations, setHoldingGroup } from '../../data/investments'
import {
  allocation,
  contributedThrough,
  growthInMonth,
  holdingCashFlows,
  holdingRows,
  investedInMonth,
  latestValuations,
  totalRows,
  xirr,
  type HoldingRow,
} from '../../domain/investments'
import { paiseToInput, parseRupees } from '../../domain/money'
import {
  HOLDING_KIND_LABELS,
  type Account,
  type AllocationGroup,
  type Transaction,
  type Valuation,
} from '../../domain/types'
import { cx } from '../../lib/cx'
import { formatMonth } from '../../lib/dates'
import { useMonthParam } from '../shared/useMonthParam'
import { AreaShell } from '../shared/AreaShell'
import { WEALTH_AREA } from '../shared/areas'
import { StatStrip, percent } from '../shared/StatStrip'
import { ChevronRightIcon } from '../../components/icons'

const gainClass = (n: number) => (n > 0 ? 'text-positive' : n < 0 ? 'text-negative' : undefined)

export function InvestmentsPage() {
  const holdings = useHoldings()
  const valuations = useValuations()
  const transactions = useAllTransactions()
  const accounts = useAccounts()
  const groups = useAllocationGroups()
  const [month, setMonth] = useMonthParam()
  const [showArchived, setShowArchived] = useState(false)

  const accountMap = useMemo(() => new Map((accounts ?? []).map((a) => [a.id, a])), [accounts])
  const rows = useMemo(
    () => (holdings && valuations ? holdingRows(holdings, valuations, month) : []),
    [holdings, valuations, month],
  )

  if (!holdings || !valuations || !transactions || !accounts || !groups) {
    return (
      <AreaShell area={WEALTH_AREA}>
        <Loading />
      </AreaShell>
    )
  }

  const visible = rows.filter((r) => showArchived || !r.holding.archived)
  const active = rows.filter((r) => !r.holding.archived)
  const totals = totalRows(active)
  const growth = growthInMonth(valuations, month)
  const putIn = investedInMonth(transactions, accountMap, month)
  const archivedCount = rows.length - active.length

  return (
    <AreaShell
      area={WEALTH_AREA}
      month={month}
      onMonth={setMonth}
      action={
        <div className="flex gap-2">
          <Link
            href="/wealth/investments/import"
            className="inline-flex h-9 items-center rounded-lg border border-border bg-surface px-4 text-[14px] font-medium whitespace-nowrap hover:bg-surface-2"
          >
            <span className="sm:hidden">Import</span>
            <span className="hidden sm:inline">Import from Groww</span>
          </Link>
          <Link
            href="/wealth/investments/new"
            className="inline-flex h-9 items-center rounded-lg bg-accent px-4 text-[14px] font-medium whitespace-nowrap text-accent-fg hover:opacity-90"
          >
            Add holding
          </Link>
        </div>
      }
    >
      <StatStrip
        lead={{ label: 'Worth now', value: <Money paise={totals.value} /> }}
        items={[
          { label: 'Invested', value: <Money paise={totals.invested} /> },
          {
            label: 'Gain',
            value: <Money paise={totals.gain} signed className={gainClass(totals.gain)} />,
            hint: percent(totals.gainPct),
          },
          {
            label: `Growth in ${formatMonth(month).slice(0, 3)}`,
            value:
              growth === null ? '-' : <Money paise={growth} signed className={gainClass(growth)} />,
            hint: growth === null ? 'Needs two months' : `${formatMoneyShort(putIn)} put in`,
            title:
              growth === null
                ? 'Needs values for this month and the month before'
                : 'Change in value this month, less what you put in',
          },
        ]}
      />

      {holdings.length === 0 ? (
        <EmptyState title="No holdings yet.">
          <Link
            href="/wealth/investments/new"
            className="inline-flex h-10 items-center rounded-lg bg-accent px-5 text-[14.5px] font-medium text-accent-fg"
          >
            Add your first holding
          </Link>
        </EmptyState>
      ) : (
        <HoldingsTable
          key={month}
          rows={visible}
          month={month}
          transactions={transactions}
          accounts={accountMap}
          valuations={valuations}
          groups={groups}
        />
      )}
      {archivedCount > 0 && (
        <button
          type="button"
          className="px-1 text-[13px] text-muted underline"
          onClick={() => setShowArchived((v) => !v)}
        >
          {showArchived ? 'Hide' : 'Show'} {archivedCount} archived
        </button>
      )}

      <AllocationLink rows={active} groups={groups} />
    </AreaShell>
  )
}

type HoldingKey =
  'holding' | 'type' | 'group' | 'invested' | 'worth' | 'gain' | 'gainPct' | 'perYear' | 'asOf'

const COLUMNS: readonly ColumnDef<HoldingKey>[] = [
  { key: 'holding', label: 'Holding', locked: true },
  { key: 'type', label: 'Type' },
  { key: 'group', label: 'Group' },
  { key: 'invested', label: 'Invested' },
  { key: 'worth', label: 'Worth' },
  { key: 'gain', label: 'Gain' },
  { key: 'gainPct', label: 'Gain %' },
  { key: 'perYear', label: 'Per year' },
  { key: 'asOf', label: 'As of' },
]

/** Header widths in pixels and as classes; the Holding column takes what is left. */
const WIDTHS: Record<HoldingKey, [number, string]> = {
  holding: [240, ''],
  type: [112, 'w-28'],
  group: [144, 'w-36'],
  invested: [112, 'w-28'],
  worth: [112, 'w-28'],
  gain: [96, 'w-24'],
  gainPct: [64, 'w-16'],
  perYear: [80, 'w-20'],
  asOf: [80, 'w-20'],
}

const HEADER_ICONS: Record<HoldingKey, ReactNode> = {
  holding: <TextGlyph />,
  type: <SelectGlyph />,
  group: <SelectGlyph />,
  invested: <NumberGlyph />,
  worth: <NumberGlyph />,
  gain: <NumberGlyph />,
  gainPct: <NumberGlyph />,
  perYear: <NumberGlyph />,
  asOf: <CalendarGlyph />,
}

const shortMonth = (m: string) => `${formatMonth(m).slice(0, 3)} ${m.slice(0, 4)}`

const formatMoneyShort = (paise: number) => `₹${Math.round(paise / 100).toLocaleString('en-IN')}`

function HoldingsTable({
  rows,
  month,
  transactions,
  accounts,
  valuations,
  groups,
}: {
  rows: HoldingRow[]
  month: string
  transactions: readonly Transaction[]
  accounts: ReadonlyMap<string, Account>
  valuations: readonly Valuation[]
  groups: readonly AllocationGroup[]
}) {
  const [, navigate] = useLocation()
  const [editing, setEditing] = useState(false)
  const [drafts, setDrafts] = useState<Record<string, { invested: string; value: string }>>({})
  const [error, setError] = useState('')
  const columns = useColumns('holdings', COLUMNS)
  // Updating values needs both amounts on screen.
  const cols = COLUMNS.filter(
    (c) => columns.shown(c.key) || (editing && (c.key === 'invested' || c.key === 'worth')),
  )
  const latest = latestValuations(valuations)
  const groupIds = new Set(groups.map((g) => g.id))

  function startEditing() {
    const next: Record<string, { invested: string; value: string }> = {}
    for (const r of rows) {
      if (r.holding.archived) continue
      // Carry last month's figures forward, and suggest "invested" from tagged transfers.
      const suggested = contributedThrough(r.holding.id, transactions, accounts, month)
      const invested = r.asOf ? r.invested : suggested
      next[r.holding.id] = {
        invested: r.asOf || suggested ? paiseToInput(invested) : '',
        value: r.asOf ? paiseToInput(r.value) : '',
      }
    }
    setDrafts(next)
    setError('')
    setEditing(true)
  }

  async function save() {
    const entries = []
    for (const r of rows) {
      const d = drafts[r.holding.id]
      if (!d || (d.value.trim() === '' && d.invested.trim() === '')) continue
      const invested = parseRupees(d.invested || '0')
      const value = parseRupees(d.value || '0')
      if (invested === null || value === null) {
        setError(`Check the amounts for ${r.holding.name}.`)
        return
      }
      entries.push({ holdingId: r.holding.id, invested, value })
    }
    await saveValuations(month, entries)
    setEditing(false)
  }

  const input = (id: string, key: 'invested' | 'value') => (
    <CellInput
      inputMode="decimal"
      aria-label={`${key === 'value' ? 'Value' : 'Invested'} for ${rows.find((r) => r.holding.id === id)?.holding.name}`}
      value={drafts[id]?.[key] ?? ''}
      onChange={(e) =>
        setDrafts((d) => ({
          ...d,
          [id]: { invested: '', value: '', ...d[id], [key]: e.target.value },
        }))
      }
      className="text-right"
    />
  )

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <p className="text-[13px] text-muted">
          {editing
            ? `Enter what each holding was worth at the end of ${formatMonth(month)}.`
            : `Values as of ${formatMonth(month)}, or the last month you entered.`}
        </p>
        {editing ? (
          <div className="flex gap-2">
            <Button
              variant="ghost"
              className="h-8 px-3 text-[13.5px]"
              onClick={() => setEditing(false)}
            >
              Cancel
            </Button>
            <Button className="h-8 px-3 text-[13.5px]" onClick={() => void save()}>
              Save values
            </Button>
          </div>
        ) : (
          <div className="flex items-center gap-1">
            {columns.menu}
            <Button variant="secondary" className="h-8 px-3 text-[13.5px]" onClick={startEditing}>
              Update values for {formatMonth(month).split(' ')[0]}
            </Button>
          </div>
        )}
      </div>
      {error && (
        <p role="alert" className="px-1 text-[13px] text-negative">
          {error}
        </p>
      )}
      <Table minWidth={cols.reduce((sum, c) => sum + WIDTHS[c.key][0], 0)}>
        <thead>
          <tr>
            {cols.map((c) => (
              <Th key={c.key} className={WIDTHS[c.key][1]} icon={HEADER_ICONS[c.key]}>
                {c.label}
              </Th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const flows = holdingCashFlows(
              r.holding.id,
              transactions,
              accounts,
              latest.get(r.holding.id),
            )
            const yearly = flows.length > 1 ? xirr(flows) : null
            const go = () => navigate(`/wealth/investments/${r.holding.id}`)
            const edit = editing && !r.holding.archived
            const cells: Record<HoldingKey, ReactNode> = {
              holding: (
                <Td className={cx('max-w-0', r.holding.archived && 'text-muted')}>
                  <Link
                    href={`/wealth/investments/${r.holding.id}`}
                    className="hover:underline"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {r.holding.name}
                  </Link>
                </Td>
              ),
              type: (
                <Td>
                  <Tag>{HOLDING_KIND_LABELS[r.holding.kind]}</Tag>
                </Td>
              ),
              group: (
                <Td onClick={(e) => e.stopPropagation()}>
                  <TagSelect
                    aria-label={`Group for ${r.holding.name}`}
                    value={groupIds.has(r.holding.groupId ?? '') ? r.holding.groupId : ''}
                    onChange={(e) =>
                      void setHoldingGroup(r.holding.id, e.target.value || undefined)
                    }
                  >
                    <option value="">No group</option>
                    {groups.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name}
                      </option>
                    ))}
                  </TagSelect>
                </Td>
              ),
              invested: (
                <Td className="text-right">
                  {edit ? input(r.holding.id, 'invested') : <Money paise={r.invested} />}
                </Td>
              ),
              worth: (
                <Td className="text-right">
                  {edit ? input(r.holding.id, 'value') : <Money paise={r.value} />}
                </Td>
              ),
              gain: (
                <Td className={cx('text-right', gainClass(r.gain))}>
                  {r.asOf ? <Money paise={r.gain} signed /> : '-'}
                </Td>
              ),
              gainPct: (
                <Td className={cx('text-right', r.gainPct !== null && gainClass(r.gainPct))}>
                  {percent(r.gainPct)}
                </Td>
              ),
              perYear: (
                <Td className="text-right">
                  <span title="Annual return, from the transfers you tagged to this holding">
                    {yearly === null ? '-' : percent(yearly * 100)}
                  </span>
                </Td>
              ),
              asOf: <Td className="text-muted">{r.asOf ? shortMonth(r.asOf) : '-'}</Td>,
            }
            return (
              <Tr key={r.holding.id} {...(!edit && { onClick: go })}>
                {cols.map((c) => (
                  <Fragment key={c.key}>{cells[c.key]}</Fragment>
                ))}
              </Tr>
            )
          })}
        </tbody>
      </Table>
    </div>
  )
}

/** Allocation lives in Plan now; this keeps whether the mix is off target one tap away. */
function AllocationLink({ rows, groups }: { rows: HoldingRow[]; groups: AllocationGroup[] }) {
  const off =
    groups.length === 0
      ? 0
      : allocation(rows, groups).rows.filter((r) => r.status === 'over' || r.status === 'under')
          .length
  return (
    <Link
      href="/plan/allocation"
      className="flex items-center gap-3 rounded-lg border border-border bg-surface px-4 py-2.5 text-[14px] hover:bg-surface-2/60"
    >
      <span className={cx('flex-1', off > 0 && 'text-negative')}>
        {groups.length === 0
          ? 'Set allocation targets in Plan'
          : off === 0
            ? 'Allocation is on target'
            : `${off} allocation group${off === 1 ? ' is' : 's are'} off target`}
      </span>
      <ChevronRightIcon width={18} height={18} className="text-muted" />
    </Link>
  )
}
