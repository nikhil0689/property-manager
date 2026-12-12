import { describe, it, expect } from 'vitest'
import {
  computeMonthlyPI, generateAmortizationSchedule, getBalanceAsOf, getYearScheduleTotals,
  scheduledPrincipalFromBalance, buildLoanInputs, balanceSource,
} from './amortization'
import type { Mortgage } from './types'

const loan: Mortgage = {
  id: 'test', property_id: 'p', original_balance: 200000, interest_rate: 0.06, term_months: 360,
  origination_date: '2020-01-15', start_date: '2020-03-01', actual_balance: null, actual_balance_date: null,
}

describe('monthly payment', () => {
  it('matches the standard formula', () => {
    expect(computeMonthlyPI(200000, 0.06, 360)).toBeCloseTo(1199.10, 2)
    expect(computeMonthlyPI(120000, 0, 120)).toBe(1000)
  })
})

describe('schedule without extras', () => {
  it('pays the loan off in exactly the term', () => {
    const s = generateAmortizationSchedule(loan)
    expect(s).toHaveLength(360)
    expect(s[359].balance).toBeCloseTo(0, 2)
    expect(s[0]).toMatchObject({ year: 2020, month: 3 })
    expect(s[0].interest).toBeCloseTo(1000, 2)
  })

  it('matches the closed-form balance after 12 payments', () => {
    const r = 0.005, P = 200000, M = computeMonthlyPI(P, 0.06, 360)
    const expected = P * Math.pow(1 + r, 12) - M * ((Math.pow(1 + r, 12) - 1) / r)
    expect(getBalanceAsOf(loan, {}, new Date(2021, 1, 10))).toBeCloseTo(expected, 4)
  })

  it('returns the original balance before the first payment', () => {
    expect(getBalanceAsOf(loan, {}, new Date(2020, 0, 20))).toBe(200000)
  })
})

describe('extra principal', () => {
  it('lowers the balance by more than the extra, through interest saved', () => {
    const base = getBalanceAsOf(loan, {}, new Date(2023, 11, 15))
    const withExtra = getBalanceAsOf(loan, { extraPayments: [{ year: 2021, month: 6, amount: 10000 }] }, new Date(2023, 11, 15))
    expect(base - withExtra).toBeGreaterThan(10000)
  })

  it('puts an annual lump in December', () => {
    const s = generateAmortizationSchedule(loan, { extraPayments: [{ year: 2021, month: null, amount: 5000 }] })
    const dec = s.find((e) => e.year === 2021 && e.month === 12)!
    expect(dec.extra).toBe(5000)
  })

  it('shortens the loan', () => {
    const s = generateAmortizationSchedule(loan, { extraPayments: [{ year: 2020, month: 6, amount: 50000 }] })
    expect(s.length).toBeLessThan(360)
    expect(s[s.length - 1].balance).toBeCloseTo(0, 2)
  })
})

describe('known balances', () => {
  it('resets the balance to a statement and continues from it', () => {
    const inputs = { anchors: [{ year: 2022, month: 6, balance: 150000, source: 'statement' as const }] }
    expect(getBalanceAsOf(loan, inputs, new Date(2022, 5, 20))).toBe(150000)
    const s = generateAmortizationSchedule(loan, inputs)
    const jul = s.find((e) => e.year === 2022 && e.month === 7)!
    expect(jul.interest).toBeCloseTo(150000 * 0.005, 6)
    expect(balanceSource(inputs, new Date(2023, 0, 1)).source).toBe('statement')
  })

  it('records the gap as principal paid that year', () => {
    const inputs = { anchors: [{ year: 2022, month: 12, balance: 170000, source: '1098' as const }] }
    const t = getYearScheduleTotals(loan, 2022, undefined, inputs)
    expect(t.endingBalance).toBe(170000)
    expect(t.totalPrincipal).toBeCloseTo(t.beginningBalance - t.endingBalance, 6)
    expect(t.balanceAdjustment).toBeGreaterThan(0)
  })

  it('prefers a statement over a 1098 for the same month', () => {
    const inputs = {
      anchors: [
        { year: 2022, month: 12, balance: 170000, source: '1098' as const },
        { year: 2022, month: 12, balance: 169000, source: 'statement' as const },
      ],
    }
    expect(getBalanceAsOf(loan, inputs, new Date(2022, 11, 20))).toBe(169000)
  })

  it('builds inputs from stored data', () => {
    const inputs = buildLoanInputs(
      { actual_balance: 150000, actual_balance_date: '2024-05-01' },
      [
        { category: 'extra_principal', amount: 1000, year: 2021, month: 4 },
        { category: 'repairs', amount: 500, year: 2021, month: 4 },
      ],
      [{ year: 2022, ending_balance: 180000 }],
    )
    expect(inputs.extraPayments).toEqual([{ year: 2021, month: 4, amount: 1000 }])
    expect(inputs.anchors).toHaveLength(2)
    expect(inputs.anchors?.find((a) => a.source === 'statement')).toMatchObject({ year: 2024, month: 5 })
  })
})

describe('year totals', () => {
  it('total principal equals the drop in balance, with extras', () => {
    const inputs = { extraPayments: [{ year: 2021, month: 3, amount: 7000 }] }
    const t = getYearScheduleTotals(loan, 2021, undefined, inputs)
    expect(t.extraPrincipal).toBe(7000)
    expect(t.totalPrincipal).toBeCloseTo(t.beginningBalance - t.endingBalance, 6)
  })

  it('adds prepaid interest in the closing year at the daily rate', () => {
    const t = getYearScheduleTotals(loan, 2020)
    const scheduled = generateAmortizationSchedule(loan).filter((e) => e.year === 2020).reduce((s, e) => s + e.interest, 0)
    // Closed Jan 15: 17 days (15th through 31st)
    expect(t.interest - scheduled).toBeCloseTo(200000 * 0.06 / 365 * 17, 4)
  })
})

describe('scheduled principal from a 1098 beginning balance', () => {
  it('matches the schedule when no extras were paid', () => {
    const begin = getBalanceAsOf(loan, {}, new Date(2021, 11, 15))
    const fromSchedule = getYearScheduleTotals(loan, 2022).principal
    expect(scheduledPrincipalFromBalance(loan, begin, 2022)).toBeCloseTo(fromSchedule, 6)
  })

  it('reflects the higher principal share after a prepayment', () => {
    const inputs = { extraPayments: [{ year: 2021, month: 1, amount: 30000 }] }
    const begin = getBalanceAsOf(loan, inputs, new Date(2021, 11, 15))
    const plain = getYearScheduleTotals(loan, 2022).principal
    expect(scheduledPrincipalFromBalance(loan, begin, 2022)).toBeGreaterThan(plain)
  })
})
