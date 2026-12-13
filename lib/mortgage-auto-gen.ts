import type { Mortgage } from './types'
import { computeMonthlyPI } from './amortization'


interface DBClient {
  from(table: string): any // eslint-disable-line @typescript-eslint/no-explicit-any
}

/** One auto-generated mortgage_pi entry per month from the first payment through the month of `now`. */
export function buildMortgageEntries(
  mortgage: Pick<Mortgage, 'original_balance' | 'interest_rate' | 'term_months' | 'start_date'>,
  propertyId: string,
  now: Date = new Date(),
) {
  const monthlyPI = computeMonthlyPI(mortgage.original_balance, mortgage.interest_rate, mortgage.term_months)
  const startDate = new Date(mortgage.start_date + 'T12:00:00')
  const cutoffYear = now.getFullYear()
  const cutoffMonth = now.getMonth() + 1

  const entries: {
    property_id: string; type: 'expense'; category: 'mortgage_pi'; amount: number; entry_style: 'dated'
    date: string; year: number; month: number; auto_generated: true
  }[] = []
  let year = startDate.getFullYear()
  let month = startDate.getMonth() + 1

  for (let i = 0; i < mortgage.term_months; i++) {
    if (year > cutoffYear || (year === cutoffYear && month > cutoffMonth)) break
    entries.push({
      property_id:    propertyId,
      type:           'expense',
      category:       'mortgage_pi',
      amount:         monthlyPI,
      entry_style:    'dated',
      date:           `${year}-${String(month).padStart(2, '0')}-01`,
      year,
      month,
      auto_generated: true,
    })
    month++
    if (month > 12) { month = 1; year++ }
  }

  return entries
}

export async function generateMortgageTransactions(
  supabase: DBClient,
  propertyId: string,
  mortgage: Mortgage
): Promise<void> {
  await supabase
    .from('transactions')
    .delete()
    .eq('property_id', propertyId)
    .eq('category', 'mortgage_pi')
    .eq('auto_generated', true)

  const entries = buildMortgageEntries(mortgage, propertyId)
  for (let i = 0; i < entries.length; i += 500) {
    await supabase.from('transactions').insert(entries.slice(i, i + 500))
  }
}

export async function ensureMortgageEntriesUpToDate(
  supabase: DBClient,
  propertyId: string,
  mortgage: Mortgage
): Promise<void> {
  const now = new Date()
  const cutoffYear = now.getFullYear()
  const cutoffMonth = now.getMonth() + 1

  const { data } = await supabase
    .from('transactions')
    .select('year, month')
    .eq('property_id', propertyId)
    .eq('category', 'mortgage_pi')
    .eq('auto_generated', true)
    .order('year', { ascending: false })
    .order('month', { ascending: false })
    .limit(1)

  const latest = data?.[0]
  const upToDate = latest &&
    (latest.year > cutoffYear || (latest.year === cutoffYear && latest.month >= cutoffMonth))

  if (!upToDate) {
    await generateMortgageTransactions(supabase, propertyId, mortgage)
  }
}
