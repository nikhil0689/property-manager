import { describe, it, expect } from 'vitest'
import { computeCurrentEquity } from './equity'
import { summarizeTransactions } from './cashflow'
import { CATEGORY_LABELS, EXPENSE_CATEGORIES_USER, getYearStatus, type Property, type Transaction } from './types'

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
  const noMortgage = ['rental_income', 'property_tax', 'home_insurance'].map(t)

  it('does not need a mortgage payment for a cash purchase', () => {
    expect(getYearStatus(noMortgage, 2025, false)).toBe('complete')
    expect(getYearStatus(noMortgage, 2025, true)).toBe('partial')
  })

  it('does not need water or sewer, since many owners don\'t pay them', () => {
    const withLoan = [...noMortgage, t('mortgage_pi')]
    expect(getYearStatus(withLoan, 2025, true)).toBe('complete')
  })

  it('still needs property tax and insurance', () => {
    const missingTax = ['rental_income', 'home_insurance', 'mortgage_pi'].map(t)
    expect(getYearStatus(missingTax, 2025, true)).toBe('partial')
  })
})

describe('expense categories', () => {
  it('offers HOA, property management and utilities, each with a label', () => {
    const values = EXPENSE_CATEGORIES_USER.map((c) => c.value)
    for (const c of ['hoa', 'property_management', 'utilities'] as const) {
      expect(values).toContain(c)
      expect(CATEGORY_LABELS[c]).toBeTruthy()
    }
  })
})

describe('new categories in cash flow', () => {
  it('counts HOA, property management and utilities as operating expenses', () => {
    const s = summarizeTransactions([
      { type: 'expense', category: 'hoa', amount: 300 },
      { type: 'expense', category: 'property_management', amount: 200 },
      { type: 'expense', category: 'utilities', amount: 100 },
    ])
    expect(s.operatingExpenses).toBe(600)
    expect(s.noi).toBe(-600)
  })
})
