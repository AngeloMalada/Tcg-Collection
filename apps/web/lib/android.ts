/** Where the Android app is published. The app itself looks for updates there too. */
export const LATEST_RELEASE = 'https://github.com/AngeloMalada/Sidedecked/releases/latest'

/**
 * An address that opens a list in the Android app, or its download page when it is not installed.
 * Null where that cannot work: on other systems, and in browsers inside other apps, which show an
 * error page instead.
 */
export function androidAppLink(listId: string): string | null {
  const { userAgent } = navigator
  if (!/Android/i.test(userAgent) || /; wv\)|FBAN|FBAV|Instagram/i.test(userAgent)) return null
  const download = encodeURIComponent(LATEST_RELEASE)
  return `intent://lists/${listId}#Intent;scheme=sidedecked;package=com.sidedecked.app;S.browser_fallback_url=${download};end`
}
