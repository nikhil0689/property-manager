import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { getViewer } from '@/lib/viewer'
import { YearSummaryClient } from './year-summary-client'
import type { Property, Mortgage, Transaction, YearlyMortgageSummary } from '@/lib/types'

export default async function YearSummaryPage({
  params,
  searchParams,
}: {
  params: Promise<{ year: string }>
  searchParams: Promise<{ propertyId?: string }>
}) {
  const { year: yearStr } = await params
  const { propertyId } = await searchParams
  const year = parseInt(yearStr)

  const supabase = await createClient()
  const viewer = await getViewer(supabase)
  if (!viewer) redirect('/login')

  const { data: propertiesData } = await supabase
    .from('properties')
    .select('*')
    .eq('owner_uid', viewer.ownerId)
    .order('created_at')

  if (!propertiesData?.length) redirect('/onboarding')

  const properties = propertiesData as Property[]
  const property = (propertyId ? properties.find((p) => p.id === propertyId) : undefined) ?? properties[0]

  const [txnResult, mortgageResult, summaryResult] = await Promise.all([
    supabase
      .from('transactions')
      .select('*')
      .eq('property_id', property.id)
      .eq('year', year)
      .order('created_at'),
    supabase
      .from('mortgages')
      .select('*')
      .eq('property_id', property.id)
      .limit(1),
    supabase
      .from('yearly_mortgage_summaries')
      .select('*')
      .eq('property_id', property.id)
      .eq('year', year)
      .limit(1),
  ])

  const mortgage       = (mortgageResult.data?.[0] ?? null) as Mortgage | null
  const mortgageSummary = (summaryResult.data?.[0] ?? null) as YearlyMortgageSummary | null

  return (
    <YearSummaryClient
      key={property.id}
      property={property}
      transactions={(txnResult.data ?? []) as Transaction[]}
      year={year}
      mortgage={mortgage}
      mortgageSummary={mortgageSummary}
    />
  )
}
