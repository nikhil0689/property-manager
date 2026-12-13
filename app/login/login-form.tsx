'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import Link from 'next/link'
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { IconLoader2 } from '@tabler/icons-react'
import { MIN_NEW_PASSWORD } from '@/lib/auth'

type Mode = 'signin' | 'signup' | 'forgot'

const TITLES: Record<Mode, string> = {
  signin: 'Sign in',
  signup: 'Create account',
  forgot: 'Reset your password',
}

export function LoginForm({ initialError = null, initialMode = 'signin' }: { initialError?: string | null; initialMode?: Mode }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [mode, setMode] = useState<Mode>(initialMode)
  const [error, setError] = useState<string | null>(initialError)
  const [loading, setLoading] = useState(false)
  const [sent, setSent] = useState<null | 'confirm' | 'reset'>(null)
  const router = useRouter()
  const supabase = createClient()

  function switchMode(next: Mode) {
    setMode(next)
    setError(null)
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setLoading(true)
    const origin = window.location.origin

    try {
      if (mode === 'signin') {
        const { error } = await supabase.auth.signInWithPassword({ email, password })
        if (error) throw error
        router.push('/dashboard')
        router.refresh()
      } else if (mode === 'signup') {
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: { emailRedirectTo: `${origin}/auth/callback?next=/onboarding` },
        })
        if (error) throw error
        if (data.session) {
          // Email confirmation is off: they're signed in already.
          router.push('/onboarding')
          router.refresh()
        } else {
          setSent('confirm')
        }
      } else {
        const { error } = await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: `${origin}/auth/callback?next=/reset-password`,
        })
        if (error) throw error
        setSent('reset')
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'An error occurred')
    } finally {
      setLoading(false)
    }
  }

  if (sent) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Check your email</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-muted-foreground">
            {sent === 'confirm'
              ? <>We sent a confirmation link to <strong>{email}</strong>. Click it to activate your account.</>
              : <>If an account exists for <strong>{email}</strong>, we sent a link to set a new password.</>}
          </p>
          <p className="text-xs text-muted-foreground">
            Open the link in this same browser. If it doesn&rsquo;t arrive in a few minutes, check your spam folder.
          </p>
        </CardContent>
        <CardFooter>
          <button
            type="button"
            className="text-sm text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors duration-150"
            onClick={() => { setSent(null); switchMode('signin') }}
          >
            Back to sign in
          </button>
        </CardFooter>
      </Card>
    )
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{TITLES[mode]}</CardTitle>
      </CardHeader>
      <form onSubmit={handleSubmit}>
        <CardContent className="space-y-4">
          {mode === 'forgot' && (
            <p className="text-sm text-muted-foreground">
              Enter the email you signed up with and we&rsquo;ll send you a link to set a new password.
            </p>
          )}
          <div className="space-y-2">
            <Label htmlFor="email">Email</Label>
            <Input
              id="email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              required
            />
          </div>
          {mode !== 'forgot' && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label htmlFor="password">Password</Label>
                {mode === 'signin' && (
                  <button
                    type="button"
                    className="text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors duration-150"
                    onClick={() => switchMode('forgot')}
                  >
                    Forgot password?
                  </button>
                )}
              </div>
              <Input
                id="password"
                type="password"
                autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                required
                minLength={mode === 'signup' ? MIN_NEW_PASSWORD : undefined}
              />
              {mode === 'signup' && (
                <p className="text-xs text-muted-foreground">At least {MIN_NEW_PASSWORD} characters.</p>
              )}
            </div>
          )}
          {error && (
            <p className="text-sm text-destructive">{error}</p>
          )}
        </CardContent>
        <CardFooter className="flex flex-col gap-3">
          <Button type="submit" className="w-full" disabled={loading}>
            {loading
              ? <><IconLoader2 size={16} className="animate-spin mr-2" />{mode === 'signin' ? 'Signing in…' : mode === 'signup' ? 'Creating account…' : 'Sending link…'}</>
              : mode === 'signin' ? 'Sign in' : mode === 'signup' ? 'Create account' : 'Send reset link'
            }
          </Button>
          {mode === 'signup' && (
            <p className="text-center text-xs leading-relaxed text-[var(--text-muted)]">
              By creating an account you agree to the{' '}
              <Link href="/terms" className="underline underline-offset-2 hover:text-[var(--text-primary)]">terms of use</Link>
              {' '}and{' '}
              <Link href="/privacy" className="underline underline-offset-2 hover:text-[var(--text-primary)]">privacy policy</Link>.
            </p>
          )}
          <button
            type="button"
            className="text-sm text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors duration-150"
            onClick={() => switchMode(mode === 'signin' ? 'signup' : 'signin')}
          >
            {mode === 'signin' ? "Don't have an account? Sign up" : mode === 'signup' ? 'Already have an account? Sign in' : 'Back to sign in'}
          </button>
        </CardFooter>
      </form>
    </Card>
  )
}
