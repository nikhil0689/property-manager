import { describe, it, expect } from 'vitest'
import { keepPeriod, compareKeepVsSell, keepDefaults, type KeepAssumptions } from './keep-vs-sell'
import type { AmortizationEntry } from './types'
import type { Transaction } from './types'

const a: KeepAssumptions = { monthlyRent: 2000, monthlyCosts: 500, rentGrowthPct: 0, costGrowthPct: 0, investReturnPct: 5 }

// Flat toy schedule: $300 interest and $200 principal every month.
const schedule: AmortizationEntry[] = []
for (let y = 2025; y <= 2030; y++) {
  for (let m = 1; m <= 12; m++) {
    schedule.push({ year: y, month: m, principal: 200, interest: 300, extra: 0, adjustment: 0, balance: 0 })
  }
}

describe('keep period', () => {
  it('counts the months after today through December of the sale year', () => {
    const p = keepPeriod(schedule, 2026, 10, 2027, a)
    expect(p.months).toBe(2 + 12)
    expect(p.rent).toBe(14 * 2000)
    expect(p.costs).toBe(14 * 500)
    expect(p.interest).toBe(14 * 300)
    expect(p.principal).toBe(14 * 200)
    expect(p.operatingCF).toBe(14 * (2000 - 500 - 300))
    expect(p.netCashFlow).toBe(14 * (2000 - 500 - 300 - 200))
  })

  it('grows rent and costs once a year', () => {
    const p = keepPeriod(schedule, 2026, 12, 2028, { ...a, rentGrowthPct: 10, costGrowthPct: 0 })
    expect(p.months).toBe(24)
    expect(p.rent).toBeCloseTo(12 * 2200 + 12 * 2420, 6)
    expect(p.costs).toBe(24 * 500)
  })

  it('is empty when the sale year is already over', () => {
    const p = keepPeriod(schedule, 2026, 12, 2026, a)
    expect(p.months).toBe(0)
    expect(p.netCashFlow).toBe(0)
  })
})

describe('keep vs sell', () => {
  it('grows the sell-now cash and adds the keep cash flow', () => {
    const p = keepPeriod(schedule, 2026, 12, 2028, a)
    const r = compareKeepVsSell(100000, 120000, p, 5)
    expect(r.sellNowValue).toBeCloseTo(100000 * 1.05 * 1.05, 6)
    expect(r.keepValue).toBe(120000 + 24 * 1000)
    expect(r.advantage).toBeCloseTo(r.keepValue - r.sellNowValue, 6)
  })
})

describe('keep defaults', () => {
  let n = 0
  const txn = (year: number, category: string, amount: number, type: 'income' | 'expense'): Transaction => ({
    id: String(n++), property_id: 'p', type, category: category as Transaction['category'], amount,
    entry_style: 'annual_lump', date: null, year, month: null, notes: null,
    paid_via_escrow: false, auto_generated: false, created_at: '',
  })

  it('uses the last full year, leaving out the mortgage, principal, improvements and escrow refunds', () => {
    const t = [
      txn(2025, 'rental_income', 24000, 'income'), txn(2025, 'property_tax', 3600, 'expense'),
      txn(2025, 'mortgage_pi', 18000, 'expense'), txn(2025, 'extra_principal', 5000, 'expense'),
      txn(2025, 'capital_improvement', 9000, 'expense'), txn(2025, 'escrow_refund', 300, 'income'),
      txn(2026, 'rental_income', 2500, 'income'),
    ]
    expect(keepDefaults(t, 2026, 12)).toEqual({ monthlyRent: 2000, monthlyCosts: 300, basisYear: 2025 })
  })

  it('falls back to this year so far, or zero with no rent', () => {
    expect(keepDefaults([txn(2026, 'rental_income', 6000, 'income')], 2026, 3))
      .toEqual({ monthlyRent: 2000, monthlyCosts: 0, basisYear: 2026 })
    expect(keepDefaults([], 2026, 3)).toEqual({ monthlyRent: 0, monthlyCosts: 0, basisYear: null })
  })
})
