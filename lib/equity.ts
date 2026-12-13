import type { Property, Mortgage } from './types'
import { getCurrentBalance, balanceSource, type LoanInputs } from './amortization'

export interface EquityBreakdown {
  currentLoanBalance: number
  balanceSource: 'statement' | '1098' | 'schedule'
  balanceSourceYear: number | null
  currentPropertyValue: number
  valueIsEstimate: boolean     // true when no market value has been entered
  downPayment: number
  principalPaid: number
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
  mortgage: Mortgage | null,
  inputs: LoanInputs = {},
): EquityBreakdown {
  const currentLoanBalance = mortgage ? getCurrentBalance(mortgage, inputs) : 0
  const src = balanceSource(inputs)
  const entered = Number(property.current_value)
  const currentPropertyValue = entered > 0 ? entered : Number(property.purchase_price)

  return {
    currentLoanBalance,
    balanceSource: src.source,
    balanceSourceYear: src.year,
    currentPropertyValue,
    valueIsEstimate: !(entered > 0),
    downPayment: Number(property.down_payment),
    principalPaid: mortgage ? Number(mortgage.original_balance) - currentLoanBalance : 0,
    total: currentPropertyValue - currentLoanBalance,
  }
}
