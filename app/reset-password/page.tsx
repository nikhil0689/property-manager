import { redirect } from 'next/navigation'
import { AuthShell } from '@/components/auth-shell'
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
    <AuthShell>
      <ResetPasswordForm email={user.email ?? ''} />
    </AuthShell>
  )
}
