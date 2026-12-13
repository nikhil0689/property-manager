import type { Metadata } from 'next'
import Link from 'next/link'
import { LegalPage, Section } from '@/components/legal/legal-page'

export const metadata: Metadata = {
  title: 'Terms of use · Property Tracker',
  description: 'The terms for using Property Tracker.',
}

export default function TermsPage() {
  return (
    <LegalPage
      title="Terms of use"
      intro="These terms cover your use of Property Tracker. By creating an account or using the app, you agree to them. They're written to be read, so please do."
    >
      <Section title="What Property Tracker is">
        <p>A tool for owners of rental property to record income, costs and loan details, and to see estimates of equity, cash flow, depreciation, taxes on a sale, and whether keeping or selling may come out ahead.</p>
      </Section>

      <Section title="Estimates, not advice">
        <p>Every figure is an estimate based on what you enter and on simplified rules. Tax law is complex, changes often, and depends on your full situation, which the app doesn&rsquo;t see. The app can be wrong.</p>
        <p><strong>Property Tracker does not give tax, legal, financial or investment advice.</strong> Check important numbers yourself, and talk to a qualified tax professional before you file, buy or sell.</p>
      </Section>

      <Section title="It&rsquo;s free for now">
        <p>Property Tracker is free, and you don&rsquo;t need a payment card. If we ever start charging, we&rsquo;ll tell you well before anything changes, and you can download your data or close your account before then.</p>
      </Section>

      <Section title="Your account">
        <ul>
          <li>Use an email address you control, and keep your password to yourself.</li>
          <li>Enter only information you have the right to use, about property you own or manage.</li>
          <li>You&rsquo;re responsible for what happens under your account.</li>
        </ul>
      </Section>

      <Section title="Your data">
        <p>What you enter stays yours. You let us store and process it only to run the app for you, as the <Link className="text-[var(--accent)] hover:underline" href="/privacy">privacy policy</Link> describes. You can download it or delete your account at any time in Settings.</p>
      </Section>

      <Section title="Fair use">
        <p>Don&rsquo;t try to reach other people&rsquo;s accounts, break or overload the service, or use it for anything unlawful. We may suspend an account that does.</p>
      </Section>

      <Section title="No guarantees">
        <p>We work to keep Property Tracker accurate and available, but it is provided as it is, without warranties of any kind. It may have errors or be unavailable at times, and we may change or stop features. Keep your own records of anything you need for taxes.</p>
      </Section>

      <Section title="Limits on our responsibility">
        <p>To the extent the law allows, we aren&rsquo;t responsible for losses that come from relying on the app&rsquo;s estimates, from decisions you make with them, or from the service being unavailable. Some places don&rsquo;t allow these limits, so they may not all apply to you.</p>
      </Section>

      <Section title="Ending">
        <p>You can stop using Property Tracker and delete your account at any time. We may close accounts that break these terms, or end the service, and if we end it we&rsquo;ll give you time to download your data first.</p>
      </Section>

      <Section title="Changes">
        <p>We may update these terms. We&rsquo;ll change the date at the top, and tell you first if a change matters. Using the app after a change means you accept the new terms.</p>
      </Section>
    </LegalPage>
  )
}
