import type { Metadata } from 'next'
import Link from 'next/link'
import { TextPage } from '@/components/site'

export const metadata: Metadata = { title: 'About', description: 'What TCG Collection is, who makes it and where its data comes from.' }

export default function AboutPage() {
  return (
    <TextPage title="About TCG Collection">
      <p>
        TCG Collection keeps track of your Yu-Gi-Oh! and Magic: The Gathering cards: which ones you own, what they are
        worth, and which ones you still want. It runs in the browser and as an Android app, and both show the same
        collection.
      </p>
      <p>It is an independent project, made and run by Angelo Malada. It is free, and has no ads.</p>
      <h2>Where the data comes from</h2>
      <ul>
        <li>
          <strong>Yu-Gi-Oh! cards, pictures and tournament decks:</strong>{' '}
          <a href="https://ygoprodeck.com">YGOPRODeck</a>
        </li>
        <li>
          <strong>Magic cards and pictures:</strong> <a href="https://scryfall.com">Scryfall</a>
        </li>
        <li>
          <strong>Magic tournament decks:</strong> <a href="https://topdeck.gg">TopDeck.gg</a>
        </li>
        <li>
          <strong>Magic precons:</strong> <a href="https://mtgjson.com">MTGJSON</a>
        </li>
        <li>
          <strong>Prices:</strong> <a href="https://www.cardmarket.com">Cardmarket</a>’s public price guide, renewed once
          a day
        </li>
      </ul>
      <p>None of them make, run or endorse TCG Collection.</p>
      <h2>Something to say?</h2>
      <p>
        Ideas and reports of mistakes are welcome. See <Link href="/contact">how to get in touch</Link>.
      </p>
    </TextPage>
  )
}
