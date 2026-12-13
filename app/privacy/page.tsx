import type { Metadata } from 'next'
import { LegalPage, Section } from '@/components/legal/legal-page'

export const metadata: Metadata = {
  title: 'Privacy policy · Property Tracker',
  description: 'What Property Tracker stores, who can see it, and how to download or delete it.',
}

export default function PrivacyPage() {
  return (
    <LegalPage
      title="Privacy policy"
      intro="Property Tracker helps you track a rental's income, costs, loan and equity. To do that it keeps the figures you enter. This page says what we keep, who can see it, and how you can take it with you or delete it."
    >
      <Section title="What we keep">
        <ul>
          <li><strong>Your account:</strong> your email address and a password. The password is stored only as a secure hash, so nobody can read it.</li>
          <li><strong>Your properties:</strong> the name and address you give each one, purchase price and date, down payment, closing costs and building share.</li>
          <li><strong>Your loan:</strong> loan amount, rate, term and dates, any balance you enter from a statement, and the figures you type in from your 1098.</li>
          <li><strong>Your income and costs:</strong> each rent payment, bill and improvement you record, with its date, amount, category and note.</li>
          <li><strong>Your sale plans:</strong> the sale prices, selling costs and tax settings you save on the Sell page.</li>
        </ul>
        <p>We don&rsquo;t ask for your bank logins, Social Security number or tax return, and we don&rsquo;t connect to your bank.</p>
      </Section>

      <Section title="How we use it">
        <p>Only to run the app for you: to show your equity, cash flow, depreciation and keep-or-sell figures, to build your report, and to send the emails you ask for, such as confirming your account or resetting your password.</p>
        <p>We don&rsquo;t sell your data, share it with advertisers, or use it to show you ads.</p>
      </Section>

      <Section title="Who can see it">
        <p>Only you. Each account can read and change only its own properties, and the database checks that on every table, not just the app.</p>
        <p>The people who run Property Tracker can technically reach the database to keep it working. We look at account data only when you ask us to, or when we have to fix a problem or follow the law.</p>
      </Section>

      <Section title="Where it&rsquo;s stored">
        <p>We use two service providers, who handle data for us and only on our instructions:</p>
        <ul>
          <li><strong>Supabase</strong> stores your account and your figures in its database and sends account emails.</li>
          <li><strong>Vercel</strong> hosts the website and runs the app&rsquo;s pages.</li>
        </ul>
        <p>Both encrypt data while it travels, and their servers may be in the United States or other countries.</p>
      </Section>

      <Section title="Cookies">
        <p>We use cookies only to keep you signed in, and to remember that you opened the demo. There are no advertising or tracking cookies.</p>
      </Section>

      <Section title="Your choices">
        <ul>
          <li><strong>Download your data:</strong> in Settings, choose Download my data to get every property, loan, transaction and sale plan as one file.</li>
          <li><strong>Delete your account:</strong> in Settings, choose Delete account. Your account and everything in it are removed from the database straight away. Copies in the provider&rsquo;s backups age out on their normal schedule.</li>
          <li><strong>Correct your data:</strong> you can change or delete any figure in the app at any time.</li>
        </ul>
      </Section>

      <Section title="Children">
        <p>Property Tracker is for adults who own rental property. It isn&rsquo;t meant for anyone under 18.</p>
      </Section>

      <Section title="Changes">
        <p>If we change this policy, we&rsquo;ll update the date at the top. If a change matters, such as a new provider or a new use of your data, we&rsquo;ll also tell you in the app or by email first.</p>
      </Section>
    </LegalPage>
  )
}
