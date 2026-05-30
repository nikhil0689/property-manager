export const dynamic = 'force-dynamic'

import { LoginForm } from './login-form'
import { Building2 } from 'lucide-react'

export default function LoginPage() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-[var(--bg-base)] px-4">
      <div className="w-full max-w-sm space-y-8">
        <div className="flex flex-col items-center gap-3">
          <div className="flex items-center gap-2">
            <Building2 className="h-8 w-8 text-[var(--accent)]" />
            <span className="text-2xl font-bold text-[var(--text-primary)]">Property Tracker</span>
          </div>
          <p className="text-sm text-[var(--text-secondary)] text-center">
            Sign in to manage your rental property financials
          </p>
        </div>
        <LoginForm />
      </div>
    </div>
  )
}
