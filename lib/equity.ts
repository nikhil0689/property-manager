import type { Property, Mortgage, YearlyMortgageSummary } from './types'
import { getCurrentBalance, generateAmortizationSchedule } from './amortization'

export interface EquityBreakdown {
  currentLoanBalance: number
  currentPropertyValue: number
  downPayment: number
  principalPaid: number
  total: number
  verifiedYear: number | null
}

function getCurrentBalanceFromSummary(
  mortgage: Mortgage,
  summary: YearlyMortgageSummary
): number {
  const schedule = generateAmortizationSchedule(mortgage)
  const now = new Date()
  const currentYear = now.getFullYear()
  const currentMonth = now.getMonth() + 1

  const monthsAfter = schedule.filter(
    (e) =>
      e.year > summary.year &&
      (e.year < currentYear || (e.year === currentYear && e.month <= currentMonth))
  )

  const principalSinceSnapshot = monthsAfter.reduce((s, e) => s + e.principal, 0)
  return Math.max(0, summary.ending_balance - principalSinceSnapshot)
}

export function computeCurrentEquity(
  property: Property,
  mortgage: Mortgage,
  latestSummary: YearlyMortgageSummary | null = null
): EquityBreakdown {
  let currentLoanBalance: number
  let verifiedYear: number | null = null

  if (latestSummary) {
    currentLoanBalance = getCurrentBalanceFromSummary(mortgage, latestSummary)
    verifiedYear = latestSummary.year
  } else {
    currentLoanBalance = getCurrentBalance(mortgage)
  }

  const currentPropertyValue = property.purchase_price
  const principalPaid = mortgage.original_balance - currentLoanBalance

  return {
    currentLoanBalance,
    currentPropertyValue,
    downPayment: property.down_payment,
    principalPaid,
    total: currentPropertyValue - currentLoanBalance,
    verifiedYear,
  }
}
