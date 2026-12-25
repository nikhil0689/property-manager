import type { Mortgage } from './types'

// A property's loans over time. A refinance adds a loan that pays off the one
// before it, so there is only ever one loan at a time. A change of mortgage
// company is not a new loan: the terms stay the same.
//
// The history is the first loan with any later ones attached, so code that only
// cares where the borrowing started can keep reading `original_balance` and
// `start_date` from it.

export type LoanHistory = Mortgage & { later?: Mortgage[] }

/** Months are counted as year × 12 + month index, so they compare as numbers. */
export const ym = (year: number, month: number) => year * 12 + (month - 1)

export function parseDate(d: string): Date {
  return new Date(d.split('T')[0] + 'T12:00:00')
}

const dateMonth = (d: string) => {
  const date = parseDate(d)
  return ym(date.getFullYear(), date.getMonth() + 1)
}

/** Rows from the mortgages table (any order) as one history; null when there is no loan. */
export function loanHistory(rows: Mortgage[] | null | undefined): LoanHistory | null {
  if (!rows?.length) return null
  const sorted = [...rows].sort(
    (a, b) => a.start_date.localeCompare(b.start_date) || (a.origination_date ?? '').localeCompare(b.origination_date ?? ''),
  )
  const [first, ...later] = sorted
  return later.length ? { ...first, later } : { ...first }
}

/** Every loan, oldest first. */
export function loansOf(history: LoanHistory): Mortgage[] {
  const { later, ...first } = history
  return [first, ...(later ?? [])]
}

export function currentLoan(history: LoanHistory): Mortgage {
  const loans = loansOf(history)
  return loans[loans.length - 1]
}

export interface LoanSpan {
  loan: Mortgage
  openMonth: number        // first month it was held (closing, or first payment)
  startMonth: number       // first payment
  endMonth: number         // last scheduled payment if never refinanced
  closeMonth: number       // month it was refinanced away; Infinity while it is still held
}

/** The month a later loan paid off the one before it: its closing date. */
function refinanceMonth(next: Mortgage): number {
  return next.origination_date ? dateMonth(next.origination_date) : dateMonth(next.start_date) - 1
}

export function loanSpans(history: LoanHistory): LoanSpan[] {
  const loans = loansOf(history)
  return loans.map((loan, i) => {
    const startMonth = dateMonth(loan.start_date)
    const originated = loan.origination_date ? dateMonth(loan.origination_date) : startMonth
    return {
      loan,
      openMonth: i === 0 ? Math.min(originated, startMonth) : refinanceMonth(loan),
      startMonth,
      endMonth: startMonth + loan.term_months - 1,
      closeMonth: i + 1 < loans.length ? refinanceMonth(loans[i + 1]) : Infinity,
    }
  })
}

/** Index of the loan that owns a month for extra payments and balances. The refinance month belongs to the old loan. */
export function spanIndexForMonth(spans: LoanSpan[], month: number): number {
  const i = spans.findIndex((s) => month <= s.closeMonth)
  return i === -1 ? spans.length - 1 : i
}

/** The months of `year` a loan was held, as 1–12, or null if it wasn't held that year. */
export function heldMonths(span: LoanSpan, year: number): { from: number; to: number } | null {
  const first = Math.max(span.openMonth, ym(year, 1))
  const last = Math.min(span.closeMonth, span.endMonth, ym(year, 12))
  if (first > last) return null
  return { from: first - ym(year, 1) + 1, to: last - ym(year, 1) + 1 }
}
