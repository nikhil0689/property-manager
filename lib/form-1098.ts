import type { YearlyMortgageSummary } from './types'
import { loanSpans, heldMonths, type LoanHistory, type LoanSpan } from './loans'
import { formSpanIndex, refinances, scheduledYearFromBalance } from './amortization'

// The rules for keeping several 1098s in one year consistent: which months and
// loan each covers, the balance handed from one company to the next, and the
// entries the app derives from all of a year's forms together.

export const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
]

export function periodLabel(from: number, to: number): string {
  if (from === 1 && to === 12) return 'All year'
  return from === to ? MONTH_NAMES[from - 1] : `${MONTH_NAMES[from - 1]} to ${MONTH_NAMES[to - 1]}`
}

type Form = YearlyMortgageSummary
const fromOf = (f: Partial<Form>) => f.period_start_month ?? 1
const toOf = (f: Partial<Form>) => f.period_end_month ?? 12
const cents = (n: number) => Math.round(n * 100) / 100

export function loanSpanOfForm(history: LoanHistory, form: Form): LoanSpan {
  const spans = loanSpans(history)
  return spans[formSpanIndex(spans, form)]
}

/** The loan and months a new form most likely covers: the first gap in the year. */
export function suggestPeriod(
  history: LoanHistory, forms: Form[], year: number,
): { loanId: string; from: number; to: number } {
  const spans = loanSpans(history)
  for (let i = 0; i < spans.length; i++) {
    const held = heldMonths(spans[i], year)
    if (!held) continue
    const mine = forms.filter((f) => formSpanIndex(spans, f) === i)
    const covered = (m: number) => mine.some((f) => m >= fromOf(f) && m <= toOf(f))
    for (let m = held.from; m <= held.to; m++) {
      if (covered(m)) continue
      let to = m
      while (to < held.to && !covered(to + 1)) to++
      // A loan that simply runs to year end is shown as January–December, as the form reads.
      const wholeStart = m === held.from && spans.length === 1
      const wholeEnd = to === held.to && spans[i].closeMonth === Infinity
      return { loanId: spans[i].loan.id, from: wholeStart ? 1 : m, to: wholeEnd ? 12 : to }
    }
  }
  // Every month is covered: most likely the loan moved to a new company mid-year.
  const last = [...spans].reverse().find((s) => heldMonths(s, year)) ?? spans[spans.length - 1]
  return { loanId: last.loan.id, from: 7, to: 12 }
}

export interface FormDraft {
  id?: string              // set when editing
  loanId: string
  from: number
  to: number
  beginningBalance: number
  endingBalance: number | null   // optional for a form that stopped before December
}

export type FormUpdate = Pick<Form, 'id' | 'period_start_month' | 'period_end_month' | 'ending_balance' | 'principal_paid'>

export type Plan1098 =
  | { error: string }
  | { from: number; to: number; endingBalance: number; principalPaid: number; updates: FormUpdate[] }

/**
 * What saving a form means for it and for the year's other forms from the same
 * loan. When a second company's form overlaps a full-year one, the earlier form
 * is cut off where the later begins and takes its starting balance.
 */
export function plan1098(history: LoanHistory, year: number, forms: Form[], draft: FormDraft): Plan1098 {
  const spans = loanSpans(history)
  const loanIndex = spans.findIndex((s) => s.loan.id === draft.loanId)
  if (loanIndex === -1) return { error: 'Pick which loan this 1098 is for.' }
  const span = spans[loanIndex]
  const { from, to } = draft
  if (from > to) return { error: 'The first month is after the last month.' }

  const siblings = forms
    .filter((f) => f.id !== draft.id && f.year === year && formSpanIndex(spans, f) === loanIndex)
    .map((f) => ({ ...f, period_start_month: fromOf(f), period_end_month: toOf(f) }))

  for (const s of siblings) {
    if (s.period_end_month < from || s.period_start_month > to) continue
    if (s.period_start_month < from && s.period_end_month <= to) s.period_end_month = from - 1
    else if (s.period_end_month > to && s.period_start_month >= from) s.period_start_month = to + 1
    else {
      return {
        error: `You already have a 1098 for ${periodLabel(s.period_start_month, s.period_end_month)} on this loan. ` +
          'Change the months, or edit that one instead.',
      }
    }
  }

  const self = {
    id: draft.id ?? '', period_start_month: from, period_end_month: to,
    beginning_balance: draft.beginningBalance, ending_balance: draft.endingBalance,
  }
  const ordered = [...siblings, self].sort((a, b) => a.period_start_month - b.period_start_month)

  // A company's ending balance is what the next one started with.
  ordered.forEach((f, i) => {
    const next = ordered[i + 1]
    if (next && next.period_start_month === f.period_end_month + 1) f.ending_balance = Number(next.beginning_balance)
  })

  if (self.ending_balance == null || !(self.ending_balance >= 0)) {
    const held = heldMonths(span, year)
    const paidOff = !!held && span.closeMonth <= year * 12 + 11 && to >= held.to
    if (to === 12 && !paidOff) return { error: 'Enter the balance at the end of the year.' }
    self.ending_balance = cents(scheduledYearFromBalance(span.loan, draft.beginningBalance, year, from, to).endingBalance)
  }

  const updates: FormUpdate[] = []
  for (const f of ordered) {
    if (f === self) continue
    const s = f as Form
    const before = forms.find((o) => o.id === s.id)!
    const ending = Number(s.ending_balance)
    if (fromOf(before) !== s.period_start_month || toOf(before) !== s.period_end_month || Number(before.ending_balance) !== ending) {
      updates.push({
        id: s.id,
        period_start_month: s.period_start_month,
        period_end_month: s.period_end_month,
        ending_balance: ending,
        principal_paid: cents(Number(s.beginning_balance) - ending),
      })
    }
  }

  return {
    from, to, updates,
    endingBalance: self.ending_balance,
    principalPaid: cents(draft.beginningBalance - self.ending_balance),
  }
}

export interface YearFrom1098s {
  escrowInsurance: number
  escrowTaxes: number
  pmi: number
  escrowRefund: number
  /** Extra principal implied by the forms, one per loan. `month` is empty when the loan ran to year end. */
  extras: { amount: number; month: number | null }[]
  extraTotal: number           // principal on the forms − what required payments would pay
  interest: number
  principal: number
  scheduledInterest: number    // what the loan terms give for the same months
  scheduledPrincipal: number
  yearEnd: { scheduled: number; reported: number } | null   // only when a form reaches December
}

/** Totals across every 1098 for one year. */
export function summarizeYear1098s(history: LoanHistory, forms: Form[]): YearFrom1098s {
  const spans = loanSpans(history)
  const payoffs = refinances(history)
  const sum = (pick: (f: Form) => number | null | undefined) => forms.reduce((s, f) => s + Number(pick(f) ?? 0), 0)

  const perLoan = new Map<number, { extra: number; to: number }>()
  let scheduledInterest = 0, scheduledPrincipal = 0
  let yearEnd: YearFrom1098s['yearEnd'] = null

  for (const f of forms) {
    const i = formSpanIndex(spans, f)
    const span = spans[i]
    const from = fromOf(f)
    const to = toOf(f)
    const held = heldMonths(span, f.year)
    const s = scheduledYearFromBalance(span.loan, Number(f.beginning_balance), f.year, from, Math.min(to, held?.to ?? to))
    scheduledInterest += s.interest
    scheduledPrincipal += s.principal

    // The payoff month's extra days of interest are on the old lender's form.
    const payoff = payoffs[i]
    const payoffMonth = payoff ? payoff.month - f.year * 12 + 1 : 0
    if (payoff && payoffMonth >= from && payoffMonth <= to) scheduledInterest += payoff.payoffInterest

    const loan = perLoan.get(i) ?? { extra: 0, to: 0 }
    perLoan.set(i, { extra: loan.extra + Number(f.principal_paid) - s.principal, to: Math.max(loan.to, to) })

    if (to === 12 && span.closeMonth >= f.year * 12 + 11) {
      yearEnd = { scheduled: s.endingBalance, reported: Number(f.ending_balance) }
    }
  }

  const extras = [...perLoan.values()]
    .filter((l) => l.extra > 50)
    .map((l) => ({ amount: cents(l.extra), month: l.to < 12 ? l.to : null }))

  return {
    escrowInsurance: cents(sum((f) => f.escrow_insurance)),
    escrowTaxes: cents(sum((f) => f.escrow_taxes)),
    pmi: cents(sum((f) => f.pmi_paid)),
    escrowRefund: cents(sum((f) => f.escrow_refund)),
    extras,
    extraTotal: cents([...perLoan.values()].reduce((s, l) => s + l.extra, 0)),
    interest: cents(sum((f) => f.interest_paid)),
    principal: cents(sum((f) => f.principal_paid)),
    scheduledInterest,
    scheduledPrincipal,
    yearEnd,
  }
}
