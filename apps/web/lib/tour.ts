/** A stop of the guided tour. The Android app has the same ones, see Tour.kt. */
export type TourStep = {
  title: string
  text: string
  /** What to point at: the element with this `data-tour`. */
  target?: string
  /** The tab it is on. Those without one can be seen on every tab. */
  tab?: 'sets' | 'collection' | 'lists' | 'friends' | 'value'
  /** The category of the catalog it shows. */
  category?: string
}

export const TOUR: TourStep[] = [
  {
    title: 'Welcome to TCG Collection',
    text: 'Here is a short tour of everything you can do. You can leave it at any time.',
    tab: 'sets',
  },
  {
    title: 'Two games',
    text: 'Switch between Yu-Gi-Oh! and Magic: The Gathering here. Each has its own catalog, collection and lists.',
    target: 'game',
    tab: 'sets',
  },
  {
    title: 'Find any card or set',
    text: 'Search the catalog by name. Open a set to see every version of its cards with their prices, and press + for the ones you own.',
    target: 'search',
    tab: 'sets',
  },
  {
    title: 'Whole decks',
    text: 'Under Precons you find every structure deck, and boxes like Duel Devastator, to add to your collection in one go. Meta shows the Yu-Gi-Oh! decks that do best in tournaments, and turns one into a list of the cards you’re missing.',
    target: 'categories',
    tab: 'sets',
    category: 'Precons',
  },
  {
    title: 'Add cards with your camera',
    text: 'Scan the small code printed on a card to put it in your collection, one card after the other.',
    target: 'scan-to-add',
    tab: 'sets',
  },
  {
    title: 'Your collection',
    text: 'All your cards with their prices. Search and sort them, mark favourites, and open a card to see how its price moved.',
    target: 'nav-collection',
    tab: 'collection',
  },
  {
    title: 'Check a price',
    text: 'Scan a card here to open exactly that version on Cardmarket. This does not add it to your collection.',
    target: 'nav-scan',
  },
  {
    title: 'Lists',
    text: 'Collect the cards you want, trade or build a deck with, and see what they cost together. Share a list with a link, or copy it as text.',
    target: 'nav-lists',
    tab: 'lists',
  },
  {
    title: 'Friends',
    text: 'Add friends to see their public lists and the cards you could trade, and to chat with them.',
    target: 'friends',
    tab: 'friends',
  },
  {
    title: 'What it’s all worth',
    text: 'Follow the value of your collection over time, and see which cards rose and fell the most. Enter what you paid for a card to see your profit.',
    target: 'nav-value',
    tab: 'value',
  },
  {
    title: 'Duel mode',
    text: 'Count life points for Yu-Gi-Oh!, standard Magic and Commander, roll dice and toss a coin. You can also scan a Yu-Gi-Oh! card in another language to see the English one.',
    target: 'duel',
    tab: 'sets',
  },
  {
    title: 'Account and settings',
    text: 'Set price alerts for cards you have or want, export or import your collection, and manage your account.',
    target: 'settings',
    tab: 'sets',
  },
  {
    title: 'That’s everything',
    text: 'Press the question mark whenever you want to see this tour again.',
    target: 'help',
    tab: 'sets',
  },
]

export type Box = { left: number; top: number; width: number; height: number }

/** Where the explanation goes: below what it is about or above it, whichever has more room, and never off the screen. */
export function placeBeside(target: Box | undefined, screen: { width: number; height: number }) {
  const width = Math.min(352, screen.width - 32)
  const centred = (screen.width - width) / 2
  if (!target) return { width, left: centred, top: screen.height * 0.3 }
  const left = Math.max(16, Math.min(target.left + target.width / 2 - width / 2, screen.width - width - 16))
  return target.top + target.height / 2 < screen.height / 2
    ? { width, left, top: target.top + target.height + 14 }
    : { width, left, bottom: screen.height - target.top + 14 }
}
