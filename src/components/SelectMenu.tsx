import {
  Children,
  isValidElement,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type FocusEvent,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
  type SelectHTMLAttributes,
} from 'react'
import { createPortal } from 'react-dom'
import { cx } from '../lib/cx'
import { CheckIcon } from './icons'

/** One line of a <select>: an <optgroup> heading or an <option>. */
export type MenuEntry =
  | { kind: 'group'; label: string }
  | { kind: 'option'; value: string; label: string; disabled: boolean; hidden: boolean }

const textOf = (node: ReactNode): string =>
  Children.toArray(node)
    .map((c) =>
      typeof c === 'string' || typeof c === 'number'
        ? String(c)
        : isValidElement(c)
          ? textOf((c.props as { children?: ReactNode }).children)
          : '',
    )
    .join('')

/** The options of a <select>'s children in order, with the <optgroup> headings between them. */
export function entriesOf(children: ReactNode): MenuEntry[] {
  const entries: MenuEntry[] = []
  Children.forEach(children, (child) => {
    if (!isValidElement(child)) return
    const props = child.props as {
      value?: unknown
      label?: string
      disabled?: boolean
      hidden?: boolean
      children?: ReactNode
    }
    if (child.type === 'option') {
      const label = textOf(props.children)
      entries.push({
        kind: 'option',
        value: String(props.value ?? label),
        label,
        disabled: Boolean(props.disabled),
        hidden: Boolean(props.hidden),
      })
    } else if (child.type === 'optgroup') {
      entries.push({ kind: 'group', label: props.label ?? '' })
      entries.push(...entriesOf(props.children))
    } else if (props.children) {
      entries.push(...entriesOf(props.children))
    }
  })
  return entries
}

/** The visible text of the option whose value is selected, looking inside <optgroup>s. */
export function selectedLabel(children: ReactNode, value: unknown): string | undefined {
  const selected = entriesOf(children).find(
    (e) => e.kind === 'option' && e.value === String(value ?? ''),
  )
  return selected?.label
}

/** A mouse or trackpad gets a menu drawn to match the app; a touch screen keeps its own picker. */
const finePointer = () => window.matchMedia('(pointer: fine)').matches

const valueSetter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set

/**
 * Turns a real <select> into one that opens the app's own menu on a Mac or PC. The <select>
 * stays the control: it keeps focus, holds the value and fires its usual change event, so
 * forms, labels and screen readers work as before. Spread `props` on the <select> and render
 * `menu` next to it.
 */
export function useSelectMenu(children: ReactNode, props: SelectHTMLAttributes<HTMLSelectElement>) {
  const ref = useRef<HTMLSelectElement>(null)
  const id = useId()
  // The open menu: the control it hangs from and the value it had when it opened.
  const [openAt, setOpenAt] = useState<{ select: HTMLSelectElement; value: string } | null>(null)
  const open = openAt !== null
  const [active, setActive] = useState(-1)
  const entries = entriesOf(children)
  const choosable = entries.flatMap((e, i) =>
    e.kind === 'option' && !e.disabled && !e.hidden ? [i] : [],
  )

  const close = useCallback(() => setOpenAt(null), [])

  const show = () => {
    const select = ref.current
    if (!select) return
    const current = entries.findIndex((e) => e.kind === 'option' && e.value === select.value)
    setActive(choosable.includes(current) ? current : (choosable[0] ?? -1))
    setOpenAt({ select, value: select.value })
  }

  const choose = (index: number) => {
    const entry = entries[index]
    const select = ref.current
    close()
    if (!select || entry?.kind !== 'option' || entry.value === select.value) return
    valueSetter?.call(select, entry.value)
    select.dispatchEvent(new Event('change', { bubbles: true }))
  }

  const step = (by: number) => {
    const at = choosable.indexOf(active)
    const next = at === -1 ? 0 : Math.min(Math.max(at + by, 0), choosable.length - 1)
    setActive(choosable[next] ?? -1)
  }

  const onMouseDown = (e: MouseEvent<HTMLSelectElement>) => {
    props.onMouseDown?.(e)
    if (e.defaultPrevented || props.disabled || e.button !== 0 || !finePointer()) return
    e.preventDefault()
    ref.current?.focus()
    if (open) close()
    else show()
  }

  const onKeyDown = (e: KeyboardEvent<HTMLSelectElement>) => {
    props.onKeyDown?.(e)
    if (e.defaultPrevented || !finePointer()) return
    if (!open) {
      if ([' ', 'Enter', 'ArrowDown', 'ArrowUp'].includes(e.key)) {
        e.preventDefault()
        show()
      }
      return
    }
    if (e.key === 'Tab') return close()
    if (e.key === 'ArrowDown') step(1)
    else if (e.key === 'ArrowUp') step(-1)
    else if (e.key === 'Home' || e.key === 'PageUp') step(-choosable.length)
    else if (e.key === 'End' || e.key === 'PageDown') step(choosable.length)
    else if (e.key === 'Enter' || e.key === ' ') choose(active)
    else if (e.key === 'Escape') close()
    else if (e.key.length === 1 && !e.metaKey && !e.ctrlKey) {
      // Typing a letter jumps to the next option that starts with it.
      const key = e.key.toLowerCase()
      const at = choosable.indexOf(active)
      const order = [...choosable.slice(at + 1), ...choosable.slice(0, at + 1)]
      const match = order.find((i) => {
        const entry = entries[i]
        return entry?.kind === 'option' && entry.label.toLowerCase().startsWith(key)
      })
      if (match !== undefined) setActive(match)
    } else return
    e.preventDefault()
  }

  const onBlur = (e: FocusEvent<HTMLSelectElement>) => {
    props.onBlur?.(e)
    close()
  }

  return {
    props: {
      ref,
      onMouseDown,
      onKeyDown,
      onBlur,
      'aria-expanded': open,
      'aria-controls': open ? id : undefined,
      'aria-activedescendant': open && active >= 0 ? `${id}-${active}` : undefined,
    },
    menu: openAt
      ? createPortal(
          <Menu
            id={id}
            anchor={openAt.select}
            entries={entries}
            value={openAt.value}
            active={active}
            onActive={setActive}
            onChoose={choose}
            onClose={close}
          />,
          document.body,
        )
      : null,
  }
}

const GAP = 4
const MARGIN = 8

function Menu({
  id,
  anchor,
  entries,
  value,
  active,
  onActive,
  onChoose,
  onClose,
}: {
  id: string
  anchor: HTMLElement
  entries: readonly MenuEntry[]
  value: string
  active: number
  onActive: (index: number) => void
  onChoose: (index: number) => void
  onClose: () => void
}) {
  const ref = useRef<HTMLDivElement>(null)

  // Below the control when there is room, otherwise above it; never off the screen. It follows
  // the control as the page scrolls, and closes once the control is out of sight.
  useLayoutEffect(() => {
    const menu = ref.current
    if (!menu) return
    const place = () => {
      const r = anchor.getBoundingClientRect()
      if (r.bottom < 0 || r.top > window.innerHeight) return onClose()
      menu.style.minWidth = `${r.width}px`
      const natural = menu.scrollHeight
      const below = window.innerHeight - r.bottom - GAP - MARGIN
      const above = r.top - GAP - MARGIN
      const up = below < Math.min(natural, 240) && above > below
      const height = Math.min(natural, up ? above : below, 384)
      menu.style.maxHeight = `${height}px`
      menu.style.top = `${up ? r.top - GAP - height : r.bottom + GAP}px`
      menu.style.left = `${Math.max(MARGIN, Math.min(r.left, window.innerWidth - menu.offsetWidth - MARGIN))}px`
      menu.style.visibility = 'visible'
    }
    const onScroll = (e: Event) => {
      if (!menu.contains(e.target as Node)) place()
    }
    place()
    window.addEventListener('scroll', onScroll, true)
    window.addEventListener('resize', place)
    return () => {
      window.removeEventListener('scroll', onScroll, true)
      window.removeEventListener('resize', place)
    }
  }, [anchor, onClose])

  useEffect(() => {
    ref.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [active])

  return (
    <div
      ref={ref}
      id={id}
      role="listbox"
      style={{ visibility: 'hidden', top: 0, left: 0 }}
      className="fixed z-50 max-w-[min(20rem,calc(100vw-16px))] overflow-y-auto overscroll-contain rounded-lg border border-border bg-surface p-1 text-text shadow-[0_8px_28px_rgb(0_0_0/0.16)]"
      // Keep focus on the <select>, so clicking in the menu doesn't close it first.
      onMouseDown={(e) => e.preventDefault()}
    >
      {entries.map((entry, i) =>
        entry.kind === 'group' ? (
          <div
            key={`group-${i}`}
            role="presentation"
            className="px-2 pt-2.5 pb-1 text-[12px] font-medium text-muted first:pt-1"
          >
            {entry.label}
          </div>
        ) : entry.hidden ? null : (
          <div
            key={`${i}-${entry.value}`}
            id={`${id}-${i}`}
            role="option"
            data-index={i}
            aria-selected={entry.value === value}
            aria-disabled={entry.disabled || undefined}
            onMouseMove={() => !entry.disabled && i !== active && onActive(i)}
            onClick={() => !entry.disabled && onChoose(i)}
            className={cx(
              'flex h-8 cursor-default items-center gap-3 rounded-md px-2 text-[14px] whitespace-nowrap',
              i === active && 'bg-surface-2',
              entry.disabled && 'opacity-40',
            )}
          >
            <span className="min-w-0 flex-1 truncate">{entry.label}</span>
            <CheckIcon
              width={15}
              height={15}
              aria-hidden="true"
              className={cx('shrink-0', entry.value !== value && 'invisible')}
            />
          </div>
        ),
      )}
    </div>
  )
}
