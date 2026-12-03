import { describe, expect, it } from 'vitest'
import { allocation, holdingRows } from './investments'
import {
  averageMonthly,
  rebalancePlan,
  receivingHolding,
  roundAmounts,
  waterfill,
} from './rebalance'
import type { AllocationGroup, Holding, Valuation } from './types'

// Made-up figures, the same sample as the planner proposal.
const STAMP = '2026-11-01T00:00:00.000Z'
const group = (id: string, target: number, order: number, extra: Partial<AllocationGroup> = {}) =>
  ({ id, name: id, target, order, createdAt: STAMP, updatedAt: STAMP, ...extra }) as AllocationGroup
const holding = (id: string, groupId?: string): Holding =>
  ({
    id,
    name: id,
    kind: 'mutual_fund',
    assetClass: 'equity',
    archived: false,
    createdAt: STAMP,
    updatedAt: STAMP,
    ...(groupId && { groupId }),
  }) as Holding
const val = (holdingId: string, value: number): Valuation =>
  ({
    id: `${holdingId}-2026-11`,
    holdingId,
    month: '2026-11',
    invested: value,
    value,
    createdAt: STAMP,
    updatedAt: STAMP,
  }) as Valuation

const SAMPLE: [string, number, number][] = [
  ['nifty', 3500, 4_76_500_00],
  ['flexi', 2000, 2_88_000_00],
  ['sp500', 1500, 1_12_000_00],
  ['midsmall', 1500, 1_96_000_00],
  ['gold', 1000, 1_02_000_00],
  ['debt', 500, 58_000_00],
]
const groups = SAMPLE.map(([id, target], i) => group(id, target, i))
const rows = holdingRows(
  [...SAMPLE.map(([id]) => holding(`${id}-fund`, id)), holding('ppf')],
  [...SAMPLE.map(([id, , value]) => val(`${id}-fund`, value)), val('ppf', 1_74_000_00)],
)
const mix = allocation(rows, groups).rows
const field = (plan: ReturnType<typeof rebalancePlan>, key: 'now' | 'monthly' | 'after') =>
  SAMPLE.map(([id]) => plan!.groups.get(id)![key] / 100)

describe('waterfill', () => {
  it('tops up the group furthest below target first', () => {
    const values = SAMPLE.map(([, , v]) => v)
    const targets = SAMPLE.map(([, t]) => t)
    const x = waterfill(values, targets, 50_000_00)
    expect(x.map((n) => Math.round(n / 100))).toEqual([0, 0, 46_400, 0, 3_600, 0])
  })

  it('lands every group exactly on target once there is enough money', () => {
    const x = waterfill([60_00, 20_00], [5000, 5000], 40_00)
    expect(x).toEqual([0, 40_00])
    expect(waterfill([60_00, 20_00], [5000, 5000], 60_00)).toEqual([10_00, 50_00])
  })

  it('never gives a 0% group anything, and never gives less for more money', () => {
    const values = [10_00, 0, 5_00]
    const targets = [5000, 0, 5000]
    expect(waterfill(values, targets, 100_00)[1]).toBe(0)
    const small = waterfill(values, targets, 3_00)
    const big = waterfill(values, targets, 9_00)
    big.forEach((n, i) => expect(n).toBeGreaterThanOrEqual(small[i]!))
  })
})

describe('roundAmounts', () => {
  it('rounds to ₹100 and still adds up to the total', () => {
    const out = roundAmounts(
      [8_750_00, 5_000_00, 3_750_00, 3_750_00, 2_500_00, 1_250_00],
      25_000_00,
    )
    expect(out.map((n) => n / 100)).toEqual([8_800, 5_000, 3_800, 3_700, 2_500, 1_200])
  })

  it('moves amounts under the minimum to the biggest one', () => {
    expect(roundAmounts([9_700_00, 300_00], 10_000_00)).toEqual([10_000_00, 0])
    // Unless every amount is that small.
    expect(roundAmounts([200_00, 100_00], 300_00)).toEqual([200_00, 100_00])
  })
})

describe('rebalancePlan', () => {
  it('splits a lump sum and a monthly amount over the horizon, then goes back to the targets', () => {
    const plan = rebalancePlan(mix, { lump: 50_000_00, monthly: 25_000_00, months: 6 })!
    expect(field(plan, 'now')).toEqual([0, 0, 46_400, 0, 3_600, 0])
    expect(field(plan, 'monthly')).toEqual([4_000, 0, 9_400, 3_100, 6_200, 2_300])
    expect(field(plan, 'after')).toEqual([8_800, 5_000, 3_800, 3_700, 2_500, 1_200])
    // PPF is in no group, so it plays no part.
    expect(plan.moneyNeeded).toBe(2_07_500_00)
    expect(plan.monthsNeeded).toBe(7)
    expect(plan.groups.get('flexi')).toMatchObject({ endBps: 2010, endStatus: 'on' })
    expect([...plan.groups.values()].every((g) => g.endStatus === 'on')).toBe(true)
    expect(plan.stuck).toEqual([])
    // Selling Nifty, Flexi and Mid & Small down to target with ₹50,000 added.
    expect(plan.sellToday).toBe(62_800_00)
  })

  it('keeps buying every group with Steady, and says how much longer it takes', () => {
    const steady = { lump: 50_000_00, monthly: 25_000_00, months: 6, strategy: 'steady' as const }
    const plan = rebalancePlan(mix, { ...steady, keep: 5000 })!
    // The lump sum still goes to the gaps.
    expect(field(plan, 'now')).toEqual([0, 0, 46_400, 0, 3_600, 0])
    // Half of each month in the target split, the rest to the groups furthest below.
    expect(field(plan, 'monthly')).toEqual([4_400, 2_500, 8_400, 2_200, 5_600, 1_900])
    expect(field(plan, 'after')).toEqual([8_800, 5_000, 3_800, 3_700, 2_500, 1_200])
    // Flexi Cap keeps getting ₹2,500 a month, so it takes longer to shrink to 20%.
    expect(plan.monthsNeeded).toBe(13)
    expect(plan.fastestMonths).toBe(7)
    expect(rebalancePlan(mix, { ...steady, keep: 7500 })!.monthsNeeded).toBe(26)
  })

  it('splits the lump sum the Steady way too when asked', () => {
    const plan = rebalancePlan(mix, {
      lump: 50_000_00,
      monthly: 25_000_00,
      months: 6,
      strategy: 'steady',
      keep: 5000,
      lumpSteady: true,
    })!
    expect(field(plan, 'now')).toEqual([8_800, 5_000, 28_800, 3_700, 2_500, 1_200])
  })

  it('says when the lump sum alone is enough, or when monthly money never gets there', () => {
    expect(rebalancePlan(mix, { lump: 3_00_000_00, monthly: 0, months: 6 })!.monthsNeeded).toBe(0)
    expect(rebalancePlan(mix, { lump: 10_000_00, monthly: 0, months: 6 })!.monthsNeeded).toBeNull()
  })

  it('flags a 0% group that still holds money, which only selling can fix', () => {
    const zero = [group('main', 10000, 0), group('old', 0, 1)]
    const r = holdingRows(
      [holding('a', 'main'), holding('b', 'old')],
      [val('a', 90_00), val('b', 10_00)],
    )
    const plan = rebalancePlan(allocation(r, zero).rows, { lump: 0, monthly: 1_000_00, months: 3 })!
    expect(plan.stuck.map((g) => g.id)).toEqual(['old'])
    expect(plan.moneyNeeded).toBeNull()
    expect(plan.monthsNeeded).toBeNull()
  })

  it('needs groups whose targets add up to 100%', () => {
    expect(rebalancePlan([], { lump: 1_00, monthly: 0, months: 1 })).toBeNull()
    const half = [group('a', 5000, 0)]
    expect(
      rebalancePlan(allocation([], half).rows, { lump: 1_00, monthly: 0, months: 1 }),
    ).toBeNull()
  })
})

describe('receivingHolding', () => {
  const members = holdingRows(
    [holding('uti', 'nifty'), holding('hdfc', 'nifty')],
    [val('uti', 4_00_000_00), val('hdfc', 70_000_00)],
  )

  it('is the chosen holding, or the biggest when none is chosen or it is gone', () => {
    expect(receivingHolding(group('nifty', 3500, 0), members)?.holding.id).toBe('uti')
    const chosen = group('nifty', 3500, 0, { buyHoldingId: 'hdfc' })
    expect(receivingHolding(chosen, members)?.holding.id).toBe('hdfc')
    const gone = group('nifty', 3500, 0, { buyHoldingId: 'sold' })
    expect(receivingHolding(gone, members)?.holding.id).toBe('uti')
  })
})

describe('averageMonthly', () => {
  it('averages and rounds to ₹100', () => {
    expect(averageMonthly([25_000_00, 24_000_00, 26_120_00])).toBe(25_000_00)
    expect(averageMonthly([])).toBe(0)
  })
})
