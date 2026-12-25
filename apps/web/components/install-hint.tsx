'use client'

import { useSyncExternalStore } from 'react'
import { Icon } from './icons'

/** iPhones and iPads do not offer to install a web app by themselves. iPads say they are Macs, but have a touch screen. */
const isUninstalledOnApple = () =>
  (/iPhone|iPad/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)) &&
  !matchMedia('(display-mode: standalone)').matches

export function InstallHint() {
  const shown = useSyncExternalStore(() => () => {}, isUninstalledOnApple, () => false)
  if (!shown) return null
  return (
    <p className="panel flex items-center gap-3 px-3.5 py-3 text-sm">
      <Icon name="download" className="size-5 text-accent" />
      <span>
        <strong className="font-medium">Have this as an app:</strong> tap your browser’s share button, then “Add to Home Screen”.
      </span>
    </p>
  )
}
