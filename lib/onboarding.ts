// Checks for the new-property wizard. Each returns a message per field that
// needs fixing; an empty object means the step is good to go.

export type FieldErrors = Record<string, string>

export const LOAN_TERM_OPTIONS = [
  { months: 360, label: '30 years' },
  { months: 300, label: '25 years' },
  { months: 240, label: '20 years' },
  { months: 180, label: '15 years' },
  { months: 120, label: '10 years' },
] as const

export interface PropertyStepInput {
  name: string
  purchasePrice: string
  purchaseDate: string
  hasLoan: boolean
  downPaymentMode: 'amount' | 'percent'
  downPaymentAmount: string
  downPaymentPct: string
  closingCosts: string
  // A home the owner lived in before renting it out (optional).
  formerHome?: boolean
  rentalStartDate?: string
  valueAtConversion?: string
}

export interface LoanStepInput {
  originalBalance: string
  interestRate: string
  originationDate: string
  loanStartMonth: string
  loanStartYear: string
  termMonths: string
}

function num(s: string): number {
  return s.trim() === '' ? NaN : Number(s)
}

function isValidDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false
  const d = new Date(s + 'T12:00:00')
  return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s
}

function todayISO(now: Date): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}

export function validatePropertyStep(f: PropertyStepInput, now = new Date()): FieldErrors {
  const e: FieldErrors = {}
  if (!f.name.trim()) e.name = 'Give the property a nickname.'

  const price = num(f.purchasePrice)
  if (!(price > 0)) e.purchasePrice = 'Enter the purchase price.'

  if (!f.purchaseDate) e.purchaseDate = 'Enter the purchase date.'
  else if (!isValidDate(f.purchaseDate)) e.purchaseDate = 'Enter a valid date.'
  else if (f.purchaseDate > todayISO(now)) e.purchaseDate = 'The purchase date can’t be in the future.'

  if (f.hasLoan) {
    if (f.downPaymentMode === 'amount') {
      const dp = num(f.downPaymentAmount)
      if (isNaN(dp) || dp < 0) e.downPayment = 'Enter your down payment (0 is fine).'
      else if (price > 0 && dp >= price) e.downPayment = 'The down payment should be less than the purchase price. If you paid in full, choose “Paid cash”.'
    } else {
      const pct = num(f.downPaymentPct)
      if (isNaN(pct) || pct < 0 || pct >= 100) e.downPayment = 'Enter a percent from 0 to 99.'
    }
  }

  if (f.closingCosts.trim() !== '') {
    const cc = num(f.closingCosts)
    if (isNaN(cc) || cc < 0) e.closingCosts = 'Closing costs can’t be negative.'
  }
  Object.assign(e, validateFormerHome(f, now))
  return e
}

/** Checks the "lived here first" fields; nothing to check for a home bought as a rental. */
export function validateFormerHome(
  f: Pick<PropertyStepInput, 'purchaseDate' | 'formerHome' | 'rentalStartDate' | 'valueAtConversion'>,
  now = new Date(),
): FieldErrors {
  const e: FieldErrors = {}
  if (!f.formerHome) return e
  const rd = f.rentalStartDate ?? ''
  if (!rd) e.rentalStartDate = 'Enter the date it became a rental.'
  else if (!isValidDate(rd)) e.rentalStartDate = 'Enter a valid date.'
  else if (rd > todayISO(now)) e.rentalStartDate = 'The rental date can’t be in the future.'
  else if (f.purchaseDate && rd <= f.purchaseDate) e.rentalStartDate = 'The rental date should be after the purchase date.'
  const v = f.valueAtConversion ?? ''
  if (v.trim() !== '' && !(num(v) > 0)) e.valueAtConversion = 'Enter the value, or leave it blank.'
  return e
}

export function validateLoanStep(f: LoanStepInput, now = new Date()): FieldErrors {
  const e: FieldErrors = {}
  const bal = num(f.originalBalance)
  if (!(bal > 0)) e.originalBalance = 'Enter the original loan amount.'

  const rate = num(f.interestRate)
  if (isNaN(rate)) e.interestRate = 'Enter the interest rate, for example 6.5.'
  else if (rate < 0 || rate > 25) e.interestRate = 'Enter a rate between 0 and 25 percent.'

  if (!f.originationDate) e.originationDate = 'Enter the closing date from your loan papers.'
  else if (!isValidDate(f.originationDate)) e.originationDate = 'Enter a valid date.'

  const term = Number(f.termMonths)
  if (!LOAN_TERM_OPTIONS.some((o) => o.months === term)) e.termMonths = 'Pick a loan term.'

  const year = Number(f.loanStartYear)
  const month = Number(f.loanStartMonth)
  if (!Number.isInteger(year) || year < 1950 || year > now.getFullYear() + 1) {
    e.loanStartYear = 'Enter the year of your first payment.'
  } else if (!e.originationDate && f.originationDate) {
    const firstPayment = `${year}-${String(month).padStart(2, '0')}`
    if (firstPayment <= f.originationDate.slice(0, 7)) {
      e.loanStartYear = 'The first payment is usually a month or two after closing. Check the month and year.'
    }
  }
  return e
}

/** Down payment to save. A cash purchase counts the whole price as paid in. */
export function downPaymentFor(f: Pick<PropertyStepInput, 'hasLoan' | 'downPaymentMode' | 'downPaymentAmount' | 'downPaymentPct'>, price: number): number {
  if (!f.hasLoan) return price
  return f.downPaymentMode === 'amount'
    ? Number(f.downPaymentAmount) || 0
    : price * (Number(f.downPaymentPct) || 0) / 100
}

export interface RefinanceInput {
  originalBalance: string
  interestRate: string
  termMonths: string
  originationDate: string    // closing date of the new loan
  startDate: string          // its first payment
  closingCosts: string
}

/** Checks a refinance against the loan it pays off. */
export function validateRefinance(
  f: RefinanceInput,
  previous: { start_date: string },
  now = new Date(),
): FieldErrors {
  const e: FieldErrors = {}
  if (!(num(f.originalBalance) > 0)) e.originalBalance = 'Enter the new loan amount.'

  const rate = num(f.interestRate)
  if (isNaN(rate)) e.interestRate = 'Enter the interest rate, for example 6.5.'
  else if (rate < 0 || rate > 25) e.interestRate = 'Enter a rate between 0 and 25 percent.'

  if (!LOAN_TERM_OPTIONS.some((o) => o.months === Number(f.termMonths))) e.termMonths = 'Pick a loan term.'

  const closing = f.originationDate
  if (!isValidDate(closing)) e.originationDate = 'Enter the closing date of the new loan.'
  else if (closing > todayISO(now)) e.originationDate = 'The closing date can’t be in the future.'
  else if (closing < previous.start_date.slice(0, 10)) e.originationDate = 'This should be after the first payment on the loan it replaced.'

  if (!isValidDate(f.startDate)) e.startDate = 'Enter the date of the first payment.'
  else if (!e.originationDate && f.startDate.slice(0, 7) <= closing.slice(0, 7)) {
    e.startDate = 'The first payment is usually a month or two after closing.'
  }

  if (f.closingCosts.trim() !== '') {
    const cc = num(f.closingCosts)
    if (isNaN(cc) || cc < 0) e.closingCosts = 'Closing costs can’t be negative.'
  }
  return e
}
