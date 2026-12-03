import { Fragment, type ReactNode } from 'react'
import { useColumns, type ColumnDef } from '../../components/columns'
import {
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
import { Money } from '../../components/ui'
import { setGroupBuyHolding } from '../../data/rebalance'
import {
  gapAmount,
  targetAmount,
  type AllocationRow,
  type HoldingRow,
} from '../../domain/investments'
import { formatINR } from '../../domain/money'
import { rebalancePlan, receivingHolding, type RebalanceInput } from '../../domain/rebalance'
import type { AllocationGroup } from '../../domain/types'
import { bpsText } from '../shared/StatStrip'
import { RebalanceBar } from './RebalanceBar'

type PlanKey =
  | 'group'
  | 'worth'
  | 'target'
  | 'share'
  | 'gap'
  | 'now'
  | 'monthly'
  | 'after'
  | 'shareAfter'
  | 'statusAfter'
  | 'buyInto'

const COLUMNS: readonly ColumnDef<PlanKey>[] = [
  { key: 'group', label: 'Group', locked: true },
  { key: 'worth', label: 'Worth now' },
  { key: 'target', label: 'Target' },
  { key: 'share', label: 'Share now' },
  { key: 'gap', label: 'Gap ₹' },
  { key: 'now', label: 'Invest now' },
  { key: 'monthly', label: 'Each month' },
  { key: 'after', label: 'Then each month' },
  { key: 'shareAfter', label: 'Share after' },
  { key: 'statusAfter', label: 'Status after' },
  { key: 'buyInto', label: 'Buy into' },
]

/** Header widths in pixels and as classes; the Group column takes what is left. */
const WIDTHS: Record<PlanKey, [number, string]> = {
  group: [180, ''],
  worth: [112, 'w-28'],
  target: [80, 'w-20'],
  share: [96, 'w-24'],
  gap: [112, 'w-28'],
  now: [112, 'w-28'],
  monthly: [128, 'w-32'],
  after: [128, 'w-32'],
  shareAfter: [96, 'w-24'],
  statusAfter: [120, 'w-30'],
  buyInto: [200, 'w-50'],
}

const TITLES: Partial<Record<PlanKey, string>> = {
  gap: 'Worth now minus the target share of the total. Below zero, the group is short.',
  now: 'From what you invest now, going first to the groups furthest below target',
  monthly: 'Each month during the plan. Set your SIPs to these for the months chosen.',
  after: 'Each month once the plan is done: your monthly amount in the target split',
  shareAfter: 'Share at the end of the plan, if markets stay where they are',
  buyInto: 'The holding that gets this group’s new money',
}

const STATUS: Record<'over' | 'under' | 'on', ReactNode> = {
  over: <Tag color="#e03131">Over target</Tag>,
  under: <Tag color="#f08c00">Under target</Tag>,
  on: <Tag color="#2f9e44">On target</Tag>,
}

const amount = (paise: number) => (paise > 0 ? <Money paise={paise} /> : '-')
const signed = (paise: number) =>
  `${paise > 0 ? '+' : paise < 0 ? '−' : ''}${formatINR(Math.abs(paise))}`

/**
 * Where new money should go so the groups come back to their targets without selling: what to
 * invest now, a monthly split for the months chosen, and the target split after that.
 */
export function RebalanceSection({
  mix,
  groups,
  members,
  input,
  usualMonthly,
}: {
  mix: readonly AllocationRow[]
  groups: readonly AllocationGroup[]
  /** Each group's holdings, by group id. */
  members: ReadonlyMap<string, readonly HoldingRow[]>
  input: RebalanceInput
  usualMonthly: number
}) {
  const columns = useColumns('rebalance', COLUMNS)
  const plan = rebalancePlan(mix, input)
  if (!plan) return null
  const cols = COLUMNS.filter((c) => columns.shown(c.key))
  const rows = mix.filter((r): r is AllocationRow & { group: AllocationGroup } => !!r.group)
  const total = rows.reduce((sum, r) => sum + r.value, 0)
  const planned = input.lump > 0 || input.monthly > 0

  const line = (cells: Partial<Record<PlanKey, ReactNode>>) =>
    cols.map((c) => <Fragment key={c.key}>{cells[c.key] ?? <Td />}</Fragment>)

  const buyInto = (group: AllocationGroup) => {
    const held = (members.get(group.id) ?? []).filter((r) => !r.holding.archived)
    const chosen = receivingHolding(group, held)
    if (!chosen) return <Td className="text-muted">No holdings yet</Td>
    if (held.length === 1) return <Td className="max-w-0 text-muted">{chosen.holding.name}</Td>
    return (
      <Td className="max-w-0">
        <TagSelect
          aria-label={`Holding that gets ${group.name}’s new money`}
          value={chosen.holding.id}
          onChange={(e) => void setGroupBuyHolding(group.id, e.target.value)}
        >
          {held.map((r) => (
            <option key={r.holding.id} value={r.holding.id}>
              {r.holding.name}
            </option>
          ))}
        </TagSelect>
      </Td>
    )
  }

  return (
    <div className="space-y-2 pt-8">
      <div className="flex flex-wrap items-end justify-between gap-2 px-1">
        <div className="space-y-0.5">
          <h2 className="text-[16px] font-semibold tracking-tight">Plan new money</h2>
          <p className="max-w-2xl text-[13px] text-muted">
            Where to invest so the groups come back to target without selling. The plan assumes
            markets stay put and is worked out again whenever you update values.
          </p>
        </div>
        {planned && columns.menu}
      </div>
      <RebalanceBar input={input} suggestedMonthly={usualMonthly} plan={plan} groups={groups} />
      {planned && (
        <Table minWidth={cols.reduce((sum, c) => sum + WIDTHS[c.key][0], 0)}>
          <thead>
            <tr>
              {cols.map((c) => (
                <Th
                  key={c.key}
                  className={WIDTHS[c.key][1]}
                  {...(TITLES[c.key] && { title: TITLES[c.key] })}
                  icon={
                    c.key === 'group' ? (
                      <TextGlyph />
                    ) : c.key === 'statusAfter' || c.key === 'buyInto' ? (
                      <SelectGlyph />
                    ) : (
                      <NumberGlyph />
                    )
                  }
                >
                  {c.key === 'monthly' ? `Each month × ${input.months}` : c.label}
                </Th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const p = plan.groups.get(r.group.id)!
              return (
                <Tr key={r.group.id}>
                  {line({
                    group: (
                      <Td className="max-w-0">
                        <Tag>{r.group.name}</Tag>
                      </Td>
                    ),
                    worth: (
                      <Td className="text-right">
                        <Money paise={r.value} />
                      </Td>
                    ),
                    target: <Td className="text-right">{bpsText(r.group.target)}</Td>,
                    share: <Td className="text-right">{bpsText(r.actualBps)}</Td>,
                    gap: (
                      <Td className="text-right tabular-nums">
                        {signed(gapAmount(r.value, targetAmount(total, r.group.target)))}
                      </Td>
                    ),
                    now: <Td className="text-right font-medium">{amount(p.now)}</Td>,
                    monthly: <Td className="text-right font-medium">{amount(p.monthly)}</Td>,
                    after: <Td className="text-right">{amount(p.after)}</Td>,
                    shareAfter: <Td className="text-right">{bpsText(p.endBps)}</Td>,
                    statusAfter: <Td>{STATUS[p.endStatus]}</Td>,
                    buyInto: buyInto(r.group),
                  })}
                </Tr>
              )
            })}
            <Tr>
              {line({
                group: <Td className="font-medium">Total</Td>,
                worth: (
                  <Td className="text-right font-medium">
                    <Money paise={total} />
                  </Td>
                ),
                target: <Td className="text-right text-muted">100%</Td>,
                now: (
                  <Td className="text-right font-medium">
                    <Money paise={input.lump} />
                  </Td>
                ),
                monthly: (
                  <Td className="text-right font-medium">
                    <Money paise={input.monthly} />
                  </Td>
                ),
                after: (
                  <Td className="text-right font-medium">
                    <Money paise={input.monthly} />
                  </Td>
                ),
              })}
            </Tr>
          </tbody>
        </Table>
      )}
    </div>
  )
}
