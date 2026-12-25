import type { Metadata } from 'next'
import Link from 'next/link'
import { TextPage } from '@/components/site'

export const metadata: Metadata = { title: 'Terms of service', description: 'The rules for using TCG Collection.' }

export default function TermsPage() {
  return (
    <TextPage title="Terms of service" updated="25 December 2026">
      <p>
        These terms apply when you use the TCG Collection website or Android app, which Angelo Malada (“we”) runs. By
        using them, you agree to these terms. If you do not, please do not use TCG Collection.
      </p>

      <h2>Your account</h2>
      <ul>
        <li>You need to be at least 16, or have a parent’s permission.</li>
        <li>Keep the Google, Discord or Microsoft account you sign in with safe. What happens in your account is up to you.</li>
        <li>Do not pick a username that is offensive or pretends to be someone else.</li>
      </ul>

      <h2>What you may not do</h2>
      <ul>
        <li>break the law with it, or harass or deceive others</li>
        <li>try to get into other people’s accounts or private lists</li>
        <li>overload the service, or collect its data automatically</li>
        <li>
          copy, change or republish the app or its code; the{' '}
          <a href="https://github.com/AngeloMalada/Tcg-Collection/blob/main/LICENSE">license</a> has the details
        </li>
      </ul>

      <h2>Your lists and cards</h2>
      <p>
        What you enter stays yours. You allow us to store it and to show it to the people you share it with, which is
        needed to run the service.
      </p>

      <h2>Prices and trades</h2>
      <p>
        Prices are estimates based on Cardmarket’s price guide. They can be out of date or wrong, and a card’s condition,
        language and edition change what it is worth. They are not an offer or financial advice, so check before you buy,
        sell or trade.
      </p>
      <p>Trades and sales are between you and the other person. We take no part in them and are not responsible for them.</p>

      <h2>No guarantees</h2>
      <p>
        TCG Collection is free and comes as it is. We try to keep it working and correct, but cannot promise that it is
        always available, free of mistakes, or that data is never lost. As far as the law allows, we are not liable for
        damage that results from using it. Nothing here limits the rights that the law gives you as a consumer, or our
        liability where it cannot be limited.
      </p>

      <h2>Ending it</h2>
      <p>
        You can stop at any time and <Link href="/contact">ask for your account to be deleted</Link>. We may block or
        delete accounts that break these terms, and may change or end the service.
      </p>

      <h2>Other people’s property</h2>
      <p>
        Card names, texts and pictures belong to their owners, including Konami and Wizards of the Coast. TCG Collection is
        not affiliated with them or with Cardmarket.
      </p>

      <h2>Changes</h2>
      <p>
        When these terms change, the new version appears here with a new date. The{' '}
        <Link href="/privacy">privacy policy</Link> explains what happens to your data.
      </p>
    </TextPage>
  )
}
