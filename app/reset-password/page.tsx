import { redirect } from 'next/navigation'
import { Building2 } from 'lucide-react'
import { createClient } from '@/lib/supabase/server'
import { ResetPasswordForm } from './reset-password-form'

export const dynamic = 'force-dynamic'

// Reached from the password reset email: /auth/callback signs the person in
// with the link's one-time code, then sends them here to pick a new password.
export default async function ResetPasswordPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login?error=link')

  return (
    <div className="min-h-screen flex items-center justify-center bg-[var(--bg-base)] px-4">
      <div className="w-full max-w-sm space-y-8">
        <div className="flex items-center justify-center gap-2">
          <Building2 className="h-8 w-8 text-[var(--accent)]" />
          <span className="text-2xl font-bold text-[var(--text-primary)]">Property Tracker</span>
        </div>
        <ResetPasswordForm email={user.email ?? ''} />
      </div>
    </div>
  )
}
