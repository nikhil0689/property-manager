import type { Mortgage, AmortizationEntry, Transaction, YearlyMortgageSummary } from './types'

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

function parseDate(d: string): Date {
  return new Date(d.split('T')[0] + 'T12:00:00')
}

const ym = (year: number, month: number) => year * 12 + (month - 1)

/** Build loan inputs from what the app stores: extra principal entries, 1098 summaries and a statement balance. */
export function buildLoanInputs(
  mortgage: Pick<Mortgage, 'actual_balance' | 'actual_balance_date'> | null,
  transactions: Pick<Transaction, 'category' | 'amount' | 'year' | 'month'>[],
  summaries: Pick<YearlyMortgageSummary, 'year' | 'ending_balance'>[],
): LoanInputs {
  const extraPayments: ExtraPayment[] = transactions
    .filter((t) => t.category === 'extra_principal' && Number(t.amount) > 0)
    .map((t) => ({ year: t.year, month: t.month ?? null, amount: Number(t.amount) }))

  const anchors: BalanceAnchor[] = summaries
    .filter((s) => Number(s.ending_balance) > 0)
    .map((s) => ({ year: s.year, month: 12, balance: Number(s.ending_balance), source: '1098' as const }))

  if (mortgage?.actual_balance != null && mortgage.actual_balance_date) {
    const d = parseDate(mortgage.actual_balance_date)
    if (!isNaN(d.getTime())) {
      anchors.push({
        year: d.getFullYear(),
        month: d.getMonth() + 1,
        balance: Number(mortgage.actual_balance),
        source: 'statement',
      })
    }
  }

  return { extraPayments, anchors }
}

const cache = new Map<string, AmortizationEntry[]>()
const CACHE_LIMIT = 50

function cacheKey(mortgage: Mortgage, inputs: LoanInputs): string {
  return JSON.stringify([
    mortgage.id, mortgage.original_balance, mortgage.interest_rate, mortgage.term_months, mortgage.start_date,
    inputs.extraPayments ?? [], inputs.anchors ?? [],
  ])
}

/**
 * Monthly schedule from the first payment until the loan is paid off.
 * Each entry holds the required payment's split, any extra principal that
 * month, any correction from a known balance, and the balance after all of it.
 */
export function generateAmortizationSchedule(mortgage: Mortgage, inputs: LoanInputs = {}): AmortizationEntry[] {
  const key = cacheKey(mortgage, inputs)
  const hit = cache.get(key)
  if (hit) return hit

  const monthlyPI = computeMonthlyPI(mortgage.original_balance, mortgage.interest_rate, mortgage.term_months)
  const monthlyRate = mortgage.interest_rate / 12
  const start = parseDate(mortgage.start_date)
  const startIdx = ym(start.getFullYear(), start.getMonth() + 1)
  const endIdx = startIdx + mortgage.term_months - 1

  // Extra payments keyed by month index.
  const extras = new Map<number, number>()
  for (const e of inputs.extraPayments ?? []) {
    let idx = e.month ? ym(e.year, e.month) : ym(e.year, 12)
    if (idx > endIdx) idx = endIdx
    if (idx < startIdx) idx = startIdx
    extras.set(idx, (extras.get(idx) ?? 0) + e.amount)
  }

  // Anchors keyed by month index; on the same month a statement wins over a 1098.
  const anchors = new Map<number, BalanceAnchor>()
  for (const a of inputs.anchors ?? []) {
    const idx = ym(a.year, a.month)
    const prev = anchors.get(idx)
    if (!prev || (prev.source === '1098' && a.source === 'statement')) anchors.set(idx, a)
  }

  const entries: AmortizationEntry[] = []
  let balance = mortgage.original_balance

  for (let idx = startIdx; idx <= endIdx && balance > 0.005; idx++) {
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

  if (cache.size >= CACHE_LIMIT) cache.clear()
  cache.set(key, entries)
  return entries
}

/** Balance after the most recent payment due on or before `asOf` (default: today). */
export function getBalanceAsOf(mortgage: Mortgage, inputs: LoanInputs = {}, asOf: Date = new Date()): number {
  const schedule = generateAmortizationSchedule(mortgage, inputs)
  const limit = ym(asOf.getFullYear(), asOf.getMonth() + 1)
  let balance = mortgage.original_balance
  for (const e of schedule) {
    if (ym(e.year, e.month) > limit) break
    balance = e.balance
  }
  return balance
}

export function getCurrentBalance(mortgage: Mortgage, inputs: LoanInputs = {}): number {
  return getBalanceAsOf(mortgage, inputs, new Date())
}

/** Balance after the last payment of `year`. */
export function getYearEndBalance(mortgage: Mortgage, year: number, inputs: LoanInputs = {}): number {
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
  interest: number           // includes prepaid interest in the origination year
  principal: number          // regular principal from the required payments
  extraPrincipal: number     // recorded extra principal
  balanceAdjustment: number  // principal implied by a known balance but not recorded
  totalPrincipal: number     // principal + extra + adjustment = drop in balance
  beginningBalance: number
  endingBalance: number
}

export function getYearScheduleTotals(
  mortgage: Mortgage,
  year: number,
  upToMonth?: number,  // 1–12, inclusive; limits to partial-year totals
  inputs: LoanInputs = {},
): YearTotals {
  const schedule = generateAmortizationSchedule(mortgage, inputs)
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

  if (mortgage.origination_date && parseDate(mortgage.origination_date).getFullYear() === year) {
    interest += computePrepaidInterest(mortgage)
  }

  const beginningBalance = getBalanceAsOf(mortgage, inputs, new Date(year - 1, 11, 15))
  const endingBalance = getBalanceAsOf(mortgage, inputs, new Date(year, (upToMonth ?? 12) - 1, 15))

  return {
    interest, principal, extraPrincipal, balanceAdjustment,
    totalPrincipal: principal + extraPrincipal + balanceAdjustment,
    beginningBalance, endingBalance,
  }
}

/**
 * What the required payments alone would do in `year`, starting from a known
 * beginning balance (box 2 of the 1098). Used to spot extra principal and to
 * check a 1098 against the loan terms.
 */
export function scheduledYearFromBalance(
  mortgage: Mortgage,
  beginningBalance: number,
  year: number,
): { interest: number; principal: number; endingBalance: number } {
  const monthlyPI = computeMonthlyPI(mortgage.original_balance, mortgage.interest_rate, mortgage.term_months)
  const r = mortgage.interest_rate / 12
  const start = parseDate(mortgage.start_date)
  const startIdx = ym(start.getFullYear(), start.getMonth() + 1)
  const endIdx = startIdx + mortgage.term_months - 1
  let balance = beginningBalance
  let interest = 0, principal = 0
  for (let month = 1; month <= 12; month++) {
    const idx = ym(year, month)
    if (idx < startIdx || idx > endIdx || balance <= 0) continue
    const i = balance * r
    const p = Math.min(monthlyPI - i, balance)
    balance -= p
    interest += i
    principal += p
  }
  if (mortgage.origination_date && parseDate(mortgage.origination_date).getFullYear() === year) {
    interest += computePrepaidInterest(mortgage)
  }
  return { interest, principal, endingBalance: balance }
}

export function scheduledPrincipalFromBalance(mortgage: Mortgage, beginningBalance: number, year: number): number {
  return scheduledYearFromBalance(mortgage, beginningBalance, year).principal
}
