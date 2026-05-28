import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { currentYear } from '@/lib/format'
import { ExpensesClient } from './expenses-client'
import type { Property, ExpenseEntry } from '@/lib/types'

export default async function ExpensesPage({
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

  const { data: entries } = await supabase
    .from('expense_entries')
    .select('*')
    .eq('property_id', property.id)
    .eq('year', year)
    .order('month')

  const purchaseYear = new Date(property.purchase_date).getFullYear()
  const years: number[] = []
  for (let y = purchaseYear; y <= currentYear() + 1; y++) years.push(y)

  return (
    <ExpensesClient
      property={property}
      entries={(entries ?? []) as ExpenseEntry[]}
      year={year}
      years={years}
    />
  )
}
