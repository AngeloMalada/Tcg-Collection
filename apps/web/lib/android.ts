/**
 * An address that opens a list in the Android app, or its download page when it is not installed.
 * Null where that cannot work: on other systems, and in browsers inside other apps, which show an
 * error page instead.
 */
export function androidAppLink(listId: string): string | null {
  const { userAgent } = navigator
  if (!/Android/i.test(userAgent) || /; wv\)|FBAN|FBAV|Instagram/i.test(userAgent)) return null
  const download = encodeURIComponent('https://github.com/AngeloMalada/Tcg-Collection/releases/latest')
  return `intent://lists/${listId}#Intent;scheme=tcgvault;package=com.tcgvault.app;S.browser_fallback_url=${download};end`
}
