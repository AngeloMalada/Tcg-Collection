import { expect, test } from 'vitest'
import { decodeLink, type SharedLine } from '../lib/shared-list'

/* Links as app versions up to 1.3.1 made them. */

const card = (quantity: number, name: string, setCode: string | null = null, collectorNumber: string | null = null, foil = false): SharedLine => ({
  quantity, name, setCode, collectorNumber, foil,
})
async function deflate(text: string) {
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream('deflate-raw'))
  return Buffer.from(await new Response(stream).arrayBuffer()).toString('base64url')
}

test('reads short links, plain and compressed', async () => {
  const lines = [card(4, '', 'M10', '146'), card(1, '', 'C21', '263', true)]
  for (const link of [
    'https://tcg-collection-web.vercel.app/list#r=TM_4.M10.146_1~.C21.263&web=1',
    `Here's my list: https://angelomalada.github.io/Tcg-Collection/list/#z=${await deflate('TM\n4 M10 146\n1* C21 263')} — have a look!`,
  ]) {
    expect(await decodeLink(link)).toEqual({ listType: 'TRADE', game: 'MTG', lines })
  }
  expect(await decodeLink(`/list#z=${await deflate('WY\n2 RA01-EN008\n3 =Maxx "C"')}`)).toEqual({
    listType: 'WANT',
    game: 'YUGIOH',
    lines: [card(2, '', 'RA01', 'RA01-EN008'), card(3, 'Maxx "C"')],
  })
})

test('reads links that carry the list as text', async () => {
  const text = `TCG Vault · Trade list · Yu-Gi-Oh!
3 Ash Blossom & Joyous Spring
- 2x Called by the Grave
1 Sol Ring (C21) 263 *F*
Sideboard:
1X Maxx "C" [RA01 #EN008] *Holo*`
  expect(await decodeLink(`/list#d=${await deflate(text)}`)).toEqual({
    listType: 'TRADE',
    game: 'YUGIOH',
    lines: [
      card(3, 'Ash Blossom & Joyous Spring'),
      card(2, 'Called by the Grave'),
      card(1, 'Sol Ring', 'C21', '263', true),
      card(1, 'Maxx "C"', 'RA01', 'EN008', true),
    ],
  })
})

test('damaged links are not lists', async () => {
  for (const link of ['2x Sol Ring', '/list#d=AAAA', '/list#z=AAAA', '/list#r=XX_1.M10.146']) {
    expect(await decodeLink(link)).toBeNull()
  }
})
