/** A stop of the guided tour. The Android app has the same ones, see Tour.kt. */
export type TourStep = {
  title: string
  text: string
  /** What to point at: the element with this `data-tour`. */
  target?: string
  /** The tab it is on. Those without one can be seen on every tab. */
  tab?: 'sets' | 'collection' | 'decks' | 'lists' | 'friends' | 'value'
  /** The category of the catalog, or the part of the decks, it shows. */
  category?: string
  /** Whether to choose a theme right there. */
  picksTheme?: boolean
}

export const TOUR: TourStep[] = [
  {
    title: 'Welcome to Banishd',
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
    text: 'Search the catalog by name. Open a set to see every version of its cards with their prices. Press a card for its details, and + for the ones you own.',
    target: 'search',
    tab: 'sets',
  },
  {
    title: 'Whole decks',
    text: 'Under Precons you find every structure deck, and boxes like Duel Devastator, to add to your collection in one go.',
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
    text: 'All your cards with their prices. Open one to note its condition and language, what you paid, or a price to wait for. Select changes many cards at once.',
    target: 'nav-collection',
    tab: 'collection',
  },
  {
    title: 'Sets, binders, trades and value',
    text: 'See how complete your sets are, which binder each card is in, how much you gained with every trade or sale, and what it’s all worth over time.',
    target: 'collection',
    tab: 'value',
  },
  {
    title: 'Check a price',
    text: 'Scan a card here to open exactly that version on Cardmarket. This does not add it to your collection.',
    target: 'nav-scan',
  },
  {
    title: 'Decks',
    text: 'Build decks and see what you’re missing and whether they are legal. Next to yours are decks other people share, and the meta decks that do best in tournaments.',
    target: 'nav-decks',
    tab: 'decks',
    category: 'own',
  },
  {
    title: 'Lists',
    text: 'Collect the cards you want or trade, and see what they cost together. Share a list with a link, or copy it as text.',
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
    title: 'Duel mode',
    text: 'Count life points for Yu-Gi-Oh!, standard Magic and Commander, roll dice and toss a coin. You can also scan a Yu-Gi-Oh! card in another language to see the English one.',
    target: 'duel',
    tab: 'sets',
  },
  {
    title: 'Notifications',
    text: 'Friend requests, messages and prices you wait for are all here. Turn them on for this device to be told right away.',
    target: 'notifications',
    tab: 'sets',
  },
  {
    title: 'Account and settings',
    text: 'Set price alerts for cards you have or want, make a public page to share, export or import your collection, and manage your account.',
    target: 'settings',
    tab: 'sets',
  },
  {
    title: 'See this again',
    text: 'Press the question mark whenever you want to take this tour again.',
    target: 'help',
    tab: 'sets',
  },
  {
    title: 'Pick your theme',
    text: 'That’s everything! Last of all, choose the colours you like best. You can change them at any time in the settings here.',
    target: 'settings',
    tab: 'sets',
    picksTheme: true,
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
