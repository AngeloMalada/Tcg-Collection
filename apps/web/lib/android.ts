/**
 * An address that opens a shared list in the Android app, or [fallback] when it is not installed.
 * Null where that cannot work: on other systems, and in browsers inside other apps, which show an
 * error page instead.
 */
export function androidAppLink(hash: string, fallback: string): string | null {
  const { userAgent } = navigator
  if (!/Android/i.test(userAgent) || /; wv\)|FBAN|FBAV|Instagram/i.test(userAgent)) return null
  const list = /^#([dzr]=[\w.~=-]+)/i.exec(hash)?.[1]
  if (!list) return null
  return `intent://list?${list}#Intent;scheme=tcgvault;package=com.tcgvault.app;S.browser_fallback_url=${encodeURIComponent(fallback)};end`
}

/** At the end of a list's address: show it here, without offering it to the Android app first. */
export const STAY = '&web=1'
