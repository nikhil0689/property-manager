import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { currentYear } from '@/lib/format'
import { SettingsClient } from './settings-client'
import type { Property, PropertyValuation, EscrowBalanceSnapshot } from '@/lib/types'

export default async function SettingsPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data: properties } = await supabase
    .from('properties')
    .select('*')
    .eq('owner_uid', user.id)
    .limit(1)

  if (!properties || properties.length === 0) redirect('/onboarding')

  const property = properties[0] as Property

  const [{ data: valuations }, { data: escrowSnapshots }] = await Promise.all([
    supabase.from('property_valuations').select('*').eq('property_id', property.id).order('year'),
    supabase.from('escrow_balance_snapshots').select('*').eq('property_id', property.id).order('year'),
  ])

  const purchaseYear = new Date(property.purchase_date).getFullYear()
  const years: number[] = []
  for (let y = purchaseYear; y <= currentYear() + 1; y++) years.push(y)

  return (
    <SettingsClient
      property={property}
      valuations={(valuations ?? []) as PropertyValuation[]}
      escrowSnapshots={(escrowSnapshots ?? []) as EscrowBalanceSnapshot[]}
      years={years}
    />
  )
}
