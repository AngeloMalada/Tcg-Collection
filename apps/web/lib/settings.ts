import type { GameSlug } from './games'
import type { Accent, Theme } from './themes'

/** This browser's settings. Cookies, so the server draws the first page the right way. */
export type Settings = { game: GameSlug; theme: Theme; unique: 'true' | 'false'; tour: 'seen' } & {
  // Each theme remembers its own.
  [T in Theme as `accent-${T}`]: Accent
}

export function saveSetting<K extends keyof Settings>(name: K, value: Settings[K]) {
  document.cookie = `${name}=${value}; path=/; max-age=31536000; samesite=lax`
}

/** The same in the browser as `setting` on the server. */
export const savedSetting = <K extends keyof Settings>(name: K) =>
  document.cookie
    .split('; ')
    .find((cookie) => cookie.startsWith(`${name}=`))
    ?.slice(name.length + 1) as Settings[K] | undefined
