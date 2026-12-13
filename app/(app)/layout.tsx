import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { getViewer } from '@/lib/viewer'
import { AppShell } from '@/components/app-shell'
import type { Property } from '@/lib/types'

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient()
  const viewer = await getViewer(supabase)
  if (!viewer) redirect('/login')

  const { data: propertiesData } = await supabase
    .from('properties')
    .select('*')
    .eq('owner_uid', viewer.ownerId)
    .order('created_at')

  const properties = (propertiesData ?? []) as Property[]

  // Demo visitors look at the shared sample account and can't change it (see lib/demo.ts).
  return <AppShell properties={properties} isDemo={viewer.isDemo}>{children}</AppShell>
}
