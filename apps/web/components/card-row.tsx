import type { ReactNode } from 'react'
import type { Game } from '@/lib/games'
import { CardImage } from './card-sheet'
import { GameBadge } from './controls'

/** A card in a list: art, name and [details] on the left, controls on the right. */
export function CardRow(props: {
  game: Game
  name: string
  imageUrl: string | null | undefined
  details: ReactNode
  onOpen?: () => void
  /** Outline for favourites and matches. */
  accent?: string
  children: ReactNode
}) {
  const { accent } = props
  return (
    <li
      className={`panel relative flex items-center gap-2.5 px-2.5 py-2 transition-colors ${props.onOpen ? 'hover:border-muted' : ''}`}
      style={accent ? { borderColor: `color-mix(in srgb, ${accent} 60%, transparent)` } : undefined}
    >
      <CardImage src={props.imageUrl} className="w-[42px] rounded-[5px]" fallback={<GameBadge game={props.game} />} />
      <div className="min-w-0 flex-1">
        {props.onOpen ? (
          <button
            type="button"
            className="block w-full truncate text-left text-sm font-medium after:absolute after:inset-0 after:rounded-lg"
            onClick={props.onOpen}
          >
            {props.name}
          </button>
        ) : (
          <p className="truncate text-sm font-medium">{props.name}</p>
        )}
        {props.details}
      </div>
      <div className="relative z-1 flex items-center gap-2">{props.children}</div>
    </li>
  )
}
export const rowGrid = 'mt-2.5 grid grid-cols-1 gap-2 lg:grid-cols-2'
