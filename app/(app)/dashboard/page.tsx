import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { getViewer } from '@/lib/viewer'
import { DashboardClient } from './dashboard-client'
import { ensureMortgageEntriesUpToDate } from '@/lib/mortgage-auto-gen'
import { isFormerHome, rentalStartDate, rentalStartYear } from '@/lib/former-home'
import { currentYear } from '@/lib/format'
import { getYearStatus } from '@/lib/types'
import { loanHistory } from '@/lib/loans'
import type { Property, Mortgage, Transaction, YearStatus, YearlyMortgageSummary } from '@/lib/types'

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ propertyId?: string; year?: string }>
}) {
  const { propertyId, year: yearParam } = await searchParams
  const year = yearParam ? parseInt(yearParam) : currentYear()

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
  const property   = (propertyId ? properties.find((p) => p.id === propertyId) : undefined) ?? properties[0]

  const { data: mortgages } = await supabase
    .from('mortgages')
    .select('*')
    .eq('property_id', property.id)

  const mortgage = loanHistory(mortgages as Mortgage[] | null)

  // The demo is read-only, so it never writes catch-up mortgage entries.
  if (mortgage && !viewer.isDemo) {
    await ensureMortgageEntriesUpToDate(supabase, property.id, mortgage, isFormerHome(property) ? rentalStartDate(property) : null)
  }

  const [yearTxnResult, allTxnResult, summaryResult] = await Promise.all([
    supabase
      .from('transactions')
      .select('*')
      .eq('property_id', property.id)
      .eq('year', year),
    supabase
      .from('transactions')
      .select('year, month, category, amount, auto_generated, entry_style')
      .eq('property_id', property.id),
    supabase
      .from('yearly_mortgage_summaries')
      .select('*')
      .eq('property_id', property.id)
      .order('year', { ascending: false }),
  ])

  const yearlySummaries = (summaryResult.data ?? []) as YearlyMortgageSummary[]

  // A former home's years start when it became a rental.
  const firstYear = rentalStartYear(property)
  const years: number[] = []
  for (let y = firstYear; y <= currentYear(); y++) years.push(y)

  const allAsTransactions = (allTxnResult.data ?? []) as Pick<Transaction, 'year' | 'month' | 'category' | 'amount' | 'auto_generated' | 'entry_style'>[]
  const extraPrincipalTxns = allAsTransactions.filter((t) => t.category === 'extra_principal')
  const yearStatuses: Record<number, YearStatus> = {}
  for (const y of years) {
    yearStatuses[y] = getYearStatus(allAsTransactions as Transaction[], y, !!mortgage)
  }

  return (
    <DashboardClient
      key={property.id}
      properties={properties}
      property={property}
      mortgage={mortgage}
      transactions={(yearTxnResult.data ?? []) as Transaction[]}
      yearStatuses={yearStatuses}
      year={year}
      years={years}
      yearlySummaries={yearlySummaries}
      extraPrincipalTxns={extraPrincipalTxns}
    />
  )
}
