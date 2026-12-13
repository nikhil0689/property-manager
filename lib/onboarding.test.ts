import { describe, it, expect } from 'vitest'
import { validatePropertyStep, validateLoanStep, downPaymentFor, type PropertyStepInput, type LoanStepInput } from './onboarding'

const NOW = new Date('2026-12-13T12:00:00')

const prop: PropertyStepInput = {
  name: 'Elm St', purchasePrice: '400000', purchaseDate: '2022-02-15', hasLoan: true,
  downPaymentMode: 'amount', downPaymentAmount: '20000', downPaymentPct: '', closingCosts: '',
}
const loan: LoanStepInput = {
  originalBalance: '380000', interestRate: '6.5', originationDate: '2022-02-15',
  loanStartMonth: '4', loanStartYear: '2022', termMonths: '360',
}

describe('validatePropertyStep', () => {
  it('passes a complete property', () => {
    expect(validatePropertyStep(prop, NOW)).toEqual({})
  })

  it('flags blank required fields', () => {
    const e = validatePropertyStep({ ...prop, name: ' ', purchasePrice: '', purchaseDate: '' }, NOW)
    expect(Object.keys(e).sort()).toEqual(['name', 'purchaseDate', 'purchasePrice'])
  })

  it('rejects a future purchase date', () => {
    expect(validatePropertyStep({ ...prop, purchaseDate: '2027-01-01' }, NOW).purchaseDate).toBeTruthy()
  })

  it('rejects a down payment at or above the price when there is a loan', () => {
    expect(validatePropertyStep({ ...prop, downPaymentAmount: '400000' }, NOW).downPayment).toBeTruthy()
    expect(validatePropertyStep({ ...prop, downPaymentAmount: '' }, NOW).downPayment).toBeTruthy()
  })

  it('needs no down payment for a cash purchase', () => {
    expect(validatePropertyStep({ ...prop, hasLoan: false, downPaymentAmount: '' }, NOW)).toEqual({})
  })

  it('rejects negative closing costs', () => {
    expect(validatePropertyStep({ ...prop, closingCosts: '-5' }, NOW).closingCosts).toBeTruthy()
  })
})

describe('validateLoanStep', () => {
  it('passes a complete loan', () => {
    expect(validateLoanStep(loan, NOW)).toEqual({})
  })

  it('flags blank required fields', () => {
    const e = validateLoanStep({ ...loan, originalBalance: '', interestRate: '', originationDate: '' }, NOW)
    expect(Object.keys(e).sort()).toEqual(['interestRate', 'originalBalance', 'originationDate'])
  })

  it('allows a 0% rate but not an absurd one', () => {
    expect(validateLoanStep({ ...loan, interestRate: '0' }, NOW)).toEqual({})
    expect(validateLoanStep({ ...loan, interestRate: '65' }, NOW).interestRate).toBeTruthy()
  })

  it('rejects a first payment in or before the closing month', () => {
    expect(validateLoanStep({ ...loan, loanStartMonth: '2' }, NOW).loanStartYear).toBeTruthy()
    expect(validateLoanStep({ ...loan, loanStartMonth: '3' }, NOW)).toEqual({})
  })

  it('accepts the listed terms only', () => {
    expect(validateLoanStep({ ...loan, termMonths: '240' }, NOW)).toEqual({})
    expect(validateLoanStep({ ...loan, termMonths: '7' }, NOW).termMonths).toBeTruthy()
  })
})

describe('downPaymentFor', () => {
  it('uses the whole price for a cash purchase', () => {
    expect(downPaymentFor({ ...prop, hasLoan: false }, 400000)).toBe(400000)
  })
  it('uses the amount or percent with a loan', () => {
    expect(downPaymentFor(prop, 400000)).toBe(20000)
    expect(downPaymentFor({ ...prop, downPaymentMode: 'percent', downPaymentPct: '5' }, 400000)).toBe(20000)
  })
})
