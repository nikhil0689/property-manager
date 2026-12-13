import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { seedDemoAccount } from '@/lib/demo-seed'

// "Try the demo": signs the visitor in as a new anonymous user (no email or
// password) and gives that user a fresh copy of the sample portfolio. Each
// visitor gets their own copy, so nothing one visitor changes reaches anyone
// else, and the usual row-level security keeps it apart from real accounts.
// Needs "Allow anonymous sign-ins" on in Supabase Auth. Old demo users are
// removed by public.delete_expired_demo_users() (migration 014).

export async function POST(request: Request) {
  const url = new URL(request.url)
  const to = (path: string) => NextResponse.redirect(new URL(path, url.origin), 303)

  // Only accept the form on this site's own pages.
  const origin = request.headers.get('origin')
  if (origin && origin !== url.origin) return to('/')

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  // Already signed in (a real account or a demo in progress): keep that session.
  if (user) return to('/dashboard')

  const { data, error } = await supabase.auth.signInAnonymously()
  if (error || !data.user) {
    console.error('demo: anonymous sign-in failed', error)
    return to('/?demo=unavailable')
  }

  try {
    await seedDemoAccount(supabase, data.user.id)
  } catch (err) {
    console.error('demo: seeding failed', err)
    await supabase.auth.signOut()
    return to('/?demo=unavailable')
  }

  return to('/dashboard')
}

// Opening /demo directly goes to the home page, where the button is.
export function GET(request: Request) {
  return NextResponse.redirect(new URL('/', request.url), 303)
}
