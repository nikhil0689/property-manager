import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { AppShell } from '@/components/app-shell'
import type { Property } from '@/lib/types'

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data: propertiesData } = await supabase
    .from('properties')
    .select('*')
    .eq('owner_uid', user.id)
    .order('created_at')

  const properties = (propertiesData ?? []) as Property[]

  // Demo visitors are anonymous users with their own copy of the sample data (see app/demo/route.ts).
  return <AppShell properties={properties} isDemo={user.is_anonymous === true}>{children}</AppShell>
}
