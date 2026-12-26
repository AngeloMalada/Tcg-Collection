import { expect, test } from 'vitest'
import { visitUrl } from '../lib/visit-url'

const visit = (path: string) => visitUrl(`https://banishd.app${path}`).replace('https://banishd.app', '')

test('visitor statistics do not get names or share links', () => {
  expect(visit('/people/Ana%20B')).toBe('/people/-')
  expect(visit('/lists/abc123')).toBe('/lists/-')
  expect(visit('/decks/abc123')).toBe('/decks/-')
  expect(visit('/app/yugioh/friends/ana/chat')).toBe('/app/yugioh/friends/-/chat')
  expect(visit('/app/mtg/collection/binders/12')).toBe('/app/mtg/collection/binders/-')
  expect(visit('/list#r=secret')).toBe('/list')
  expect(visit('/app/mtg/collection?q=cat&utm_source=reddit')).toBe('/app/mtg/collection?utm_source=reddit')
})

test('other pages stay as they are', () => {
  for (const path of ['/', '/privacy', '/app/mtg/lists', '/app/yugioh/card/123', '/app/mtg/sets/neo']) expect(visit(path)).toBe(path)
})
