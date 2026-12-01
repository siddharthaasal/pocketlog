import { Card, EmptyState, Loading, Money, Segmented } from '../../components/ui'
import {
  EMERGENCY_TARGET_OPTIONS,
  saveEmergencyTarget,
  useEmergencyTarget,
  type EmergencyTarget,
} from '../../data/networth'
import { EMERGENCY_LOOKBACK } from '../../domain/budgets'
import { BudgetBar } from '../budgets/BudgetBar'
import { AreaShell } from '../shared/AreaShell'
import { PLAN_AREA } from '../shared/areas'
import { StatStrip } from '../shared/StatStrip'
import { monthsText, useEmergencyFund } from './emergencyFund'

/** How many months your savings would last, and the target you hold them to. */
export function EmergencyFundPage() {
  const fund = useEmergencyFund()
  const target = useEmergencyTarget()

  return (
    <AreaShell area={PLAN_AREA}>
      {fund === undefined || target === undefined ? (
        <Loading />
      ) : (
        <>
          {fund === null ? (
            <EmptyState title="Needs a full month of spending to measure against." />
          ) : (
            <section className="space-y-4">
              <StatStrip
                lead={{
                  label: 'Your savings would last',
                  value: monthsText(fund.cover.months),
                  hint: fund.reached ? 'Target reached' : undefined,
                }}
                items={[
                  { label: 'Target', value: `${fund.target} months` },
                  {
                    label: 'Saved',
                    value: <Money paise={fund.cover.savings} />,
                  },
                  {
                    label: 'Average month',
                    value: <Money paise={fund.cover.monthlySpend} />,
                    hint: `Last ${fund.cover.monthsUsed === 1 ? 'month' : `${fund.cover.monthsUsed} months`}`,
                    title:
                      fund.cover.monthsUsed < EMERGENCY_LOOKBACK
                        ? `Averages up to ${EMERGENCY_LOOKBACK} months once you have them`
                        : undefined,
                  },
                ]}
              />
              <BudgetBar used={fund.cover.months / fund.target} status="ok" />
              <p className="max-w-2xl px-1 text-[13.5px] text-muted">
                <Money paise={fund.savings} /> in savings accounts
                {fund.kept.length > 0 && (
                  <>
                    {' '}
                    and <Money paise={fund.inHoldings} /> in{' '}
                    {fund.kept.map((r) => r.holding.name).join(', ')}
                  </>
                )}
                , against what you spend in an average month.{' '}
                {fund.reached ? (
                  'Target reached.'
                ) : (
                  <>
                    About <Money paise={fund.short} /> more reaches the target.
                  </>
                )}{' '}
                Mark a holding as emergency money on its page in Investments to count it here.
              </p>
            </section>
          )}

          <section className="space-y-2">
            <h2 className="px-1 text-[17px] font-semibold tracking-tight">Target</h2>
            <Card className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
              <span className="text-[15px]">Months of spending to cover</span>
              <div className="sm:w-80">
                <Segmented
                  value={String(target)}
                  options={EMERGENCY_TARGET_OPTIONS.map((n) => ({
                    value: String(n),
                    label: `${n} months`,
                  }))}
                  onChange={(v) => void saveEmergencyTarget(Number(v) as EmergencyTarget)}
                />
              </div>
            </Card>
          </section>
        </>
      )}
    </AreaShell>
  )
}
