import type { Mortgage, AmortizationEntry } from './types'

const cache = new Map<string, AmortizationEntry[]>()

function computeMonthlyPI(balance: number, annualRate: number, termMonths: number): number {
  const r = annualRate / 12
  if (r === 0) return balance / termMonths
  return (balance * r) / (1 - Math.pow(1 + r, -termMonths))
}

export function generateAmortizationSchedule(mortgage: Mortgage): AmortizationEntry[] {
  const key = mortgage.id
  if (cache.has(key)) return cache.get(key)!

  const entries: AmortizationEntry[] = []
  const monthlyPI = computeMonthlyPI(mortgage.original_balance, mortgage.interest_rate, mortgage.term_months)
  const monthlyRate = mortgage.interest_rate / 12
  let balance = mortgage.original_balance
  const startDate = new Date(mortgage.start_date + 'T12:00:00')
  let month = startDate.getMonth() + 1
  let year = startDate.getFullYear()

  for (let i = 0; i < mortgage.term_months; i++) {
    const interest = balance * monthlyRate
    const principal = monthlyPI - interest
    balance = Math.max(0, balance - principal)
    entries.push({ month, year, principal, interest, balance })
    month++
    if (month > 12) { month = 1; year++ }
  }

  cache.set(key, entries)
  return entries
}

export function getCurrentBalance(mortgage: Mortgage): number {
  const schedule = generateAmortizationSchedule(mortgage)
  const now = new Date()
  const currentYear = now.getFullYear()
  const currentMonth = now.getMonth() + 1
  const entry = [...schedule].reverse().find(
    (e) => e.year < currentYear || (e.year === currentYear && e.month <= currentMonth)
  )
  return entry?.balance ?? mortgage.original_balance
}

export function computePrepaidInterest(mortgage: Mortgage): number {
  if (!mortgage.origination_date) return 0
  const orig = new Date(mortgage.origination_date + 'T12:00:00')
  const day = orig.getDate()
  const monthIndex = orig.getMonth()
  const fullYear = orig.getFullYear()
  const daysInMonth = new Date(fullYear, monthIndex + 1, 0).getDate()
  // Include the closing day itself
  const days = daysInMonth - day + 1
  if (days <= 0) return 0
  return mortgage.original_balance * (mortgage.interest_rate / 12) * (days / daysInMonth)
}

export function getYearScheduleTotals(
  mortgage: Mortgage,
  year: number,
  upToMonth?: number  // 1–12, inclusive; limits to partial-year totals
): { interest: number; principal: number; endingBalance: number } {
  const schedule = generateAmortizationSchedule(mortgage)
  const yearEntries = schedule.filter(
    (e) => e.year === year && (upToMonth === undefined || e.month <= upToMonth)
  )

  let interest = yearEntries.reduce((s, e) => s + e.interest, 0)
  const principal = yearEntries.reduce((s, e) => s + e.principal, 0)

  if (mortgage.origination_date) {
    const origYear = new Date(mortgage.origination_date + 'T12:00:00').getFullYear()
    if (year === origYear) {
      interest += computePrepaidInterest(mortgage)
    }
  }

  const lastEntry = yearEntries[yearEntries.length - 1]
  const endingBalance = lastEntry?.balance ?? mortgage.original_balance

  return { interest, principal, endingBalance }
}
