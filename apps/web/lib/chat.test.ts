import { expect, test } from 'vitest'
import { mergeMessages, withLinks } from './chat'

const list = (...ids: number[]) => ids.map((id) => ({ id, mine: false, text: '', sentAt: 0 }))
const ids = (messages: { id: number }[]) => messages.map((m) => m.id)

test('pages of messages are put together, without those deleted meanwhile', () => {
  expect(ids(mergeMessages(list(1, 2, 5, 6, 7), list(5, 7, 8), true))).toEqual([1, 2, 5, 7, 8])
  expect(ids(mergeMessages(list(5, 6), list(2, 3), false))).toEqual([2, 3, 5, 6])
  expect(ids(mergeMessages(list(5, 6), [], true))).toEqual([])
  expect(ids(mergeMessages(list(5, 6), [], false))).toEqual([5, 6])
})

test('links in a message are found', () => {
  expect(withLinks('See https://a.b/lists/1?x=2, (or http://c.d)!')).toEqual([
    { text: 'See ' },
    { text: 'https://a.b/lists/1?x=2', href: 'https://a.b/lists/1?x=2' },
    { text: ', (or ' },
    { text: 'http://c.d', href: 'http://c.d' },
    { text: ')!' },
  ])
  expect(withLinks('javascript:alert(1)')).toEqual([{ text: 'javascript:alert(1)' }])
})
