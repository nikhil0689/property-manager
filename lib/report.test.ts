import { describe, it, expect } from 'vitest'
import { buildPropertyReport, irr, reportToCsv } from './report'
import type { Property, Mortgage, Transaction, YearlyMortgageSummary } from './types'

const property: Property = {
  id: 'p', owner_uid: 'u', name: 'Test home', address: null, purchase_price: 250000,
  purchase_date: '2021-01-20', down_payment: 50000, closing_costs: 5000, cash_to_close: 55000,
  current_value: 300000, current_value_source: 'Appraisal', current_value_date: '2024-06-01', building_pct: 80,
  created_at: '',
}
const mortgage: Mortgage = {
  id: 'm', property_id: 'p', original_balance: 200000, interest_rate: 0.04, term_months: 360,
  origination_date: '2021-01-20', start_date: '2021-03-01', actual_balance: null, actual_balance_date: null,
}

let n = 0
const txn = (year: number, category: string, amount: number, type: 'income' | 'expense', month: number | null = null): Transaction => ({
  id: String(n++), property_id: 'p', type, category: category as Transaction['category'], amount,
  entry_style: month ? 'dated' : 'annual_lump', date: null, year, month, notes: null,
  paid_via_escrow: false, auto_generated: false, created_at: '',
})

const transactions: Transaction[] = [
  txn(2021, 'rental_income', 20000, 'income'), txn(2021, 'property_tax', 3000, 'expense'),
  txn(2022, 'rental_income', 24000, 'income'), txn(2022, 'property_tax', 3100, 'expense'),
  txn(2022, 'extra_principal', 10000, 'expense', 6), txn(2022, 'escrow_refund', 400, 'income'),
  txn(2023, 'rental_income', 24000, 'income'), txn(2023, 'capital_improvement', 8000, 'expense', 5),
  txn(2023, 'repairs', 1200, 'expense'),
]
const summaries: YearlyMortgageSummary[] = []
const asOf = new Date(2023, 11, 20)

describe('property report', () => {
  const r = buildPropertyReport(property, mortgage, transactions, summaries, asOf)

  it('covers each year since purchase', () => {
    expect(r.years.map((y) => y.year)).toEqual([2021, 2022, 2023])
    expect(r.years[2].partial).toBe(true)
  })

  it('counts principal once, including extra principal', () => {
    expect(r.totals.principal).toBeCloseTo(mortgage.original_balance - r.snapshot.loanBalance, 4)
    expect(r.snapshot.principalPaid).toBeCloseTo(r.totals.principal, 4)
  })

  it('leaves the escrow refund out of income', () => {
    expect(r.totals.income).toBe(68000)
    expect(r.years[1].escrowRefund).toBe(400)
  })

  it('net cash equals income minus every dollar put in', () => {
    const t = r.totals
    expect(t.cashIn).toBeCloseTo(t.initialCash + t.operatingExpenses + t.capitalImprovements + t.interest + t.principal, 4)
    expect(t.netCash).toBeCloseTo(t.income - t.cashIn, 4)
    expect(r.years.reduce((s, y) => s + y.cashFlow, 0)).toBeCloseTo(t.netCash, 4)
  })

  it('net position if sold = net cash + sale proceeds after costs and payoff', () => {
    const s = r.snapshot
    expect(s.sellingCosts).toBeCloseTo(300000 * 0.0611 + 3200, 4)
    expect(s.netProceedsIfSold).toBeCloseTo(300000 - s.sellingCosts - s.loanBalance, 4)
    expect(s.netPositionIfSold).toBeCloseTo(r.totals.netCash + s.netProceedsIfSold, 4)
    expect(s.equity).toBeCloseTo(300000 - s.loanBalance, 4)
  })

  it('uses a statement balance when one is entered', () => {
    const r2 = buildPropertyReport(property, { ...mortgage, actual_balance: 170000, actual_balance_date: '2023-11-01' }, transactions, summaries, asOf)
    expect(r2.snapshot.balanceSource).toBe('statement')
    expect(r2.snapshot.loanBalance).toBeLessThan(170000)
    expect(r2.totals.principal).toBeCloseTo(200000 - r2.snapshot.loanBalance, 4)
  })

  it('produces a CSV with a header, a row per year and a total', () => {
    expect(reportToCsv(r).split('\n')).toHaveLength(1 + 3 + 1)
  })
})

describe('irr', () => {
  it('finds a simple rate', () => {
    expect(irr([{ t: 0, amount: -100 }, { t: 1, amount: 110 }])!).toBeCloseTo(10, 1)
    expect(irr([{ t: 0, amount: -100 }, { t: 2, amount: 121 }])!).toBeCloseTo(10, 1)
  })
  it('returns null without both signs', () => {
    expect(irr([{ t: 0, amount: 100 }])).toBeNull()
  })
})
