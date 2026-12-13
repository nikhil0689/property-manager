import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { DEMO_COOKIE, DEMO_OWNER_ID } from '@/lib/demo'

// "Try the demo": lets a visitor look around the shared sample account without
// signing in. It only sets a cookie that opens the app pages; what they can see
// is decided by the database, which lets signed-out visitors read the demo
// owner's rows and change nothing (migration 015).

export async function POST(request: Request) {
  const url = new URL(request.url)
  const to = (path: string) => NextResponse.redirect(new URL(path, url.origin), 303)

  // Only accept the form on this site's own pages.
  const origin = request.headers.get('origin')
  if (origin && origin !== url.origin) return to('/')

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  // Signed-in owners keep their own account.
  if (user) return to('/dashboard')

  // Make sure the sample data is there (see `npm run demo:load`).
  const { count, error } = await supabase
    .from('properties')
    .select('id', { count: 'exact', head: true })
    .eq('owner_uid', DEMO_OWNER_ID)
  if (error || !count) {
    if (error) console.error('demo: could not read the demo properties', error)
    return to('/?demo=unavailable')
  }

  const response = to('/dashboard')
  response.cookies.set(DEMO_COOKIE, '1', {
    path: '/',
    httpOnly: true,
    sameSite: 'lax',
    secure: url.protocol === 'https:',
    maxAge: 60 * 60 * 24,
  })
  return response
}

// Opening /demo directly goes to the home page, where the button is.
export function GET(request: Request) {
  return NextResponse.redirect(new URL('/', request.url), 303)
}
