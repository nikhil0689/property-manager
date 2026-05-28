import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { AppNav } from '@/components/app-nav'

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  // Check onboarding: does user have a property?
  const { data: properties } = await supabase
    .from('properties')
    .select('id')
    .eq('owner_uid', user.id)
    .limit(1)

  const hasProperty = (properties?.length ?? 0) > 0

  return (
    <div className="flex h-full min-h-screen">
      <AppNav hasProperty={hasProperty} />
      <main className="flex-1 overflow-auto">
        {children}
      </main>
    </div>
  )
}
