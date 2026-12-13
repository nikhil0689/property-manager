import { describe, it, expect } from 'vitest'
import { isFormerHome, rentalStartDate, rentalStartYear, homeSaleExclusion } from './former-home'
import { depreciableAssets, depreciationForYear } from './depreciation'
import { saleTax } from './sale-tax'
import { buildPropertyReport } from './report'
import { buildMortgageEntries } from './mortgage-auto-gen'
import { validateFormerHome } from './onboarding'
import type { Property, Mortgage, Transaction } from './types'

const base: Property = {
  id: 'p', owner_uid: 'u', name: 'Old home', address: null, purchase_price: 300000,
  purchase_date: '2015-04-10', down_payment: 60000, closing_costs: 6000, cash_to_close: 66000,
  current_value: null, current_value_source: null, current_value_date: null, building_pct: 80,
  created_at: '',
}
const former: Property = { ...base, rental_start_date: '2022-07-01', value_at_conversion: 280000 }

let n = 0
const txn = (year: number, category: string, amount: number, type: 'income' | 'expense', month: number | null = null): Transaction => ({
  id: String(n++), property_id: 'p', type, category: category as Transaction['category'], amount,
  entry_style: month ? 'dated' : 'annual_lump', date: null, year, month, notes: null,
  paid_via_escrow: false, auto_generated: false, created_at: '',
})

describe('rental start', () => {
  it('is the purchase date for a home bought as a rental', () => {
    expect(isFormerHome(base)).toBe(false)
    expect(rentalStartDate(base)).toBe('2015-04-10')
    expect(isFormerHome({ ...base, rental_start_date: null })).toBe(false)
  })
  it('is the rental date for a former home', () => {
    expect(isFormerHome(former)).toBe(true)
    expect(rentalStartDate(former)).toBe('2022-07-01')
    expect(rentalStartYear(former)).toBe(2022)
  })
  it('ignores a rental date on or before the purchase', () => {
    expect(isFormerHome({ ...base, rental_start_date: '2015-04-10' })).toBe(false)
  })
})

describe('home-sale exclusion', () => {
  it('qualifies within 3 years of moving out, after living there 2+ years', () => {
    const ex = homeSaleExclusion(former, new Date(2025, 0, 15), 'MFJ')
    expect(ex.eligible).toBe(true)
    expect(ex.cap).toBe(500000)
    expect(homeSaleExclusion(former, new Date(2025, 0, 15), 'single').cap).toBe(250000)
  })
  it('lasts until 2 years lived fall out of the 5-year window', () => {
    const ex = homeSaleExclusion(former, new Date(2025, 0, 15), 'MFJ')
    // Moved out July 1, 2022 → still 2 of 5 years through about June 30, 2025.
    expect(ex.lastDayToSell >= '2025-06-29' && ex.lastDayToSell <= '2025-07-01').toBe(true)
    expect(homeSaleExclusion(former, new Date(2025, 6, 15), 'MFJ').eligible).toBe(false)
  })
  it('needs 2 years lived there', () => {
    const short = { ...base, purchase_date: '2021-01-01', rental_start_date: '2022-06-01' }
    const ex = homeSaleExclusion(short, new Date(2023, 0, 1), 'MFJ')
    expect(ex.eligible).toBe(false)
    expect(ex.lastDayToSell).toBe('')
  })
  it('never applies to a home bought as a rental', () => {
    expect(homeSaleExclusion(base, new Date(2016, 0, 1), 'MFJ').cap).toBe(0)
  })
})

describe('depreciation for a former home', () => {
  it('starts on the rental date from the lower of cost and value then', () => {
    const [home] = depreciableAssets(former)
    expect(home.startYear).toBe(2022)
    expect(home.startMonth).toBe(7)
    // Cost 306,000 vs value 280,000: the value is lower. Building share 80%.
    expect(home.basis).toBeCloseTo(280000 * 0.8, 6)
    expect(depreciationForYear([home], 2021)).toBe(0)
  })
  it('folds improvements made while living there into the cost, and keeps later ones separate', () => {
    const imps = [{ amount: 20000, year: 2019, month: 5 }, { amount: 9000, year: 2023, month: 3 }]
    const assets = depreciableAssets({ ...former, value_at_conversion: 400000 }, imps)
    expect(assets).toHaveLength(2)
    expect(assets[0].basis).toBeCloseTo((306000 + 20000) * 0.8, 6)
    expect(assets[1]).toEqual({ basis: 9000, startYear: 2023, startMonth: 3 })
  })
  it('uses the cost when no value was entered', () => {
    const [home] = depreciableAssets({ ...former, value_at_conversion: null })
    expect(home.basis).toBeCloseTo(306000 * 0.8, 6)
  })
  it('is unchanged for a home bought as a rental', () => {
    const [home] = depreciableAssets(base)
    expect(home).toEqual({ basis: 306000 * 0.8, startYear: 2015, startMonth: 4 })
  })
})

describe('sale tax with the exclusion', () => {
  const s = { year: 2026, status: 'MFJ' as const, suspendedLosses: 0, taxableIncome: 0 }
  it('still taxes depreciation and excludes the rest up to the cap', () => {
    const t = saleTax({ ...s, gain: 200000, depreciation: 30000, stateRatePct: 9.3, exclusion: 500000 })
    expect(t.recaptured).toBe(30000)
    expect(t.excluded).toBe(170000)
    expect(t.remaining).toBe(0)
    expect(t.recaptureTax).toBeCloseTo(7500, 6)
    expect(t.capitalGainsTax).toBe(0)
    expect(t.stateTax).toBeCloseTo(30000 * 0.093, 6)
  })
  it('taxes gain above the cap', () => {
    const t = saleTax({ ...s, gain: 400000, depreciation: 30000, stateRatePct: 0, exclusion: 250000 })
    expect(t.excluded).toBe(250000)
    expect(t.remaining).toBe(120000)
  })
  it('keeps the 3.8% off excluded gain', () => {
    const t = saleTax({ ...s, taxableIncome: 300000, gain: 200000, depreciation: 0, stateRatePct: 0, exclusion: 500000 })
    expect(t.niit).toBe(0)
    expect(t.totalTax).toBe(0)
  })
  it('matches the old result with no exclusion', () => {
    const a = saleTax({ ...s, gain: 100000, depreciation: 60000, stateRatePct: 9.3 })
    const b = saleTax({ ...s, gain: 100000, depreciation: 60000, stateRatePct: 9.3, exclusion: 0 })
    expect(b).toEqual(a)
  })
})

describe('report for a former home', () => {
  const mortgage: Mortgage = {
    id: 'm', property_id: 'p', original_balance: 240000, interest_rate: 0.04, term_months: 360,
    origination_date: '2015-04-10', start_date: '2015-06-01', actual_balance: null, actual_balance_date: null,
  }
  const txns = [
    txn(2019, 'capital_improvement', 15000, 'expense', 8),
    txn(2022, 'rental_income', 12000, 'income'),
    txn(2023, 'rental_income', 25000, 'income'), txn(2023, 'property_tax', 4000, 'expense'),
  ]
  const r = buildPropertyReport(former, mortgage, txns, [], new Date(2023, 11, 20))
  const plain = buildPropertyReport(base, mortgage, txns, [], new Date(2023, 11, 20))

  it('starts the years at the rental date', () => {
    expect(r.rentalStart).toBe('2022-07-01')
    expect(r.years.map((y) => y.year)).toEqual([2022, 2023])
    expect(plain.rentalStart).toBeNull()
    expect(plain.years[0].year).toBe(2015)
  })
  it('counts what was put in before renting once, as the starting cash', () => {
    const first = r.years[0]
    expect(first.initialCash).toBeGreaterThan(66000 + 15000)
    // Principal before renting plus principal as a rental equals all principal paid.
    const principalBefore = first.initialCash - 66000 - 15000
    expect(principalBefore + r.totals.principal).toBeCloseTo(r.snapshot.principalPaid, 2)
    // The improvement while living there isn't a rental-year improvement.
    expect(r.totals.capitalImprovements).toBe(0)
  })
  it('only counts the rental months of the first year', () => {
    const fullYear = plain.years.find((y) => y.year === 2022)!
    expect(r.years[0].interest).toBeGreaterThan(fullYear.interest * 0.45)
    expect(r.years[0].interest).toBeLessThan(fullYear.interest * 0.55)
  })
})

describe('mortgage entries for a former home', () => {
  const m = { original_balance: 240000, interest_rate: 0.04, term_months: 360, start_date: '2015-06-01' }
  it('start at the rental month', () => {
    const all = buildMortgageEntries(m, 'p', new Date(2023, 0, 15))
    const rental = buildMortgageEntries(m, 'p', new Date(2023, 0, 15), '2022-07-01')
    expect(all[0].date).toBe('2015-06-01')
    expect(rental[0].date).toBe('2022-07-01')
    expect(rental.at(-1)!.date).toBe(all.at(-1)!.date)
    expect(rental[0].amount).toBe(all[0].amount)
  })
})

describe('former home form', () => {
  const now = new Date(2026, 11, 13)
  it('needs a rental date after the purchase and not in the future', () => {
    expect(validateFormerHome({ purchaseDate: '2015-04-10', formerHome: true, rentalStartDate: '' }, now).rentalStartDate).toBeTruthy()
    expect(validateFormerHome({ purchaseDate: '2015-04-10', formerHome: true, rentalStartDate: '2014-01-01' }, now).rentalStartDate).toBeTruthy()
    expect(validateFormerHome({ purchaseDate: '2015-04-10', formerHome: true, rentalStartDate: '2027-01-01' }, now).rentalStartDate).toBeTruthy()
    expect(validateFormerHome({ purchaseDate: '2015-04-10', formerHome: true, rentalStartDate: '2022-07-01', valueAtConversion: '' }, now)).toEqual({})
  })
  it('checks nothing for a home bought as a rental', () => {
    expect(validateFormerHome({ purchaseDate: '2015-04-10', formerHome: false, rentalStartDate: '' }, now)).toEqual({})
  })
})
