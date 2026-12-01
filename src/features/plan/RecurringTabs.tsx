import { useLocation } from 'wouter'
import { ViewTabs } from '../../components/table'
import { usePolicies, useSubscriptions } from '../../data/hooks'

type View = 'subscriptions' | 'insurance'

/** Recurring is one page in Plan with two views: what you subscribe to, and what insures you. */
export function RecurringTabs() {
  const [location, navigate] = useLocation()
  const subscriptions = useSubscriptions()
  const policies = usePolicies()
  return (
    <ViewTabs<View>
      value={location.startsWith('/plan/insurance') ? 'insurance' : 'subscriptions'}
      onChange={(view) => navigate(`/plan/${view}`)}
      options={[
        {
          value: 'subscriptions',
          label: 'Subscriptions',
          count: subscriptions?.filter((s) => s.status !== 'cancelled').length ?? 0,
        },
        {
          value: 'insurance',
          label: 'Insurance',
          count: policies?.filter((p) => p.status === 'active').length ?? 0,
        },
      ]}
    />
  )
}
