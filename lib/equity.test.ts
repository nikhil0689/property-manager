import { describe, it, expect } from 'vitest'
import { computeCurrentEquity } from './equity'
import { getYearStatus, type Property, type Transaction } from './types'

const property = {
  id: 'p', owner_uid: 'u', name: 'Cash house', address: null,
  purchase_price: 300000, purchase_date: '2023-05-01', down_payment: 300000,
  closing_costs: 4000, cash_to_close: 304000,
  current_value: 330000, current_value_source: 'Zillow', current_value_date: '2026-12-01',
  building_pct: null, created_at: '2023-05-01',
} as Property

describe('computeCurrentEquity without a loan', () => {
  it('counts the whole value as equity', () => {
    const e = computeCurrentEquity(property, null)
    expect(e.currentLoanBalance).toBe(0)
    expect(e.principalPaid).toBe(0)
    expect(e.total).toBe(330000)
    expect(e.downPayment).toBe(300000)
  })
})

describe('getYearStatus', () => {
  const t = (category: string): Transaction => ({
    id: category, property_id: 'p', type: category === 'rental_income' ? 'income' : 'expense',
    category: category as Transaction['category'], amount: 1, entry_style: 'annual_lump', date: null,
    year: 2025, month: null, notes: null, paid_via_escrow: false, auto_generated: false, created_at: '',
  })
  const noMortgage = ['rental_income', 'water', 'sewer', 'property_tax', 'home_insurance'].map(t)

  it('does not need a mortgage payment for a cash purchase', () => {
    expect(getYearStatus(noMortgage, 2025, false)).toBe('complete')
    expect(getYearStatus(noMortgage, 2025, true)).toBe('partial')
  })
})
