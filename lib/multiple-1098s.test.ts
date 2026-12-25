import { describe, expect, it } from 'vitest'
import type { Mortgage, Property, Transaction, YearlyMortgageSummary } from './types'
import { loanHistory, loanSpans, heldMonths } from './loans'
import {
  buildLoanInputs, computeMonthlyPI, computePrepaidInterest, getBalanceAsOf, getYearScheduleTotals,
  loanCash, refinances, scheduledYearFromBalance, yearInterest, formSpanIndex,
} from './amortization'
import { plan1098, suggestPeriod, summarizeYear1098s } from './form-1098'
import { buildMortgageEntries } from './mortgage-auto-gen'
import { buildPropertyReport } from './report'
import { validateRefinance } from './onboarding'

// Made-up loan: $200,000 at 5% from 2020, refinanced for $190,000 at 6% on 2023-03-16.
const first: Mortgage = {
  id: 'a', property_id: 'p', original_balance: 200_000, interest_rate: 0.05, term_months: 360,
  origination_date: '2019-12-10', start_date: '2020-02-01', actual_balance: null, actual_balance_date: null,
}
const second: Mortgage = {
  id: 'b', property_id: 'p', original_balance: 190_000, interest_rate: 0.06, term_months: 360,
  origination_date: '2023-03-16', start_date: '2023-05-01', actual_balance: null, actual_balance_date: null,
  closing_costs: 4_000,
}
const single = loanHistory([first])!
const history = loanHistory([second, first])!     // any order

const property: Property = {
  id: 'p', owner_uid: 'u', name: 'Test', address: null, purchase_price: 250_000, purchase_date: '2019-12-10',
  down_payment: 50_000, closing_costs: 5_000, cash_to_close: 55_000, current_value: null,
  current_value_source: null, current_value_date: null, building_pct: null, created_at: '',
}

function form(over: Partial<YearlyMortgageSummary>): YearlyMortgageSummary {
  const begin = over.beginning_balance ?? 100_000
  const end = over.ending_balance ?? 99_000
  return {
    id: 'f', property_id: 'p', year: 2023, interest_paid: 1_000, beginning_balance: begin,
    ending_balance: end, principal_paid: begin - end, pmi_paid: null, escrow_insurance: null,
    escrow_taxes: null, escrow_closing_balance: null, interest_on_escrow: null, escrow_refund: null,
    source: '1098', entered_at: '', period_start_month: 1, period_end_month: 12, ...over,
  }
}

const jan1 = getBalanceAsOf(single, {}, new Date(2022, 11, 15))
const atPayoff = getBalanceAsOf(single, {}, new Date(2023, 2, 15))

describe('a refinance', () => {
  it('orders the loans and closes the first one in the closing month', () => {
    expect(history.id).toBe('a')
    expect(history.later?.map((l) => l.id)).toEqual(['b'])
    const [a, b] = loanSpans(history)
    expect(heldMonths(a, 2023)).toEqual({ from: 1, to: 3 })
    expect(heldMonths(b, 2023)).toEqual({ from: 3, to: 12 })
    expect(heldMonths(a, 2024)).toBeNull()
    expect(heldMonths(b, 2022)).toBeNull()
  })

  it('follows the old loan up to closing and the new one after it', () => {
    expect(getBalanceAsOf(history, {}, new Date(2023, 1, 15))).toBeCloseTo(getBalanceAsOf(single, {}, new Date(2023, 1, 15)), 6)
    expect(getBalanceAsOf(history, {}, new Date(2023, 2, 20))).toBe(190_000)
    expect(getBalanceAsOf(history, {}, new Date(2023, 3, 20))).toBe(190_000)
    expect(getBalanceAsOf(history, {}, new Date(2023, 4, 20))).toBeLessThan(190_000)
  })

  it('does not count the payoff as principal the owner paid', () => {
    const t = getYearScheduleTotals(history, 2023)
    const [r] = refinances(history)
    expect(r.payoff).toBeCloseTo(atPayoff, 6)
    expect(t.refinanceAdded).toBeCloseTo(190_000 - atPayoff, 6)
    expect(t.endingBalance).toBeCloseTo(t.beginningBalance - t.totalPrincipal + t.refinanceAdded, 6)
    // Three old payments and eight new ones.
    expect(t.totalPrincipal).toBeLessThan(4_000)
    expect(t.interest).toBeGreaterThan(r.payoffInterest + computePrepaidInterest(second))
  })

  it('splits the cash in the loan into paydown, amount added and costs', () => {
    const asOf = new Date(2023, 11, 15)
    const balance = getBalanceAsOf(history, {}, asOf)
    const cash = loanCash(history, {}, balance, asOf)
    expect(cash.costs).toBe(4_000)
    expect(cash.net).toBeCloseTo(200_000 - balance + 4_000, 6)
    expect(cash.paydown).toBeCloseTo(cash.net + cash.added - cash.costs, 6)
    // Before the closing nothing of the refinance counts.
    expect(loanCash(history, {}, jan1, new Date(2022, 11, 15))).toMatchObject({ added: 0, costs: 0 })
  })

  it('writes each loan’s payment for its own months', () => {
    const entries = buildMortgageEntries(history, 'p', new Date(2023, 11, 15)).filter((e) => e.year === 2023)
    expect(entries.map((e) => e.month)).toEqual([1, 2, 3, 5, 6, 7, 8, 9, 10, 11, 12])
    expect(entries[0].amount).toBeCloseTo(computeMonthlyPI(200_000, 0.05, 360), 6)
    expect(entries.at(-1)!.amount).toBeCloseTo(computeMonthlyPI(190_000, 0.06, 360), 6)
  })

  it('works out which loan an unlabelled 1098 came from', () => {
    const spans = loanSpans(history)
    expect(formSpanIndex(spans, form({ beginning_balance: jan1 }))).toBe(0)
    expect(formSpanIndex(spans, form({ beginning_balance: 190_000 }))).toBe(1)
    expect(formSpanIndex(spans, form({ year: 2024 }))).toBe(1)
  })
})

describe('a refinance added after later 1098s were entered', () => {
  it('moves those forms to the new loan instead of counting interest twice', () => {
    const f = form({ year: 2024, mortgage_id: 'a', interest_paid: 11_000, beginning_balance: 188_000 })
    expect(formSpanIndex(loanSpans(history), f)).toBe(1)
    expect(yearInterest(history, [f], 2024, undefined)).toEqual({ interest: 11_000, source: '1098' })
  })

  it('still asks for the year-end balance in years before the refinance', () => {
    const plan = plan1098(history, 2022, [], { loanId: 'a', from: 1, to: 12, beginningBalance: jan1, endingBalance: null })
    expect(plan).toHaveProperty('error')
  })
})

describe('interest for a year with two forms', () => {
  const oldForm = form({ id: 'o', mortgage_id: 'a', period_end_month: 3, interest_paid: 2_400, beginning_balance: jan1, ending_balance: atPayoff })
  const newForm = form({ id: 'n', mortgage_id: 'b', period_start_month: 3, interest_paid: 8_800, beginning_balance: 190_000, ending_balance: 188_200 })

  it('adds both', () => {
    const inputs = buildLoanInputs(history, [], [oldForm, newForm])
    expect(yearInterest(history, [oldForm, newForm], 2023, undefined, inputs)).toEqual({ interest: 11_200, source: '1098' })
    expect(getBalanceAsOf(history, inputs, new Date(2023, 11, 15))).toBe(188_200)
  })

  it('fills a missing form from the loan', () => {
    const only = yearInterest(history, [oldForm], 2023, undefined, buildLoanInputs(history, [], [oldForm]))
    expect(only.source).toBe('mixed')
    expect(only.interest).toBeGreaterThan(2_400 + 6_000)
    const none = yearInterest(history, [], 2023, undefined)
    expect(none.source).toBe('schedule')
    expect(none.interest).toBeCloseTo(getYearScheduleTotals(history, 2023).interest, 6)
  })

  it('leaves a single full-year form exactly as before', () => {
    const f = form({ year: 2022, interest_paid: 9_500 })
    expect(yearInterest(single, [f], 2022, undefined)).toEqual({ interest: 9_500, source: '1098' })
  })

  it('reaches the report, with the cash the refinance moved', () => {
    const asOf = new Date(2023, 11, 15)
    const report = buildPropertyReport(property, history, [], [oldForm, newForm], asOf)
    const y = report.years.find((r) => r.year === 2023)!
    expect(y.interest).toBe(11_200)
    expect(y.interestSource).toBe('1098')
    expect(y.refinanceCash).toBeCloseTo(190_000 - atPayoff - 4_000, 2)
    expect(y.principal).toBeGreaterThan(0)
    expect(y.principal).toBeLessThan(4_000)
    const t = report.totals
    expect(t.netCash).toBeCloseTo(t.income - t.cashIn + t.refinanceCash, 6)
    // Every dollar borrowed or paid off is accounted for once.
    expect(t.principal).toBeCloseTo(200_000 - report.snapshot.loanBalance + (190_000 - atPayoff), 6)
  })
})

describe('a loan that moved to another company', () => {
  const full = form({ id: 'x', year: 2022, mortgage_id: 'a', beginning_balance: 190_000, ending_balance: 187_000, principal_paid: 3_000 })

  it('splits a full-year form when the second one starts mid-year', () => {
    const plan = plan1098(single, 2022, [full], { loanId: 'a', from: 7, to: 12, beginningBalance: 188_400, endingBalance: 187_000 })
    expect(plan).toEqual({
      from: 7, to: 12, endingBalance: 187_000, principalPaid: 1_400,
      updates: [{ id: 'x', period_start_month: 1, period_end_month: 6, ending_balance: 188_400, principal_paid: 1_600 }],
    })
  })

  it('takes an earlier company’s ending balance from the later form', () => {
    const later = form({ ...full, period_start_month: 7, beginning_balance: 188_400 })
    const plan = plan1098(single, 2022, [later], { loanId: 'a', from: 1, to: 6, beginningBalance: 190_000, endingBalance: null })
    expect(plan).toMatchObject({ from: 1, to: 6, endingBalance: 188_400, principalPaid: 1_600, updates: [] })
  })

  it('refuses a second form for the same months', () => {
    const plan = plan1098(single, 2022, [full], { loanId: 'a', from: 1, to: 12, beginningBalance: 190_000, endingBalance: 187_000 })
    expect(plan).toHaveProperty('error')
  })

  it('needs the year-end balance on a form that reaches December', () => {
    const plan = plan1098(single, 2022, [], { loanId: 'a', from: 1, to: 12, beginningBalance: 190_000, endingBalance: null })
    expect(plan).toHaveProperty('error')
  })

  it('adds escrow from both forms and compares principal month for month', () => {
    const jan = getBalanceAsOf(single, {}, new Date(2021, 11, 15))
    const june = scheduledYearFromBalance(first, jan, 2022, 1, 6).endingBalance
    const dec = scheduledYearFromBalance(first, june, 2022, 7, 12).endingBalance
    const forms = [
      form({ year: 2022, mortgage_id: 'a', period_end_month: 6, beginning_balance: jan, ending_balance: june, escrow_taxes: 1_200, escrow_refund: 100 }),
      form({ year: 2022, mortgage_id: 'a', period_start_month: 7, beginning_balance: june, ending_balance: dec, escrow_taxes: 1_300, escrow_insurance: 900 }),
    ]
    const totals = summarizeYear1098s(single, forms)
    expect(totals).toMatchObject({ escrowTaxes: 2_500, escrowInsurance: 900, escrowRefund: 100, extras: [] })
    expect(totals.extraTotal).toBeCloseTo(0, 1)
    expect(totals.yearEnd!.reported).toBeCloseTo(dec, 6)
  })

  it('finds extra principal across both forms', () => {
    const jan = getBalanceAsOf(single, {}, new Date(2021, 11, 15))
    const june = scheduledYearFromBalance(first, jan, 2022, 1, 6).endingBalance - 5_000
    const dec = scheduledYearFromBalance(first, june, 2022, 7, 12).endingBalance
    const totals = summarizeYear1098s(single, [
      form({ year: 2022, period_end_month: 6, beginning_balance: jan, ending_balance: june }),
      form({ year: 2022, period_start_month: 7, beginning_balance: june, ending_balance: dec }),
    ])
    expect(totals.extras).toHaveLength(1)
    expect(totals.extras[0].amount).toBeCloseTo(5_000, 0)
    expect(totals.extras[0].month).toBeNull()
  })
})

describe('entering forms in a refinance year', () => {
  it('suggests the old loan first, then the new one', () => {
    expect(suggestPeriod(history, [], 2023)).toEqual({ loanId: 'a', from: 1, to: 3 })
    const oldForm = form({ mortgage_id: 'a', period_end_month: 3 })
    expect(suggestPeriod(history, [oldForm], 2023)).toEqual({ loanId: 'b', from: 3, to: 12 })
    expect(suggestPeriod(single, [], 2020)).toEqual({ loanId: 'a', from: 1, to: 12 })
  })

  it('works out the payoff when it is left blank, without calling it extra principal', () => {
    const plan = plan1098(history, 2023, [], { loanId: 'a', from: 1, to: 3, beginningBalance: jan1, endingBalance: null })
    if ('error' in plan) throw new Error(plan.error)
    expect(plan.endingBalance).toBeCloseTo(atPayoff, 1)
    const totals = summarizeYear1098s(history, [form({ mortgage_id: 'a', period_end_month: 3, beginning_balance: jan1, ending_balance: plan.endingBalance, principal_paid: plan.principalPaid })])
    expect(totals.extras).toEqual([])
    expect(totals.yearEnd).toBeNull()
  })

  it('checks the new loan’s dates', () => {
    const input = { originalBalance: '190000', interestRate: '6', termMonths: '360', originationDate: '2023-03-16', startDate: '2023-05-01', closingCosts: '' }
    expect(validateRefinance(input, first, new Date(2024, 0, 1))).toEqual({})
    expect(validateRefinance({ ...input, originationDate: '2019-01-01' }, first, new Date(2024, 0, 1))).toHaveProperty('originationDate')
    expect(validateRefinance({ ...input, startDate: '2023-03-20' }, first, new Date(2024, 0, 1))).toHaveProperty('startDate')
  })
})

describe('extra principal around a refinance', () => {
  it('stays with the loan that was held that month', () => {
    const extra = [{ category: 'extra_principal', amount: 3_000, year: 2023, month: 3 }] as Transaction[]
    const inputs = buildLoanInputs(history, extra, [])
    const [r] = refinances(history, inputs)
    expect(r.payoff).toBeCloseTo(atPayoff - 3_000, 6)
    expect(getBalanceAsOf(history, inputs, new Date(2023, 11, 15))).toBeCloseTo(getBalanceAsOf(history, {}, new Date(2023, 11, 15)), 6)
  })
})
