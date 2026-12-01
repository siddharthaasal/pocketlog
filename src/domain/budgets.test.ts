import { describe, expect, it } from 'vitest'
import { budgetRows, monthProgress } from './budgets'
import type { Category } from './types'

const STAMP = '2026-11-01T00:00:00.000Z'
const category = (id: string, extra: Partial<Category> = {}): Category => ({
  id,
  name: id,
  type: 'expense',
  icon: 'tag',
  color: '#868e96',
  keywords: [],
  archived: false,
  createdAt: STAMP,
  updatedAt: STAMP,
  ...extra,
})

describe('budgetRows', () => {
  it('compares spending with each budget, most used first', () => {
    const rows = budgetRows(
      [
        category('food', { budget: 10_000_00 }),
        category('fuel', { budget: 2_000_00 }),
        category('fun', { budget: 5_000_00 }),
        category('none'),
        category('old', { budget: 1_00, archived: true }),
        category('salary', { type: 'income', budget: 1_00 }),
      ],
      [
        { categoryId: 'food', amount: 7_000_00 },
        { categoryId: 'fuel', amount: 2_500_00 },
        { categoryId: 'fun', amount: 4_000_00 },
        { categoryId: 'none', amount: 9_999_00 },
      ],
    )
    expect(rows.map((r) => [r.category.id, r.status])).toEqual([
      ['fuel', 'over'],
      ['fun', 'near'],
      ['food', 'ok'],
    ])
    expect(rows[0]).toMatchObject({ spent: 2_500_00, left: -500_00, used: 1.25 })
  })

  it('counts a budget with nothing spent as unused', () => {
    const [row] = budgetRows([category('food', { budget: 100_00 })], [])
    expect(row).toMatchObject({ spent: 0, left: 100_00, used: 0, status: 'ok' })
  })
})

describe('monthProgress', () => {
  it('is the share of the month gone by', () => {
    expect(monthProgress('2026-11', '2026-11-15')).toBe(0.5)
    expect(monthProgress('2026-02', '2026-02-28')).toBe(1)
    expect(monthProgress('2026-10', '2026-11-15')).toBe(1)
    expect(monthProgress('2026-12', '2026-11-15')).toBe(0)
  })
})
