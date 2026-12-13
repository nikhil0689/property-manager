import { summarizeTransactions } from './cashflow'
import type { AmortizationEntry, Transaction } from './types'

// Keep renting the home and sell later, or sell now and invest the cash?
//
// Both paths share everything that already happened, so only the future counts:
//   Keep:     cash from a sale at the end of a later year
//             + rent − operating costs − mortgage interest − principal paid until then
//   Sell now: cash from selling today, growing at an assumed investment return
//
// Principal is cash out of pocket while you keep the home; the lower loan payoff
// at the later sale gives it back, so it appears on both sides of the keep path.

export interface KeepAssumptions {
  monthlyRent: number
  monthlyCosts: number      // property tax, insurance, HOA, repairs, management — not the mortgage
  rentGrowthPct: number     // per year
  costGrowthPct: number     // per year
  investReturnPct: number   // what the cash from selling now could earn per year
}

export interface KeepPeriod {
  months: number
  rent: number
  costs: number
  interest: number
  principal: number
  operatingCF: number       // rent − costs − interest
  netCashFlow: number       // operatingCF − principal: cash in (or out of) your pocket
}

// Months after (fromYear, fromMonth) through December of toYear. Rent and costs
// grow once a year; the first (partial) year uses today's amounts.
export function keepPeriod(
  schedule: AmortizationEntry[],
  fromYear: number,
  fromMonth: number,
  toYear: number,
  a: KeepAssumptions,
): KeepPeriod {
  let months = 0, rent = 0, costs = 0
  for (let y = fromYear; y <= toYear; y++) {
    const first = y === fromYear ? fromMonth + 1 : 1
    const n = Math.max(0, 12 - first + 1)
    const k = y - fromYear
    months += n
    rent += n * a.monthlyRent * Math.pow(1 + a.rentGrowthPct / 100, k)
    costs += n * a.monthlyCosts * Math.pow(1 + a.costGrowthPct / 100, k)
  }

  let interest = 0, principal = 0
  for (const e of schedule) {
    const after = e.year > fromYear || (e.year === fromYear && e.month > fromMonth)
    if (after && e.year <= toYear) {
      interest += e.interest
      principal += e.principal + e.extra + e.adjustment
    }
  }

  const operatingCF = rent - costs - interest
  return { months, rent, costs, interest, principal, operatingCF, netCashFlow: operatingCF - principal }
}

export interface KeepVsSell {
  keepValue: number         // sale cash then + cash flow while you keep it
  sellNowValue: number      // sale cash now, grown at the investment return
  advantage: number         // keepValue − sellNowValue; positive means keeping wins
}

export function compareKeepVsSell(
  sellNowCash: number,
  laterSaleCash: number,
  period: KeepPeriod,
  investReturnPct: number,
): KeepVsSell {
  const sellNowValue = sellNowCash * Math.pow(1 + investReturnPct / 100, period.months / 12)
  const keepValue = laterSaleCash + period.netCashFlow
  return { keepValue, sellNowValue, advantage: keepValue - sellNowValue }
}

// Starting rent and costs from the last full year with rent on record
// (or the current year so far when it is the only one).
export function keepDefaults(
  transactions: Transaction[],
  currentYear: number,
  currentMonth: number,
): { monthlyRent: number; monthlyCosts: number; basisYear: number | null } {
  const years = [...new Set(
    transactions.filter((t) => t.type === 'income' && t.category === 'rental_income').map((t) => t.year),
  )].sort((x, y) => y - x)
  const full = years.find((y) => y < currentYear)
  const basisYear = full ?? (years.includes(currentYear) ? currentYear : null)
  if (basisYear === null) return { monthlyRent: 0, monthlyCosts: 0, basisYear: null }
  const months = basisYear === currentYear ? Math.max(1, currentMonth) : 12
  const cf = summarizeTransactions(transactions.filter((t) => t.year === basisYear))
  return {
    monthlyRent: Math.round(cf.income / months),
    monthlyCosts: Math.round(cf.operatingExpenses / months),
    basisYear,
  }
}
