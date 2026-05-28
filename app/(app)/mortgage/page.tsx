import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { MortgageClient } from './mortgage-client'
import type { Property, Mortgage, LoanBalanceSnapshot } from '@/lib/types'

export default async function MortgagePage() {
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

  const [
    { data: mortgages },
    { data: snapshots },
  ] = await Promise.all([
    supabase.from('mortgages').select('*').eq('property_id', property.id).limit(1),
    supabase.from('loan_balance_snapshots').select('*').eq('property_id', property.id).order('year'),
  ])

  const mortgage = (mortgages?.[0] ?? null) as Mortgage | null

  return (
    <MortgageClient
      property={property}
      mortgage={mortgage}
      snapshots={(snapshots ?? []) as LoanBalanceSnapshot[]}
    />
  )
}
