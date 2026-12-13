import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'

export const dynamic = 'force-dynamic'

// "Download my data" in Settings: every row the signed-in user owns, as one
// JSON file. Row-level security already limits each query to their own rows;
// the filters here just keep the file tidy.
export async function GET() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Sign in to download your data.' }, { status: 401 })

  const { data: properties, error } = await supabase
    .from('properties')
    .select('*')
    .eq('owner_uid', user.id)
    .order('created_at')
  if (error) return NextResponse.json({ error: 'Could not read your data. Please try again.' }, { status: 500 })

  const ids = (properties ?? []).map((p) => p.id as string)
  const byProperty = async (table: string, order: string) => {
    if (ids.length === 0) return []
    const { data, error } = await supabase.from(table).select('*').in('property_id', ids).order(order)
    if (error) throw error
    return data ?? []
  }

  try {
    const [mortgages, transactions, yearlyMortgageSummaries, saleScenarios] = await Promise.all([
      byProperty('mortgages', 'start_date'),
      byProperty('transactions', 'date'),
      byProperty('yearly_mortgage_summaries', 'year'),
      byProperty('sale_scenarios', 'created_at'),
    ])

    const exportedAt = new Date().toISOString()
    const body = JSON.stringify({
      exported_at: exportedAt,
      account: { email: user.email, created_at: user.created_at },
      properties: properties ?? [],
      mortgages,
      transactions,
      yearly_mortgage_summaries: yearlyMortgageSummaries,
      sale_scenarios: saleScenarios,
    }, null, 2)

    return new NextResponse(body, {
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': `attachment; filename="property-tracker-data-${exportedAt.slice(0, 10)}.json"`,
        'Cache-Control': 'no-store',
      },
    })
  } catch {
    return NextResponse.json({ error: 'Could not read your data. Please try again.' }, { status: 500 })
  }
}
