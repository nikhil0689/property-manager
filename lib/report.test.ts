import { describe, it, expect } from 'vitest'
import { buildPropertyReport, reportToCsv } from './report'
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

  it('uses a statement balance when one is entered', () => {
    const r2 = buildPropertyReport(property, { ...mortgage, actual_balance: 170000, actual_balance_date: '2023-11-01' }, transactions, summaries, asOf)
    expect(r2.snapshot.balanceSource).toBe('statement')
    expect(r2.snapshot.loanBalance).toBeLessThan(170000)
    expect(r2.totals.principal).toBeCloseTo(200000 - r2.snapshot.loanBalance, 4)
  })

  it('produces a CSV with a header, a row per year, a total and the equity lines', () => {
    const lines = reportToCsv(r).split('\n')
    expect(lines).toHaveLength(1 + 3 + 1 + 10)
    expect(lines[5]).toBe('')
    expect(lines).toContain('Equity at your estimate,' + r.equity.atEstimate!.toFixed(2))
  })

  it('shows equity at the purchase price and at the owner\'s estimate', () => {
    const e = r.equity
    expect(e.loanBalance).toBe(r.snapshot.loanBalance)
    // purchase price − loan = down payment + principal paid when price = down + loan
    expect(e.atPurchasePrice).toBeCloseTo(property.down_payment + r.snapshot.principalPaid, 4)
    expect(e.atEstimate).toBeCloseTo(300000 - e.loanBalance, 4)
    expect(e.appreciation).toBe(50000)
    expect(e.appreciationPct).toBeCloseTo(20, 6)
    expect(e.estimate).toEqual({ value: 300000, source: 'Appraisal', date: '2024-06-01' })
  })

  it('leaves the estimate empty until the owner enters one', () => {
    const r3 = buildPropertyReport({ ...property, current_value: null, current_value_source: null, current_value_date: null }, mortgage, transactions, summaries, asOf)
    expect(r3.equity.estimate).toBeNull()
    expect(r3.equity.atEstimate).toBeNull()
    expect(r3.equity.appreciation).toBeNull()
    expect(r3.equity.atPurchasePrice).toBeCloseTo(250000 - r3.equity.loanBalance, 4)
  })
})
