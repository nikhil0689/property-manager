import type { Transaction } from './types'

// One place that decides what each transaction category means for cash flow.
//
//   rental income            → income
//   escrow refund            → NOT income. The app records what the escrow
//                              account paid out (taxes, insurance), not what the
//                              owner paid into it, so a refund of the excess is
//                              money the app never counted as spent. Counting it
//                              as income would count it twice. Shown for info.
//   mortgage P&I             → debt service (interest is a cost, principal is equity)
//   extra principal          → equity, not an operating cost
//   capital improvement      → added to cost basis, not an operating cost
//   everything else          → operating expense

export interface CashFlowSummary {
  rentalIncome: number
  otherIncome: number
  escrowRefund: number
  income: number               // rentalIncome + otherIncome (excludes escrow refund)
  operatingExpenses: number
  mortgagePI: number
  extraPrincipal: number
  capitalImprovements: number
  noi: number                  // income − operating expenses (before any loan payments)
}

type Txn = Pick<Transaction, 'type' | 'category' | 'amount'>

export function summarizeTransactions(transactions: Txn[]): CashFlowSummary {
  let rentalIncome = 0, otherIncome = 0, escrowRefund = 0
  let operatingExpenses = 0, mortgagePI = 0, extraPrincipal = 0, capitalImprovements = 0

  for (const t of transactions) {
    const amt = Number(t.amount) || 0
    if (t.type === 'income') {
      if (t.category === 'rental_income') rentalIncome += amt
      else if (t.category === 'escrow_refund') escrowRefund += amt
      else otherIncome += amt
    } else if (t.category === 'mortgage_pi') mortgagePI += amt
    else if (t.category === 'extra_principal') extraPrincipal += amt
    else if (t.category === 'capital_improvement') capitalImprovements += amt
    else operatingExpenses += amt
  }

  const income = rentalIncome + otherIncome
  return {
    rentalIncome, otherIncome, escrowRefund, income,
    operatingExpenses, mortgagePI, extraPrincipal, capitalImprovements,
    noi: income - operatingExpenses,
  }
}
