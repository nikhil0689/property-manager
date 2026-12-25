import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { getViewer } from '@/lib/viewer'
import { buildPropertyReport } from '@/lib/report'
import { ReportClient } from './report-client'
import { loanHistory } from '@/lib/loans'
import type { Property, Mortgage, Transaction, YearlyMortgageSummary } from '@/lib/types'

export default async function ReportPage({
  searchParams,
}: {
  searchParams: Promise<{ propertyId?: string }>
}) {
  const { propertyId } = await searchParams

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

  const [mortgageResult, txnResult, summaryResult] = await Promise.all([
    supabase.from('mortgages').select('*').eq('property_id', property.id),
    supabase.from('transactions').select('*').eq('property_id', property.id),
    supabase.from('yearly_mortgage_summaries').select('*').eq('property_id', property.id),
  ])

  const mortgage = loanHistory(mortgageResult.data as Mortgage[] | null)
  const transactions = (txnResult.data ?? []) as Transaction[]
  const summaries = (summaryResult.data ?? []) as YearlyMortgageSummary[]

  const report = buildPropertyReport(property, mortgage, transactions, summaries)

  return <ReportClient key={property.id} property={property} report={report} />
}
