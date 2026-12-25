import type { Property } from './types'
import type { LoanHistory } from './loans'
import { getCurrentBalance, balanceSource, loanCash, type LoanInputs } from './amortization'

export interface EquityBreakdown {
  currentLoanBalance: number
  balanceSource: 'statement' | '1098' | 'schedule'
  balanceSourceYear: number | null
  currentPropertyValue: number
  valueIsEstimate: boolean     // true when no market value has been entered
  downPayment: number
  principalPaid: number
  refinanceAdded: number       // added to the loan by refinancing (negative: paid down at closing)
  total: number
}

/**
 * Equity = market value − loan balance. The balance follows extra principal and
 * any known balance (statement or 1098); the value is the one the owner entered,
 * or the purchase price until they enter one. A property bought with cash has
 * no loan, so its equity is the whole value.
 */
export function computeCurrentEquity(
  property: Property,
  mortgage: LoanHistory | null,
  inputs: LoanInputs = {},
): EquityBreakdown {
  const currentLoanBalance = mortgage ? getCurrentBalance(mortgage, inputs) : 0
  const src = balanceSource(inputs)
  const entered = Number(property.current_value)
  const cash = mortgage ? loanCash(mortgage, inputs, currentLoanBalance) : null
  const currentPropertyValue = entered > 0 ? entered : Number(property.purchase_price)

  return {
    currentLoanBalance,
    balanceSource: src.source,
    balanceSourceYear: src.year,
    currentPropertyValue,
    valueIsEstimate: !(entered > 0),
    downPayment: Number(property.down_payment),
    principalPaid: cash?.paydown ?? 0,
    refinanceAdded: cash?.added ?? 0,
    total: currentPropertyValue - currentLoanBalance,
  }
}
