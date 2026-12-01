import { describe, expect, it } from 'vitest'
import { PLAN_AREA, TRANSACTIONS_AREA, activePage } from './areas'

describe('activePage', () => {
  it('picks the longest matching page', () => {
    expect(activePage(TRANSACTIONS_AREA, '/transactions')?.label).toBe('All')
    expect(activePage(TRANSACTIONS_AREA, '/transactions/inbox')?.label).toBe('Inbox')
    expect(activePage(TRANSACTIONS_AREA, '/transactions/reconcile')?.label).toBe('Reconcile')
  })

  it('keeps a transaction being edited under All', () => {
    expect(activePage(TRANSACTIONS_AREA, '/transactions/abc123')?.label).toBe('All')
  })

  it('counts the other paths a page owns', () => {
    expect(activePage(PLAN_AREA, '/plan/insurance')?.label).toBe('Recurring')
    expect(activePage(PLAN_AREA, '/plan/insurance/p1')?.label).toBe('Recurring')
  })

  it('does not match a path that only shares a prefix', () => {
    expect(activePage(PLAN_AREA, '/plan/budgetsx')).toBeUndefined()
  })
})
