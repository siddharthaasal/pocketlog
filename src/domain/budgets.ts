import type { CategoryTotal } from './summary'
import type { Category } from './types'

// ---------- Budgets ----------

/** A budget is flagged as close once this share of it is spent. */
export const BUDGET_WARN_AT = 0.8

export interface BudgetRow {
  category: Category
  /** Paise per month. */
  budget: number
  /** Net of refunds, so it can dip below zero. */
  spent: number
  /** budget − spent; negative once over. */
  left: number
  /** spent ÷ budget. */
  used: number
  status: 'ok' | 'near' | 'over'
}

/** Expense categories that have a budget, most used first, against a month's spending. */
export function budgetRows(
  categories: readonly Category[],
  spending: readonly CategoryTotal[],
): BudgetRow[] {
  const spent = new Map(spending.map((s) => [s.categoryId, s.amount]))
  return categories
    .filter((c) => c.type === 'expense' && !c.archived && !c.deletedAt && c.budget)
    .map((category) => {
      const budget = category.budget!
      const s = spent.get(category.id) ?? 0
      const used = s / budget
      const status = s > budget ? 'over' : used >= BUDGET_WARN_AT ? 'near' : 'ok'
      return { category, budget, spent: s, left: budget - s, used, status } as const
    })
    .sort((a, b) => b.used - a.used || a.category.name.localeCompare(b.category.name))
}

/**
 * How far through `month` the day `today` is, from 0 to 1: the share of the budget an even
 * pace would have used by now. 1 for past months, 0 for future ones.
 */
export function monthProgress(month: string, today: string): number {
  const current = today.slice(0, 7)
  if (month < current) return 1
  if (month > current) return 0
  const [y = 0, m = 1] = month.split('-').map(Number)
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate()
  return Number(today.slice(8, 10)) / days
}
