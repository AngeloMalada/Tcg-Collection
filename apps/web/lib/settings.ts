import type { GameSlug } from './games'

/** This browser's settings. Cookies, so the server draws the first page the right way. */
export type Settings = { game: GameSlug; theme: 'light' | 'dark'; unique: 'true' | 'false'; tour: 'seen' }

export function saveSetting<K extends keyof Settings>(name: K, value: Settings[K]) {
  document.cookie = `${name}=${value}; path=/; max-age=31536000; samesite=lax`
}
