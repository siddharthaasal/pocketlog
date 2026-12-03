import { useState } from 'react'
import { Select, TextInput } from '../../components/ui'
import { saveRebalanceInput } from '../../data/rebalance'
import { formatINR, paiseToInput, parseRupees } from '../../domain/money'
import {
  DEFAULT_STEADY_KEEP,
  REBALANCE_HORIZONS,
  STEADY_KEEP_OPTIONS,
  type RebalanceInput,
  type RebalancePlan,
  type RebalanceStrategy,
} from '../../domain/rebalance'
import type { AllocationGroup } from '../../domain/types'
import { cx } from '../../lib/cx'

const monthsText = (n: number) => `${n} ${n === 1 ? 'month' : 'months'}`
const points = (bps: number) => `${(Math.abs(bps) / 100).toFixed(1)} points`
const amountText = (paise: number) => (paise > 0 ? paiseToInput(paise) : '')

/**
 * Asks for the money you're ready to invest (now and each month) and over how long, and says
 * what that achieves. The amounts per group show as columns of the Allocation table.
 */
export function RebalanceBar({
  input,
  suggestedMonthly,
  plan,
  groups,
}: {
  input: RebalanceInput
  /** What went into holdings in an average recent month, offered when nothing was typed. */
  suggestedMonthly: number
  plan: RebalancePlan | null
  groups: readonly AllocationGroup[]
}) {
  const [lump, setLump] = useState(() => amountText(input.lump))
  const [monthly, setMonthly] = useState(() => amountText(input.monthly))
  const lumpPaise = lump.trim() === '' ? 0 : parseRupees(lump)
  const monthlyPaise = monthly.trim() === '' ? 0 : parseRupees(monthly)

  // Built from what is typed here, so a quick second change doesn't undo the first.
  const save = (next: Partial<RebalanceInput>) =>
    void saveRebalanceInput({
      ...input,
      lump: lumpPaise ?? input.lump,
      monthly: monthlyPaise ?? input.monthly,
      ...next,
    })
  const steady = input.strategy === 'steady'
  const keep = input.keep ?? DEFAULT_STEADY_KEEP

  return (
    <div className="space-y-3 rounded-lg border border-border bg-surface px-4 py-3">
      <div className="flex flex-wrap items-end gap-3">
        <Amount
          id="rebalance-lump"
          label="Invest now"
          value={lump}
          invalid={lumpPaise === null}
          onChange={(text) => {
            setLump(text)
            const paise = text.trim() === '' ? 0 : parseRupees(text)
            if (paise !== null) save({ lump: paise })
          }}
        />
        <Amount
          id="rebalance-monthly"
          label="Each month"
          value={monthly}
          invalid={monthlyPaise === null}
          onChange={(text) => {
            setMonthly(text)
            const paise = text.trim() === '' ? 0 : parseRupees(text)
            if (paise !== null) save({ monthly: paise })
          }}
        />
        <label className="grid gap-1 text-[12.5px] text-muted" htmlFor="rebalance-months">
          Over
          <Select
            id="rebalance-months"
            value={input.months}
            onChange={(e) => save({ months: Number(e.target.value) })}
            className="h-9 w-32 text-[14px]"
          >
            {REBALANCE_HORIZONS.map((n) => (
              <option key={n} value={n}>
                {monthsText(n)}
              </option>
            ))}
          </Select>
        </label>
        {suggestedMonthly > 0 && monthlyPaise !== suggestedMonthly && (
          <button
            type="button"
            className="h-9 text-[13px] text-muted underline hover:text-text"
            onClick={() => {
              setMonthly(paiseToInput(suggestedMonthly))
              save({ monthly: suggestedMonthly })
            }}
          >
            Use my usual {formatINR(suggestedMonthly)} a month
          </button>
        )}
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <Choice
          id="rebalance-strategy"
          label="Strategy"
          value={input.strategy ?? 'fastest'}
          onChange={(v) => save({ strategy: v as RebalanceStrategy })}
          options={[
            ['fastest', 'Fastest: all to the gaps'],
            ['steady', 'Steady: some to every group'],
          ]}
          className="w-60"
        />
        {steady && (
          <>
            <Choice
              id="rebalance-keep"
              label="Each month in the target split"
              value={String(keep)}
              onChange={(v) => save({ keep: Number(v) })}
              options={STEADY_KEEP_OPTIONS.map((k) => [String(k), `${k / 100}%`])}
              className="w-28"
            />
            <Choice
              id="rebalance-lump-way"
              label="Invest now goes"
              value={input.lumpSteady ? 'steady' : 'gaps'}
              onChange={(v) => save({ lumpSteady: v === 'steady' })}
              options={[
                ['gaps', 'All to the gaps'],
                ['steady', 'Same split as monthly'],
              ]}
              className="w-56"
            />
          </>
        )}
      </div>
      <p className="text-[13px] text-muted">
        {steady
          ? `Each month, ${keep / 100}% goes in your target split so every group keeps getting some (and its SIP keeps running); the rest goes to the groups furthest below target. ${input.lumpSteady ? 'What you invest now is split the same way.' : 'What you invest now goes to the gaps.'}`
          : 'All new money goes to the groups furthest below target until they catch up, so a group over target gets nothing for a while.'}
      </p>
      <Verdict input={input} plan={plan} groups={groups} />
    </div>
  )
}

function Choice({
  id,
  label,
  value,
  onChange,
  options,
  className,
}: {
  id: string
  label: string
  value: string
  onChange: (value: string) => void
  options: readonly (readonly [string, string])[]
  className?: string
}) {
  return (
    <label className="grid gap-1 text-[12.5px] text-muted" htmlFor={id}>
      {label}
      <Select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={cx('h-9 text-[14px]', className)}
      >
        {options.map(([v, text]) => (
          <option key={v} value={v}>
            {text}
          </option>
        ))}
      </Select>
    </label>
  )
}

function Amount({
  id,
  label,
  value,
  invalid,
  onChange,
}: {
  id: string
  label: string
  value: string
  invalid: boolean
  onChange: (text: string) => void
}) {
  return (
    <label className="grid gap-1 text-[12.5px] text-muted" htmlFor={id}>
      {label}
      <span className="relative">
        <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-[14px] text-muted">
          ₹
        </span>
        <TextInput
          id={id}
          inputMode="decimal"
          placeholder="0"
          value={value}
          aria-invalid={invalid}
          onChange={(e) => onChange(e.target.value)}
          className={cx('h-9 w-36 pl-7 text-right text-[14px]', invalid && 'text-negative')}
        />
      </span>
    </label>
  )
}

function Verdict({
  input,
  plan,
  groups,
}: {
  input: RebalanceInput
  plan: RebalancePlan | null
  groups: readonly AllocationGroup[]
}) {
  if (!plan) return null
  if (input.lump === 0 && input.monthly === 0) {
    return (
      <p className="text-[13px] text-muted">
        Enter what you can invest now or each month to see where it should go.
      </p>
    )
  }
  const { months } = input
  const off = groups.flatMap((g) => {
    const p = plan.groups.get(g.id)
    return p && p.endStatus !== 'on' ? [{ name: g.name, gap: p.endBps - g.target }] : []
  })
  const needText = plan.moneyNeeded === null ? '' : `${formatINR(plan.moneyNeeded)} of new money`

  const steady = input.strategy === 'steady'
  // With Steady, how much sooner putting everything into the gaps would get there.
  const compare =
    steady && plan.fastestMonths !== null && plan.fastestMonths !== plan.monthsNeeded
      ? ` Fastest would take ${monthsText(plan.fastestMonths)}.`
      : ''
  let head: string
  let detail: string
  let good = true
  if (plan.stuck.length > 0) {
    good = false
    head = `${plan.stuck.map((g) => g.name).join(', ')} ${plan.stuck.length === 1 ? 'has' : 'have'} a 0% target but still ${plan.stuck.length === 1 ? 'holds' : 'hold'} money, so investing alone can't get there.`
    detail = 'Only selling can empty a 0% group. The rest of the plan still applies.'
  } else if (plan.monthsNeeded === 0) {
    head = 'Investing now puts every group on target.'
    detail = `That takes ${needText}. After that, each month goes in the target split.`
  } else if (plan.monthsNeeded !== null && plan.monthsNeeded <= months) {
    head = `On target in ${monthsText(plan.monthsNeeded)}, without selling.`
    detail = steady
      ? `After that, each month goes in the target split.${compare}`
      : `Closing every gap takes ${needText}. After that, each month goes in the target split.`
  } else {
    const pace =
      plan.monthsNeeded === null
        ? `Exactly on target needs ${needText}.`
        : steady
          ? `Exactly on target takes ${monthsText(plan.monthsNeeded)} at this pace.${compare}`
          : `Exactly on target takes ${monthsText(plan.monthsNeeded)} at this pace (${needText}).`
    if (off.length === 0) {
      head = `In ${monthsText(months)}, every group ends within its band.`
      detail = pace
    } else {
      good = false
      head = `In ${monthsText(months)}, ${off
        .map((o) => `${o.name} is still ${points(o.gap)} ${o.gap > 0 ? 'over' : 'under'}`)
        .join('; ')}.`
      detail = pace
    }
  }
  const selling =
    (plan.stuck.length > 0 || plan.monthsNeeded === null || plan.monthsNeeded > months) &&
    plan.sellToday > 0

  return (
    <div className={cx('space-y-0.5 border-l-2 pl-3', good ? 'border-accent' : 'border-[#f08c00]')}>
      <p className="text-[14.5px] font-medium">{head}</p>
      <p className="text-[13px] text-muted">{detail}</p>
      {selling && (
        <p className="text-[13px] text-muted">
          Selling {formatINR(plan.sellToday)} from the groups over target would put every group on
          target today. Gains may be taxed, and units held under a year often carry an exit load.
        </p>
      )}
    </div>
  )
}
