import { cookies } from 'next/headers'
import type { SupabaseClient } from '@supabase/supabase-js'
import { DEMO_COOKIE, DEMO_OWNER_ID } from '@/lib/demo'

export interface Viewer {
  /** Whose properties the pages show. */
  ownerId: string
  /** True for a signed-out demo visitor, who can look but not change anything. */
  isDemo: boolean
  /** The signed-in user's id, or null for a demo visitor. */
  userId: string | null
}

// Who is looking at the app pages: a signed-in owner, or a demo visitor.
// A signed-in user always wins over the demo cookie.
export async function getViewer(supabase: SupabaseClient): Promise<Viewer | null> {
  const { data: { user } } = await supabase.auth.getUser()
  if (user) return { ownerId: user.id, isDemo: false, userId: user.id }

  const cookieStore = await cookies()
  if (cookieStore.get(DEMO_COOKIE)?.value === '1') {
    return { ownerId: DEMO_OWNER_ID, isDemo: true, userId: null }
  }
  return null
}
