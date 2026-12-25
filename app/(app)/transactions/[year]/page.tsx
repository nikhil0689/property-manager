import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { getViewer } from '@/lib/viewer'
import { YearSummaryClient } from './year-summary-client'
import { loanHistory } from '@/lib/loans'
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
      .eq('property_id', property.id),
    supabase
      .from('yearly_mortgage_summaries')
      .select('*')
      .eq('property_id', property.id)
      .eq('year', year),
  ])

  const mortgage       = loanHistory(mortgageResult.data as Mortgage[] | null)
  // In month order. Sorted here so the page still loads before migration 018 has run.
  const mortgageSummaries = ((summaryResult.data ?? []) as YearlyMortgageSummary[])
    .sort((a, b) => (a.period_start_month ?? 1) - (b.period_start_month ?? 1))

  return (
    <YearSummaryClient
      key={property.id}
      property={property}
      transactions={(txnResult.data ?? []) as Transaction[]}
      year={year}
      mortgage={mortgage}
      mortgageSummaries={mortgageSummaries}
    />
  )
}
