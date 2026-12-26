# Banishd

Track Magic: The Gathering and Yu-Gi-Oh! cards on Android and on the web, with one account.
Both apps have the same screens, and open each other's card lists.

| Path | What it is |
| --- | --- |
| `apps/api` | Backend: Hono on Vercel, Postgres on Neon (Drizzle) |
| `apps/web` | Web app: Next.js on Vercel |
| `apps/android` | Android app: Kotlin, Compose, Room |
| `docs` | GitHub Pages page behind list links from app 1.3.0 and older |

## How it fits together

- **Catalog.** Only the API talks to Scryfall, MTGJSON and YGOPRODeck. It stores what it fetches in Neon: set and
  deck lists daily (Vercel Cron), the cards of a set or deck the first time someone opens it. The catalog searches sets,
  decks and single cards; `GET /v1/catalog/cards` finds cards of any set by name, also in sets nobody has opened yet.
- **Accounts.** People sign in at [Clerk](https://clerk.com) with Google, Discord or Microsoft and choose a username, by
  which others find them to share a list. Both apps show Clerk's own screens and send its session token, valid for a
  minute, to the API. The API checks it with Clerk's public keys and makes the account on the first visit
  (`apps/api/src/auth.ts`). It needs the username in the token: in Clerk's dashboard, Sessions, the custom claim
  `{"username": "{{user.username}}"}`. This is a development instance of Clerk, which takes up to 100 users and says
  "Development mode" on its screens.
- **User data.** Everything a user owns or marks is one row in `user_items`: a kind, a key and a JSON value. The shapes
  are defined in `apps/api/src/items.ts` and mirrored by the Android app in `data/sync/SyncItems.kt`; change them together.
- **Lists.** A list is public, or private and shared with chosen users. Its link, `/lists/<id>`, opens the Android app
  or the web app. The list and its cards are rows in `user_items`; who it is shared with and who follows it are in
  `list_shares` and `list_follows`, and only known online.
- **Android** keeps working on its own database, signed in or not, and syncs when it starts, comes to the front, or
  something changes. If the same item was changed in two places, the change that reaches the server last wins. When a
  phone with its own collection joins an account, the higher count of each card is kept.
- **Scanning.** Checks the price of a card by its printed code alone (RA02-EN023, or 0123 FDN • EN). Both apps watch the
  camera, read the text inside a frame on the device, and send only that text to `POST /v1/catalog/scan`, which finds the
  card (`apps/api/src/scan.ts`). It then opens on Cardmarket; nothing is kept. "Scan to add" in the catalog instead puts one copy
  of each card it sees in the collection. Android reads with ML Kit. The web app
  runs PP-OCR in a worker; its models, about 30 MB, are copied from `node_modules` to `apps/web/public/ocr` before `dev`
  and `build`, and load on the first scan.
- **Duel mode.** Counts life for Yu-Gi-Oh!, Magic and Commander, with dice and a coin. It never leaves the device: the rules are
  in `apps/web/lib/duel.ts` and, the same, in Android's `data/model/Duel.kt`. For Yu-Gi-Oh! it also scans cards in other
  languages and shows them in English (`POST /v1/catalog/scan/english`): by the 8-digit number that is the same in every
  language, or by the set code, except on Asian cards, whose sets are numbered differently.
- **Versions.** Every rarity of a Yu-Gi-Oh! card in a set is an entry of its own, with its own count and price. Its id ends
  in the rarity (`ygo:BPRO:73819701-starlight-rare`), except for the one that has the plain id. A set also has the cards
  of everything else sold or given away under its code: Sneak Peek and Premiere! promos, Special Editions, reprints.
- **Decks.** A Yu-Gi-Oh! deck is what YGOPRODeck lists for its set, without the random bonus copies in Secret, Starlight or
  Quarter Century Secret Rare. New decks also say how many copies they have. When the contents of a deck turn out to be
  different, everyone who has added it gets the difference (`saveDeck` in `apps/api/src/catalog.ts`).
- **Cardmarket.** `GET /v1/catalog/cardmarket` gives the product pages of a card. Magic's come from Scryfall.
  Yu-Gi-Oh!'s are matched to Cardmarket's public product list, which is stored daily and names neither rarities nor
  expansions; `apps/api/src/cardmarket.ts` works those out. If a set has several versions, the apps ask which one.
- **Prices.** Collections and lists show Cardmarket's trend prices, which it publishes daily (`apps/api/src/prices.ts`).
  An entry for any version costs what the cheapest does, leaving out Magic cards that may not be played and Yu-Gi-Oh!
  cards without an English print. "from" also marks a Yu-Gi-Oh! printing
  whose rarity cannot be told apart at Cardmarket. A list adds up the price of all its
  copies. The Android app asks `POST /v1/catalog/prices` and shows no prices without a connection.
- **Value.** Value, in the Collection tab, shows what a collection is worth, how that changed, and its biggest risers and droppers
  (`apps/api/src/portfolio.ts`). Cardmarket publishes no older prices, so the API keeps the copies and prices of every
  collection once a day in `portfolio_days`, after the daily price refresh, and again whenever someone looks. History
  starts on the day this was released. It needs an account, on Android too. Someone can also enter what they paid for a
  card (`apps/api/src/purchases.ts`), and sees their profit or loss there and in the card's details.
- **Copies.** The synced collection only counts copies, so that every version of the Android app stays right about them.
  Condition, language and binder are in the table `copies` (`apps/api/src/copies.ts`), which holds only copies that are not
  near mint, English and outside any binder; the rest of the count is the usual kind, and goes first when copies are taken
  away. Changing many cards at once keeps what they were in `last_edits`, for undo.
- **Decks people build** (`apps/api/src/decks.ts`) name cards of any version, like tournament decks. `rules.ts` checks size,
  copies and banned cards, with the lists of YGOPRODeck and Scryfall. A public deck is listed for all users.
- **Trades** (`apps/api/src/trades.ts`) change the collection and keep the price of each card on that day, so the result can
  be shown as of then and as of today. What the cards given away had cost leaves the purchases and counts as realised.
- **Notifications** (`apps/api/src/notifications.ts`) are stored for the list behind the bell and pushed to browsers that
  turned them on. Android has no push service: it asks for news every so often. Target prices (`targets.ts`) are checked
  after the daily price refresh.
- **Public pages.** `/people/<name>` shows the public lists and decks of whoever turned their page on
  (`apps/api/src/profiles.ts`).
- **Small answers.** Neon's free plan sends 5 GB a month, so a collection comes without the text of its cards
  (`getBriefCards`), which is read when one is opened. The Android app needs that text on lists, trades and alerts. After
  adding a copy the web app counts by itself (`useCopies` in `apps/web/components/use-change.ts`) instead of loading the
  screen again, and loads an earlier screen again when someone goes back to it.
- **Pictures.** Those of Yu-Gi-Oh! cards come from `/v1/pictures`, because YGOPRODeck asks everybody to host their own.
  The API downloads one when it is first needed and keeps it in Postgres (`apps/api/src/pictures.ts`); Vercel's CDN
  keeps it too. Pictures of Magic cards come from Scryfall.
- **Meta.** The Decks tab ranks the Yu-Gi-Oh! decks that do best in TCG tournaments, with their decklists from YGOPRODeck
  (`apps/api/src/meta.ts`). A list can be made from a deck: from all of it, or only from the cards the user lacks. The
  second kind says how many copies the deck needs and shows the ones still missing, so it follows the collection. The
  ranking is read once a day, a decklist once, and the last ones stay when that fails: these pages of YGOPRODeck are not
  part of its documented API and may change. All decks can be filtered by place, time and banlist and sorted
  (`/v1/catalog/meta/results`); the days on which banlists began are in `meta.ts`, where a new one has to be added by hand.
  Magic has a ranking for each format from the API of
  [TopDeck.gg](https://topdeck.gg) (`apps/api/src/topdeck.ts`), which needs a free key in `TOPDECK_API_KEY` and a link
  to it wherever its results are shown. Without a key there are no meta decks for Magic.
- **Web** has a landing page at `/`, which links to the newest APK on GitHub, and the app at `/app`. Links to lists stay
  outside `/app`, as the Android app opens and sends them. The app talks to the API
  from the Next.js server only. Clerk's middleware (`apps/web/proxy.ts`) keeps the session fresh there.

## Run it locally

Needs Node 24 and a Postgres database.

```bash
npm install
cp apps/api/.env.example apps/api/.env          # then set DATABASE_URL
cp apps/web/.env.example apps/web/.env.local     # then set CLERK_SECRET_KEY
npm run db:migrate -w apps/api
npm run dev:api                                 # http://localhost:8787
npm run dev:web                                 # http://localhost:3000, in another terminal
```

Android, from `apps/android` (open this folder in Android Studio). It uses the live API unless told otherwise:

```bash
./gradlew installDebug
./gradlew installDebug -PapiBaseUrl=http://10.0.2.2:8787   # the API on this computer, from the emulator
```

`local.properties` and `keystore.properties` belong in `apps/android`.

## Check it

```bash
npm run typecheck
npm test                                        # needs a Postgres database, see apps/api/vitest.config.ts
cd apps/android && ./gradlew testDebugUnitTest
```

## Deploy

Two Vercel projects are connected to this repository, one per root directory. A push to `main` deploys both.

| Project | Root directory | Environment variables (production) |
| --- | --- | --- |
| `banishd-api` | `apps/api` | `DATABASE_URL`, `DATABASE_URL_UNPOOLED`, `CRON_SECRET`, `CLERK_PUBLISHABLE_KEY` |
| `banishd-web` | `apps/web` | `API_URL`, `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY` |

Production builds of the API apply pending migrations first. After changing `apps/api/src/schema.ts`, run
`npm run db:generate -w apps/api` and commit the result. Preview deployments of the API have no database.

Every account has a tier (`users.tier`): `LEGACY` for all who register before there are premium tiers, and `FREE` or
`PREMIUM` after that. To start the premium model, set `NEW_ACCOUNT_TIER` in `apps/api/src/tiers.ts` to `FREE`: only new
accounts change, and legacy ones keep every premium feature. Check for those with `hasPremium()`.

## License

All rights reserved. The code is public to look at, but may not be copied, changed or used without written permission;
see [LICENSE](LICENSE).
