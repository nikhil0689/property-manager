import { NextResponse } from 'next/server'
import { DEMO_COOKIE } from '@/lib/demo'

// Leaves the demo: clears the demo cookie and goes to the home page, or to
// the sign-up page for "Create your account".
export function POST(request: Request) {
  const url = new URL(request.url)
  const next = url.searchParams.get('next') === 'signup' ? '/login?mode=signup' : '/'
  const response = NextResponse.redirect(new URL(next, url.origin), 303)
  response.cookies.delete(DEMO_COOKIE)
  return response
}

export function GET(request: Request) {
  return NextResponse.redirect(new URL('/', request.url), 303)
}
