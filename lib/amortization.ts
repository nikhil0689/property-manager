import type { Mortgage, AmortizationEntry } from './types'

const cache = new Map<string, AmortizationEntry[]>()

export function generateAmortizationSchedule(mortgage: Mortgage): AmortizationEntry[] {
  const key = mortgage.id
  if (cache.has(key)) return cache.get(key)!

  const entries: AmortizationEntry[] = []
  const monthlyRate = mortgage.interest_rate / 12
  let balance = mortgage.original_balance
  const startDate = new Date(mortgage.start_date)
  let month = startDate.getMonth() + 1 // 1-indexed
  let year = startDate.getFullYear()

  for (let i = 0; i < mortgage.term_months; i++) {
    const interest = balance * monthlyRate
    const principal = mortgage.monthly_pi_payment - interest
    balance = Math.max(0, balance - principal)

    entries.push({
      month,
      year,
      payment: mortgage.monthly_pi_payment,
      principal,
      interest,
      balance,
    })

    month++
    if (month > 12) {
      month = 1
      year++
    }
  }

  cache.set(key, entries)
  return entries
}

export function getComputedBalanceAtYearEnd(
  schedule: AmortizationEntry[],
  year: number
): number | null {
  const entry = [...schedule].reverse().find((e) => e.year === year)
  return entry ? entry.balance : null
}

export function getComputedBalanceAtYearStart(
  schedule: AmortizationEntry[],
  year: number
): number | null {
  const entry = schedule.find((e) => e.year === year)
  if (!entry) return null
  // Balance at start of year = balance at end of prev month = prev entry balance
  const idx = schedule.indexOf(entry)
  return idx > 0 ? schedule[idx - 1].balance : null
}

export function getInterestPaidInYear(
  schedule: AmortizationEntry[],
  year: number
): number {
  return schedule
    .filter((e) => e.year === year)
    .reduce((sum, e) => sum + e.interest, 0)
}
