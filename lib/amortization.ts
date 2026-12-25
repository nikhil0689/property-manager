import type { Mortgage, AmortizationEntry, Transaction, YearlyMortgageSummary } from './types'
import { loansOf, loanSpans, spanIndexForMonth, heldMonths, parseDate, ym, type LoanHistory, type LoanSpan } from './loans'

// ── Inputs that make the schedule follow what the owner actually paid ────────
//
// The standard schedule assumes only the required payment is ever made. Real
// loans drift from it: owners pay extra principal, and lenders round. Two kinds
// of input pull the schedule back to reality:
//
//   extraPayments — extra principal the owner recorded. A dated entry is
//                   applied in its month; an annual lump in December (or the
//                   last scheduled month, if the loan ends earlier).
//   anchors       — balances the owner knows for sure (a 1098's year-end
//                   balance, or the balance on a recent statement). After the
//                   payment for that month, the balance is reset to the anchor,
//                   and every later month is computed from it.
//
// Everything is a pure function of the mortgage and these inputs.

export interface ExtraPayment {
  year: number
  month: number | null   // null = annual lump, month unknown
  amount: number
}

export interface BalanceAnchor {
  year: number
  month: number          // balance after this month's payment
  balance: number
  source: 'statement' | '1098'
  loanId?: string        // which loan it belongs to; otherwise the one held that month
}

export interface LoanInputs {
  extraPayments?: ExtraPayment[]
  anchors?: BalanceAnchor[]
}

export function computeMonthlyPI(balance: number, annualRate: number, termMonths: number): number {
  const r = annualRate / 12
  if (termMonths <= 0) return 0
  if (r === 0) return balance / termMonths
  return (balance * r) / (1 - Math.pow(1 + r, -termMonths))
}

type Form = Pick<YearlyMortgageSummary, 'year' | 'ending_balance'> &
  Partial<Pick<YearlyMortgageSummary, 'beginning_balance' | 'mortgage_id' | 'period_start_month' | 'period_end_month'>>

/**
 * Which loan a 1098 belongs to. Forms saved before refinances were tracked have
 * no loan on them: the months decide, and in the refinance year itself the
 * starting balance does (each lender's form starts from its own loan).
 */
export function formSpanIndex(spans: LoanSpan[], form: Form): number {
  // A link counts only while it makes sense: a refinance entered later, with an
  // earlier closing date, takes over the years after it.
  const linked = spans.findIndex((s) => s.loan.id === form.mortgage_id)
  if (linked !== -1 && heldMonths(spans[linked], form.year)) return linked

  const from = form.period_start_month ?? 1
  const to = form.period_end_month ?? 12
  const candidates = spans
    .map((span, i) => ({ span, i, held: heldMonths(span, form.year) }))
    .filter((c) => c.held && c.held.from <= to && c.held.to >= from)
  if (candidates.length <= 1) return candidates[0]?.i ?? spanIndexForMonth(spans, ym(form.year, to))

  const expected = (span: LoanSpan) => {
    const loan = span.loan
    if (span.openMonth >= ym(form.year, 1)) return loan.original_balance
    return getBalanceAsOf(loan, {}, new Date(form.year - 1, 11, 15))
  }
  const begin = Number(form.beginning_balance)
  if (!(begin > 0)) return candidates[candidates.length - 1].i
  return candidates.reduce((best, c) =>
    Math.abs(expected(c.span) - begin) < Math.abs(expected(best.span) - begin) ? c : best).i
}

/** Build loan inputs from what the app stores: extra principal entries, 1098 forms and statement balances. */
export function buildLoanInputs(
  history: (Pick<Mortgage, 'actual_balance' | 'actual_balance_date'> & Partial<LoanHistory>) | null,
  transactions: Pick<Transaction, 'category' | 'amount' | 'year' | 'month'>[],
  summaries: Form[],
): LoanInputs {
  const extraPayments: ExtraPayment[] = transactions
    .filter((t) => t.category === 'extra_principal' && Number(t.amount) > 0)
    .map((t) => ({ year: t.year, month: t.month ?? null, amount: Number(t.amount) }))

  const spans = history?.later?.length ? loanSpans(history as LoanHistory) : null
  const anchors: BalanceAnchor[] = summaries
    .filter((s) => Number(s.ending_balance) > 0)
    .map((s) => ({
      year: s.year,
      month: s.period_end_month ?? 12,
      balance: Number(s.ending_balance),
      source: '1098' as const,
      ...(spans ? { loanId: spans[formSpanIndex(spans, s)].loan.id } : {}),
    }))

  for (const loan of history ? loansOf(history as LoanHistory) : []) {
    if (loan.actual_balance == null || !loan.actual_balance_date) continue
    const d = parseDate(loan.actual_balance_date)
    if (isNaN(d.getTime())) continue
    anchors.push({
      year: d.getFullYear(),
      month: d.getMonth() + 1,
      balance: Number(loan.actual_balance),
      source: 'statement',
      ...(spans ? { loanId: loan.id } : {}),
    })
  }

  return { extraPayments, anchors }
}

interface Segment {
  span: LoanSpan
  entries: AmortizationEntry[]
}

const cache = new Map<string, Segment[]>()
const CACHE_LIMIT = 50

function cacheKey(history: LoanHistory, inputs: LoanInputs): string {
  return JSON.stringify([
    loansOf(history).map((m) => [m.id, m.original_balance, m.interest_rate, m.term_months, m.start_date, m.origination_date]),
    inputs.extraPayments ?? [], inputs.anchors ?? [],
  ])
}

/** Each loan's payments, from its first until it is paid off or refinanced. */
function segments(history: LoanHistory, inputs: LoanInputs): Segment[] {
  const key = cacheKey(history, inputs)
  const hit = cache.get(key)
  if (hit) return hit

  const spans = loanSpans(history)
  const extrasByLoan = spans.map(() => new Map<number, number>())
  for (const e of inputs.extraPayments ?? []) {
    let idx = e.month ? ym(e.year, e.month) : ym(e.year, 12)
    const i = spanIndexForMonth(spans, idx)
    const { startMonth, endMonth, closeMonth } = spans[i]
    idx = Math.max(startMonth, Math.min(idx, endMonth, closeMonth))
    extrasByLoan[i].set(idx, (extrasByLoan[i].get(idx) ?? 0) + e.amount)
  }

  const result = spans.map((span, i): Segment => {
    const { loan, startMonth, endMonth, closeMonth } = span
    const monthlyPI = computeMonthlyPI(loan.original_balance, loan.interest_rate, loan.term_months)
    const monthlyRate = loan.interest_rate / 12
    const extras = extrasByLoan[i]

    // Anchors keyed by month index; on the same month a statement wins over a 1098.
    const anchors = new Map<number, BalanceAnchor>()
    for (const a of inputs.anchors ?? []) {
      const idx = ym(a.year, a.month)
      if (a.loanId ? a.loanId !== loan.id : spanIndexForMonth(spans, idx) !== i) continue
      const prev = anchors.get(idx)
      if (!prev || (prev.source === '1098' && a.source === 'statement')) anchors.set(idx, a)
    }

    const entries: AmortizationEntry[] = []
    let balance = loan.original_balance
    const last = Math.min(endMonth, closeMonth)

    for (let idx = startMonth; idx <= last && balance > 0.005; idx++) {
      const year = Math.floor(idx / 12)
      const month = (idx % 12) + 1
      const interest = balance * monthlyRate
      const principal = Math.min(monthlyPI - interest, balance)
      balance -= principal
      const extra = Math.min(extras.get(idx) ?? 0, balance)
      balance -= extra

      let adjustment = 0
      const anchor = anchors.get(idx)
      if (anchor) {
        adjustment = balance - anchor.balance   // positive = more principal paid than recorded
        balance = anchor.balance
      }

      entries.push({ month, year, principal, interest, extra, adjustment, balance: Math.max(0, balance) })
    }
    return { span, entries }
  })

  if (cache.size >= CACHE_LIMIT) cache.clear()
  cache.set(key, result)
  return result
}

/**
 * Monthly schedule from the first payment until the last loan is paid off.
 * Each entry holds the required payment's split, any extra principal that
 * month, any correction from a known balance, and the balance after all of it.
 * A refinance payoff is not an entry: the new loan pays it, not the owner.
 */
export function generateAmortizationSchedule(history: LoanHistory, inputs: LoanInputs = {}): AmortizationEntry[] {
  return segments(history, inputs).flatMap((s) => s.entries)
}

const balanceOfSegment = (segment: Segment, limit: number) => {
  let balance = segment.span.loan.original_balance
  for (const e of segment.entries) {
    if (ym(e.year, e.month) > limit) break
    balance = e.balance
  }
  return balance
}

/** Balance after the most recent payment due on or before `asOf` (default: today). */
export function getBalanceAsOf(history: LoanHistory, inputs: LoanInputs = {}, asOf: Date = new Date()): number {
  const all = segments(history, inputs)
  const limit = ym(asOf.getFullYear(), asOf.getMonth() + 1)
  // A refinance replaces the balance from its closing month on.
  let held = all[0]
  for (let i = 1; i < all.length; i++) if (all[i].span.openMonth <= limit) held = all[i]
  return balanceOfSegment(held, limit)
}

export interface Refinance {
  loan: Mortgage           // the new loan
  month: number            // month index of the closing
  payoff: number           // principal it paid off on the old loan
  added: number            // new loan − payoff: positive is cash out or costs rolled in
  payoffInterest: number   // old loan's interest from the 1st of the month to closing
  costs: number            // the new loan's closing costs
}

export function refinances(history: LoanHistory, inputs: LoanInputs = {}): Refinance[] {
  const all = segments(history, inputs)
  return all.slice(1).map((next, i) => {
    const old = all[i]
    const month = old.span.closeMonth
    const payoff = balanceOfSegment(old, month)
    const loan = next.span.loan
    const day = loan.origination_date ? parseDate(loan.origination_date).getDate() : 1
    return {
      loan,
      month,
      payoff,
      added: loan.original_balance - payoff,
      payoffInterest: payoff * (old.span.loan.interest_rate / 365) * (day - 1),
      costs: Number(loan.closing_costs ?? 0),
    }
  })
}

export interface LoanCash {
  paydown: number          // principal the owner paid, regular and extra
  added: number            // added to the loan by refinancing (negative: paid down at closing)
  costs: number            // refinance closing costs
  net: number              // paydown − added + costs: the owner's cash in the loan
}

/** What the owner's own money has done in the loan up to `asOf`, given the balance then. */
export function loanCash(
  history: LoanHistory, inputs: LoanInputs, balance: number, asOf: Date = new Date(),
): LoanCash {
  const limit = ym(asOf.getFullYear(), asOf.getMonth() + 1)
  const done = refinances(history, inputs).filter((r) => r.month <= limit)
  const added = done.reduce((s, r) => s + r.added, 0)
  const costs = done.reduce((s, r) => s + r.costs, 0)
  const drop = Number(history.original_balance) - balance
  // Without a refinance, a balance above the original counts as nothing paid yet.
  const paydown = done.length ? drop + added : Math.max(0, drop)
  return { paydown, added, costs, net: paydown - added + costs }
}

export function getCurrentBalance(mortgage: LoanHistory, inputs: LoanInputs = {}): number {
  return getBalanceAsOf(mortgage, inputs, new Date())
}

/** Balance after the last payment of `year`. */
export function getYearEndBalance(mortgage: LoanHistory, year: number, inputs: LoanInputs = {}): number {
  return getBalanceAsOf(mortgage, inputs, new Date(year, 11, 15))
}

/** Where the balance as of `asOf` comes from, for labels. */
export function balanceSource(
  inputs: LoanInputs,
  asOf: Date = new Date(),
): { source: 'statement' | '1098' | 'schedule'; year: number | null; month: number | null } {
  const limit = ym(asOf.getFullYear(), asOf.getMonth() + 1)
  const past = (inputs.anchors ?? []).filter((a) => ym(a.year, a.month) <= limit)
  if (past.length === 0) return { source: 'schedule', year: null, month: null }
  past.sort((a, b) => ym(b.year, b.month) - ym(a.year, a.month) || (a.source === 'statement' ? -1 : 1))
  return { source: past[0].source, year: past[0].year, month: past[0].month }
}

export function computePrepaidInterest(mortgage: Mortgage): number {
  if (!mortgage.origination_date) return 0
  const orig = parseDate(mortgage.origination_date)
  const day = orig.getDate()
  const daysInMonth = new Date(orig.getFullYear(), orig.getMonth() + 1, 0).getDate()
  // Interest from the closing day through the end of that month, at the daily rate (rate / 365).
  const days = daysInMonth - day + 1
  if (days <= 0) return 0
  return mortgage.original_balance * (mortgage.interest_rate / 365) * days
}

export interface YearTotals {
  interest: number           // includes prepaid interest at a closing and payoff interest at a refinance
  principal: number          // regular principal from the required payments
  extraPrincipal: number     // recorded extra principal
  balanceAdjustment: number  // principal implied by a known balance but not recorded
  totalPrincipal: number     // principal + extra + adjustment = what the owner paid down
  refinanceAdded: number     // added to the balance by a refinance this year
  beginningBalance: number
  endingBalance: number      // beginning − totalPrincipal + refinanceAdded
}

export function getYearScheduleTotals(
  history: LoanHistory,
  year: number,
  upToMonth?: number,  // 1–12, inclusive; limits to partial-year totals
  inputs: LoanInputs = {},
): YearTotals {
  const schedule = generateAmortizationSchedule(history, inputs)
  const yearEntries = schedule.filter(
    (e) => e.year === year && (upToMonth === undefined || e.month <= upToMonth)
  )

  let interest = 0, principal = 0, extraPrincipal = 0, balanceAdjustment = 0
  for (const e of yearEntries) {
    interest += e.interest
    principal += e.principal
    extraPrincipal += e.extra
    balanceAdjustment += e.adjustment
  }

  if (history.origination_date && parseDate(history.origination_date).getFullYear() === year) {
    interest += computePrepaidInterest(history)
  }

  let refinanceAdded = 0
  const limit = ym(year, upToMonth ?? 12)
  for (const r of refinances(history, inputs)) {
    if (r.month < ym(year, 1) || r.month > limit) continue
    interest += r.payoffInterest + computePrepaidInterest(r.loan)
    refinanceAdded += r.added
  }

  const beginningBalance = getBalanceAsOf(history, inputs, new Date(year - 1, 11, 15))
  const endingBalance = getBalanceAsOf(history, inputs, new Date(year, (upToMonth ?? 12) - 1, 15))

  return {
    interest, principal, extraPrincipal, balanceAdjustment,
    totalPrincipal: principal + extraPrincipal + balanceAdjustment,
    refinanceAdded, beginningBalance, endingBalance,
  }
}

/**
 * What one loan's required payments alone would do in `year` (or some months of
 * it), starting from a known balance (box 2 of the 1098). Used to spot extra
 * principal and to check a 1098 against the loan terms.
 */
export function scheduledYearFromBalance(
  mortgage: Mortgage,
  beginningBalance: number,
  year: number,
  fromMonth = 1,
  toMonth = 12,
): { interest: number; principal: number; endingBalance: number } {
  const monthlyPI = computeMonthlyPI(mortgage.original_balance, mortgage.interest_rate, mortgage.term_months)
  const r = mortgage.interest_rate / 12
  const start = parseDate(mortgage.start_date)
  const startIdx = ym(start.getFullYear(), start.getMonth() + 1)
  const endIdx = startIdx + mortgage.term_months - 1
  let balance = beginningBalance
  let interest = 0, principal = 0
  for (let month = fromMonth; month <= toMonth; month++) {
    const idx = ym(year, month)
    if (idx < startIdx || idx > endIdx || balance <= 0) continue
    const i = balance * r
    const p = Math.min(monthlyPI - i, balance)
    balance -= p
    interest += i
    principal += p
  }
  if (mortgage.origination_date) {
    const orig = parseDate(mortgage.origination_date)
    const month = orig.getMonth() + 1
    if (orig.getFullYear() === year && month >= fromMonth && month <= toMonth) {
      interest += computePrepaidInterest(mortgage)
    }
  }
  return { interest, principal, endingBalance: balance }
}

export function scheduledPrincipalFromBalance(mortgage: Mortgage, beginningBalance: number, year: number): number {
  return scheduledYearFromBalance(mortgage, beginningBalance, year).principal
}

export interface YearInterest {
  interest: number
  source: '1098' | 'mixed' | 'schedule'   // mixed: some months or loans have no 1098 yet
}

/**
 * Interest for a year: every 1098 entered for it, plus the schedule for any
 * loan or months no form covers, so a missing second form doesn't drop interest.
 */
export function yearInterest(
  history: LoanHistory,
  summaries: YearlyMortgageSummary[],
  year: number,
  upToMonth: number | undefined,
  inputs: LoanInputs = {},
): YearInterest {
  const all = segments(history, inputs)
  const spans = all.map((s) => s.span)
  const forms = summaries.filter((s) => s.year === year && Number(s.interest_paid) > 0)
  const byLoan = spans.map(() => [] as YearlyMortgageSummary[])
  for (const f of forms) byLoan[formSpanIndex(spans, f)].push(f)

  const payoffs = refinances(history, inputs)
  const limit = upToMonth ?? 12
  let interest = 0, fromForms = 0, estimated = 0

  all.forEach(({ span, entries }, i) => {
    const mine = byLoan[i]
    for (const f of mine) interest += Number(f.interest_paid)
    fromForms += mine.length

    const covered = (month: number) =>
      mine.some((f) => month >= (f.period_start_month ?? 1) && month <= (f.period_end_month ?? 12))
    for (const e of entries) {
      if (e.year !== year || e.month > limit || covered(e.month)) continue
      interest += e.interest
      estimated++
    }

    // One-off interest at a closing (prepaid) or payoff, when no form covers that month.
    // A lender's first form includes the prepaid interest, even if its months start at the first payment.
    const orig = span.loan.origination_date ? parseDate(span.loan.origination_date) : null
    const firstPayment = span.startMonth - ym(year, 1) + 1
    const onAForm = mine.some((f) => (f.period_start_month ?? 1) <= firstPayment)
    if (orig && orig.getFullYear() === year && !onAForm && !covered(orig.getMonth() + 1) && (i === 0 || orig.getMonth() + 1 <= limit)) {
      interest += computePrepaidInterest(span.loan)
    }
    const payoff = payoffs[i]   // the refinance that closed this loan
    if (payoff && payoff.month >= ym(year, 1) && payoff.month <= ym(year, limit) && !covered(payoff.month - ym(year, 1) + 1)) {
      interest += payoff.payoffInterest
    }
  })

  const source = fromForms === 0 ? 'schedule' : estimated === 0 ? '1098' : 'mixed'
  return { interest, source }
}
