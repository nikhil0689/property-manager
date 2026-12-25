import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { getViewer } from '@/lib/viewer'
import { SettingsClient } from './settings-client'
import { loanHistory } from '@/lib/loans'
import type { Property, Mortgage } from '@/lib/types'

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ propertyId?: string }>
}) {
  const { propertyId } = await searchParams

  const supabase = await createClient()
  const viewer = await getViewer(supabase)
  if (!viewer) redirect('/login')
  const { data: { user } } = await supabase.auth.getUser()

  const { data: propertiesData } = await supabase
    .from('properties')
    .select('*')
    .eq('owner_uid', viewer.ownerId)
    .order('created_at')

  if (!propertiesData || propertiesData.length === 0) redirect('/onboarding')

  const properties = propertiesData as Property[]
  const property = (propertyId ? properties.find((p) => p.id === propertyId) : undefined) ?? properties[0]

  const { data: mortgages } = await supabase
    .from('mortgages')
    .select('*')
    .eq('property_id', property.id)

  return (
    <SettingsClient
      key={property.id}
      properties={properties}
      property={property}
      mortgage={loanHistory(mortgages as Mortgage[] | null)}
      email={user?.email ?? null}
    />
  )
}
