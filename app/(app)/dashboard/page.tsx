import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { currentYear } from '@/lib/format'
import { DashboardClient } from './dashboard-client'
import type {
  Property, Mortgage, LoanBalanceSnapshot,
  IncomeEntry, ExpenseEntry, PropertyValuation,
} from '@/lib/types'

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ year?: string }>
}) {
  const { year: yearParam } = await searchParams
  const year = yearParam ? parseInt(yearParam) : currentYear()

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
    { data: incomeEntries },
    { data: expenseEntries },
    { data: valuations },
  ] = await Promise.all([
    supabase.from('mortgages').select('*').eq('property_id', property.id).limit(1),
    supabase.from('loan_balance_snapshots').select('*').eq('property_id', property.id),
    supabase.from('income_entries').select('*').eq('property_id', property.id).eq('year', year),
    supabase.from('expense_entries').select('*').eq('property_id', property.id).eq('year', year),
    supabase.from('property_valuations').select('*').eq('property_id', property.id),
  ])

  // For equity chart: get all expenses for extra_principal across all years
  const { data: allExtraPrincipal } = await supabase
    .from('expense_entries')
    .select('*')
    .eq('property_id', property.id)
    .eq('category', 'extra_principal')

  const mortgage = (mortgages?.[0] ?? null) as Mortgage | null

  // Determine available years for year selector
  const purchaseYear = new Date(property.purchase_date).getFullYear()
  const years: number[] = []
  for (let y = purchaseYear; y <= currentYear() + 1; y++) years.push(y)

  return (
    <DashboardClient
      property={property}
      mortgage={mortgage}
      snapshots={(snapshots ?? []) as LoanBalanceSnapshot[]}
      incomeEntries={(incomeEntries ?? []) as IncomeEntry[]}
      expenseEntries={(expenseEntries ?? []) as ExpenseEntry[]}
      valuations={(valuations ?? []) as PropertyValuation[]}
      allExtraPrincipal={(allExtraPrincipal ?? []) as ExpenseEntry[]}
      year={year}
      years={years}
    />
  )
}
