import { notFound, redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { getViewer } from '@/lib/viewer'
import { computeCurrentEquity } from '@/lib/equity'
import { buildLoanInputs } from '@/lib/amortization'
import { SellCalculator } from './sell-calculator'
import { loanHistory } from '@/lib/loans'
import type { Property, Mortgage, YearlyMortgageSummary, SaleScenario, Transaction } from '@/lib/types'

export default async function SellPage({
  params,
}: {
  params: Promise<{ property_id: string }>
}) {
  const { property_id } = await params

  const supabase = await createClient()
  const viewer = await getViewer(supabase)
  if (!viewer) redirect('/login')

  const [propResult, mortgageResult, summaryResult, txnResult, scenariosResult] = await Promise.all([
    supabase
      .from('properties')
      .select('*')
      .eq('id', property_id)
      .eq('owner_uid', viewer.ownerId)
      .single(),
    supabase
      .from('mortgages')
      .select('*')
      .eq('property_id', property_id),
    supabase
      .from('yearly_mortgage_summaries')
      .select('*')
      .eq('property_id', property_id)
      .order('year', { ascending: false }),
    supabase
      .from('transactions')
      .select('*')
      .eq('property_id', property_id),
    supabase
      .from('sale_scenarios')
      .select('*')
      .eq('property_id', property_id)
      .order('created_at', { ascending: false }),
  ])

  if (!propResult.data) notFound()

  const property = propResult.data as Property
  const mortgage = loanHistory(mortgageResult.data as Mortgage[] | null)
  const yearlySummaries = (summaryResult.data ?? []) as YearlyMortgageSummary[]
  const allTransactions = (txnResult.data ?? []) as Transaction[]
  const capitalImprovementTxns = allTransactions.filter((t) => t.category === 'capital_improvement')
  const scenarios = (scenariosResult.data ?? []) as SaleScenario[]

  const loanInputs = buildLoanInputs(mortgage, allTransactions, yearlySummaries)
  const currentLoanBalance = mortgage
    ? computeCurrentEquity(property, mortgage, loanInputs).currentLoanBalance
    : 0

  return (
    <SellCalculator
      key={property.id}
      property={property}
      mortgage={mortgage}
      currentLoanBalance={currentLoanBalance}
      capitalImprovementTxns={capitalImprovementTxns}
      allTransactions={allTransactions}
      yearlySummaries={yearlySummaries}
      scenarios={scenarios}
    />
  )
}
