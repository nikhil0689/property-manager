import type { Metadata } from 'next'
import Link from 'next/link'
import {
  Building2, Scale, TrendingUp, Receipt, FileText, Landmark, CalendarRange, ArrowRight, Check, ShieldCheck,
} from 'lucide-react'
import { buttonVariants } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { Suspense } from 'react'
import { TryDemoButton, DemoUnavailableNotice } from '@/components/try-demo-button'
import { KeepVsSellVisual, SampleMetrics, SaleBreakdownVisual, LoanPaydownVisual } from './_landing/visuals'

// Public home page. Signed-in owners never see it: the proxy sends them to /dashboard.

const TITLE = 'Property Tracker: should you keep your rental or sell it?'
const DESCRIPTION =
  'Free rental property tracker for owners. See your real equity, what you’d walk away with after taxes if you sold today, and whether keeping the home comes out ahead.'

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  openGraph: { title: TITLE, description: DESCRIPTION, type: 'website', siteName: 'Property Tracker' },
  twitter: { card: 'summary_large_image', title: TITLE, description: DESCRIPTION },
}

const SIGN_UP = '/login?mode=signup'
const SIGN_IN = '/login'

const FEATURES = [
  {
    icon: Scale,
    title: 'Keep or sell, after tax',
    body: 'Compare selling today with holding a few more years. Selling costs, depreciation recapture, federal and state tax are all counted, plus the price you’d need to break even.',
  },
  {
    icon: TrendingUp,
    title: 'Equity you can trust',
    body: 'Your loan balance follows extra principal payments and lines up with your 1098 or a recent statement, so equity isn’t a guess from a schedule.',
  },
  {
    icon: CalendarRange,
    title: 'Cash flow by year',
    body: 'Rent, expenses, interest and net cash for every year you’ve owned the home. Mortgage payments fill in on their own.',
  },
  {
    icon: Landmark,
    title: 'Your 1098 in a minute',
    body: 'Type in the boxes from your lender’s 1098 and the app squares interest and principal with what you recorded.',
  },
  {
    icon: Receipt,
    title: 'Depreciation handled',
    body: 'The 27.5-year schedule with the mid-month rule, your building share, and capital improvements like a new roof.',
  },
  {
    icon: FileText,
    title: 'A report for your CPA',
    body: 'One page with income, expenses, interest, depreciation and equity, plus a CSV you can send at tax time.',
  },
]

const STEPS = [
  { title: 'Add your property', body: 'Purchase price, date and loan terms from your closing papers. Paid cash? That works too.' },
  { title: 'Log rent and bills', body: 'Enter them month by month or as yearly totals. Add your 1098 each January.' },
  { title: 'See where you stand', body: 'Equity, cash flow and a keep-or-sell answer, updated as you go.' },
]

const FAQ = [
  {
    q: 'What is in the demo?',
    a: 'A made-up owner with three rentals: a house bought in 2019 with a loan, a condo bought with cash, and a townhome bought in 2025. You can open every page and form to see how the app works. The demo is view only, so nothing you enter is saved.',
  },
  {
    q: 'Is it free?',
    a: 'Yes. Property Tracker is free for now, and you don’t need a credit card to sign up.',
  },
  {
    q: 'Is this tax advice?',
    a: 'No. Every figure is an estimate based on what you enter and current federal and state tax rules. Talk to a CPA or tax professional before you sell or file.',
  },
  {
    q: 'Who can see my numbers?',
    a: 'Only you. Each account can read and change only its own properties, and the database enforces that on every table. You can download or delete your data in Settings at any time.',
  },
  {
    q: 'What do I need to get started?',
    a: 'Your purchase price and date, closing costs from the Closing Disclosure, and your loan amount, rate and first payment date. A 1098 or a recent mortgage statement makes the loan balance exact.',
  },
  {
    q: 'I own more than one rental. Does that work?',
    a: 'Yes. Add each property from the property menu and switch between them.',
  },
  {
    q: 'Which states does it cover?',
    a: 'Federal tax rules apply everywhere. For state tax, the app suggests a rate from your property’s state, and you can change it to match your own bracket.',
  },
]

function Cta({ className = '' }: { className?: string }) {
  return (
    <div className={cn('flex flex-col sm:flex-row gap-3', className)}>
      <Link href={SIGN_UP} className={cn(buttonVariants({ size: 'lg' }), 'h-11 px-5 text-[15px]')}>
        Get started free <ArrowRight className="ml-1" />
      </Link>
      <TryDemoButton className="h-11 px-5 text-[15px]" />
    </div>
  )
}

function SectionHeading({ eyebrow, title, body }: { eyebrow: string; title: string; body?: string }) {
  return (
    <div className="max-w-2xl">
      <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-[var(--accent)]">{eyebrow}</p>
      <h2 className="mt-3 text-[28px] sm:text-[34px] font-bold leading-tight tracking-tight text-[var(--text-primary)]">{title}</h2>
      {body && <p className="mt-4 text-[16px] leading-relaxed text-[var(--text-secondary)]">{body}</p>}
    </div>
  )
}

export default function HomePage() {
  return (
    <div className="min-h-screen bg-[var(--bg-base)] text-[var(--text-primary)]">
      {/* Header */}
      <header className="sticky top-0 z-20 border-b border-[var(--border-subtle)] bg-[var(--bg-base)]/85 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-5 sm:px-8">
          <Link href="/" className="flex shrink-0 items-center gap-2">
            <Building2 className="h-6 w-6 text-[var(--accent)]" />
            <span className="whitespace-nowrap text-[15px] font-bold sm:text-[17px]">Property Tracker</span>
          </Link>
          <nav className="flex items-center gap-2 sm:gap-3">
            <Link href={SIGN_IN} className={cn(buttonVariants({ variant: 'ghost' }), 'h-9 px-3')}>Sign in</Link>
            <Link href={SIGN_UP} className={cn(buttonVariants(), 'h-9 px-3')}>Get started</Link>
          </nav>
        </div>
      </header>

      <main>
        {/* Hero */}
        <section className="relative overflow-hidden">
          <div className="pointer-events-none absolute inset-x-0 -top-40 h-[520px] bg-[radial-gradient(ellipse_at_top,var(--accent-soft),transparent_65%)]" />
          <div className="relative mx-auto grid max-w-6xl items-center gap-12 px-5 pt-14 pb-16 sm:px-8 sm:pt-20 lg:grid-cols-[1.1fr_1fr] lg:gap-16 lg:pb-24">
            <div>
              <p className="inline-flex items-center gap-2 rounded-full border border-[var(--accent-border)] bg-[var(--accent-soft)] px-3 py-1 text-[12px] font-medium text-[var(--accent)]">
                Free for rental owners
              </p>
              <h1 className="mt-5 text-[38px] sm:text-[52px] font-bold leading-[1.05] tracking-tight">
                Keep your rental or sell it? <span className="text-[var(--accent)]">Know the after-tax answer.</span>
              </h1>
              <p className="mt-5 max-w-xl text-[17px] leading-relaxed text-[var(--text-secondary)]">
                Track rent, costs and your mortgage in one place. See your real equity, what you&rsquo;d walk away with if you sold today, and whether holding on comes out ahead.
              </p>
              <Cta className="mt-8" />
              <Suspense fallback={null}><DemoUnavailableNotice /></Suspense>
              <ul className="mt-6 flex flex-wrap gap-x-5 gap-y-2 text-[13px] text-[var(--text-secondary)]">
                {['Demo needs no sign-up', 'No credit card', 'Works for cash purchases', 'Your data stays private'].map((t) => (
                  <li key={t} className="flex items-center gap-1.5"><Check className="h-4 w-4 text-[var(--positive)]" />{t}</li>
                ))}
              </ul>
            </div>
            <KeepVsSellVisual />
          </div>
        </section>

        {/* Sample numbers */}
        <section className="border-y border-[var(--border-subtle)] bg-[var(--bg-surface)]/40">
          <div className="mx-auto max-w-6xl px-5 py-14 sm:px-8 sm:py-16">
            <SectionHeading
              eyebrow="Your numbers at a glance"
              title="The three numbers every owner wants"
              body="What the home is worth to you today, how much of the loan is gone, and the cash you’d keep if you sold. Shown here for a sample rental bought in 2020."
            />
            <div className="mt-10">
              <SampleMetrics />
            </div>
          </div>
        </section>

        {/* Sell now + loan paydown */}
        <section className="mx-auto max-w-6xl px-5 py-16 sm:px-8 sm:py-24">
          <SectionHeading
            eyebrow="Honest math"
            title="See where the sale price really goes"
            body="Most calculators stop at price minus loan. Property Tracker takes out agent fees, transfer tax, depreciation recapture and capital gains tax, so the number you see is the one that lands in your account."
          />
          <div className="mt-10 grid gap-5 md:grid-cols-2">
            <SaleBreakdownVisual />
            <LoanPaydownVisual />
          </div>
        </section>

        {/* Features */}
        <section className="border-t border-[var(--border-subtle)]">
          <div className="mx-auto max-w-6xl px-5 py-16 sm:px-8 sm:py-24">
            <SectionHeading eyebrow="What you get" title="Built for owners of one or a few rentals" />
            <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {FEATURES.map(({ icon: Icon, title, body }) => (
                <div key={title} className="rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] p-5 sm:p-6">
                  <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[var(--accent-soft)]">
                    <Icon className="h-5 w-5 text-[var(--accent)]" />
                  </div>
                  <h3 className="mt-4 text-[16px] font-semibold">{title}</h3>
                  <p className="mt-2 text-[14px] leading-relaxed text-[var(--text-secondary)]">{body}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* How it works */}
        <section className="border-t border-[var(--border-subtle)] bg-[var(--bg-surface)]/40">
          <div className="mx-auto max-w-6xl px-5 py-16 sm:px-8 sm:py-24">
            <SectionHeading eyebrow="How it works" title="Three steps to your numbers" />
            <ol className="mt-10 grid gap-4 md:grid-cols-3">
              {STEPS.map((s, i) => (
                <li key={s.title} className="rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] p-5 sm:p-6">
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--accent)] text-sm font-bold text-[var(--primary-foreground)]">{i + 1}</span>
                  <h3 className="mt-4 text-[16px] font-semibold">{s.title}</h3>
                  <p className="mt-2 text-[14px] leading-relaxed text-[var(--text-secondary)]">{s.body}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* FAQ */}
        <section className="border-t border-[var(--border-subtle)]">
          <div className="mx-auto max-w-3xl px-5 py-16 sm:px-8 sm:py-24">
            <SectionHeading eyebrow="Questions" title="Good to know" />
            <div className="mt-8 divide-y divide-[var(--border)] rounded-xl border border-[var(--border)] bg-[var(--bg-surface)]">
              {FAQ.map((f) => (
                <details key={f.q} className="group px-5 py-4 sm:px-6">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-[15px] font-medium [&::-webkit-details-marker]:hidden">
                    {f.q}
                    <span className="text-xl leading-none text-[var(--text-muted)] transition-transform group-open:rotate-45">+</span>
                  </summary>
                  <p className="mt-3 text-[14px] leading-relaxed text-[var(--text-secondary)]">{f.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* Final call to action */}
        <section className="border-t border-[var(--border-subtle)]">
          <div className="mx-auto max-w-6xl px-5 py-16 sm:px-8 sm:py-20">
            <div className="rounded-2xl border border-[var(--accent-border)] bg-gradient-to-br from-[var(--bg-surface)] to-[var(--accent-soft)] px-6 py-10 sm:px-12 sm:py-14">
              <h2 className="max-w-3xl text-balance text-[28px] sm:text-[34px] font-bold leading-tight tracking-tight">
                Find out what your rental is really worth to you.
              </h2>
              <p className="mt-4 max-w-xl text-[16px] text-[var(--text-secondary)]">Free for now. Set it up once and it keeps up with you every year.</p>
              <Cta className="mt-8" />
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-[var(--border-subtle)]">
        <div className="mx-auto flex max-w-6xl flex-col gap-4 px-5 py-10 text-[13px] text-[var(--text-muted)] sm:px-8 md:flex-row md:items-start md:justify-between">
          <div className="flex items-center gap-2">
            <Building2 className="h-4 w-4 text-[var(--accent)]" />
            <span className="font-medium text-[var(--text-secondary)]">Property Tracker</span>
            <span aria-hidden className="mx-1">·</span>
            <Link href="/privacy" className="hover:text-[var(--text-primary)]">Privacy</Link>
            <Link href="/terms" className="hover:text-[var(--text-primary)]">Terms</Link>
          </div>
          <p className="flex max-w-xl items-start gap-2 leading-relaxed">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
            Figures are estimates based on what you enter. They are not tax, legal or financial advice. The sample property on this page and the properties in the demo are made up.
          </p>
        </div>
      </footer>
    </div>
  )
}
