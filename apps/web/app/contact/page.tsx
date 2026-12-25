import type { Metadata } from 'next'
import { ISSUES, TextPage } from '@/components/site'

export const metadata: Metadata = { title: 'Contact', description: 'How to report a problem or ask a question about TCG Collection.' }

export default function ContactPage() {
  return (
    <TextPage title="Contact">
      <p>
        Questions, ideas and problems all go to the same place: <a href={ISSUES}>the project’s page on GitHub</a>. You
        need a free GitHub account to write there.
      </p>
      <h2>Reporting a problem</h2>
      <p>It helps to know:</p>
      <ul>
        <li>whether you use the website or the Android app, and on which device</li>
        <li>what you did, and what happened instead of what you expected</li>
        <li>the set code of the card, such as RA02-EN023, if it is about one</li>
      </ul>
      <h2>Your account or your data</h2>
      <p>
        You can delete your account yourself in the app, under Settings. To get a copy of your data, <a href={`${ISSUES}/new`}>open an issue</a> that says so
        and names your username. <strong>Everyone can read what you write there</strong>, so leave out your email address
        and anything else that is private.
      </p>
    </TextPage>
  )
}
