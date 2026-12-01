import {
  useAccounts,
  useAllTransactions,
  useBalances,
  useHoldings,
  useValuations,
} from '../../data/hooks'
import { useEmergencyTarget, type EmergencyTarget } from '../../data/networth'
import {
  emergencyCover,
  emergencyHoldings,
  savingsBalance,
  type EmergencyCover,
} from '../../domain/budgets'
import { holdingRows, type HoldingRow } from '../../domain/investments'
import { currentMonth } from '../../lib/dates'

export interface EmergencyFund {
  target: EmergencyTarget
  /** Savings accounts today. */
  savings: number
  /** Holdings marked as emergency money, like a liquid fund. */
  kept: HoldingRow[]
  inHoldings: number
  cover: EmergencyCover & { months: number }
  reached: boolean
  /** About how much more reaches the target, in whole rupees. */
  short: number
}

/**
 * How long your savings would last at your usual spending, against the target you chose.
 * Undefined while loading, null until there is a full month of spending to measure against.
 */
export function useEmergencyFund(): EmergencyFund | null | undefined {
  const accounts = useAccounts()
  const balances = useBalances()
  const transactions = useAllTransactions()
  const holdings = useHoldings()
  const valuations = useValuations()
  const target = useEmergencyTarget()
  if (!accounts || !balances || !transactions || !holdings || !valuations || target === undefined) {
    return undefined
  }
  const savings = savingsBalance(accounts, balances)
  const kept = emergencyHoldings(holdingRows(holdings, valuations))
  const inHoldings = kept.reduce((sum, r) => sum + r.value, 0)
  const cover = emergencyCover(savings + inHoldings, transactions, currentMonth())
  if (cover.months === null) return null
  return {
    target,
    savings,
    kept,
    inHoldings,
    cover: { ...cover, months: cover.months },
    reached: cover.months >= target,
    short: Math.ceil(Math.max(0, target * cover.monthlySpend - cover.savings) / 100) * 100,
  }
}

export const monthsText = (n: number) =>
  `${n.toFixed(1)} ${n >= 0.95 && n < 1.05 ? 'month' : 'months'}`
