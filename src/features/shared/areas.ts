/** One page of an area, shown as a tab under the area's heading. */
export interface AreaPage {
  href: string
  label: string
  /** Other paths that belong to this page, like Insurance under Recurring. */
  also?: readonly string[]
  /** The page follows the month in the URL, so its tab link keeps `?month=`. */
  monthly?: boolean
}

export interface Area {
  href: string
  label: string
  pages: readonly AreaPage[]
}

export const TRANSACTIONS_AREA: Area = {
  href: '/transactions',
  label: 'Transactions',
  pages: [
    { href: '/transactions', label: 'All' },
    { href: '/transactions/inbox', label: 'Inbox' },
    { href: '/transactions/reconcile', label: 'Reconcile' },
  ],
}

export const PLAN_AREA: Area = {
  href: '/plan',
  label: 'Plan',
  pages: [
    { href: '/plan/budgets', label: 'Budgets', monthly: true },
    { href: '/plan/allocation', label: 'Allocation' },
    { href: '/plan/emergency-fund', label: 'Emergency fund' },
    { href: '/plan/subscriptions', label: 'Recurring', also: ['/plan/insurance'] },
  ],
}

export const WEALTH_AREA: Area = {
  href: '/wealth',
  label: 'Wealth',
  pages: [
    { href: '/wealth/net-worth', label: 'Net worth', monthly: true },
    { href: '/wealth/investments', label: 'Investments', monthly: true },
    { href: '/wealth/loans', label: 'Loans', monthly: true },
  ],
}

const under = (location: string, path: string) =>
  location === path || location.startsWith(`${path}/`)

/** The page of `area` that `location` is on: the longest matching path wins. */
export function activePage(area: Area, location: string): AreaPage | undefined {
  let best: AreaPage | undefined
  let bestLength = -1
  for (const page of area.pages) {
    for (const path of [page.href, ...(page.also ?? [])]) {
      if (under(location, path) && path.length > bestLength) {
        best = page
        bestLength = path.length
      }
    }
  }
  return best
}
