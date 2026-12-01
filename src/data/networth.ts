import type { Lines } from '../domain/networth'
import { netWorthSnapshotSchema, type NetWorthSnapshot, type WorthItem } from '../domain/types'
import { nowISO } from '../lib/ids'
import { db } from './db'
import { useMeta } from './hooks'
import { removeRecord, saveRecord } from './records'

const INVESTED_BEFORE_KEY = 'networth.investedBefore'

/**
 * Closes a month: freezes its figures. The id is the month, so closing again replaces it
 * rather than adding a second copy.
 */
export function saveSnapshot(
  month: string,
  lines: Lines,
  items: WorthItem[],
  totalInvested: number,
): Promise<NetWorthSnapshot> {
  return saveRecord(
    db.snapshots,
    netWorthSnapshotSchema,
    { month, lines, items, totalInvested, closedAt: nowISO() },
    month,
  )
}

/** Reopens a month by deleting its snapshot. */
export function reopenMonth(month: string): Promise<void> {
  return removeRecord(db.snapshots, month)
}

export function useInvestedBefore(): number | undefined {
  const meta = useMeta<number>(INVESTED_BEFORE_KEY)
  return meta ? (meta.value ?? 0) : undefined
}
