import Link from 'next/link'
import { SiteHeader } from '@/components/auth-shell'
import { CONTACT_EMAIL, LEGAL_UPDATED } from '@/lib/site'

export function LegalPage({ title, intro, children }: { title: string; intro: string; children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-[var(--bg-base)] text-[var(--text-primary)]">
      <SiteHeader />
      <main className="mx-auto max-w-2xl px-5 py-12 sm:px-8 sm:py-16">
        <p className="text-[13px] font-semibold uppercase tracking-[0.12em] text-[var(--accent)]">Last updated {LEGAL_UPDATED}</p>
        <h1 className="mt-3 text-[32px] font-bold leading-tight tracking-tight sm:text-[40px]">{title}</h1>
        <p className="mt-4 text-[16px] leading-relaxed text-[var(--text-secondary)]">{intro}</p>
        <div className="legal mt-10 space-y-10">{children}</div>
        <p className="mt-12 border-t border-[var(--border-subtle)] pt-6 text-[14px] leading-relaxed text-[var(--text-secondary)]">
          {CONTACT_EMAIL
            ? <>Questions? Write to <a className="text-[var(--accent)] hover:underline" href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.</>
            : <>You can download or delete your data yourself at any time in <Link className="text-[var(--accent)] hover:underline" href="/settings">Settings</Link>.</>}
          {' '}See also our <Link className="text-[var(--accent)] hover:underline" href="/privacy">privacy policy</Link> and <Link className="text-[var(--accent)] hover:underline" href="/terms">terms of use</Link>.
        </p>
      </main>
    </div>
  )
}

export function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="text-[20px] font-semibold tracking-tight">{title}</h2>
      <div className="mt-3 space-y-3 text-[15px] leading-relaxed text-[var(--text-secondary)] [&_li]:ml-5 [&_li]:list-disc [&_li]:pl-1 [&_strong]:font-semibold [&_strong]:text-[var(--text-primary)] [&_ul]:space-y-2">
        {children}
      </div>
    </section>
  )
}
