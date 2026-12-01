import { useLiveQuery } from 'dexie-react-hooks'
import { LAST_BACKUP_KEY } from '../../data/backup'
import { db } from '../../data/db'
import {
  useAccountBalances,
  useAccounts,
  useAllocationGroups,
  useAllTransactions,
  useHoldings,
  useMeta,
  usePolicies,
  useReviewQueue,
  useSnapshots,
  useSubscriptions,
  useValuations,
} from '../../data/hooks'
import { findDrift } from '../../domain/balances'
import { allocation, holdingRows } from '../../domain/investments'
import { renewalsDue } from '../../domain/recurring'
import { currentMonth, formatMonth, shiftMonth, todayISO } from '../../lib/dates'
import { daysSince, describeDaysAgo } from '../../lib/relative'

/** Browser storage can be cleared by iOS; nudge for a backup once a week. */
export const BACKUP_REMINDER_DAYS = 7

/** One thing on Home that wants a decision from you, linking to where it is dealt with. */
export interface Alert {
  key: string
  href: string
  text: string
  /** A count on the right, like entries to review. */
  count?: number
  /** An amount on the right, in paise. */
  paise?: number
  urgent?: boolean
}

/** Alerts sorted by the card they sit under on Home. */
export interface HomeAlerts {
  accounts: Alert[]
  wealth: Alert[]
  month: Alert[]
  housekeeping: Alert[]
}

/** Everything that needs you, sorted by the figure it is about. Undefined while loading. */
export function useHomeAlerts(): HomeAlerts | undefined {
  const review = useReviewQueue()
  const accounts = useAccounts()
  const transactions = useAllTransactions()
  const checkpoints = useAccountBalances()
  const subscriptions = useSubscriptions()
  const policies = usePolicies()
  const snapshots = useSnapshots()
  const holdings = useHoldings()
  const valuations = useValuations()
  const groups = useAllocationGroups()
  const lastBackup = useMeta<string>(LAST_BACKUP_KEY)
  const transactionCount = useLiveQuery(() => db.transactions.count())

  if (
    !review ||
    !accounts ||
    !transactions ||
    !checkpoints ||
    !subscriptions ||
    !policies ||
    !snapshots ||
    !holdings ||
    !valuations ||
    !groups ||
    !lastBackup ||
    transactionCount === undefined
  ) {
    return undefined
  }

  const alerts: HomeAlerts = { accounts: [], wealth: [], month: [], housekeeping: [] }

  const drift = findDrift(accounts, transactions, checkpoints).length
  if (drift > 0) {
    alerts.accounts.push({
      key: 'drift',
      href: '/accounts',
      text: `${drift === 1 ? '1 account doesn’t' : `${drift} accounts don’t`} match the bank`,
      urgent: true,
    })
  }

  // Only once you track net worth: a month that ended without being closed.
  const live = snapshots.filter((s) => !s.deletedAt)
  const lastMonth = shiftMonth(currentMonth(), -1)
  if (live.length > 0 && !live.some((s) => s.month === lastMonth)) {
    alerts.wealth.push({
      key: 'close',
      href: `/wealth/net-worth?month=${lastMonth}`,
      text: `Close ${formatMonth(lastMonth).split(' ')[0]} to keep a record`,
    })
  }

  const offTarget =
    groups.length === 0
      ? 0
      : allocation(
          holdingRows(holdings, valuations).filter((r) => !r.holding.archived),
          groups,
        ).rows.filter((r) => r.status === 'over' || r.status === 'under').length
  if (offTarget > 0) {
    alerts.wealth.push({
      key: 'allocation',
      href: '/plan/allocation',
      text: `${offTarget} allocation group${offTarget === 1 ? ' is' : 's are'} off target`,
    })
  }

  const due = renewalsDue(subscriptions, policies, todayISO())
  if (due.length > 0) {
    const overdue = due.filter((d) => d.overdue).length
    alerts.month.push({
      key: 'renewals',
      href: due.every((d) => d.kind === 'policy') ? '/plan/insurance' : '/plan/subscriptions',
      text:
        overdue > 0
          ? `${overdue} renewal${overdue === 1 ? '' : 's'} overdue${due.length > overdue ? `, ${due.length - overdue} more in 2 weeks` : ''}`
          : `${due.length} renewal${due.length === 1 ? '' : 's'} in 2 weeks`,
      paise: due.reduce((sum, d) => sum + d.paise, 0),
      urgent: overdue > 0,
    })
  }

  if (review.length > 0) {
    alerts.housekeeping.push({
      key: 'siri',
      href: '/transactions/inbox',
      text: review.length === 1 ? 'Siri entry to review' : 'Siri entries to review',
      count: review.length,
    })
  }

  const backupDays = lastBackup.value ? daysSince(lastBackup.value) : null
  if (transactionCount > 0 && (backupDays === null || backupDays >= BACKUP_REMINDER_DAYS)) {
    alerts.housekeeping.push({
      key: 'backup',
      href: '/settings/data',
      text: backupDays === null ? 'No backup yet' : `Last backup ${describeDaysAgo(backupDays)}`,
    })
  }

  return alerts
}
