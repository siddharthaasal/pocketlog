import { Fragment, useMemo, useState, type ReactNode } from 'react'
import { Link } from 'wouter'
import {
  CellInput,
  NumberGlyph,
  SelectGlyph,
  SmallButton,
  Table,
  Tag,
  TagSelect,
  TextGlyph,
  Td,
  Th,
  Tr,
} from '../../components/table'
import { useColumns, type ColumnDef } from '../../components/columns'
import { ChevronRightIcon } from '../../components/icons'
import { Button, Loading, Money } from '../../components/ui'
import {
  useAccounts,
  useAllocationGroups,
  useAllTransactions,
  useHoldings,
  useValuations,
} from '../../data/hooks'
import { saveAllocation, setHoldingGroup } from '../../data/investments'
import { useRebalanceInput } from '../../data/rebalance'
import {
  allocation,
  allocationProblem,
  groupTargetsTotal,
  holdingRows,
  investedInMonth,
  parsePercentBps,
  targetAmount,
  gapAmount,
  type GroupDraft,
  type HoldingRow,
} from '../../domain/investments'
import { formatINR } from '../../domain/money'
import { averageMonthly, type RebalanceInput } from '../../domain/rebalance'
import type { AllocationGroup } from '../../domain/types'
import { cx } from '../../lib/cx'
import { currentMonth, shiftMonth } from '../../lib/dates'
import { AreaShell } from '../shared/AreaShell'
import { PLAN_AREA } from '../shared/areas'
import { bpsText } from '../shared/StatStrip'
import { RebalanceSection } from './RebalanceSection'

/** Your target mix of investments, and how today's holdings compare. */
export function AllocationPage() {
  const holdings = useHoldings()
  const valuations = useValuations()
  const groups = useAllocationGroups()
  const transactions = useAllTransactions()
  const accounts = useAccounts()
  const saved = useRebalanceInput()
  const rows = useMemo(
    () => (holdings && valuations ? holdingRows(holdings, valuations) : []),
    [holdings, valuations],
  )
  // What went into holdings in an average month lately: the last three full months, skipping
  // months with nothing tagged, as before you started.
  const usualMonthly = useMemo(() => {
    if (!transactions || !accounts) return 0
    const byId = new Map(accounts.map((a) => [a.id, a]))
    const months = [1, 2, 3].map((n) => shiftMonth(currentMonth(), -n))
    return averageMonthly(
      months.map((m) => investedInMonth(transactions, byId, m)).filter((n) => n > 0),
    )
  }, [transactions, accounts])

  return (
    <AreaShell area={PLAN_AREA}>
      {!holdings || !valuations || !groups || !transactions || !accounts || saved === undefined ? (
        <Loading />
      ) : (
        <AllocationSection
          rows={rows.filter((r) => !r.holding.archived)}
          groups={groups}
          input={saved ?? { lump: 0, monthly: usualMonthly, months: 6 }}
          usualMonthly={usualMonthly}
        />
      )}
    </AreaShell>
  )
}

interface DraftRow {
  /** Stable React key; new rows get one before they have an id. */
  key: string
  id?: string
  name: string
  target: string
}

/** The key for holdings in no group. */
const NONE = 'none'

let draftKey = 0
const newDraftKey = () => `new-${++draftKey}`

type AllocationKey =
  'group' | 'target' | 'targetValue' | 'actual' | 'value' | 'gap' | 'gapValue' | 'status'

const COLUMNS: readonly ColumnDef<AllocationKey>[] = [
  { key: 'group', label: 'Group', locked: true },
  { key: 'target', label: 'Target %' },
  { key: 'targetValue', label: 'Target ₹' },
  { key: 'actual', label: 'Actual %' },
  { key: 'value', label: 'Actual ₹' },
  { key: 'gap', label: 'Gap %' },
  { key: 'gapValue', label: 'Gap ₹' },
  { key: 'status', label: 'Status' },
]

/** Header widths in pixels; the Group column takes what is left. */
const WIDTHS: Record<AllocationKey, number> = {
  group: 220,
  target: 96,
  targetValue: 128,
  actual: 96,
  value: 128,
  gap: 96,
  gapValue: 128,
  status: 112,
}

const WIDTH_CLASSES: Record<AllocationKey, string> = {
  group: '',
  target: 'w-24',
  targetValue: 'w-32',
  actual: 'w-24',
  value: 'w-32',
  gap: 'w-24',
  gapValue: 'w-32',
  status: 'w-28',
}

const HEADER_TITLES: Partial<Record<AllocationKey, string>> = {
  targetValue: "What the target share of today's total comes to",
  gap: 'Actual % minus target %',
  gapValue:
    'Actual ₹ minus target ₹. Below zero, the group is short by that much; above zero, it has that much more than its target.',
}

const signed = (n: number, text: (abs: number) => string) =>
  `${n > 0 ? '+' : n < 0 ? '−' : ''}${text(Math.abs(n))}`

/** The figures a row shows, worked out from its worth, share and target. */
interface Figures {
  value: number
  actualBps: number | null
  gapBps: number | null
  targetValue: number | null
  gapValue: number | null
}

function AllocationSection({
  rows,
  groups,
  input,
  usualMonthly,
}: {
  rows: HoldingRow[]
  groups: AllocationGroup[]
  input: RebalanceInput
  usualMonthly: number
}) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState<DraftRow[]>([])
  const [error, setError] = useState('')
  const columns = useColumns('allocation', COLUMNS)
  const { rows: mix, total } = allocation(rows, groups)
  // Editing needs the target to type in and the last column for Remove.
  const on = (key: AllocationKey) =>
    columns.shown(key) || (editing && (key === 'target' || key === 'status'))
  const cols = COLUMNS.filter((c) => on(c.key))
  const byId = new Map(mix.filter((r) => r.group).map((r) => [r.group!.id, r]))
  const ungrouped = mix.find((r) => r.group === null)
  // Holdings under each group, biggest first; NONE collects those in no group.
  const members = new Map<string, HoldingRow[]>()
  for (const r of [...rows].sort((a, b) => b.value - a.value)) {
    const key = byId.has(r.holding.groupId ?? '') ? r.holding.groupId! : NONE
    members.set(key, [...(members.get(key) ?? []), r])
  }
  // No group starts open: those are the holdings still to sort into groups.
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set([NONE]))
  const toggle = (key: string) =>
    setOpen((keys) => {
      const next = new Set(keys)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })

  const holdingRow = (r: HoldingRow) => (
    <Tr key={r.holding.id}>
      {line({
        group: holdingCell(r),
        value: (
          <Td className="text-right text-muted">
            <Money paise={r.value} />
          </Td>
        ),
        actual: (
          <Td className="text-right text-muted">
            {/* Holdings in no group are outside the total, so they have no share of it. */}
            {bpsText(
              total > 0 && byId.has(r.holding.groupId ?? '')
                ? Math.round((r.value / total) * 10000)
                : null,
            )}
          </Td>
        ),
      })}
    </Tr>
  )

  const holdingCell = (r: HoldingRow) => (
    <Td className="max-w-0">
      <div className="flex items-center gap-3 pl-6">
        <Link
          href={`/wealth/investments/${r.holding.id}`}
          className="min-w-0 flex-1 truncate hover:underline"
        >
          {r.holding.name}
        </Link>
        <TagSelect
          aria-label={`Group for ${r.holding.name}`}
          disabled={groups.length === 0}
          value={byId.has(r.holding.groupId ?? '') ? r.holding.groupId : ''}
          onChange={(e) => void setHoldingGroup(r.holding.id, e.target.value || undefined)}
        >
          <option value="">No group</option>
          {groups.map((g) => (
            <option key={g.id} value={g.id}>
              {g.name}
            </option>
          ))}
        </TagSelect>
      </div>
    </Td>
  )

  /** A group's name with the arrow that opens its holdings, and how many there are. */
  const opener = (key: string, label: React.ReactNode) => {
    const count = members.get(key)?.length ?? 0
    return (
      <div className="flex items-center gap-1.5">
        <ChevronRightIcon
          width={14}
          height={14}
          color="currentColor"
          className={cx(
            'shrink-0 text-muted transition-transform',
            open.has(key) && 'rotate-90',
            count === 0 && 'invisible',
          )}
        />
        {label}
        {count > 0 && <span className="text-[12.5px] text-muted">{count}</span>}
      </div>
    )
  }

  const drafts = (): GroupDraft[] | null => {
    const out: GroupDraft[] = []
    for (const d of draft) {
      const target = parsePercentBps(d.target)
      if (target === null) return null
      out.push({ ...(d.id && { id: d.id }), name: d.name.trim(), target })
    }
    return out
  }
  const current = drafts()
  const draftTotal = current?.reduce((sum, d) => sum + d.target, 0) ?? null

  function startEditing() {
    setDraft(
      groups.map((g) => ({ key: g.id, id: g.id, name: g.name, target: String(g.target / 100) })),
    )
    setError('')
    setEditing(true)
  }

  async function save() {
    const next = drafts()
    if (!next) return setError('Enter each target as a percent from 0 to 100, like 60 or 12.5.')
    const problem = allocationProblem(next)
    if (problem) return setError(problem)
    await saveAllocation(next)
    setEditing(false)
  }

  const change = (key: string, field: 'name' | 'target', value: string) =>
    setDraft((rows) => rows.map((r) => (r.key === key ? { ...r, [field]: value } : r)))

  /** One table row's cells, in column order; columns left out are blank. */
  const line = (cells: Partial<Record<AllocationKey, ReactNode>>) =>
    cols.map((c) => <Fragment key={c.key}>{cells[c.key] ?? <Td />}</Fragment>)

  const figures = (f: Figures | undefined): Partial<Record<AllocationKey, ReactNode>> => ({
    targetValue: (
      <Td className="text-right text-muted">
        {f?.targetValue == null ? '-' : <Money paise={f.targetValue} />}
      </Td>
    ),
    value: (
      <Td className="text-right">
        <Money paise={f?.value ?? 0} />
      </Td>
    ),
    actual: <Td className="text-right">{bpsText(f?.actualBps ?? null)}</Td>,
    gap: <Td className="text-right">{f?.gapBps == null ? '-' : signed(f.gapBps, bpsText)}</Td>,
    gapValue: (
      <Td className="text-right tabular-nums">
        {f?.gapValue == null ? '-' : signed(f.gapValue, formatINR)}
      </Td>
    ),
  })

  /** Figures for a row being edited, from the target as typed so far. */
  const draftFigures = (d: DraftRow): Figures => {
    const saved = d.id ? byId.get(d.id) : undefined
    const value = saved?.value ?? 0
    const actualBps = total > 0 ? Math.round((value / total) * 10000) : null
    const targetBps = parsePercentBps(d.target)
    if (targetBps === null) {
      return { value, actualBps, gapBps: null, targetValue: null, gapValue: null }
    }
    const targetValue = targetAmount(total, targetBps)
    return {
      value,
      actualBps,
      gapBps: actualBps === null ? null : actualBps - targetBps,
      targetValue,
      gapValue: gapAmount(value, targetValue),
    }
  }

  return (
    <section className="space-y-2">
      <div className="flex flex-wrap items-end justify-between gap-2 px-1">
        <div>
          <p className="max-w-2xl text-[13px] text-muted">
            Your investment mix today against the targets you set. Open a group to see its holdings
            and move them; anything in No group is left out of the total, so targets only share out
            the money in groups. A group is flagged once it is 2 points off, or a fifth of its
            target if that is less.
          </p>
        </div>
        {editing ? (
          <div className="flex items-center gap-2">
            <span
              className={cx('text-[13px]', draftTotal === 10000 ? 'text-muted' : 'text-negative')}
            >
              {draftTotal === null
                ? 'Check the targets'
                : draftTotal === 10000
                  ? 'Adds up to 100%'
                  : draftTotal < 10000
                    ? `${bpsText(10000 - draftTotal)} left to assign`
                    : `${bpsText(draftTotal - 10000)} over 100%`}
            </span>
            <Button
              variant="ghost"
              className="h-8 px-3 text-[13.5px]"
              onClick={() => setEditing(false)}
            >
              Cancel
            </Button>
            <Button className="h-8 px-3 text-[13.5px]" onClick={() => void save()}>
              Save allocation
            </Button>
          </div>
        ) : (
          <div className="flex items-center gap-1">
            {columns.menu}
            <Button variant="secondary" className="h-8 px-3 text-[13.5px]" onClick={startEditing}>
              {groups.length === 0 ? 'Add groups' : 'Edit groups'}
            </Button>
          </div>
        )}
      </div>
      {error && editing && (
        <p role="alert" className="px-1 text-[13px] text-negative">
          {error}
        </p>
      )}
      <Table minWidth={cols.reduce((sum, c) => sum + WIDTHS[c.key], 0)}>
        <thead>
          <tr>
            {cols.map((c) => (
              <Th
                key={c.key}
                {...(c.key !== 'group' && { className: WIDTH_CLASSES[c.key] })}
                {...(HEADER_TITLES[c.key] && { title: HEADER_TITLES[c.key] })}
                icon={
                  c.key === 'group' ? (
                    <TextGlyph />
                  ) : c.key === 'status' ? (
                    <SelectGlyph />
                  ) : (
                    <NumberGlyph />
                  )
                }
              >
                {c.label}
              </Th>
            ))}
          </tr>
        </thead>
        <tbody>
          {editing
            ? draft.map((d) => (
                <Tr key={d.key}>
                  {line({
                    group: (
                      <Td className="max-w-0">
                        <CellInput
                          aria-label="Group name"
                          value={d.name}
                          maxLength={40}
                          placeholder="Group name"
                          onChange={(e) => change(d.key, 'name', e.target.value)}
                        />
                      </Td>
                    ),
                    target: (
                      <Td className="text-right">
                        <div className="flex items-center">
                          <CellInput
                            inputMode="decimal"
                            aria-label={`Target for ${d.name || 'new group'} in percent`}
                            aria-invalid={parsePercentBps(d.target) === null}
                            value={d.target}
                            placeholder="0"
                            onChange={(e) =>
                              change(d.key, 'target', e.target.value.replace(/%/g, ''))
                            }
                            className={cx(
                              'min-w-0 text-right',
                              parsePercentBps(d.target) === null && 'text-negative',
                            )}
                          />
                          <span className="pl-0.5 text-muted">%</span>
                        </div>
                      </Td>
                    ),
                    ...figures(draftFigures(d)),
                    status: (
                      <Td>
                        <SmallButton
                          tone="danger"
                          onClick={() => setDraft((rows) => rows.filter((r) => r.key !== d.key))}
                        >
                          Remove
                        </SmallButton>
                      </Td>
                    ),
                  })}
                </Tr>
              ))
            : mix
                .filter((r) => r.group)
                .map((r) => (
                  <Fragment key={r.group!.id}>
                    <Tr onClick={() => toggle(r.group!.id)}>
                      {line({
                        group: (
                          <Td className="max-w-0">
                            {opener(r.group!.id, <Tag>{r.group!.name}</Tag>)}
                          </Td>
                        ),
                        target: <Td className="text-right">{bpsText(r.targetBps)}</Td>,
                        ...figures(r),
                        status: (
                          <Td>
                            {r.status === 'over' && <Tag color="#e03131">Over target</Tag>}
                            {r.status === 'under' && <Tag color="#f08c00">Under target</Tag>}
                            {r.status === 'on' && <Tag color="#2f9e44">On target</Tag>}
                          </Td>
                        ),
                      })}
                    </Tr>
                    {open.has(r.group!.id) && members.get(r.group!.id)?.map(holdingRow)}
                  </Fragment>
                ))}
          {editing && (
            <Tr>
              {line({
                group: (
                  <Td>
                    <SmallButton
                      onClick={() =>
                        setDraft((rows) => [...rows, { key: newDraftKey(), name: '', target: '' }])
                      }
                    >
                      + Add group
                    </SmallButton>
                  </Td>
                ),
              })}
            </Tr>
          )}
          {!editing && groups.length === 0 && (
            <Tr>
              {line({
                group: (
                  <Td className="text-muted">
                    No groups yet. Add one per fund or theme, like Nifty 50 or Gold.
                  </Td>
                ),
              })}
            </Tr>
          )}
          <Tr>
            {line({
              group: <Td className="font-medium">Total</Td>,
              target: (
                <Td
                  className={cx(
                    'text-right',
                    editing && draftTotal !== 10000 ? 'text-negative' : 'text-muted',
                  )}
                >
                  {editing
                    ? draftTotal === null
                      ? '-'
                      : bpsText(draftTotal)
                    : bpsText(groupTargetsTotal(groups))}
                </Td>
              ),
              targetValue: (
                <Td className="text-right text-muted">
                  <Money
                    paise={targetAmount(
                      total,
                      editing ? (draftTotal ?? 0) : groupTargetsTotal(groups),
                    )}
                  />
                </Td>
              ),
              value: (
                <Td className="text-right font-medium">
                  <Money paise={total} />
                </Td>
              ),
            })}
          </Tr>
          {ungrouped && !editing && (
            <>
              <Tr onClick={() => toggle(NONE)}>
                {line({
                  group: (
                    <Td className="max-w-0 text-muted">
                      {opener(
                        NONE,
                        <span className="truncate">
                          No group <span className="text-[12.5px]">· not in the total</span>
                        </span>,
                      )}
                    </Td>
                  ),
                  target: <Td className="text-right text-muted">-</Td>,
                  ...figures(ungrouped),
                })}
              </Tr>
              {open.has(NONE) && members.get(NONE)?.map(holdingRow)}
            </>
          )}
        </tbody>
      </Table>
      {!editing && (
        <RebalanceSection
          mix={mix}
          groups={groups}
          members={members}
          input={input}
          usualMonthly={usualMonthly}
        />
      )}
    </section>
  )
}
