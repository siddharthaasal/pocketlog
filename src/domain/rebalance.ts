import {
  ALLOCATION_TOLERANCE_BPS,
  allowedGap,
  type AllocationRow,
  type HoldingRow,
} from './investments'
import type { AllocationGroup } from './types'

/*
 * Planning new money so the allocation groups come back to their targets without selling.
 * Fastest: new money goes to the group furthest below its target first ("water-filling").
 * Steady: part of the money goes in the target split, so every group keeps getting some, and
 * only the rest goes to the gaps; slower, but SIPs keep running everywhere. A lump sum is split
 * now and the rest of the horizon's money becomes one monthly split, after which the monthly
 * amount goes in the target split. Nothing guesses market returns: the plan is worked out again
 * from each month's values.
 */

/** Amounts are rounded to ₹100. */
export const REBALANCE_STEP = 100_00
/** Amounts under ₹500, a common SIP minimum, go to the biggest amount instead. */
export const REBALANCE_MIN_ORDER = 500_00
export const REBALANCE_HORIZONS = [1, 2, 3, 4, 5, 6, 9, 12, 18, 24, 36] as const
/** How much of the money Steady keeps in the target split, in basis points. */
export const STEADY_KEEP_OPTIONS = [2500, 5000, 7500] as const
export const DEFAULT_STEADY_KEEP = 5000

export type RebalanceStrategy = 'fastest' | 'steady'

export interface RebalanceInput {
  /** Paise to invest now. */
  lump: number
  /** Paise to invest each month. */
  monthly: number
  /** Months to spread the monthly plan over. */
  months: number
  /** Fastest when left out. */
  strategy?: RebalanceStrategy
  /** Steady only: the share of the money kept in the target split, in basis points. */
  keep?: number
  /** Steady only: whether the lump sum is split the Steady way too, rather than all to the gaps. */
  lumpSteady?: boolean
}

/**
 * Shares `money` among groups so the ones furthest below target are topped up first: finds the
 * level K at which the money runs out and gives each group max(0, target × K − worth). Groups
 * with a 0% target get nothing. More money never gives any group less.
 */
export function waterfill(
  values: readonly number[],
  targetsBps: readonly number[],
  money: number,
): number[] {
  const out = values.map(() => 0)
  if (money <= 0) return out
  const t = targetsBps.map((b) => b / 10000)
  const order = values
    .map((_, i) => i)
    .filter((i) => t[i]! > 0)
    .sort((a, b) => values[a]! / t[a]! - values[b]! / t[b]!)
  let sumV = 0
  let sumT = 0
  let level = 0
  let k = 0
  for (; k < order.length; k++) {
    const i = order[k]!
    sumV += values[i]!
    sumT += t[i]!
    level = (money + sumV) / sumT
    const next = order[k + 1]
    if (next === undefined || values[next]! / t[next]! >= level) break
  }
  for (const i of order.slice(0, k + 1)) out[i] = Math.max(0, t[i]! * level - values[i]!)
  return out
}

/**
 * Rounds amounts to whole steps while keeping their sum at `total`. Amounts under `min` move to
 * the biggest one, unless every amount is that small.
 */
export function roundAmounts(
  amounts: readonly number[],
  total: number,
  step = REBALANCE_STEP,
  min = REBALANCE_MIN_ORDER,
): number[] {
  const a = [...amounts]
  const given = a.filter((n) => n > 0).length
  const small = a.flatMap((n, i) => (n > 0 && n < min ? [i] : []))
  if (small.length > 0 && small.length < given) {
    const moved = small.reduce((sum, i) => sum + a[i]!, 0)
    for (const i of small) a[i] = 0
    const biggest = a.indexOf(Math.max(...a))
    a[biggest] = a[biggest]! + moved
  }
  const out = a.map((n) => Math.floor(n / step) * step)
  let left = Math.round(total) - out.reduce((sum, n) => sum + n, 0)
  const byRemainder = a
    .flatMap((n, i) => (n > 0 ? [{ i, rest: n - out[i]! }] : []))
    .sort((p, q) => q.rest - p.rest)
  for (const { i } of byRemainder) {
    if (left < step) break
    out[i] = out[i]! + step
    left -= step
  }
  if (left > 0 && out.length > 0) {
    const biggest = out.indexOf(Math.max(...out))
    out[biggest] = out[biggest]! + left
  }
  return out
}

/** Shares `money` with `keepBps` of it in the target split and the rest to the gaps. */
export function shareMoney(
  values: readonly number[],
  targetsBps: readonly number[],
  money: number,
  keepBps = 0,
): number[] {
  const kept = targetsBps.map((b) => (money * keepBps * b) / 10000 / 10000)
  const fill = waterfill(
    values.map((v, i) => v + kept[i]!),
    targetsBps,
    (money * (10000 - keepBps)) / 10000,
  )
  return kept.map((k, i) => k + fill[i]!)
}

export interface GroupPlan {
  /** Paise to invest now, from the lump sum. */
  now: number
  /** Paise to invest each month during the horizon. */
  monthly: number
  /** Paise each month after the horizon: the target split. */
  after: number
  /** Share of the groups' total at the end of the horizon, in basis points. */
  endBps: number
  endStatus: 'over' | 'under' | 'on'
}

export interface RebalancePlan {
  /** By group id. */
  groups: Map<string, GroupPlan>
  /** New money that puts every group exactly on target; null when only selling can. */
  moneyNeeded: number | null
  /** Months at this pace to be exactly on target: 0 when the lump sum is enough, null if never. */
  monthsNeeded: number | null
  /** The same with Fastest, to compare against Steady. */
  fastestMonths: number | null
  /** 0% groups that still hold money, which only selling can empty. */
  stuck: AllocationGroup[]
  /** Paise to sell to be on target today instead, with the lump sum invested too. */
  sellToday: number
}

/**
 * Plans new money across the groups in `mix` (the No group row is ignored). Null when there are
 * no groups or their targets don't add up to 100%.
 */
export function rebalancePlan(
  mix: readonly AllocationRow[],
  input: RebalanceInput,
  tolerance = ALLOCATION_TOLERANCE_BPS,
): RebalancePlan | null {
  const rows = mix.filter((r): r is AllocationRow & { group: AllocationGroup } => !!r.group)
  if (rows.length === 0) return null
  const targets = rows.map((r) => r.group.target)
  if (targets.reduce((a, b) => a + b, 0) !== 10000) return null
  const values = rows.map((r) => r.value)
  const total = values.reduce((a, b) => a + b, 0)
  const months = Math.max(1, Math.round(input.months))
  const lump = Math.max(0, input.lump)
  const monthly = Math.max(0, input.monthly)

  const steady = input.strategy === 'steady'
  const keep = steady
    ? Math.min(9900, Math.max(0, Math.round(input.keep ?? DEFAULT_STEADY_KEEP)))
    : 0
  const lumpKeep = steady && input.lumpSteady ? keep : 0

  const nowRaw = shareMoney(values, targets, lump, lumpKeep)
  const afterNow = values.map((v, i) => v + nowRaw[i]!)
  // Every month is split the same way, so the horizon's money can be shared all at once.
  const horizonRaw = shareMoney(afterNow, targets, monthly * months, keep)
  const now = roundAmounts(nowRaw, lump)
  const during = roundAmounts(
    horizonRaw.map((x) => x / months),
    monthly,
  )
  const after = roundAmounts(
    targets.map((b) => (monthly * b) / 10000),
    monthly,
  )

  const end = values.map((v, i) => v + now[i]! + during[i]! * months)
  const endTotal = end.reduce((a, b) => a + b, 0)
  const groups = new Map<string, GroupPlan>()
  rows.forEach((r, i) => {
    const endBps = endTotal === 0 ? 0 : Math.round((end[i]! / endTotal) * 10000)
    const gap = endBps - r.group.target
    const allowed = allowedGap(r.group.target, tolerance)
    groups.set(r.group.id, {
      now: now[i]!,
      monthly: during[i]!,
      after: after[i]!,
      endBps,
      endStatus: gap > allowed ? 'over' : gap < -allowed ? 'under' : 'on',
    })
  })

  const stuck = rows.filter((r) => r.group.target === 0 && r.value > 0).map((r) => r.group)
  /** The highest worth ÷ target: the total at which every group would be on target. */
  const level = (vs: readonly number[]) =>
    Math.max(...vs.map((v, i) => (targets[i]! > 0 ? v / (targets[i]! / 10000) : 0)))
  const moneyNeeded =
    stuck.length > 0 ? null : Math.max(0, Math.ceil((level(values) - total) / 100) * 100)

  /**
   * Months until every group is exactly on target. Each month adds `monthly` to the total but
   * only the share not kept in the target split closes the gap, since the kept part raises every
   * group's worth ÷ target by the same amount.
   */
  const monthsAt = (lumpShares: readonly number[], keepBps: number) => {
    if (stuck.length > 0) return null
    const short = level(values.map((v, i) => v + lumpShares[i]!)) - (total + lump)
    if (short <= REBALANCE_STEP) return 0
    const pace = (monthly * (10000 - keepBps)) / 10000
    return pace > 0 ? Math.ceil(short / pace - 1e-9) : null
  }
  const monthsNeeded = monthsAt(nowRaw, keep)
  const fastestMonths = steady ? monthsAt(waterfill(values, targets, lump), 0) : monthsNeeded

  const sold = values.map((v, i) => Math.max(0, v - ((total + lump) * targets[i]!) / 10000))
  const sellToday = Math.round(sold.reduce((a, b) => a + b, 0) / REBALANCE_STEP) * REBALANCE_STEP

  return { groups, moneyNeeded, monthsNeeded, fastestMonths, stuck, sellToday }
}

/**
 * The holding a group's new money goes to: the one chosen on the group if it is still there,
 * otherwise the biggest. `members` are the group's holdings.
 */
export function receivingHolding(
  group: AllocationGroup,
  members: readonly HoldingRow[],
): HoldingRow | undefined {
  const live = members.filter((r) => !r.holding.archived)
  return (
    live.find((r) => r.holding.id === group.buyHoldingId) ??
    [...live].sort((a, b) => b.value - a.value)[0]
  )
}

/** The average put into holdings over the last few full months, to suggest a monthly amount. */
export function averageMonthly(amounts: readonly number[]): number {
  if (amounts.length === 0) return 0
  const avg = amounts.reduce((a, b) => a + b, 0) / amounts.length
  return Math.round(avg / REBALANCE_STEP) * REBALANCE_STEP
}
