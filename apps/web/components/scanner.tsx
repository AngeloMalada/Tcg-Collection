'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { findCardByCode, findEnglishCard } from '@/lib/actions'
import { GAMES, type Game, type GameSlug } from '@/lib/games'
import { prepareReader, readText, type TextLine } from '@/lib/ocr'
import { cardmarketPath } from './cardmarket-link'
import { Icon } from './icons'
import { toast } from './toast'

/** What to hold in the frame, and an example of it. */
const CODES: Record<GameSlug, { where: string; example: string }> = {
  yugioh: { where: 'the code under the picture', example: 'RA02-EN023' },
  mtg: { where: 'the number and set at the bottom left', example: '0123 FDN • EN' },
}

const ANY_LANGUAGE = { where: 'the number at the bottom left, or the code under the picture,', example: '89631139' }

const GIVE_UP_AFTER = 25_000
/** The frame, as a share of the camera picture. What is outside it is not read. */
const FRAME = { width: 0.88, height: 0.34 }
/** The frame holds a few lines of text, which are found in a smaller and so much faster picture. */
const FRAME_LOOK_SIZE = 736

type CameraState = 'starting' | 'on' | 'denied' | 'missing'
type Status = 'idle' | 'looking' | 'opening'
export type FoundPrinting = NonNullable<Awaited<ReturnType<typeof findCardByCode>>>

/** After coming back from Cardmarket, the card may still be in front of the camera: wait for a tap. */
let startsByItself: boolean | undefined
function shouldStart() {
  const start =
    startsByItself ??
    (performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined)?.type !== 'back_forward'
  startsByItself = true
  return start
}

export type EnglishCard = NonNullable<Awaited<ReturnType<typeof findEnglishCard>>>

/** What [find] makes of the text in this picture. */
async function findIn<T>(picture: ImageBitmap, lookSize: number | undefined, find: (lines: TextLine[]) => Promise<T>) {
  const lines = await readText(picture, lookSize)
  if (!lines.some((l) => /[0-9OIL]{2}/i.test(l.text))) return // every code has a number
  // The limits of the API; no card has more text than that.
  return find(lines.slice(0, 100).map((l) => ({ ...l, text: l.text.slice(0, 300) })))
}

/** Reads the printed code of a card and opens that card on Cardmarket, to see its price. */
export function Scanner({
  slug,
  onAdd,
  onEnglish,
}: {
  slug: GameSlug
  /** Gets one card after the other instead, and tells whether it could be added. */
  onAdd?: (found: FoundPrinting) => Promise<boolean>
  /** Gets the English version of a card in any language instead. Only for Yu-Gi-Oh!. */
  onEnglish?: (card: EnglishCard) => void
}) {
  const { game } = GAMES[slug]
  const adds = onAdd !== undefined
  /** Stays in the app, so that coming here always means to scan. */
  const takesMore = adds || onEnglish !== undefined
  const video = useRef<HTMLVideoElement>(null)
  const files = useRef<HTMLInputElement>(null)
  const [camera, setCamera] = useState<CameraState>('starting')
  const [status, setStatus] = useState<Status>('idle')
  const [problem, setProblem] = useState<string>()
  const [added, setAdded] = useState<string>()
  /** Whether the flashlight is on; undefined when there is none, or the browser cannot switch it. */
  const [torch, setTorch] = useState<boolean>()

  /** The card in a picture, and what to do with it: that tells whether to look for another one. */
  const findCard = useCallback(
    async (picture: ImageBitmap, lookSize?: number) => {
      if (onEnglish) {
        const card = await findIn(picture, lookSize, findEnglishCard)
        const use = async () => {
          setStatus('idle')
          onEnglish(card!)
          return false
        }
        return card && { id: card.imageUrl, use }
      }
      const found = await findIn(picture, lookSize, (lines) => findCardByCode(game, lines))
      const use = async () => {
        const { id, name } = found!.card
        if (!onAdd) {
          setStatus('opening')
          window.location.assign(cardmarketPath(id, false))
          return false
        }
        const isAdded = await onAdd(found!)
        if (isAdded) setAdded(name)
        else setStatus('idle')
        return isAdded
      }
      return found && { id: found.card.id, use }
    },
    [game, onAdd, onEnglish],
  )

  useEffect(() => {
    prepareReader().catch(console.error) // the first picture tries again, and says so if it fails
    // The browser may bring this page back as it was left, with a camera that has stopped.
    const restart = (e: PageTransitionEvent) => e.persisted && window.location.reload()
    window.addEventListener('pageshow', restart)
    return () => window.removeEventListener('pageshow', restart)
  }, [])

  useEffect(() => {
    let stream: MediaStream | undefined
    let left = false
    const start = async () => {
      if (!navigator.mediaDevices) return setCamera('missing') // only offered over https
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment', width: { ideal: 2560 }, height: { ideal: 1920 } },
        })
        if (left) return stream.getTracks().forEach((track) => track.stop())
        const track = stream.getVideoTracks()[0]!
        track.onended = () => setCamera('missing')
        video.current!.srcObject = stream
        await video.current!.play()
        setCamera('on')
        if ('torch' in (track.getCapabilities?.() ?? {})) setTorch(false)
        if (shouldStart() || takesMore) setStatus('looking')
      } catch (err) {
        if (!left) setCamera(err instanceof DOMException && err.name === 'NotAllowedError' ? 'denied' : 'missing')
      }
    }
    void start()
    return () => {
      left = true
      stream?.getTracks().forEach((track) => track.stop())
    }
  }, [takesMore])

  // Reads the frame over and over until there is a code in it.
  useEffect(() => {
    if (status !== 'looking') return
    let stopped = false
    const look = async () => {
      let before: string | undefined
      /** Stays in front of the camera for a while after it was added. */
      let addedId: string | undefined
      let since: number | undefined
      while (!stopped) {
        // A hidden page has no picture, and it should not cost battery.
        if (document.hidden) {
          await new Promise((resolve) => setTimeout(resolve, 500))
          since = undefined
          continue
        }
        const found = await findCard(await pictureInFrame(video.current!), FRAME_LOOK_SIZE)
        if (stopped) return
        const cardId = found?.id
        // Twice the same, because one misread digit is another card.
        if (found && cardId === before && cardId !== addedId) {
          if (!(await found.use())) return
          addedId = cardId
          since = undefined
        }
        before = cardId ?? before
        since ??= Date.now() // from the first answer: the text reader may have to be downloaded first
        if (Date.now() - since > GIVE_UP_AFTER) {
          setProblem(addedId ? undefined : 'No code found. Move closer until the code is sharp, and tilt the card if it shines.')
          return setStatus('idle')
        }
      }
    }
    look().catch((err) => {
      console.error(err)
      if (stopped) return
      setProblem('The card could not be looked up. Check your connection and try again.')
      setStatus('idle')
    })
    return () => {
      stopped = true
    }
  }, [status, findCard])

  const readFile = async (file: File) => {
    setProblem(undefined)
    setStatus('idle')
    const picture = await createImageBitmap(file).catch(() => null)
    if (!picture) return setProblem('This file is not a photo the browser can open.')
    setProblem('Reading the photo…')
    try {
      const found = await findCard(picture)
      if (!found) return setProblem('No card code found on this photo.')
      setProblem(undefined)
      await found.use()
    } catch (err) {
      console.error(err)
      setProblem('The photo could not be read. Check your connection and try again.')
    }
  }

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

  const { where, example } = onEnglish ? ANY_LANGUAGE : CODES[slug]
  const message =
    status === 'opening'
      ? 'Opening Cardmarket…'
      : status === 'looking'
        ? added
          ? `Added ${added}. Show the next card, or use + below for more copies.`
          : 'Looking for the code…'
        : (problem ??
          (camera !== 'on'
            ? 'Choose a photo that shows the code.'
            : `${added ? `Added ${added}. ` : ''}Tap the button to scan ${added ? 'more cards' : 'a card'}.`))

  return (
    <section
      aria-label="Camera"
      className="panel mx-auto max-w-md overflow-hidden"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault()
        const [file] = e.dataTransfer.files
        if (file) void readFile(file)
      }}
    >
      {!takesMore && <h1 className="sr-only">Scan a card</h1>}
      <div
        className={`relative overflow-hidden bg-black text-white ${
          camera === 'denied' || camera === 'missing' ? 'h-32' : `aspect-square w-full ${takesMore ? 'max-h-[36dvh]' : 'max-h-[52dvh]'}`
        }`}
      >
        <video ref={video} muted playsInline className={`size-full object-cover transition-opacity duration-300 ${camera === 'on' ? '' : 'opacity-0'}`} />
        {camera === 'on' ? (
          <span
            aria-hidden
            className={`absolute inset-0 m-auto rounded-lg border-2 shadow-[0_0_0_100vmax_rgb(0_0_0/0.55)] transition-colors ${
              status === 'idle' ? 'border-white/70' : 'border-highlight'
            }`}
            style={{ width: `${FRAME.width * 100}%`, height: `${FRAME.height * 100}%` }}
          >
            {status === 'looking' && <span className="sweep absolute inset-x-3 top-1/2 h-0.5 rounded-full bg-highlight" />}
          </span>
        ) : (
          <p className="absolute inset-0 flex items-center justify-center p-8 text-center text-sm text-white/80">
            {camera === 'starting'
              ? 'Starting the camera…'
              : camera === 'denied'
                ? 'The camera is blocked. Allow it for this site in your browser, or choose a photo.'
                : 'No camera found. Choose a photo, or drop it here.'}
          </p>
        )}
      </div>
      <div className="px-4 pt-3 text-center">
        <p className="text-sm">
          Hold {where} in the frame, like <span className="font-mono whitespace-nowrap">{example}</span>.
        </p>
        <p role="status" className="mt-1 min-h-10 text-sm text-dim">
          {message}
        </p>
      </div>
      <div className="grid grid-cols-3 items-center px-3 pb-3">
        <button
          type="button"
          className="flex h-11 items-center gap-2 justify-self-start rounded-lg px-2 text-sm font-medium text-dim"
          onClick={() => files.current!.click()}
        >
          <Icon name="photo" />
          Photo
        </button>
        <button
          type="button"
          aria-label={status === 'looking' ? 'Stop scanning' : 'Scan card'}
          className="flex size-16 items-center justify-center justify-self-center rounded-full border-4 border-accent transition-transform active:scale-95 disabled:opacity-40"
          disabled={camera !== 'on' || status === 'opening'}
          onClick={() => {
            setProblem(undefined)
            setStatus(status === 'looking' ? 'idle' : 'looking')
          }}
        >
          <span className={`bg-ink transition-all ${status === 'looking' ? 'size-6 rounded' : 'size-12 rounded-full'}`} />
        </button>
        {torch !== undefined && camera === 'on' && (
          <button
            type="button"
            aria-label="Flashlight"
            aria-pressed={torch}
            className={`flex size-11 items-center justify-center justify-self-end rounded-full transition-colors ${torch ? 'bg-primary text-on-primary' : 'text-dim'}`}
            onClick={switchTorch}
          >
            <Icon name="flash" />
          </button>
        )}
        <input
          ref={files}
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => {
            const [file] = e.target.files!
            if (file) void readFile(file)
            e.target.value = '' // so the same photo can be chosen again
          }}
        />
      </div>
    </section>
  )
}

/** What the camera shows inside the frame, at full resolution. */
function pictureInFrame(video: HTMLVideoElement) {
  // The video is cropped to fill its box.
  const scale = Math.max(video.clientWidth / video.videoWidth, video.clientHeight / video.videoHeight)
  const width = Math.round((video.clientWidth / scale) * FRAME.width)
  const height = Math.round((video.clientHeight / scale) * FRAME.height)
  return createImageBitmap(video, (video.videoWidth - width) / 2, (video.videoHeight - height) / 2, width, height)
}
