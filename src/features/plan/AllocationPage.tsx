import { Fragment, useMemo, useState } from 'react'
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
import { ChevronRightIcon } from '../../components/icons'
import { Button, Loading, Money } from '../../components/ui'
import { useAllocationGroups, useHoldings, useValuations } from '../../data/hooks'
import { saveAllocation, setHoldingGroup } from '../../data/investments'
import {
  allocation,
  allocationProblem,
  groupTargetsTotal,
  holdingRows,
  parsePercentBps,
  type AllocationRow,
  type GroupDraft,
  type HoldingRow,
} from '../../domain/investments'
import type { AllocationGroup } from '../../domain/types'
import { cx } from '../../lib/cx'
import { AreaShell } from '../shared/AreaShell'
import { PLAN_AREA } from '../shared/areas'
import { bpsText } from '../shared/StatStrip'

/** Your target mix of investments, and how today's holdings compare. */
export function AllocationPage() {
  const holdings = useHoldings()
  const valuations = useValuations()
  const groups = useAllocationGroups()
  const rows = useMemo(
    () => (holdings && valuations ? holdingRows(holdings, valuations) : []),
    [holdings, valuations],
  )
  return (
    <AreaShell area={PLAN_AREA}>
      {!holdings || !valuations || !groups ? (
        <Loading />
      ) : (
        <AllocationSection rows={rows.filter((r) => !r.holding.archived)} groups={groups} />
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

function AllocationSection({ rows, groups }: { rows: HoldingRow[]; groups: AllocationGroup[] }) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState<DraftRow[]>([])
  const [error, setError] = useState('')
  const { rows: mix, total } = allocation(rows, groups)
  const byId = new Map(mix.filter((r) => r.group).map((r) => [r.group!.id, r]))
  const ungrouped = mix.find((r) => r.group === null)
  const emergency = rows.filter((r) => r.holding.emergency && r.value > 0)
  // Holdings under each group, biggest first; NONE collects those in no group.
  const members = new Map<string, HoldingRow[]>()
  for (const r of [...rows].sort((a, b) => b.value - a.value)) {
    if (r.holding.emergency) continue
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
      <Td />
      <Td className="text-right text-muted">
        <Money paise={r.value} />
      </Td>
      <Td className="text-right text-muted">
        {bpsText(total > 0 ? Math.round((r.value / total) * 10000) : null)}
      </Td>
      <Td />
      <Td />
    </Tr>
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

  const figures = (r: AllocationRow | undefined) => (
    <>
      <Td className="text-right">
        <Money paise={r?.value ?? 0} />
      </Td>
      <Td className="text-right">{bpsText(r?.actualBps ?? null)}</Td>
      <Td className="text-right">
        {r?.gapBps === null || r?.gapBps === undefined
          ? '-'
          : `${r.gapBps > 0 ? '+' : r.gapBps < 0 ? '−' : ''}${bpsText(Math.abs(r.gapBps))}`}
      </Td>
    </>
  )

  return (
    <section className="space-y-2">
      <div className="flex flex-wrap items-end justify-between gap-2 px-1">
        <div>
          <p className="max-w-2xl text-[13px] text-muted">
            Your investment mix today against the targets you set. Open a group to see its holdings
            and move them; anything in No group counts towards no target. A group is flagged once it
            is 2 points off, or a fifth of its target if that is less.
            {emergency.length > 0 &&
              ` Emergency money (${emergency.map((r) => r.holding.name).join(', ')}) isn’t counted.`}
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
          <Button variant="secondary" className="h-8 px-3 text-[13.5px]" onClick={startEditing}>
            {groups.length === 0 ? 'Add groups' : 'Edit groups'}
          </Button>
        )}
      </div>
      {error && editing && (
        <p role="alert" className="px-1 text-[13px] text-negative">
          {error}
        </p>
      )}
      <Table minWidth={640}>
        <thead>
          <tr>
            <Th icon={<TextGlyph />}>Group</Th>
            <Th className="w-24" icon={<NumberGlyph />}>
              Target
            </Th>
            <Th className="w-36" icon={<NumberGlyph />}>
              Worth
            </Th>
            <Th className="w-24" icon={<NumberGlyph />}>
              Actual
            </Th>
            <Th className="w-24" icon={<NumberGlyph />}>
              Gap
            </Th>
            <Th className="w-28" icon={<SelectGlyph />}>
              Status
            </Th>
          </tr>
        </thead>
        <tbody>
          {editing
            ? draft.map((d) => (
                <Tr key={d.key}>
                  <Td className="max-w-0">
                    <CellInput
                      aria-label="Group name"
                      value={d.name}
                      maxLength={40}
                      placeholder="Group name"
                      onChange={(e) => change(d.key, 'name', e.target.value)}
                    />
                  </Td>
                  <Td className="text-right">
                    <div className="flex items-center">
                      <CellInput
                        inputMode="decimal"
                        aria-label={`Target for ${d.name || 'new group'} in percent`}
                        aria-invalid={parsePercentBps(d.target) === null}
                        value={d.target}
                        placeholder="0"
                        onChange={(e) => change(d.key, 'target', e.target.value.replace(/%/g, ''))}
                        className={cx(
                          'min-w-0 text-right',
                          parsePercentBps(d.target) === null && 'text-negative',
                        )}
                      />
                      <span className="pl-0.5 text-muted">%</span>
                    </div>
                  </Td>
                  {figures(d.id ? byId.get(d.id) : undefined)}
                  <Td>
                    <SmallButton
                      tone="danger"
                      onClick={() => setDraft((rows) => rows.filter((r) => r.key !== d.key))}
                    >
                      Remove
                    </SmallButton>
                  </Td>
                </Tr>
              ))
            : mix
                .filter((r) => r.group)
                .map((r) => (
                  <Fragment key={r.group!.id}>
                    <Tr onClick={() => toggle(r.group!.id)}>
                      <Td className="max-w-0">{opener(r.group!.id, <Tag>{r.group!.name}</Tag>)}</Td>
                      <Td className="text-right">{bpsText(r.targetBps)}</Td>
                      {figures(r)}
                      <Td>
                        {r.status === 'over' && <Tag color="#e03131">Over target</Tag>}
                        {r.status === 'under' && <Tag color="#f08c00">Under target</Tag>}
                        {r.status === 'on' && <Tag color="#2f9e44">On target</Tag>}
                      </Td>
                    </Tr>
                    {open.has(r.group!.id) && members.get(r.group!.id)?.map(holdingRow)}
                  </Fragment>
                ))}
          {editing && (
            <Tr>
              <Td>
                <SmallButton
                  onClick={() =>
                    setDraft((rows) => [...rows, { key: newDraftKey(), name: '', target: '' }])
                  }
                >
                  + Add group
                </SmallButton>
              </Td>
              <Td />
              <Td />
              <Td />
              <Td />
              <Td />
            </Tr>
          )}
          {!editing && groups.length === 0 && (
            <Tr>
              <Td className="text-muted">
                No groups yet. Add one per fund or theme, like Nifty 50 or Gold.
              </Td>
              <Td />
              <Td />
              <Td />
              <Td />
              <Td />
            </Tr>
          )}
          {ungrouped && !editing && (
            <>
              <Tr onClick={() => toggle(NONE)}>
                <Td className="text-muted">{opener(NONE, 'No group')}</Td>
                <Td className="text-right text-muted">-</Td>
                {figures(ungrouped)}
                <Td />
              </Tr>
              {open.has(NONE) && members.get(NONE)?.map(holdingRow)}
            </>
          )}
          <Tr>
            <Td className="font-medium">Total</Td>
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
            <Td className="text-right font-medium">
              <Money paise={total} />
            </Td>
            <Td />
            <Td />
            <Td />
          </Tr>
        </tbody>
      </Table>
    </section>
  )
}
