import { describe, it, expect } from 'vitest'
import { zeroRateCeiling, gainAtZeroRate } from './tax'
import { summarizeTransactions } from './cashflow'

describe('capital gains 0% bracket', () => {
  it('uses the right year', () => {
    expect(zeroRateCeiling(2026, 'MFJ')).toBe(98900)
    expect(zeroRateCeiling(2026, 'single')).toBe(49450)
    expect(zeroRateCeiling(2025, 'MFJ')).toBe(96700)
    expect(zeroRateCeiling(2030, 'MFJ')).toBe(98900)
  })

  it('lets depreciation recapture use up 0% room first', () => {
    expect(gainAtZeroRate(2026, 'MFJ', 60000, 30000, 50000)).toBe(8900)
    expect(gainAtZeroRate(2026, 'MFJ', 120000, 0, 50000)).toBe(0)
  })
})

describe('cash flow categories', () => {
  it('does not count an escrow refund as income', () => {
    const s = summarizeTransactions([
      { type: 'income', category: 'rental_income', amount: 2000 },
      { type: 'income', category: 'escrow_refund', amount: 300 },
      { type: 'expense', category: 'mortgage_pi', amount: 1200 },
      { type: 'expense', category: 'extra_principal', amount: 500 },
      { type: 'expense', category: 'capital_improvement', amount: 900 },
      { type: 'expense', category: 'property_tax', amount: 400 },
    ])
    expect(s.income).toBe(2000)
    expect(s.escrowRefund).toBe(300)
    expect(s.operatingExpenses).toBe(400)
    expect(s.noi).toBe(1600)
  })
})
