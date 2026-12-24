'use client'

import { useEffect, useRef, useState, useTransition } from 'react'
import { changeQuantity } from '@/lib/actions'
import { GAMES, type GameSlug } from '@/lib/games'
import { cards } from '@/lib/lists'
import { prepareReader } from '@/lib/ocr'
import { addScan, changeScan, type FoundScan, isFound, removeScan, retryScan, type Scan, useScans } from '@/lib/scans'
import type { Printing } from '@/lib/types'
import { NameSearch, PrintingOption, usePrintings } from './add-card'
import { CardRow, rowGrid } from './card-row'
import { Rarity } from './card-sheet'
import { CardmarketLink } from './cardmarket-link'
import { actionButton, EmptyMessage, GameBadge, Spinner, Stepper } from './controls'
import { Dialog } from './dialog'
import { Icon } from './icons'
import { toast } from './toast'
import { save } from './use-change'

/** Photographs cards, works out which ones they are, and puts them in the collection once the user agrees. */
export function Scanner({ slug }: { slug: GameSlug }) {
  const scans = useScans(slug)
  const [openId, setOpenId] = useState<number>()
  const [adding, startAdding] = useTransition()
  const open = scans.find((s) => s.id === openId)
  const ready = scans.filter(isFound).filter((s) => s.status === 'ready' && s.printing)
  const copies = ready.reduce((sum, s) => sum + s.quantity, 0)

  useEffect(() => {
    prepareReader().catch(console.error) // the first photo tries again, and says so if it fails
  }, [])

  const addAll = () =>
    startAdding(async () => {
      let added = 0
      // One by one, and gone from the screen once saved, so nothing is added twice after a problem.
      for (const scan of ready) {
        if (!(await save(changeQuantity(scan.printing!.card.id, scan.quantity)))) break
        added += scan.quantity
        removeScan(slug, scan.id)
      }
      if (added === copies) toast(`Added ${cards(added)} to your collection.`)
    })

  return (
    <>
      <h1 className="sr-only">Scan cards</h1>
      <Camera onPhoto={(photo) => addScan(slug, photo)} />
      {scans.length === 0 ? (
        <EmptyMessage title="No scanned cards yet">
          Fill the frame with one {GAMES[slug].name} card and take a photo. Its name, set and number are read from it.
        </EmptyMessage>
      ) : (
        <>
          <div className="mt-4 flex items-center justify-between">
            <h2 className="text-sm text-dim">Not in your collection yet</h2>
            <button
              type="button"
              className="px-1 py-1.5 text-sm text-dim"
              disabled={adding}
              onClick={() => scans.forEach((scan) => removeScan(slug, scan.id))}
            >
              Clear all
            </button>
          </div>
          <ul className={rowGrid}>
            {scans.map((scan) => (
              <ScanRow key={scan.id} slug={slug} scan={scan} busy={adding} onOpen={() => setOpenId(scan.id)} />
            ))}
          </ul>
        </>
      )}
      {copies > 0 && (
        <div className="sticky bottom-[calc(5.25rem+env(safe-area-inset-bottom))] z-10 mt-4 flex justify-center">
          <button
            type="button"
            className="h-12 rounded-full bg-ink px-6 font-semibold text-bg shadow-2xl disabled:opacity-60"
            disabled={adding}
            onClick={addAll}
          >
            {adding ? 'Adding…' : `Add ${cards(copies)} to collection`}
          </button>
        </div>
      )}
      {open && isFound(open) && <FixScan slug={slug} scan={open} onClose={() => setOpenId(undefined)} />}
    </>
  )
}

function ScanRow(props: { slug: GameSlug; scan: Scan; busy: boolean; onOpen: () => void }) {
  const { slug, scan, busy, onOpen } = props
  const remove = () => removeScan(slug, scan.id)
  const found = isFound(scan) ? scan : undefined
  const settled = found?.status === 'ready' ? found.printing : null
  const name =
    found ? found.name || 'Unknown card' : scan.status === 'failed' ? 'Scan failed' : 'Reading card…'
  return (
    <CardRow
      game={GAMES[slug].game}
      name={name}
      imageUrl={settled?.card.imageUrl ?? scan.url}
      accent={found && !settled ? 'var(--gold)' : undefined}
      onOpen={found && !busy ? onOpen : undefined}
      details={
        settled ? (
          <>
            <p className="flex gap-1.5 truncate">
              <span className="mono truncate">#{settled.card.collectorNumber}</span>
              <Rarity card={settled.card} />
            </p>
            <CardmarketLink cardId={settled.card.id} className="relative z-1 py-1 text-xs" />
          </>
        ) : (
          <p className="text-xs text-muted">
            {scan.status === 'failed'
              ? scan.error
              : found
                ? (found.note ?? 'Pick the version you have.')
                : 'Name, set and number'}
          </p>
        )
      }
    >
      {settled ? (
        <Stepper
          value={scan.quantity}
          of={`Copies of ${name}`}
          onStep={(delta) =>
            busy
              ? undefined
              : scan.quantity + delta < 1
                ? remove()
                : changeScan(slug, scan.id, { quantity: Math.min(99, scan.quantity + delta) })
          }
        />
      ) : (
        <>
          {scan.status === 'reading' && <Spinner />}
          {scan.status === 'failed' && (
            <button type="button" className="pill" onClick={() => retryScan(slug, scan)}>
              Try again
            </button>
          )}
          {found && (
            <button type="button" className="pill" onClick={onOpen}>
              {found.status === 'version' ? 'Pick version' : 'Check'}
            </button>
          )}
          <button type="button" className="-mr-1 p-1.5 text-dim" aria-label={`Discard ${name}`} onClick={remove}>
            <Icon name="close" className="size-4" />
          </button>
        </>
      )}
    </CardRow>
  )
}

/** Corrects what a photo was taken for: another card, or another printing of it. */
function FixScan({ slug, scan, onClose }: { slug: GameSlug; scan: FoundScan; onClose: () => void }) {
  const [name, setName] = useState(scan.name)
  const [searching, setSearching] = useState(!scan.name)
  const photo = <img src={scan.url} alt="Your photo" className="max-h-40 rounded-md border border-border" />
  if (searching) {
    return (
      <Dialog title="Which card is this?" onClose={onClose}>
        <div className="mb-3 flex justify-center">{photo}</div>
        <NameSearch
          slug={slug}
          initial={name}
          onPick={(picked) => {
            setName(picked)
            setSearching(false)
          }}
        />
      </Dialog>
    )
  }
  return (
    <Dialog title={name} onClose={onClose}>
      <div className="mb-4 flex items-start gap-4">
        {photo}
        <div className="grid justify-items-start gap-2">
          {scan.note && name === scan.name && <p className="text-sm text-dim">{scan.note}</p>}
          <button type="button" className="pill" onClick={() => setSearching(true)}>
            <Icon name="search" className="size-4" />
            Not this card
          </button>
        </div>
      </div>
      <PickPrinting
        key={name}
        slug={slug}
        name={name}
        suggested={name === scan.name ? scan.printing : null}
        onPick={(printing) => {
          changeScan(slug, scan.id, { name, status: 'ready', note: null, printing })
          onClose()
        }}
      />
    </Dialog>
  )
}

type ScannedPrinting = Omit<Printing, 'owned'>

function PickPrinting(props: {
  slug: GameSlug
  name: string
  suggested: ScannedPrinting | null
  onPick: (printing: ScannedPrinting) => void
}) {
  const { slug, suggested } = props
  const printings = usePrintings(GAMES[slug].game, props.name)
  const [picked, setPicked] = useState(suggested)
  const chosen = picked ?? (printings?.length === 1 ? printings[0]! : null)
  // The suggestion comes first, and is there before the others are.
  const others = printings?.filter((p) => p.card.id !== suggested?.card.id) ?? []
  const ownedSuggestion = printings?.find((p) => p.card.id === suggested?.card.id)?.owned ?? 0
  return (
    <>
      <div role="radiogroup" aria-label="Version" className="grid max-h-[40dvh] gap-1.5 overflow-y-auto">
        {[...(suggested ? [{ ...suggested, owned: ownedSuggestion }] : []), ...others].map((printing) => (
          <PrintingOption
            key={printing.card.id}
            slug={slug}
            printing={printing}
            owned={printing.owned}
            selected={chosen?.card.id === printing.card.id}
            onSelect={() => setPicked(printing)}
          />
        ))}
        {!printings && (
          <p className="py-2">
            <Spinner label="Finding printings..." />
          </p>
        )}
        {printings?.length === 0 && !suggested && <p className="py-2 text-sm text-muted">No printings found.</p>}
      </div>
      <div className="mt-4 flex">
        <button
          type="button"
          className={actionButton(true)}
          disabled={!chosen}
          onClick={() => chosen && props.onPick(chosen)}
        >
          Use this version
        </button>
      </div>
    </>
  )
}

type CameraState = 'starting' | 'on' | 'denied' | 'missing'

/** The camera with a frame to hold a card in, or photos from the device. */
function Camera({ onPhoto }: { onPhoto: (photo: Blob) => void }) {
  const video = useRef<HTMLVideoElement>(null)
  const files = useRef<HTMLInputElement>(null)
  const [state, setState] = useState<CameraState>('starting')
  const [flash, setFlash] = useState(0)
  /** Whether the flashlight is on; undefined when there is none, or the browser cannot switch it. */
  const [torch, setTorch] = useState<boolean>()

  useEffect(() => {
    let stream: MediaStream | undefined
    let left = false
    const start = async () => {
      if (!navigator.mediaDevices) return setState('missing') // only offered over https
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1440 } },
        })
        if (left) return stream.getTracks().forEach((track) => track.stop())
        stream.getVideoTracks()[0]!.onended = () => setState('missing')
        video.current!.srcObject = stream
        await video.current!.play()
        setState('on')
        if ('torch' in (stream.getVideoTracks()[0]!.getCapabilities?.() ?? {})) setTorch(false)
      } catch (err) {
        if (!left) setState(err instanceof DOMException && err.name === 'NotAllowedError' ? 'denied' : 'missing')
      }
    }
    void start()
    return () => {
      left = true
      stream?.getTracks().forEach((track) => track.stop())
    }
  }, [])

  const switchTorch = async () => {
    const [track] = (video.current!.srcObject as MediaStream).getVideoTracks()
    try {
      // Not in TypeScript's types yet.
      await track!.applyConstraints({ advanced: [{ torch: !torch } as MediaTrackConstraintSet] })
      setTorch(!torch)
    } catch (err) {
      console.error(err)
      toast('The flashlight could not be switched.')
    }
  }
  const shoot = () => {
    const from = video.current!
    // Only what is on the screen: the video is cropped to fill its box.
    const scale = Math.max(from.clientWidth / from.videoWidth, from.clientHeight / from.videoHeight)
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(from.clientWidth / scale)
    canvas.height = Math.round(from.clientHeight / scale)
    const [x, y] = [(from.videoWidth - canvas.width) / 2, (from.videoHeight - canvas.height) / 2]
    canvas.getContext('2d')!.drawImage(from, -x, -y)
    canvas.toBlob((photo) => photo && onPhoto(photo), 'image/jpeg', 0.92)
    setFlash((n) => n + 1)
  }
  const addFiles = (list: FileList) => [...list].forEach((file) => onPhoto(file))

  return (
    <section
      aria-label="Camera"
      className="panel mx-auto max-w-sm overflow-hidden"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault()
        addFiles(e.dataTransfer.files)
      }}
    >
      <div
        className={`relative mx-auto max-w-full overflow-hidden bg-black text-white ${
          state === 'denied' || state === 'missing' ? 'h-32' : 'aspect-[0.78] max-h-[52dvh]'
        }`}
      >
        <video ref={video} muted playsInline className={`size-full object-cover ${state === 'on' ? '' : 'invisible'}`} />
        {state === 'on' ? (
          <span aria-hidden className="absolute inset-[5%] m-auto aspect-[0.716] max-h-[90%] rounded-xl border-2 border-white/80" />
        ) : (
          <p className="absolute inset-0 flex items-center justify-center p-8 text-center text-sm text-white/80">
            {state === 'starting' ? (
              'Starting the camera…'
            ) : state === 'denied' ? (
              'The camera is blocked. Allow it for this site in your browser, or choose photos of your cards.'
            ) : (
              'No camera found. Choose photos of your cards, or drop them here.'
            )}
          </p>
        )}
        {flash > 0 && <span key={flash} aria-hidden className="shutter pointer-events-none absolute inset-0 bg-white" />}
      </div>
      <div className="grid grid-cols-3 items-center p-3">
        <button
          type="button"
          className="flex h-11 items-center gap-2 justify-self-start rounded-lg px-2 text-sm font-medium text-dim"
          onClick={() => files.current!.click()}
        >
          <Icon name="photo" />
          Photos
        </button>
        <button
          type="button"
          aria-label="Scan card"
          className="size-16 justify-self-center rounded-full border-4 border-accent bg-ink bg-clip-content p-1 transition-transform active:scale-95 disabled:opacity-40"
          disabled={state !== 'on'}
          onClick={shoot}
        />
        {torch !== undefined && state === 'on' && (
          <button
            type="button"
            aria-label="Flashlight"
            aria-pressed={torch}
            className={`flex size-11 items-center justify-center justify-self-end rounded-full ${torch ? 'bg-ink text-bg' : 'text-dim'}`}
            onClick={switchTorch}
          >
            <Icon name="flash" />
          </button>
        )}
        <input
          ref={files}
          type="file"
          accept="image/*"
          multiple
          hidden
          onChange={(e) => {
            addFiles(e.target.files!)
            e.target.value = '' // so the same photo can be chosen again
          }}
        />
      </div>
    </section>
  )
}
