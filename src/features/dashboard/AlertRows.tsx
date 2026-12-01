import { Link } from 'wouter'
import { ChevronRightIcon } from '../../components/icons'
import { Money } from '../../components/ui'
import { cx } from '../../lib/cx'
import type { Alert } from './homeAlerts'

/** Alerts as one line each, under the figure they are about. */
export function AlertRows({ alerts }: { alerts: readonly Alert[] }) {
  return (
    <div className="divide-y divide-border">
      {alerts.map((alert) => (
        <Link
          key={alert.key}
          href={alert.href}
          className="flex min-h-11 items-center gap-3 px-5 py-2.5 text-[14.5px] hover:bg-surface-2/60"
        >
          <span
            aria-hidden="true"
            className={cx(
              'h-1.5 w-1.5 shrink-0 rounded-full',
              alert.urgent ? 'bg-negative' : 'bg-accent',
            )}
          />
          <span className="min-w-0 flex-1 truncate">{alert.text}</span>
          {alert.count !== undefined && (
            <span className="shrink-0 text-muted tabular-nums">{alert.count}</span>
          )}
          {alert.paise !== undefined && (
            <Money paise={alert.paise} className="shrink-0 text-[14px] text-muted tabular-nums" />
          )}
          <ChevronRightIcon
            width={15}
            height={15}
            color="currentColor"
            className="shrink-0 text-muted"
          />
        </Link>
      ))}
    </div>
  )
}
