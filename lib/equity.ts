import type {
  Property,
  Mortgage,
  LoanBalanceSnapshot,
  PropertyValuation,
  ExpenseEntry,
} from './types'
import {
  generateAmortizationSchedule,
  getComputedBalanceAtYearEnd,
} from './amortization'

export interface EquityBreakdown {
  total: number
  downPayment: number
  principalPaydown: number
  appreciation: number
  currentLoanBalance: number
  currentPropertyValue: number
  balanceSource: 'snapshot' | 'computed' | 'none'
}

export function computeEquity(
  property: Property,
  mortgage: Mortgage,
  snapshots: LoanBalanceSnapshot[],
  valuations: PropertyValuation[],
  extraPrincipalPayments: ExpenseEntry[],
  year: number
): EquityBreakdown {
  const valuation = valuations.find((v) => v.year === year)
  const currentPropertyValue = valuation?.estimated_value ?? property.purchase_price

  const snapshot = snapshots.find((s) => s.year === year)
  let currentLoanBalance: number
  let balanceSource: 'snapshot' | 'computed' | 'none'

  if (snapshot) {
    currentLoanBalance = snapshot.end_balance
    balanceSource = 'snapshot'
  } else {
    const schedule = generateAmortizationSchedule(mortgage)
    const computed = getComputedBalanceAtYearEnd(schedule, year)
    if (computed !== null) {
      currentLoanBalance = computed
      balanceSource = 'computed'
    } else {
      currentLoanBalance = mortgage.original_balance
      balanceSource = 'none'
    }
  }

  const extraPrincipal = extraPrincipalPayments
    .filter((e) => e.year <= year)
    .reduce((sum, e) => sum + e.amount, 0)

  const principalPaydown =
    mortgage.original_balance - currentLoanBalance + extraPrincipal
  const appreciation = currentPropertyValue - property.purchase_price

  return {
    total: currentPropertyValue - currentLoanBalance,
    downPayment: property.down_payment,
    principalPaydown,
    appreciation,
    currentLoanBalance,
    currentPropertyValue,
    balanceSource,
  }
}

export function computeCashFlow(
  incomeTotal: number,
  expenseEntries: ExpenseEntry[]
) {
  const totalExpenses = expenseEntries
    .filter((e) => e.category !== 'extra_principal')
    .reduce((sum, e) => sum + e.amount, 0)
  const netCashFlow = incomeTotal - totalExpenses
  return { totalExpenses, netCashFlow }
}
