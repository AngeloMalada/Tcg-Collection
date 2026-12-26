import type { Metadata } from 'next'
import Link from 'next/link'
import { EmailLink, TextPage } from '@/components/site'

export const metadata: Metadata = { title: 'Privacy policy', description: 'What Banishd stores about you, why, and what you can do about it.' }

export default function PrivacyPage() {
  return (
    <TextPage title="Privacy policy" updated="26 December 2026">
      <p>
        Banishd stores what it needs to keep your collection, and nothing to advertise to you or follow you
        around. There are no ads, visits to the website are only counted without cookies or names, and your data is not sold. This
        page covers the website and the Android app.
      </p>
      <p>
        Angelo Malada runs Banishd and is responsible for your data. “We” on this page means the same.{' '}
        You can reach us at <EmailLink />.
      </p>

      <h2>What is stored</h2>
      <ul>
        <li>
          <strong>Your account:</strong> your username, email address, profile picture, the Google, Discord or Microsoft
          account you sign in with, and the devices you are signed in on. Our sign-in provider, Clerk, keeps these. Our
          own database only has your username and your Clerk number.
        </li>
        <li>
          <strong>Your collection:</strong> your cards with their condition, language and binder, favourites, decks and lists, who you share
          lists with, your friends, and which lists you follow.
        </li>
        <li>
          <strong>Your messages:</strong> what you and your friends write to each other, until the writer deletes a message or
          one of you deletes their account. They are encrypted on the way, but not end-to-end: we could technically read
          them, and only would if the law or an abuse report made it necessary.
        </li>
        <li>
          <strong>Blocks and reports:</strong> whom you blocked. If you report someone, we get your reason and the last messages
          they wrote to you, and delete both within a month of dealing with it.
        </li>
        <li>
          <strong>Your collection’s value:</strong> what your cards were worth on each day, for the chart.
        </li>
        <li>
          <strong>What you paid, if you enter it:</strong> the number of copies and their price, to show your profit. Only you
          see this.
        </li>
        <li>
          <strong>Trades and sales, if you record them:</strong> the cards, the money, the day, your note, and the name you enter for the
          other person. Only you see this.
        </li>
        <li>
          <strong>Price alerts, if you turn them on:</strong> your percentages and target prices, and the alerts of the last 90 days.
        </li>
        <li>
          <strong>Notifications:</strong> what you were told in the last 90 days, until you clear it. If you turn them on for a
          browser, also the address its maker gave it.
        </li>
        <li>
          <strong>Technical records:</strong> like any website, our hosting providers log requests, including IP
          addresses, for a limited time, to keep the service running and safe. To stop floods of requests, our server also counts
          them by a scrambled form of your IP address or account, which it forgets within a day or so.
        </li>
        <li>
          <strong>Visitor statistics, on the website only:</strong> which kind of page was opened and when, how fast it was, the
          website that led to it, and the country, browser, system and kind of device. Vercel collects these for us. It tells visitors
          apart by a scrambled form of their request that changes every day, not by a cookie. We take usernames, links to lists and
          decks, and searches out of the page addresses first.
        </li>
      </ul>
      <p>
        We use all this to provide the service you signed up for, the technical records because we have a legitimate
        interest in keeping it secure, and the visitor statistics because we have one in knowing what is used and what is slow.
      </p>

      <h2>What stays on your device</h2>
      <ul>
        <li>Camera pictures. Codes on cards are read on your device, and the pictures are neither stored nor sent.</li>
        <li>
          Your collection in the Android app, as long as you do not sign in. If Android’s own backup is on, Google may
          keep a copy of it in your Google account.
        </li>
      </ul>

      <h2>What other people can see</h2>
      <ul>
        <li>Other users can find your username, to share lists with you or ask you to be friends.</li>
        <li>A public list, with your username, can be seen by everyone who has its link, and by your friends.</li>
        <li>
          A public deck, with your username, can be seen by everyone: it is listed for all users, and opens for whoever has its link.
        </li>
        <li>
          Your public page is off until you turn it on. It then shows your username, what you write about yourself, and your public lists
          and decks to everyone with its link.
        </li>
        <li>
          Friends see which cards of your public lists, and of those you shared with them, they could trade with you. They do not
          see your collection.
        </li>
        <li>Only you and the friend you write to can see your messages.</li>
        <li>A private list can be seen only by you and the people you choose.</li>
      </ul>

      <h2>Cookies</h2>
      <p>
        We only use cookies that the website needs: Clerk’s, which keep you signed in, and four that remember
        your settings for a year (the game, the theme, whether to show unique cards only, and that you have seen the guided
        tour). None are for advertising or
        tracking.
      </p>

      <h2>Who else is involved</h2>
      <ul>
        <li>
          <strong>Clerk</strong> (United States) handles signing in, together with Google, Discord or Microsoft, whichever
          you choose.
        </li>
        <li>
          <strong>Vercel</strong> runs the website and server and collects the visitor statistics, and <strong>Neon</strong> the database. The website, server and
          database run in Frankfurt, Germany; the companies are in the United States.
        </li>
        <li>
          <strong>Google, Apple, Mozilla or Microsoft</strong>, whichever makes your browser, delivers notifications to
          it if you turn them on. They are encrypted, so the maker cannot read them.
        </li>
        <li>
          <strong>Scryfall</strong> provides the pictures of Magic cards. Your device loads them from there, so Scryfall sees
          your IP address. Older versions of the Android app do the same with <strong>YGOPRODeck</strong> for Yu-Gi-Oh!
          cards; now those pictures come from our own server.
        </li>
        <li>
          <strong>GitHub</strong> provides the Android app and its updates. The app asks GitHub for a new version when it
          starts.
        </li>
      </ul>
      <p>
        Links to other websites, such as Cardmarket, lead to services with their own privacy policies.
      </p>

      <h2>How long it is kept</h2>
      <p>
        Your data is kept for as long as you have an account. You can delete your account in the app, under Settings.
        Your collection and everything else about you is then deleted right away. Backups and technical records of our
        hosting providers can still hold it for a limited time.
      </p>

      <h2>Your rights</h2>
      <p>
        You can change your username, email address, picture and connected accounts in the app, under Settings. There you
        can also export your cards and delete your account. You can ask us for a copy of all your data, to correct it, or
        to stop or limit using it.{' '}
        Write to <EmailLink />. If you think we handle your data wrongly, you can complain to the
        data protection authority where you live.
      </p>

      <h2>Children</h2>
      <p>Banishd accounts are not meant for people under 16 without a parent’s permission.</p>

      <h2>Changes</h2>
      <p>When this policy changes, the new version appears here with a new date.</p>
    </TextPage>
  )
}
