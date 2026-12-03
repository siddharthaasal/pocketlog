import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { cx } from '../lib/cx'
import { CheckIcon } from './icons'

/*
 * Columns you can switch off, like hiding a property in a Notion view. The choice is kept per
 * table on this device, so a phone can show fewer columns than a laptop. Hidden columns are
 * stored rather than shown ones, so a column added later turns up until you hide it.
 */

export interface ColumnDef<K extends string = string> {
  key: K
  label: string
  /** Always shown, like the name column. */
  locked?: boolean
}

const storageKey = (table: string) => `pocketlog.columns.${table}`
const listeners = new Set<() => void>()

function readHidden(table: string): string | null {
  try {
    return localStorage.getItem(storageKey(table))
  } catch {
    return null
  }
}

function writeHidden(table: string, hidden: readonly string[]): void {
  try {
    if (hidden.length === 0) localStorage.removeItem(storageKey(table))
    else localStorage.setItem(storageKey(table), JSON.stringify(hidden))
  } catch {
    /* storage blocked: the columns still switch until the page is closed */
  }
  listeners.forEach((l) => l())
}

/** The hidden keys from what was stored, ignoring locked or unknown columns and bad data. */
export function parseHidden(raw: string | null, columns: readonly ColumnDef[]): Set<string> {
  if (!raw) return new Set()
  let keys: unknown
  try {
    keys = JSON.parse(raw)
  } catch {
    return new Set()
  }
  if (!Array.isArray(keys)) return new Set()
  const hideable = new Set(columns.filter((c) => !c.locked).map((c) => c.key))
  return new Set(keys.filter((k): k is string => typeof k === 'string' && hideable.has(k)))
}

// Pages without the storage (a private window, say) keep their choice here instead.
const fallback = new Map<string, string>()

export function useColumns<K extends string>(table: string, columns: readonly ColumnDef<K>[]) {
  const raw = useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    () => readHidden(table) ?? fallback.get(table) ?? null,
    () => null,
  )
  const hidden = useMemo(() => parseHidden(raw, columns), [raw, columns])

  const setHidden = (next: Set<string>) => {
    const list = [...next]
    if (list.length === 0) fallback.delete(table)
    else fallback.set(table, JSON.stringify(list))
    writeHidden(table, list)
  }

  return {
    /** Whether a column is on. */
    shown: (key: K) => !hidden.has(key),
    menu: (
      <ColumnsMenu
        columns={columns}
        hidden={hidden}
        onToggle={(key) => {
          const next = new Set(hidden)
          if (next.has(key)) next.delete(key)
          else next.add(key)
          setHidden(next)
        }}
        onShowAll={() => setHidden(new Set())}
      />
    ),
  }
}

function ColumnsMenu({
  columns,
  hidden,
  onToggle,
  onShowAll,
}: {
  columns: readonly ColumnDef[]
  hidden: ReadonlySet<string>
  onToggle: (key: string) => void
  onShowAll: () => void
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)

  // Under the button, lined up with its right edge where there is room; never off the screen.
  useLayoutEffect(() => {
    if (!open) return
    const place = () => {
      const b = button.current?.getBoundingClientRect()
      const menu = panel.current
      if (!b || !menu) return
      const left = Math.min(b.right - menu.offsetWidth, window.innerWidth - menu.offsetWidth - 8)
      menu.style.left = `${Math.max(8, left)}px`
      menu.style.top = `${b.bottom + 4}px`
      menu.style.visibility = 'visible'
    }
    place()
    window.addEventListener('scroll', place, true)
    window.addEventListener('resize', place)
    return () => {
      window.removeEventListener('scroll', place, true)
      window.removeEventListener('resize', place)
    }
  }, [open])

  useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <div ref={ref} className="relative">
      <button
        ref={button}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className={cx(
          'inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-[13.5px] whitespace-nowrap text-muted transition-colors hover:bg-surface-2 hover:text-text',
          open && 'bg-surface-2 text-text',
        )}
      >
        Columns
        {hidden.size > 0 && <span className="text-[12.5px]">· {hidden.size} hidden</span>}
      </button>
      {open && (
        <div
          ref={panel}
          role="menu"
          aria-label="Columns to show"
          style={{ visibility: 'hidden', top: 0, left: 0 }}
          className="fixed z-30 w-56 rounded-lg border border-border bg-surface p-1 text-text shadow-[0_8px_28px_rgb(0_0_0/0.16)]"
        >
          {columns.map((c) => {
            const on = c.locked || !hidden.has(c.key)
            return (
              <button
                key={c.key}
                type="button"
                role="menuitemcheckbox"
                aria-checked={on}
                disabled={c.locked}
                onClick={() => onToggle(c.key)}
                className="flex h-8 w-full items-center gap-2.5 rounded-md px-2 text-left text-[14px] hover:bg-surface-2 disabled:text-muted disabled:hover:bg-transparent"
              >
                <span
                  aria-hidden="true"
                  className={cx(
                    'flex h-4 w-4 shrink-0 items-center justify-center rounded border',
                    on ? 'border-accent bg-accent text-accent-fg' : 'border-border',
                    c.locked && 'opacity-50',
                  )}
                >
                  {on && <CheckIcon width={12} height={12} strokeWidth={3} />}
                </span>
                <span className="min-w-0 flex-1 truncate">{c.label}</span>
              </button>
            )
          })}
          {hidden.size > 0 && (
            <button
              type="button"
              onClick={onShowAll}
              className="mt-1 flex h-8 w-full items-center rounded-md border-t border-border px-2 text-left text-[13px] text-muted hover:bg-surface-2 hover:text-text"
            >
              Show all columns
            </button>
          )}
        </div>
      )}
    </div>
  )
}
