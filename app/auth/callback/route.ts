import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { safeNextPath } from '@/lib/safe-redirect'

// Email links (sign-up confirmation, password reset) land here with a one-time
// code. Only paths on this site are allowed as `next`, so a crafted link can't
// bounce people to another site.
export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url)
  const code = searchParams.get('code')
  const next = safeNextPath(searchParams.get('next'))

  // Supabase adds error=… when a link has expired or was already used.
  if (searchParams.get('error')) {
    return NextResponse.redirect(new URL('/login?error=link', origin))
  }

  if (code) {
    const supabase = await createClient()
    const { error } = await supabase.auth.exchangeCodeForSession(code)
    if (error) {
      return NextResponse.redirect(new URL('/login?error=link', origin))
    }
  }

  return NextResponse.redirect(new URL(next, origin))
}
