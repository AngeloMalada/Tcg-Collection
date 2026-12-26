import { toast } from './toast'

/** Hands [text] to the phone's share menu, or copies it where people paste into a chat themselves. */
export async function share(text: string, copied: string) {
  if (navigator.share && matchMedia('(pointer: coarse)').matches) {
    await navigator.share({ text }).catch(() => {}) // closing the menu is not an error
    return
  }
  await navigator.clipboard.writeText(text).then(
    () => toast(copied),
    () => toast('Your browser did not allow copying.'),
  )
}
