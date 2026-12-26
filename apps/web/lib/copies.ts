import type { CopyGroup } from './types'

export type Condition = CopyGroup['condition']
export type Language = CopyGroup['language']

/** As Cardmarket grades them, the best first. */
export const CONDITIONS: Record<Condition, string> = {
  MT: 'Mint',
  NM: 'Near mint',
  EX: 'Excellent',
  GD: 'Good',
  LP: 'Light played',
  PL: 'Played',
  PO: 'Poor',
}
export const LANGUAGES: Record<Language, string> = {
  EN: 'English',
  DE: 'German',
  FR: 'French',
  IT: 'Italian',
  ES: 'Spanish',
  PT: 'Portuguese',
  JA: 'Japanese',
  KO: 'Korean',
  ZH: 'Chinese',
  RU: 'Russian',
}

export type CopyKind = Omit<CopyGroup, 'quantity'>
/** What copies are unless somebody says otherwise. */
export const USUAL: CopyKind = { foil: false, condition: 'NM', language: 'EN', binderId: null }
export const isSame = (a: CopyKind, b: CopyKind) =>
  a.foil === b.foil && a.condition === b.condition && a.language === b.language && a.binderId === b.binderId

/** The copies of a card that has no special ones. */
export const usualCopies = ({ quantity, foilQuantity }: { quantity: number; foilQuantity: number }): CopyGroup[] =>
  [
    { ...USUAL, quantity: quantity - foilQuantity },
    { ...USUAL, foil: true, quantity: foilQuantity },
  ].filter((g) => g.quantity > 0)

/** [groups] with [delta] more copies of a [kind], which stays listed when none are left. */
export function withMore(groups: CopyGroup[], kind: CopyKind, delta: number): CopyGroup[] {
  if (!groups.some((g) => isSame(g, kind))) return delta > 0 ? [...groups, { ...kind, quantity: delta }] : groups
  return groups.map((g) => (isSame(g, kind) ? { ...g, quantity: Math.max(0, g.quantity + delta) } : g))
}

/** "2 EX, 1 DE" for copies that are not near mint and English; empty if all are. */
export function unusualAsText(groups: CopyGroup[]): string {
  const counts = new Map<string, number>()
  for (const { condition, language, quantity } of groups) {
    const kind = [condition !== 'NM' && condition, language !== 'EN' && language].filter(Boolean).join(' ')
    if (kind) counts.set(kind, (counts.get(kind) ?? 0) + quantity)
  }
  return [...counts].map(([kind, quantity]) => `${quantity} ${kind}`).join(', ')
}
