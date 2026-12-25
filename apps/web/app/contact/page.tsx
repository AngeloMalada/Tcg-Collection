import type { Metadata } from 'next'
import { EmailLink, ISSUES, TextPage } from '@/components/site'

export const metadata: Metadata = { title: 'Contact', description: 'How to report a problem or ask a question about TCG Collection.' }

export default function ContactPage() {
  return (
    <TextPage title="Contact">
      <p>
        For questions, ideas and problems, write to <EmailLink />. If you have a GitHub account, you can also use{' '}
        <a href={ISSUES}>the project’s page on GitHub</a>, where everyone can read what you write.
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
        You can delete your account yourself in the app, under Settings. For a copy of your data, or
        anything else about it, write to <EmailLink /> and name your username. Please write from the email address of
        your account, so we know that it is you.
      </p>
    </TextPage>
  )
}
