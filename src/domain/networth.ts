import { shiftMonth } from '../lib/dates'
import { balanceOn } from './balances'
import { lastDayOf, valuationAt } from './investments'
import { balanceAt } from './loans'
import { monthlyTotals } from './analytics'
import {
  NET_WORTH_BUCKETS,
  type Account,
  type HoldingKind,
  type Holding,
  type Loan,
  type LoanBalance,
  type NetWorthBucket,
  type NetWorthSnapshot,
  type Transaction,
  type Valuation,
  type WorthGroup,
  type WorthItem,
} from './types'

export type Lines = Record<NetWorthBucket, number>

export const emptyLines = (): Lines =>
  Object.fromEntries(NET_WORTH_BUCKETS.map((b) => [b, 0])) as Lines

export const BUCKET_LABELS: Record<NetWorthBucket, string> = {
  savings: 'Savings accounts',
  fd: 'Fixed deposits',
  mutual_fund: 'Mutual funds',
  stock: 'Stocks and ETFs',
  epf: 'EPF',
  ppf: 'PPF',
  nps: 'NPS',
  gold: 'Gold',
  crypto: 'Crypto',
  property: 'Property',
  other_assets: 'Other assets',
  money_lent: 'Money lent',
  home_loan: 'Home loan',
  other_loans: 'Other loans',
  card_dues: 'Credit card dues',
}

/** Buckets that are things you own, and buckets that are things you owe. */
export const ASSET_BUCKETS: readonly NetWorthBucket[] = [
  'savings',
  'fd',
  'mutual_fund',
  'stock',
  'epf',
  'ppf',
  'nps',
  'gold',
  'crypto',
  'property',
  'other_assets',
  'money_lent',
]
export const LIABILITY_BUCKETS: readonly NetWorthBucket[] = [
  'home_loan',
  'other_loans',
  'card_dues',
]

/** What the tracker counts as "investments": everything held for growth, not cash, property or loans. */
export const INVESTMENT_BUCKETS: readonly NetWorthBucket[] = [
  'fd',
  'mutual_fund',
  'stock',
  'epf',
  'ppf',
  'nps',
  'gold',
  'crypto',
]

const BUCKET_OF_KIND: Record<HoldingKind, NetWorthBucket> = {
  mutual_fund: 'mutual_fund',
  stock: 'stock',
  etf: 'stock',
  fd: 'fd',
  bond: 'other_assets',
  gold: 'gold',
  ppf: 'ppf',
  epf: 'epf',
  nps: 'nps',
  crypto: 'crypto',
  property: 'property',
  other: 'other_assets',
}
export const bucketOfKind = (kind: HoldingKind) => BUCKET_OF_KIND[kind]

export interface Summary {
  assets: number
  liabilities: number
  netWorth: number
  investments: number
}

export function summarizeLines(lines: Lines): Summary {
  const sum = (buckets: readonly NetWorthBucket[]) =>
    buckets.reduce((total, b) => total + (lines[b] ?? 0), 0)
  const assets = sum(ASSET_BUCKETS)
  const liabilities = sum(LIABILITY_BUCKETS)
  return {
    assets,
    liabilities,
    netWorth: assets - liabilities,
    investments: sum(INVESTMENT_BUCKETS),
  }
}

export interface Sources {
  accounts: readonly Account[]
  transactions: readonly Transaction[]
  holdings: readonly Holding[]
  valuations: readonly Valuation[]
  loans: readonly Loan[]
  loanBalances: readonly LoanBalance[]
}

export const WORTH_GROUP_LABELS: Record<WorthGroup, string> = {
  accounts: 'Accounts',
  investments: 'Investments',
  other: 'Property and other assets',
  lent: 'Money lent',
  cards: 'Credit cards',
  loans: 'Loans',
}

const GROUP_OF_BUCKET: Record<NetWorthBucket, WorthGroup> = {
  savings: 'accounts',
  fd: 'investments',
  mutual_fund: 'investments',
  stock: 'investments',
  epf: 'investments',
  ppf: 'investments',
  nps: 'investments',
  gold: 'investments',
  crypto: 'investments',
  property: 'other',
  other_assets: 'other',
  money_lent: 'lent',
  home_loan: 'loans',
  other_loans: 'loans',
  card_dues: 'cards',
}

/**
 * Lines for a month closed before items were kept: one per bucket that has a figure, so the
 * table can still show where the total came from.
 */
export function itemsFromLines(lines: Partial<Lines>): WorthItem[] {
  return NET_WORTH_BUCKETS.flatMap((b) => {
    const value = lines[b] ?? 0
    if (value === 0) return []
    const paise = LIABILITY_BUCKETS.includes(b) ? -value : value
    return [{ group: GROUP_OF_BUCKET[b], id: b, name: BUCKET_LABELS[b], paise }]
  })
}

export interface Computed {
  lines: Lines
  /** Every account, holding and loan behind the lines, biggest first within each group. */
  items: WorthItem[]
  /** Put into investment holdings by that month, from valuations (property and other assets excluded). */
  invested: number
  /** Holdings with no value entered for exactly this month (carried forward or missing). */
  staleHoldings: Holding[]
  /** Active loans with no balance entered for exactly this month. */
  staleLoans: Loan[]
}

/**
 * Fills every net worth line for `month` from what PocketLog already knows. The person can
 * still change any figure before closing the month.
 */
export function computeLines(month: string, s: Sources): Computed {
  const lines = emptyLines()
  const items: WorthItem[] = []
  const end = lastDayOf(month)

  for (const a of s.accounts) {
    // Money in an investment account is counted at its value in Investments instead.
    if (a.deletedAt || a.type === 'investment') continue
    const balance = balanceOn(a, s.transactions, end)
    const card = a.type === 'credit_card'
    // What a card is owed is a due; a card in credit (paid more than spent) is money you have.
    if (card && balance < 0) lines.card_dues -= balance
    else lines.savings += balance
    if (a.archived && balance === 0) continue
    items.push({ group: card ? 'cards' : 'accounts', id: a.id, name: a.name, paise: balance })
  }

  const staleHoldings: Holding[] = []
  let invested = 0
  for (const h of s.holdings) {
    if (h.deletedAt) continue
    const v = valuationAt(h.id, s.valuations, month)
    const exact = v?.month === month
    // A sold or closed holding only counts in months it actually has a value.
    if (!v || (h.archived && !exact)) continue
    if (!exact) staleHoldings.push(h)
    const bucket = bucketOfKind(h.kind)
    lines[bucket] += v.value
    items.push({
      group: GROUP_OF_BUCKET[bucket],
      id: h.id,
      name: h.name,
      paise: v.value,
      ...(!exact && { asOf: v.month }),
    })
    // Growth compares investments with what went into them, so property and other assets
    // (which aren't counted as investments) must not count towards what was put in.
    if (INVESTMENT_BUCKETS.includes(bucket)) invested += v.invested
  }

  const staleLoans: Loan[] = []
  for (const l of s.loans) {
    if (l.deletedAt) continue
    const b = balanceAt(l.id, s.loanBalances, month)
    const exact = b?.month === month
    if (l.active && !exact) staleLoans.push(l)
    if (!b || (!l.active && !exact)) continue
    const owed = l.direction === 'owed'
    if (owed) lines.money_lent += b.outstanding
    else if (l.kind === 'home') lines.home_loan += b.outstanding
    else lines.other_loans += b.outstanding
    items.push({
      group: owed ? 'lent' : 'loans',
      id: l.id,
      name: l.name,
      paise: owed ? b.outstanding : -b.outstanding,
      ...(!exact && { asOf: b.month }),
    })
  }

  items.sort((a, b) => Math.abs(b.paise) - Math.abs(a.paise))
  return { lines, items, invested, staleHoldings, staleLoans }
}

export interface SnapshotRow {
  month: string
  lines: Lines
  summary: Summary
  /** Net worth change from the previous closed month, or null for the first. */
  change: number | null
  totalInvested: number
  /** Value of investments minus everything put in. */
  growth: number
}

/** Snapshots oldest first, with the change from one to the next. */
export function snapshotRows(snapshots: readonly NetWorthSnapshot[]): SnapshotRow[] {
  const sorted = snapshots
    .filter((s) => !s.deletedAt)
    .sort((a, b) => a.month.localeCompare(b.month))
  return sorted.map((snap, i) => {
    const lines = { ...emptyLines(), ...snap.lines }
    const summary = summarizeLines(lines)
    const before = sorted[i - 1]
    return {
      month: snap.month,
      lines,
      summary,
      change: before
        ? summary.netWorth - summarizeLines({ ...emptyLines(), ...before.lines }).netWorth
        : null,
      totalInvested: snap.totalInvested,
      growth: summary.investments - snap.totalInvested,
    }
  })
}

/** Net worth now compared with `monthsBack` months earlier. Null when that month wasn't closed. */
export function changeOver(rows: readonly SnapshotRow[], monthsBack: number): number | null {
  const latest = rows[rows.length - 1]
  if (!latest) return null
  const earlier = rows.find((r) => r.month === shiftMonth(latest.month, -monthsBack))
  return earlier ? latest.summary.netWorth - earlier.summary.netWorth : null
}

export interface SavingsRate {
  /** 0 to 1 (can be negative), or null when there was no income. */
  rate: number | null
  /** Months that had any income or spending. */
  months: number
}

/** Saved ÷ earned over the last `count` months, from transactions (refunds already netted). */
export function savingsRate(
  transactions: readonly Transaction[],
  endMonth: string,
  count = 12,
): SavingsRate {
  const totals = monthlyTotals(transactions, endMonth, count).filter(
    (m) => m.income > 0 || m.expense > 0,
  )
  const income = totals.reduce((s, m) => s + m.income, 0)
  const net = totals.reduce((s, m) => s + m.net, 0)
  return { rate: income > 0 ? net / income : null, months: totals.length }
}
