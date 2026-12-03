import {
  DEFAULT_STEADY_KEEP,
  REBALANCE_HORIZONS,
  STEADY_KEEP_OPTIONS,
  type RebalanceInput,
} from '../domain/rebalance'
import { allocationGroupSchema, type AllocationGroup } from '../domain/types'
import { db } from './db'
import { useMeta } from './hooks'
import { saveRecord } from './records'

/** The last plan's lump sum, monthly amount and horizon. A device setting, like other `meta`. */
const PLAN_KEY = 'rebalance.plan'

export function saveRebalanceInput(input: RebalanceInput): Promise<string> {
  return db.meta.put({ key: PLAN_KEY, value: input })
}

/** The saved plan inputs; null when none were saved yet, undefined while loading. */
export function useRebalanceInput(): RebalanceInput | null | undefined {
  const meta = useMeta<RebalanceInput>(PLAN_KEY)
  if (!meta) return undefined
  const v = meta.value
  if (!v || typeof v.lump !== 'number' || typeof v.monthly !== 'number') return null
  const months = (REBALANCE_HORIZONS as readonly number[]).includes(v.months) ? v.months : 6
  const keep = (STEADY_KEEP_OPTIONS as readonly number[]).includes(v.keep ?? -1)
    ? v.keep!
    : DEFAULT_STEADY_KEEP
  return {
    lump: Math.max(0, v.lump),
    monthly: Math.max(0, v.monthly),
    months,
    strategy: v.strategy === 'steady' ? 'steady' : 'fastest',
    keep,
    lumpSteady: v.lumpSteady === true,
  }
}

/** Picks the holding that gets a group's new money, or the biggest again with `undefined`. */
export function setGroupBuyHolding(
  groupId: string,
  holdingId: string | undefined,
): Promise<AllocationGroup> {
  return saveRecord(
    db.allocationGroups,
    allocationGroupSchema,
    { buyHoldingId: holdingId },
    groupId,
  )
}
