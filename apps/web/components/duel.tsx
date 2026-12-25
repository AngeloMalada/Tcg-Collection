'use client'

import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import {
  changeCommanderDamage,
  changeLife,
  changePoison,
  type Duel,
  DUEL_MODES,
  type DuelMode,
  halveLife,
  isOut,
  newDuel,
  readDuel,
  seats,
  undo,
} from '@/lib/duel'
import type { GameSlug } from '@/lib/games'
import { actionButton } from './controls'
import { Dialog } from './dialog'
import { Icon, type IconName } from './icons'
import { type EnglishCard, Scanner } from './scanner'

const MODES: Record<GameSlug, DuelMode[]> = { yugioh: ['YUGIOH'], mtg: ['COMMANDER', 'MAGIC'] }
/** Dark enough for white text, in both themes. */
const COLORS = ['#1d4e89', '#8c2f39', '#256d4f', '#6a3d8f']
const nameOf = (player: number) => `Player ${player + 1}`

/** Counts life for everyone around a phone on the table. */
export function DuelBoard({ slug }: { slug: GameSlug }) {
  const key = `duel:${slug}`
  /** Undefined until the saved one was looked up, which only the browser can. */
  const [duel, setDuel] = useState<Duel>()
  /** Another number for every game, so that nothing is left open from the one before. */
  const [round, setRound] = useState(0)
  const [sheet, setSheet] = useState<'chance' | 'new' | 'english'>()
  useEffect(() => {
    let saved: string | null = null
    try {
      saved = localStorage.getItem(key)
    } catch {} // storage may be switched off
    const last = readDuel(saved, MODES[slug])
    const usual = MODES[slug][0]!
    setDuel(last ?? newDuel(usual, DUEL_MODES[usual].usual))
    if (!last && MODES[slug].length > 1) setSheet('new') // the first time, ask what to play
  }, [key, slug])
  useEffect(() => {
    try {
      if (duel) localStorage.setItem(key, JSON.stringify(duel))
    } catch {}
  }, [key, duel])
  useAwake()

  const update = (next: (duel: Duel) => Duel) => setDuel((before) => before && next(before))
  const { far, near } = seats(duel?.players.length ?? 2)
  const row = (players: number[], turned: boolean) => (
    <div className={`flex min-h-0 flex-1 gap-1.5 ${turned ? 'pt-[env(safe-area-inset-top)]' : 'pb-[env(safe-area-inset-bottom)]'}`}>
      {duel &&
        players.map((player) => (
          <div key={`${round}:${player}`} className={`min-w-0 flex-1 ${turned ? 'rotate-180' : ''}`}>
            <PlayerPanel duel={duel} index={player} update={update} />
          </div>
        ))}
    </div>
  )

  return (
    <main className="fixed inset-0 z-30 flex touch-manipulation flex-col gap-1.5 bg-bg p-1.5 select-none">
      <h1 className="sr-only">Duel</h1>
      {row(far, true)}
      <div className="flex shrink-0 items-center justify-around">
        <Link href={`/app/${slug}/sets`} aria-label="Leave duel" className={barButton}>
          <Icon name="close" className="size-6" />
        </Link>
        {duel && MODES[slug].length > 1 && (
          <button
            type="button"
            aria-label={`${DUEL_MODES[duel.mode].name}, change format`}
            className="pill h-10!"
            onClick={() => setSheet('new')}
          >
            {DUEL_MODES[duel.mode].name}
            <Icon name="down" className="size-4" />
          </button>
        )}
        <BarButton icon="undo" label="Undo" disabled={!duel?.past.length} onClick={() => update(undo)} />
        <BarButton icon="dice" label="Dice and coin" onClick={() => setSheet('chance')} />
        {slug === 'yugioh' && <BarButton icon="scan" label="Scan a foreign card" onClick={() => setSheet('english')} />}
        <BarButton icon="restart" label="New game" onClick={() => setSheet('new')} />
      </div>
      {row(near, false)}
      {sheet === 'chance' && <Chance players={duel!.players.length} onClose={() => setSheet(undefined)} />}
      {sheet === 'english' && <InEnglish onClose={() => setSheet(undefined)} />}
      {sheet === 'new' && (
        <NewGame
          slug={slug}
          duel={duel!}
          onStart={(next) => {
            setDuel(next)
            setRound(round + 1)
          }}
          onClose={() => setSheet(undefined)}
        />
      )}
    </main>
  )
}

const barButton = 'press flex h-12 w-16 items-center justify-center rounded-lg text-ink disabled:opacity-30'

function BarButton(props: { icon: IconName; label: string; disabled?: boolean; onClick: () => void }) {
  return (
    <button type="button" aria-label={props.label} disabled={props.disabled} className={barButton} onClick={props.onClick}>
      <Icon name={props.icon} className="size-6" />
    </button>
  )
}

/** Shows what a card in another language is in English. */
function InEnglish({ onClose }: { onClose: () => void }) {
  const [card, setCard] = useState<EnglishCard>()
  return (
    <Dialog title={card?.name ?? 'Scan a foreign card'} onClose={onClose}>
      {card ? (
        <>
          {/* As tall as it fits, because it is there to be read. */}
          <img
            src={card.imageUrl}
            alt={`${card.name} in English`}
            className="enter mx-auto aspect-[59/86] max-h-[calc(90dvh-11rem)] rounded-lg bg-raised"
          />
          <button type="button" className={`mt-4 ${actionButton(true)}`} onClick={() => setCard(undefined)}>
            <Icon name="scan" className="size-[18px]" />
            Scan another card
          </button>
        </>
      ) : (
        <Scanner slug="yugioh" onEnglish={setCard} />
      )}
    </Dialog>
  )
}

/** Keeps the screen on, where the browser can. */
function useAwake() {
  useEffect(() => {
    let lock: WakeLockSentinel | undefined
    let left = false
    const ask = async () => {
      if (document.hidden || !('wakeLock' in navigator)) return
      const given = await navigator.wakeLock.request('screen').catch(() => undefined) // refused when the battery is low
      if (left) void given?.release()
      else lock = given
    }
    void ask()
    document.addEventListener('visibilitychange', ask) // it ends whenever the page is hidden
    return () => {
      left = true
      void lock?.release()
      document.removeEventListener('visibilitychange', ask)
    }
  }, [])
}

type PanelProps = { duel: Duel; index: number; update: (next: (duel: Duel) => Duel) => void }

function PlayerPanel(props: PanelProps) {
  const { duel, index } = props
  const [open, setOpen] = useState<'damage' | 'gain' | 'counters'>()
  const player = duel.players[index]!
  const out = isOut(duel, player)
  return (
    <section
      aria-label={nameOf(index)}
      className="@container-size relative flex h-full flex-col overflow-hidden rounded-xl text-white"
      style={{ background: COLORS[index] }}
    >
      {open === 'counters' ? (
        <Counters {...props} onClose={() => setOpen(undefined)} />
      ) : open ? (
        <Keypad
          title={open === 'damage' ? 'Lose' : 'Gain'}
          onDone={(amount) => {
            if (amount) props.update((d) => changeLife(d, index, open === 'damage' ? -amount : amount))
            setOpen(undefined)
          }}
        />
      ) : (
        <>
          {duel.mode === 'YUGIOH' ? (
            <YugiohLife {...props} onOpen={setOpen} />
          ) : (
            <MagicLife {...props} onOpen={() => setOpen('counters')} />
          )}
          {out && (
            <p className="pointer-events-none absolute inset-x-0 top-3 text-center text-sm font-semibold">
              <span className="badge rounded-full bg-black/55 px-3 py-1">Defeated</span>
            </p>
          )}
        </>
      )}
    </section>
  )
}

/** The life of a player, as large as fits, with what changed just now. */
function Life({ life, out }: { life: number; out: boolean }) {
  const [change, setChange] = useState(0)
  const before = useRef(life)
  useEffect(() => {
    const by = life - before.current
    before.current = life
    if (by) setChange((sum) => sum + by)
    const timer = setTimeout(() => setChange(0), 1800)
    return () => clearTimeout(timer)
  }, [life])
  const width = String(life).length
  return (
    <div className={`pointer-events-none relative flex flex-col items-center transition-opacity ${out ? 'opacity-45' : ''}`}>
      <p
        aria-live="polite"
        className="leading-none font-semibold tabular-nums"
        style={{ fontSize: `min(${Math.floor(Math.min(130 / width, 46))}cqw, 36cqh)` }}
      >
        {life}
      </p>
      <p className={`absolute top-full mt-1 text-lg font-medium tabular-nums transition-opacity ${change ? '' : 'opacity-0'}`}>
        {change > 0 ? `+${change}` : change < 0 ? `−${-change}` : '\u00a0'}
      </p>
    </div>
  )
}

const panelButton =
  'press flex min-h-11 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-lg bg-black/25 px-1 text-sm font-semibold disabled:opacity-40'

function YugiohLife({ duel, index, update, onOpen }: PanelProps & { onOpen: (open: 'damage' | 'gain') => void }) {
  const player = duel.players[index]!
  return (
    <>
      <div className="flex min-h-0 flex-1 items-center justify-center">
        <Life life={player.life} out={isOut(duel, player)} />
      </div>
      <div className="grid gap-1.5 p-2">
        <div className="flex gap-1.5">
          {[100, 500, 1000].map((amount) => (
            <button key={amount} type="button" className={panelButton} onClick={() => update((d) => changeLife(d, index, -amount))}>
              −{amount}
            </button>
          ))}
        </div>
        <div className="flex gap-1.5">
          <button type="button" className={panelButton} onClick={() => onOpen('damage')}>
            <Icon name="remove" className="size-4" /> Lose
          </button>
          <button type="button" className={panelButton} onClick={() => update((d) => halveLife(d, index))}>
            Halve
          </button>
          <button type="button" className={panelButton} onClick={() => onOpen('gain')}>
            <Icon name="add" className="size-4" /> Gain
          </button>
        </div>
      </div>
    </>
  )
}

function Keypad({ title, onDone }: { title: string; onDone: (amount: number) => void }) {
  const [typed, setTyped] = useState('')
  return (
    <div className="mx-auto flex h-full w-full max-w-md flex-col gap-1.5 p-2">
      <p className="flex items-baseline justify-between px-2 text-lg font-semibold">
        {title}
        <output className="text-3xl tabular-nums">{typed || '0'}</output>
      </p>
      <div className="grid min-h-0 flex-1 grid-cols-3 gap-1.5 [@media(height<500px)]:grid-cols-6">
        {['7', '8', '9', '4', '5', '6', '1', '2', '3', '0', '00'].map((digits) => (
          <button
            key={digits}
            type="button"
            className={`${panelButton} min-h-0! text-xl!`}
            onClick={() => setTyped((typed + digits).replace(/^0+/, '').slice(0, 5))}
          >
            {digits}
          </button>
        ))}
        <button type="button" aria-label="Delete digit" className={`${panelButton} min-h-0!`} onClick={() => setTyped(typed.slice(0, -1))}>
          <Icon name="backspace" />
        </button>
      </div>
      <div className="flex gap-1.5">
        <button type="button" className={panelButton} onClick={() => onDone(0)}>
          Cancel
        </button>
        <button type="button" className={`${panelButton} bg-white! text-black`} disabled={!typed} onClick={() => onDone(Number(typed))}>
          {title}
        </button>
      </div>
    </div>
  )
}

/** The left half takes a life, the right half gives one; holding does ten. */
function MagicLife({ duel, index, update, onOpen }: PanelProps & { onOpen: () => void }) {
  const player = duel.players[index]!
  const opponents = duel.mode === 'COMMANDER' ? duel.players.flatMap((_, i) => (i === index ? [] : [i])) : []
  return (
    <>
      <div className="relative flex min-h-0 flex-1 items-center justify-center">
        <div className="absolute inset-0 flex">
          {([-1, 1] as const).map((by) => (
            <HoldButton
              key={by}
              label={by < 0 ? 'Lose 1 life, hold for 10' : 'Gain 1 life, hold for 10'}
              className={`flex flex-1 items-center text-white/55 active:bg-white/10 ${by < 0 ? 'justify-start pl-3' : 'justify-end pr-3'}`}
              onPress={() => update((d) => changeLife(d, index, by))}
              onHold={() => update((d) => changeLife(d, index, by * 10))}
            >
              <Icon name={by < 0 ? 'remove' : 'add'} className="size-6" />
            </HoldButton>
          ))}
        </div>
        <Life life={player.life} out={isOut(duel, player)} />
      </div>
      <div className="flex gap-1.5 p-2">
        {opponents.length > 0 && (
          <button type="button" className={`${panelButton} flex-col gap-0.5! py-1.5 tabular-nums`} onClick={onOpen}>
            <span className="text-xs font-medium">Commander damage</span>
            <span className="flex flex-wrap justify-center gap-x-2.5">
              {opponents.map((from) => (
                <span key={from} className="flex items-center gap-1">
                  <Dot player={from} />
                  <span className="sr-only">from {nameOf(from)}:</span>
                  {player.commander[from]}
                </span>
              ))}
            </span>
          </button>
        )}
        <button
          type="button"
          className={`${panelButton} tabular-nums ${opponents.length > 0 ? 'flex-none! px-3!' : ''}`}
          aria-label={`Poison counters: ${player.poison}`}
          onClick={onOpen}
        >
          <Icon name="poison" className="size-4" />
          {opponents.length === 0 && 'Poison'} {player.poison}
        </button>
      </div>
    </>
  )
}

const Dot = ({ player }: { player: number }) => (
  <span className="size-3.5 shrink-0 rounded-full border-2 border-white" style={{ background: COLORS[player] }} />
)

/** Commander damage from each opponent, and poison. */
function Counters({ duel, index, update, onClose }: PanelProps & { onClose: () => void }) {
  const player = duel.players[index]!
  return (
    <div className="mx-auto flex h-full w-full max-w-md flex-col p-2">
      <ul className="flex min-h-0 flex-1 flex-col justify-center gap-1 overflow-y-auto">
        {duel.mode === 'COMMANDER' && <li className="text-center text-sm font-semibold">Commander damage</li>}
        {duel.mode === 'COMMANDER' &&
          duel.players.map((_, from) =>
            from === index ? null : (
              <Counter
                key={from}
                icon={<Dot player={from} />}
                label={`Damage from ${nameOf(from)}`}
                value={player.commander[from]!}
                onStep={(by) => update((d) => changeCommanderDamage(d, index, from, by))}
              />
            ),
          )}
        <li className="mt-1 text-center text-sm font-semibold">Poison</li>
        <Counter
          icon={<Icon name="poison" className="size-4" />}
          label="Poison counters"
          value={player.poison}
          onStep={(by) => update((d) => changePoison(d, index, by))}
        />
      </ul>
      <button type="button" className={`${panelButton} mt-1.5 flex-none! bg-white! text-black`} onClick={onClose}>
        Done
      </button>
    </div>
  )
}

function Counter(props: { icon: React.ReactNode; label: string; value: number; onStep: (by: number) => void }) {
  const button = 'press flex size-10 shrink-0 items-center justify-center rounded-lg bg-black/25 disabled:opacity-40'
  return (
    <li className="flex items-center justify-center gap-2">
      {props.icon}
      <button type="button" className={button} aria-label={`${props.label}: one less`} disabled={props.value === 0} onClick={() => props.onStep(-1)}>
        <Icon name="remove" />
      </button>
      <output aria-label={props.label} className="w-7 text-center text-lg font-semibold tabular-nums">
        {props.value}
      </output>
      <button type="button" className={button} aria-label={`${props.label}: one more`} onClick={() => props.onStep(1)}>
        <Icon name="add" />
      </button>
    </li>
  )
}

function HoldButton(props: { label: string; className: string; onPress: () => void; onHold: () => void; children: React.ReactNode }) {
  const timer = useRef<ReturnType<typeof setInterval>>(undefined)
  const held = useRef(false)
  const release = () => clearInterval(timer.current)
  useEffect(() => release, [])
  return (
    <button
      type="button"
      aria-label={props.label}
      className={props.className}
      onContextMenu={(e) => e.preventDefault()}
      onPointerDown={() => {
        held.current = false
        release()
        timer.current = setInterval(() => {
          held.current = true
          navigator.vibrate?.(15)
          props.onHold()
        }, 550)
      }}
      onPointerUp={release}
      onPointerLeave={release}
      onPointerCancel={release}
      onClick={() => {
        // The end of holding is a click too.
        if (!held.current) props.onPress()
        held.current = false
      }}
    >
      {props.children}
    </button>
  )
}

const DICE = [4, 6, 8, 10, 12, 20]
const anyOf = (count: number) => Math.floor(Math.random() * count)

function Chance({ players, onClose }: { players: number; onClose: () => void }) {
  const [result, setResult] = useState<{ what: string; text: string; color?: string }>()
  const [rolling, setRolling] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])

  /** Shows a few others before the one that counts. */
  const draw = (what: string, sides: number, show: (side: number) => { text: string; color?: string }) => {
    clearTimeout(timer.current)
    let left = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 8
    const next = () => {
      setResult({ what, ...show(anyOf(sides)) })
      setRolling(left > 0)
      if (left-- > 0) timer.current = setTimeout(next, 70)
      else navigator.vibrate?.(30)
    }
    next()
  }
  const button = 'press h-12 rounded-lg border border-border bg-raised text-sm font-semibold'
  return (
    <Dialog title="Dice and coin" onClose={onClose}>
      <div className="flex h-36 flex-col items-center justify-center rounded-lg bg-raised" aria-live="polite" aria-busy={rolling}>
        {result ? (
          <>
            <p className="text-sm text-muted">{result.what}</p>
            <p className={`flex items-center gap-3 text-5xl font-semibold tabular-nums transition-opacity ${rolling ? 'opacity-50' : ''}`}>
              {result.color && <span className="size-8 rounded-full" style={{ background: result.color }} />}
              {result.text}
            </p>
          </>
        ) : (
          <p className="text-sm text-muted">Toss a coin or roll a die.</p>
        )}
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2">
        {DICE.map((sides) => (
          <button
            key={sides}
            type="button"
            className={button}
            aria-label={`Roll a die with ${sides} sides`}
            onClick={() => draw(`Die with ${sides} sides`, sides, (side) => ({ text: String(side + 1) }))}
          >
            D{sides}
          </button>
        ))}
      </div>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <button type="button" className={button} onClick={() => draw('Coin', 2, (side) => ({ text: side ? 'Heads' : 'Tails' }))}>
          Coin toss
        </button>
        <button
          type="button"
          className={button}
          onClick={() => draw('Goes first', players, (player) => ({ text: nameOf(player), color: COLORS[player] }))}
        >
          Who goes first?
        </button>
      </div>
    </Dialog>
  )
}

function NewGame(props: { slug: GameSlug; duel: Duel; onStart: (duel: Duel) => void; onClose: () => void }) {
  const [mode, setMode] = useState(props.duel.mode)
  const [count, setCount] = useState(props.duel.players.length)
  const [start, setStart] = useState(props.duel.start)
  const [started, setStarted] = useState(false)
  const { players, starts } = DUEL_MODES[mode]
  return (
    <Dialog title="New game" closed={started} onClose={props.onClose}>
      <div className="grid gap-4">
        {MODES[props.slug].length > 1 && (
          <Choice
            label="Format"
            options={MODES[props.slug]}
            value={mode}
            show={(m) => `${DUEL_MODES[m].name} · ${DUEL_MODES[m].starts[0]} life`}
            onChange={(next) => {
              setMode(next)
              setStart(DUEL_MODES[next].starts[0]!)
              setCount(DUEL_MODES[next].usual)
            }}
          />
        )}
        {starts.length > 1 && <Choice label="Life points" options={starts} value={start} show={String} onChange={setStart} />}
        {players.length > 1 && <Choice label="Players" options={players} value={count} show={String} onChange={setCount} />}
        <button
          type="button"
          className={actionButton(true)}
          onClick={() => {
            props.onStart(newDuel(mode, count, start))
            setStarted(true)
          }}
        >
          Start
        </button>
      </div>
    </Dialog>
  )
}

function Choice<T extends string | number>(props: {
  label: string
  options: T[]
  value: T
  show: (option: T) => string
  onChange: (option: T) => void
}) {
  return (
    <div role="group" aria-label={props.label}>
      <p className="mb-1.5 text-sm font-medium">{props.label}</p>
      <div className="flex gap-1.5">
        {props.options.map((option) => (
          <button
            key={option}
            type="button"
            className="pill h-11! flex-1 justify-center text-sm!"
            aria-pressed={option === props.value}
            onClick={() => props.onChange(option)}
          >
            {props.show(option)}
          </button>
        ))}
      </div>
    </div>
  )
}
