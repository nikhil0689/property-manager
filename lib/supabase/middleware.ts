import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { DEMO_COOKIE } from '@/lib/demo'

export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request })

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          )
          supabaseResponse = NextResponse.next({ request })
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          )
        },
      },
    }
  )

  const { data: { user } } = await supabase.auth.getUser()

  const { pathname } = request.nextUrl

  // Pages anyone can open without signing in.
  const isPublic =
    pathname === '/' ||
    pathname === '/opengraph-image' ||
    pathname === '/robots.txt' ||
    pathname === '/privacy' ||
    pathname === '/terms' ||
    pathname === '/demo' ||
    pathname === '/demo/exit' ||
    pathname.startsWith('/login') ||
    pathname.startsWith('/auth')

  // Demo visitors (no account) may open the app pages to look around. The
  // database only lets them read the sample owner's rows (migration 015).
  const isDemoVisitor = !user && request.cookies.get(DEMO_COOKIE)?.value === '1'
  const isDemoPage = isDemoVisitor && !pathname.startsWith('/reset-password')

  if (!user && !isPublic && !isDemoPage) {
    const url = request.nextUrl.clone()
    url.pathname = '/login'
    return NextResponse.redirect(url)
  }

  // Signed-in owners skip the home page and the sign-in page.
  if (user && (pathname === '/' || pathname === '/login')) {
    const url = request.nextUrl.clone()
    url.pathname = '/dashboard'
    return NextResponse.redirect(url)
  }

  // A signed-in user is never in the demo.
  if (user && request.cookies.get(DEMO_COOKIE)) {
    supabaseResponse.cookies.delete(DEMO_COOKIE)
  }

  return supabaseResponse
}
