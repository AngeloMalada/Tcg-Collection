'use client'

import { type ReactNode, useDeferredValue, useState } from 'react'
import { changeQuantity, setFavorite } from '@/lib/actions'
import { useChange } from './use-change'

export function Stepper({ value, label, onStep }: { value: number; label: string; onStep: (delta: 1 | -1) => void }) {
  const button = 'size-9 text-lg leading-none disabled:opacity-30'
  return (
    <div className="inline-flex items-center rounded-lg border border-border bg-raised" role="group" aria-label={label}>
      <button type="button" className={button} disabled={value <= 0} onClick={() => onStep(-1)} aria-label="Remove one">
        −
      </button>
      <span className={`min-w-6 text-center font-mono text-sm ${value > 0 ? 'text-emerald' : 'text-dim'}`}>{value}</span>
      <button type="button" className={button} onClick={() => onStep(1)} aria-label="Add one">
        +
      </button>
    </div>
  )
}

export function QuantityStepper({ card }: { card: { id: string; name: string; quantity: number } }) {
  const [quantity, change] = useChange(card.quantity)
  return (
    <Stepper
      value={quantity}
      label={`Copies of ${card.name}`}
      onStep={(delta) => change(quantity + delta, () => changeQuantity(card.id, delta))}
    />
  )
}

export function FavoriteButton(props: { type: 'set' | 'precon' | 'card'; id: string; name: string; favorite: boolean }) {
  const [favorite, change] = useChange(props.favorite)
  return (
    <button
      type="button"
      className={`size-9 shrink-0 text-xl leading-none ${favorite ? 'text-gold' : 'text-dim'}`}
      aria-pressed={favorite}
      aria-label={`Favorite ${props.name}`}
      onClick={() => change(!favorite, () => setFavorite(props.type, props.id, !favorite))}
    >
      {favorite ? '★' : '☆'}
    </button>
  )
}

export function Chips<T extends string>(props: {
  label: string
  options: readonly (readonly [T, string])[]
  value: T
  onChange: (value: T) => void
}) {
  return (
    <div role="group" aria-label={props.label} className="-mx-4 flex gap-2 overflow-x-auto px-4 py-1 sm:mx-0 sm:flex-wrap sm:px-0">
      {props.options.map(([value, text]) => (
        <button
          key={value}
          type="button"
          className="chip"
          aria-pressed={value === props.value}
          onClick={() => props.onChange(value)}
        >
          {text}
        </button>
      ))}
    </div>
  )
}

const PAGE = 120

/** A search box over [items], drawing long results a page at a time. */
export function SearchableList<T>(props: {
  items: T[]
  textOf: (item: T) => string
  placeholder: string
  empty: string
  filters?: ReactNode
  children: (items: T[]) => ReactNode
}) {
  const [query, setQuery] = useState('')
  const [limit, setLimit] = useState(PAGE)
  const words = useDeferredValue(query).toLowerCase().split(/\s+/).filter(Boolean)
  const found = props.items.filter((item) => {
    const text = props.textOf(item).toLowerCase()
    return words.every((w) => text.includes(w))
  })
  return (
    <>
      <div className="my-5 grid grid-cols-1 gap-3">
        <input
          type="search"
          className="field"
          placeholder={props.placeholder}
          aria-label={props.placeholder}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            setLimit(PAGE)
          }}
        />
        {props.filters}
      </div>
      {found.length === 0 ? (
        <p className="py-16 text-center text-dim">{words.length > 0 ? 'Nothing matches your search.' : props.empty}</p>
      ) : (
        props.children(found.slice(0, limit))
      )}
      {found.length > limit && (
        <button type="button" className="button mx-auto mt-6 flex" onClick={() => setLimit(limit + PAGE)}>
          Show more ({found.length - limit} left)
        </button>
      )}
    </>
  )
}
