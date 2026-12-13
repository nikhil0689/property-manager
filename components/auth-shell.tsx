import Link from 'next/link'
import { ArrowLeft, Building2 } from 'lucide-react'

// The home page's header with a clear way back to it. Used on the sign-in,
// sign-up and password pages, and on the privacy policy and terms.
export function SiteHeader() {
  return (
    <header className="border-b border-[var(--border-subtle)]">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-5 sm:px-8">
        <Link href="/" className="flex shrink-0 items-center gap-2" aria-label="Property Tracker home">
          <Building2 className="h-6 w-6 text-[var(--accent)]" />
          <span className="whitespace-nowrap text-[15px] font-bold text-[var(--text-primary)] sm:text-[17px]">
            Property Tracker
          </span>
        </Link>
        <Link
          href="/"
          className="inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-sm font-medium text-[var(--text-secondary)] transition-colors duration-150 hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to home
        </Link>
      </div>
    </header>
  )
}

// Frame for the sign-in, sign-up and password pages: the header, and the form
// centred below it.
export function AuthShell({ subtitle, children }: { subtitle?: string; children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg-base)]">
      <SiteHeader />
      <main className="flex flex-1 items-center justify-center px-4 py-10">
        <div className="w-full max-w-sm space-y-6">
          {subtitle && (
            <p className="text-center text-sm text-[var(--text-secondary)]">{subtitle}</p>
          )}
          {children}
        </div>
      </main>
    </div>
  )
}
