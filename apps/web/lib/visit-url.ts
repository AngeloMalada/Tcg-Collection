/** Who or what a page belongs to: usernames, and links that open a list or deck for whoever has them. */
const PERSONAL = /\/(people|friends|lists|decks|binders)\/[^/]+/g

/** The address of a page as the visitor statistics get it: without names, share links, searches or anything after a #. */
export function visitUrl(address: string) {
  const url = new URL(address)
  url.pathname = url.pathname.replace(PERSONAL, '/$1/-')
  url.hash = ''
  for (const key of [...url.searchParams.keys()]) if (!key.startsWith('utm_')) url.searchParams.delete(key)
  return url.toString()
}
