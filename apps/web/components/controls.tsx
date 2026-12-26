'use client'

import { type ReactNode, useEffect, useRef, useState } from 'react'
import { setFavorite } from '@/lib/actions'
import type { Game } from '@/lib/games'
import { GAMES, slugOf } from '@/lib/games'
import { LIST_TYPES } from '@/lib/lists'
import type { ListType } from '@/lib/types'
import { Icon, type IconName } from './icons'
import { pop, Rolling } from './motion'
import { useChange } from './use-change'

export function SearchBar(props: {
  value: string
  onChange: (value: string) => void
  placeholder: string
  autoFocus?: boolean
}) {
  return (
    <div className="flex h-[42px] w-full min-w-0 items-center gap-2 rounded-lg border border-border bg-surface px-3 transition-colors focus-within:border-muted">
      <Icon name="search" className="size-[18px] text-muted" />
      <input
        type="text"
        inputMode="search"
        enterKeyHint="search"
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        autoFocus={props.autoFocus}
        aria-label={props.placeholder}
        placeholder={props.placeholder}
        value={props.value}
        onChange={(e) => props.onChange(e.target.value)}
        className="h-full min-w-0 flex-1 text-base outline-none placeholder:text-muted sm:text-sm"
      />
      {props.value && (
        <button type="button" className="-mr-2 p-2 text-dim" aria-label="Clear search" onClick={() => props.onChange('')}>
          <Icon name="close" className="size-4" />
        </button>
      )}
    </div>
  )
}

export function StepButton(props: {
  icon: 'add' | 'remove'
  label: string
  onClick: () => void
  primary?: boolean
  disabled?: boolean
}) {
  const colors = props.primary ? 'bg-primary text-on-primary' : 'border border-border bg-raised disabled:opacity-40'
  return (
    <button
      type="button"
      aria-label={props.label}
      disabled={props.disabled}
      onClick={props.onClick}
      className={`press flex size-8 shrink-0 items-center justify-center rounded-md ${colors}`}
    >
      <Icon name={props.icon} className="size-4" />
    </button>
  )
}

/** − count +. [of] names what is counted, for screen readers. */
export function Stepper(props: {
  value: number
  max?: number
  of: string
  onStep: (delta: 1 | -1) => void
  color?: string
  primary?: boolean
}) {
  return (
    <div role="group" aria-label={props.of} className="flex items-center gap-2">
      <StepButton icon="remove" label="Remove one" disabled={props.value <= 0} onClick={() => props.onStep(-1)} />
      <span className="min-w-4 text-center font-mono text-sm font-semibold" style={{ color: props.color }}>
        <Rolling value={props.value} />
      </span>
      <StepButton icon="add" label="Add one" disabled={props.value >= (props.max ?? Infinity)} primary={props.primary ?? true} onClick={() => props.onStep(1)} />
    </div>
  )
}

export function FavoriteButton(props: { type: 'set' | 'precon' | 'card'; id: string; name: string; favorite: boolean }) {
  const [favorite, change] = useChange(props.favorite)
  return (
    <button
      type="button"
      className={`-m-1 flex size-8 shrink-0 items-center justify-center rounded-md transition-colors ${favorite ? 'text-gold' : 'text-muted'}`}
      aria-pressed={favorite}
      aria-label={`Favorite ${props.name}`}
      onClick={(e) => {
        if (!favorite) pop(e.currentTarget.firstElementChild)
        change(!favorite, () => setFavorite(props.type, props.id, !favorite))
      }}
    >
      <Icon name={favorite ? 'star' : 'starOutline'} className="size-[18px]" />
    </button>
  )
}

export function CodeBadge({ children }: { children: ReactNode }) {
  return (
    <span className="rounded border border-border bg-raised px-1.5 py-0.5 font-mono text-xs font-semibold">{children}</span>
  )
}

export const GameBadge = ({ game }: { game: Game }) => <CodeBadge>{GAMES[slugOf(game)].short}</CodeBadge>

/** "HOLO" for Yu-Gi-Oh! or "FOIL" for Magic. */
export function FoilBadge({ game }: { game: Game }) {
  return (
    <span className="rounded border border-accent/40 bg-accent/12 px-1.5 font-mono text-[11px] font-semibold text-accent">
      {GAMES[slugOf(game)].foil.toUpperCase()}
    </span>
  )
}

/** What a list is for. */
export function ListBadge({ type }: { type: ListType }) {
  const { name, accent } = LIST_TYPES[type]
  return (
    <span className="font-mono text-xs font-semibold uppercase" style={{ color: accent }}>
      {name}
    </span>
  )
}

export function EmptyMessage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="panel enter mt-5 p-6 text-center">
      <p className="font-medium">{title}</p>
      <p className="mt-1 text-sm text-muted">{children}</p>
    </div>
  )
}

export function Spinner({ label }: { label?: string }) {
  return (
    <span role="status" className="inline-flex items-center gap-3 text-sm text-muted">
      <span className="size-[1.15em] animate-spin rounded-full border-2 border-current border-t-transparent" />
      {label ?? <span className="sr-only">One moment…</span>}
    </span>
  )
}

export function Switch(props: { label: string; description?: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-center gap-4">
      <span className="flex-1">
        <span className="block text-sm font-medium">{props.label}</span>
        {props.description && <span className="mt-0.5 block text-sm text-muted">{props.description}</span>}
      </span>
      <input
        type="checkbox"
        role="switch"
        checked={props.checked}
        onChange={(e) => props.onChange(e.target.checked)}
        className="relative h-7 w-12 shrink-0 cursor-pointer appearance-none rounded-full border border-border bg-raised transition-colors before:absolute before:top-1 before:left-1 before:size-[18px] before:rounded-full before:bg-muted before:transition-transform checked:border-primary checked:bg-primary checked:before:translate-x-5 checked:before:bg-on-primary"
      />
    </label>
  )
}

type MenuItem = { key: string; label: ReactNode; selected?: boolean; onSelect: () => void }

/** A button that opens a list of choices below it. */
export function Menu(props: {
  label: string
  className: string
  children: ReactNode
  items: MenuItem[]
  disabled?: boolean
  align?: 'left' | 'right'
}) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const items = () => [...root.current!.querySelectorAll<HTMLElement>('[role^=menuitem]')]
    ;(items().find((i) => i.ariaChecked === 'true') ?? items()[0])?.focus()
    const close = (e: PointerEvent) => !root.current!.contains(e.target as Node) && setOpen(false)
    const onKey = (e: KeyboardEvent) => {
      const step = { ArrowDown: 1, ArrowUp: -1 }[e.key]
      if (step) {
        e.preventDefault()
        const all = items()
        all[(all.indexOf(document.activeElement as HTMLElement) + step + all.length) % all.length]?.focus()
      } else if (e.key === 'Escape' || e.key === 'Tab') {
        setOpen(false)
        root.current!.querySelector('button')!.focus()
      }
    }
    document.addEventListener('pointerdown', close)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', close)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])
  const checkable = props.items.some((i) => i.selected !== undefined)
  return (
    <div ref={root} className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={props.label}
        disabled={props.disabled}
        onClick={() => setOpen(!open)}
        className={`group ${props.className}`}
      >
        {props.children}
      </button>
      {open && (
        <div
          role="menu"
          aria-label={props.label}
          className={`menu absolute top-full max-h-[60dvh] overflow-y-auto z-30 mt-1 min-w-[max(100%,13rem)] rounded-lg border border-border bg-surface py-1 shadow-xl ${props.align === 'right' ? 'right-0 origin-top-right' : 'left-0 origin-top-left'}`}
        >
          {props.items.map((item) => (
            <button
              key={item.key}
              type="button"
              role={checkable ? 'menuitemradio' : 'menuitem'}
              aria-checked={checkable ? item.selected === true : undefined}
              className="flex h-11 w-full items-center gap-3 px-3.5 text-left text-sm whitespace-nowrap text-dim outline-none hover:bg-raised focus-visible:bg-raised aria-checked:font-semibold aria-checked:text-ink"
              onClick={() => {
                setOpen(false)
                item.onSelect()
              }}
            >
              <span className="flex flex-1 items-center gap-2.5">{item.label}</span>
              {item.selected && <Icon name="check" className="size-4" />}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

/** One of the large buttons above a list. */
export const actionButton = (primary = false) =>
  `press flex h-10 w-full items-center justify-center gap-1.5 rounded-lg text-sm font-medium disabled:opacity-40 ${primary ? 'bg-primary text-on-primary' : 'border border-border bg-surface'}`

export function ActionLabel({ icon, children }: { icon: IconName; children: ReactNode }) {
  return (
    <>
      <Icon name={icon} className="size-[18px]" />
      {children}
    </>
  )
}
