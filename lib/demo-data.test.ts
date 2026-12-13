import { describe, it, expect } from 'vitest'
import { buildDemoPortfolio, type DemoPropertySeed } from './demo-data'
import { buildLoanInputs, getYearScheduleTotals, getBalanceAsOf, computeMonthlyPI, scheduledYearFromBalance } from './amortization'
import { computeCurrentEquity } from './equity'
import { summarizeTransactions } from './cashflow'
import { getYearStatus } from './types'
import type { Mortgage, Property, Transaction, YearlyMortgageSummary } from './types'

const NOW = new Date(2026, 11, 13, 12)   // Dec 13, 2026
const portfolio = buildDemoPortfolio(NOW)

// The seed rows as the app reads them back from the database.
function hydrate(seed: DemoPropertySeed) {
  const property = { ...seed.property, id: 'p', owner_uid: 'u', created_at: '', cash_to_close: 0 } as Property
  const mortgage = seed.mortgage ? ({ ...seed.mortgage, id: 'm', property_id: 'p' } as Mortgage) : null
  const transactions = seed.transactions.map((t, i) => ({ ...t, id: String(i), property_id: 'p', created_at: '' })) as Transaction[]
  const summaries = seed.summaries.map((s, i) => ({ ...s, id: String(i), property_id: 'p', entered_at: '' })) as YearlyMortgageSummary[]
  const inputs = buildLoanInputs(mortgage, transactions, summaries)
  return { property, mortgage, transactions, summaries, inputs }
}

const ym = (y: number, m: number) => y * 12 + m

describe('demo portfolio', () => {
  it('has three properties: two with a loan, one bought with cash', () => {
    expect(portfolio.map((p) => p.property.name)).toEqual(['Cedar Lane House', 'Riverside Condo', 'Oak Street Townhome'])
    expect(portfolio.map((p) => !!p.mortgage)).toEqual([true, false, true])
    const condo = portfolio[1]
    expect(condo.property.down_payment).toBe(condo.property.purchase_price)
    expect(condo.transactions.some((t) => t.category === 'mortgage_pi')).toBe(false)
  })

  it('stays under the API page size and has nothing dated after today', () => {
    for (const seed of portfolio) {
      expect(seed.transactions.length).toBeLessThan(1000)
      for (const t of seed.transactions) {
        expect(t.amount).toBeGreaterThan(0)
        if (t.entry_style === 'dated') {
          expect(t.date).toMatch(/^\d{4}-\d{2}-\d{2}$/)
          expect(t.date! <= '2026-12-13').toBe(true)
          expect(Number(t.date!.slice(5, 7))).toBe(t.month)
          expect(Number(t.date!.slice(0, 4))).toBe(t.year)
        } else {
          expect(t.month).toBeNull()
        }
        if (t.year < Number(seed.property.purchase_date.slice(0, 4))) throw new Error('entry before purchase')
      }
    }
  })

  it('pays the mortgage every month from the first payment through this month', () => {
    for (const seed of portfolio.filter((p) => p.mortgage)) {
      const m = seed.mortgage!
      const payments = seed.transactions.filter((t) => t.category === 'mortgage_pi')
      const start = new Date(m.start_date + 'T12:00:00')
      expect(payments.length).toBe(ym(2026, 12) - ym(start.getFullYear(), start.getMonth() + 1) + 1)
      expect(payments.every((t) => t.auto_generated)).toBe(true)
      expect(payments[0].amount).toBeCloseTo(computeMonthlyPI(m.original_balance, m.interest_rate, m.term_months), 6)
    }
  })

  it('has a 1098 for every full year that matches the schedule (reconciliation shows ✓)', () => {
    for (const seed of portfolio.filter((p) => p.mortgage)) {
      const { mortgage, summaries, inputs } = hydrate(seed)
      const firstYear = Number(mortgage!.start_date.slice(0, 4))
      expect(summaries.map((s) => s.year)).toEqual(
        Array.from({ length: 2026 - firstYear }, (_, i) => firstYear + i),
      )
      for (const s of summaries) {
        const totals = getYearScheduleTotals(mortgage!, s.year, undefined, inputs)
        expect(Math.abs(s.interest_paid - totals.interest)).toBeLessThan(10)
        expect(s.ending_balance).toBeCloseTo(totals.endingBalance, 1)
        expect(s.principal_paid).toBeCloseTo(s.beginning_balance - s.ending_balance, 2)
        // 1098 anchors don't move the balance: the schedule already agrees.
        expect(Math.abs(totals.balanceAdjustment)).toBeLessThan(0.05)

        // The year page's card compares with the required payments alone from box 2:
        // interest within $10, and the extra principal it shows is what was recorded.
        const required = scheduledYearFromBalance(mortgage!, s.beginning_balance, s.year)
        expect(Math.abs(s.interest_paid - required.interest)).toBeLessThan(10)
        const recorded = seed.transactions
          .filter((t) => t.category === 'extra_principal' && t.year === s.year)
          .reduce((sum, t) => sum + t.amount, 0)
        expect(Math.abs(s.principal_paid - required.principal - recorded)).toBeLessThan(50)
      }
    }
  })

  it('Cedar Lane: extra principal lowers the balance, and the statement agrees with the schedule', () => {
    const { property, mortgage, transactions, inputs } = hydrate(portfolio[0])
    expect(transactions.filter((t) => t.category === 'extra_principal').map((t) => t.amount)).toEqual([10_000])
    expect(mortgage!.actual_balance_date).toBe('2026-11-01')
    const noExtra = getBalanceAsOf({ ...mortgage!, actual_balance: null }, {}, new Date(2026, 10, 15))
    expect(noExtra - mortgage!.actual_balance!).toBeGreaterThan(12_000)

    const equity = computeCurrentEquity(property, mortgage, inputs)
    expect(equity.balanceSource).toBe('statement')
    expect(equity.currentLoanBalance).toBeLessThan(mortgage!.actual_balance!)   // one more payment in December
    expect(equity.total).toBeGreaterThan(200_000)
    expect(equity.total).toBeLessThan(250_000)
  })

  it('Oak Street: no 1098 for this year yet, balance from the schedule', () => {
    const { property, mortgage, inputs } = hydrate(portfolio[2])
    const equity = computeCurrentEquity(property, mortgage, inputs)
    expect(equity.balanceSource).toBe('1098')
    expect(equity.balanceSourceYear).toBe(2025)
    expect(equity.valueIsEstimate).toBe(true)
    expect(equity.currentLoanBalance).toBeGreaterThan(250_000)
    expect(equity.currentLoanBalance).toBeLessThan(255_000)
  })

  it('every owned year has rent, water, sewer, tax and insurance (complete on the dashboard)', () => {
    for (const seed of portfolio) {
      const { property, mortgage, transactions } = hydrate(seed)
      const purchaseYear = Number(property.purchase_date.slice(0, 4))
      for (let y = purchaseYear; y <= 2026; y++) {
        expect(getYearStatus(transactions, y, !!mortgage), `${property.name} ${y}`).toBe('complete')
      }
    }
  })

  it('makes money most years, with a vacant month and repairs along the way', () => {
    const cedar = hydrate(portfolio[0])
    const rentMonths2022 = cedar.transactions.filter((t) => t.category === 'rental_income' && t.year === 2022).map((t) => t.month)
    expect(rentMonths2022).not.toContain(7)
    expect(rentMonths2022.length).toBe(11)

    for (const seed of portfolio) {
      const { mortgage, transactions, inputs } = hydrate(seed)
      const fullYears = [2023, 2024].filter((y) => y >= Number(seed.property.purchase_date.slice(0, 4)) + 1)
      for (const y of fullYears) {
        const s = summarizeTransactions(transactions.filter((t) => t.year === y))
        const interest = mortgage ? getYearScheduleTotals(mortgage, y, undefined, inputs).interest : 0
        const operatingCF = s.income - s.operatingExpenses - interest
        expect(operatingCF, `${seed.property.name} ${y}`).toBeGreaterThan(0)
      }
    }
    expect(portfolio.flatMap((p) => p.transactions).filter((t) => t.category === 'capital_improvement')).toHaveLength(2)
  })

  it('still builds a year later: a new 1098 and nothing in the future', () => {
    const later = buildDemoPortfolio(new Date(2027, 2, 2, 12))
    expect(later[0].summaries.at(-1)!.year).toBe(2026)
    expect(later[2].summaries.map((s) => s.year)).toEqual([2025, 2026])
    for (const seed of later) {
      for (const t of seed.transactions) {
        if (t.date) expect(t.date <= '2027-03-02').toBe(true)
        expect(t.year).toBeLessThanOrEqual(2027)
      }
      expect(seed.transactions.length).toBeLessThan(1000)
    }
  })
})
