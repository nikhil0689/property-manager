export const dynamic = 'force-dynamic'

import { LoginForm } from './login-form'
import { AuthShell } from '@/components/auth-shell'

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
    <AuthShell subtitle="Track your rental's equity, cash flow and whether to keep or sell">
      <LoginForm initialError={linkError} initialMode={mode === 'signup' ? 'signup' : 'signin'} />
    </AuthShell>
  )
}
