export const dynamic = 'force-dynamic'

import { LoginForm } from './login-form'
import Link from 'next/link'
import { Building2 } from 'lucide-react'

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; mode?: string }>
}) {
  const { error, mode } = await searchParams
  const linkError = error === 'link'
    ? 'That link has expired or was already used. Request a new one below.'
    : null

  return (
    <div className="min-h-screen flex items-center justify-center bg-[var(--bg-base)] px-4">
      <div className="w-full max-w-sm space-y-8">
        <div className="flex flex-col items-center gap-3">
          <Link href="/" className="flex items-center gap-2">
            <Building2 className="h-8 w-8 text-[var(--accent)]" />
            <span className="text-2xl font-bold text-[var(--text-primary)]">Property Tracker</span>
          </Link>
          <p className="text-sm text-[var(--text-secondary)] text-center">
            Sign in to manage your rental property financials
          </p>
        </div>
        <LoginForm initialError={linkError} initialMode={mode === 'signup' ? 'signup' : 'signin'} />
      </div>
    </div>
  )
}
