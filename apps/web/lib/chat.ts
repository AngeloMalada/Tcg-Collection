import type { Friends, Message } from './types'

/** How many requests and messages the user has not seen to. */
export const newsOf = ({ received, chats }: Friends) => received.length + chats.reduce((sum, c) => sum + c.unread, 0)

/** Puts newer or older messages with those already [shown]. What is missing between the [page]'s first and last was deleted. */
export function mergeMessages(shown: Message[], page: Message[], isLatest: boolean): Message[] {
  const first = page[0]?.id ?? (isLatest ? 0 : Infinity)
  const last = isLatest ? Infinity : (page.at(-1)?.id ?? 0)
  return [...shown.filter((m) => m.id < first || m.id > last), ...page].sort((a, b) => a.id - b.id)
}

/** [text] in parts, those that are links apart from the rest. */
export function withLinks(text: string): { text: string; href?: string }[] {
  // A full stop or bracket after a link is not part of it.
  return text.split(/(https?:\/\/[^\s<>"]*[^\s<>".,;:!?)\]}'])/).flatMap((part, i) => (part ? [i % 2 ? { text: part, href: part } : { text: part }] : []))
}

const draftKey = (name: string) => `draft:${name}`

/** Text to start a message with, for the chat with [name] that is opened next. */
export const leaveDraft = (name: string, text: string) => sessionStorage.setItem(draftKey(name), text)
export function takeDraft(name: string): string {
  const text = sessionStorage.getItem(draftKey(name)) ?? ''
  sessionStorage.removeItem(draftKey(name))
  return text
}
