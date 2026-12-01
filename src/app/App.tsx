import { Redirect, Route, Switch, useLocation, useSearch } from 'wouter'
import { AccountEditPage } from '../features/accounts/AccountEditPage'
import { AccountsPage } from '../features/accounts/AccountsPage'
import { BudgetsPage } from '../features/budgets/BudgetsPage'
import { MorePage } from '../features/more/MorePage'
import { DashboardPage } from '../features/dashboard/DashboardPage'
import { BackupPage } from '../features/data/BackupPage'
import { PrivacyPage } from '../features/data/PrivacyPage'
import { InboxPage } from '../features/inbox/InboxPage'
import { ReconcilePage } from '../features/reconcile/ReconcilePage'
import { CategoriesPage } from '../features/settings/CategoriesPage'
import { CategoryEditPage } from '../features/settings/CategoryEditPage'
import { SettingsPage } from '../features/settings/SettingsPage'
import { TransactionFormPage } from '../features/transactions/TransactionFormPage'
import { TransactionsPage } from '../features/transactions/TransactionsPage'
import { HoldingEditPage } from '../features/wealth/HoldingEditPage'
import { HoldingImportPage } from '../features/wealth/HoldingImportPage'
import { InvestmentsPage } from '../features/wealth/InvestmentsPage'
import { LoanEditPage } from '../features/wealth/LoanEditPage'
import { LoansPage } from '../features/wealth/LoansPage'
import { SubscriptionEditPage } from '../features/plan/SubscriptionEditPage'
import { SubscriptionsPage } from '../features/plan/SubscriptionsPage'
import { InsurancePage } from '../features/plan/InsurancePage'
import { PolicyEditPage } from '../features/plan/PolicyEditPage'
import { AllocationPage } from '../features/plan/AllocationPage'
import { EmergencyFundPage } from '../features/plan/EmergencyFundPage'
import { NetWorthPage } from '../features/wealth/NetWorthPage'
import { Layout } from './Layout'

export function App() {
  return (
    <Layout>
      <Switch>
        <Route path="/" component={DashboardPage} />
        <Route path="/add" component={TransactionFormPage} />
        <Route path="/transactions" component={TransactionsPage} />
        <Route path="/transactions/inbox" component={InboxPage} />
        <Route path="/transactions/reconcile" component={ReconcilePage} />
        <Route path="/transactions/:id" component={TransactionFormPage} />
        <Route path="/accounts" component={AccountsPage} />
        <Route path="/accounts/:id" component={AccountEditPage} />
        <Route path="/plan">
          <Redirect to="/plan/budgets" replace />
        </Route>
        <Route path="/plan/budgets" component={BudgetsPage} />
        <Route path="/plan/allocation" component={AllocationPage} />
        <Route path="/plan/emergency-fund" component={EmergencyFundPage} />
        <Route path="/plan/subscriptions" component={SubscriptionsPage} />
        <Route path="/plan/subscriptions/:id" component={SubscriptionEditPage} />
        <Route path="/plan/insurance" component={InsurancePage} />
        <Route path="/plan/insurance/:id" component={PolicyEditPage} />
        <Route path="/wealth">
          <Redirect to="/wealth/net-worth" replace />
        </Route>
        <Route path="/wealth/net-worth" component={NetWorthPage} />
        <Route path="/wealth/investments" component={InvestmentsPage} />
        <Route path="/wealth/investments/import" component={HoldingImportPage} />
        <Route path="/wealth/investments/:id" component={HoldingEditPage} />
        <Route path="/wealth/loans" component={LoansPage} />
        <Route path="/wealth/loans/:id" component={LoanEditPage} />
        <Route path="/more" component={MorePage} />
        <Route path="/settings" component={SettingsPage} />
        <Route path="/settings/data" component={BackupPage} />
        <Route path="/settings/privacy" component={PrivacyPage} />
        <Route path="/settings/categories" component={CategoriesPage} />
        <Route path="/settings/categories/:id" component={CategoryEditPage} />

        {/* Analytics is switched off until there are a few months of data to look at. The page is
            kept in features/analytics; restore its route here and its entry in Layout's NAV. */}
        <Route path="/analytics">
          <Redirect to="/" replace />
        </Route>

        {/* Old addresses, from before pages moved into Transactions and Plan. */}
        <Route path="/inbox">
          <Moved from="/inbox" to="/transactions/inbox" />
        </Route>
        <Route path="/reconcile">
          <Moved from="/reconcile" to="/transactions/reconcile" />
        </Route>
        <Route path="/budgets">
          <Moved from="/budgets" to="/plan/budgets" />
        </Route>
        <Route path="/wealth/subscriptions/:id?">
          <Moved from="/wealth/subscriptions" to="/plan/subscriptions" />
        </Route>
        <Route path="/wealth/insurance/:id?">
          <Moved from="/wealth/insurance" to="/plan/insurance" />
        </Route>

        <Route>
          <p className="py-16 text-center text-muted">Page not found.</p>
        </Route>
      </Switch>
    </Layout>
  )
}

/** Sends an old address to where its page lives now, keeping the rest of the path and query. */
function Moved({ from, to }: { from: string; to: string }) {
  const [location] = useLocation()
  const search = useSearch()
  return (
    <Redirect to={`${to}${location.slice(from.length)}${search ? `?${search}` : ''}`} replace />
  )
}
