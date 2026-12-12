import type { Property, Mortgage, Transaction, YearlyMortgageSummary } from './types'
import { buildLoanInputs, getBalanceAsOf, getYearScheduleTotals, balanceSource } from './amortization'
import { summarizeTransactions } from './cashflow'
import { depreciableAssets, depreciationForYear } from './depreciation'

// A year-by-year record of what the property has done since purchase, built
// only from what the owner entered. Every figure is cash, before income tax.

export interface SaleAssumptions {
  sellingCostPct: number   // agent commissions + transfer tax, % of price
  sellingFixed: number     // title, escrow, cleaning and similar flat costs
}

export const DEFAULT_SALE_ASSUMPTIONS: SaleAssumptions = {
  sellingCostPct: 6.11,
  sellingFixed: 3200,
}

export interface ReportYear {
  year: number
  partial: boolean
  rentalIncome: number
  otherIncome: number
  escrowRefund: number          // shown for information only
  operatingExpenses: number
  noi: number
  interest: number
  interestSource: '1098' | 'schedule'
  principal: number             // drop in loan balance this year (regular + extra)
  capitalImprovements: number
  initialCash: number           // down payment + closing costs, purchase year only
  cashFlow: number              // income − every dollar spent, including principal
  cashFlowAfterInterest: number // income − operating costs − interest (principal treated as savings)
  endingBalance: number
  depreciation: number
  cashOnCash: number | null     // cashFlowAfterInterest ÷ cash invested so far, %
}

export interface PropertyReport {
  asOf: string
  years: ReportYear[]
  totals: {
    income: number
    operatingExpenses: number
    interest: number
    principal: number
    capitalImprovements: number
    initialCash: number
    cashIn: number              // every dollar put in: initial + operating + capex + interest + principal
    netCash: number             // income − cashIn
    depreciation: number
  }
  snapshot: {
    purchasePrice: number
    value: number
    valueIsEstimate: boolean    // true when no current value was entered
    valueSource: string | null
    loanBalance: number
    balanceSource: 'statement' | '1098' | 'schedule'
    equity: number
    principalPaid: number
    appreciation: number
    sellingCosts: number
    netProceedsIfSold: number   // value − selling costs − loan payoff
    netPositionIfSold: number   // netCash + netProceedsIfSold
    annualizedReturn: number | null  // IRR of all cash flows with a sale today, %
    yearsOwned: number
  }
}

function parseDate(d: string): Date {
  return new Date(d.split('T')[0] + 'T12:00:00')
}

/** Internal rate of return for dated cash flows (t in years). Returns % or null. */
export function irr(flows: { t: number; amount: number }[]): number | null {
  const hasNeg = flows.some((f) => f.amount < 0)
  const hasPos = flows.some((f) => f.amount > 0)
  if (!hasNeg || !hasPos) return null
  const npv = (r: number) => flows.reduce((s, f) => s + f.amount / Math.pow(1 + r, f.t), 0)
  let lo = -0.99, hi = 10
  let fLo = npv(lo), fHi = npv(hi)
  if (fLo * fHi > 0) return null
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2
    const fMid = npv(mid)
    if (Math.abs(fMid) < 0.01) return mid * 100
    if (fLo * fMid < 0) { hi = mid; fHi = fMid } else { lo = mid; fLo = fMid }
  }
  return ((lo + hi) / 2) * 100
}

export function buildPropertyReport(
  property: Property,
  mortgage: Mortgage | null,
  transactions: Transaction[],
  summaries: YearlyMortgageSummary[],
  asOf: Date = new Date(),
  sale: SaleAssumptions = DEFAULT_SALE_ASSUMPTIONS,
): PropertyReport {
  const purchase = parseDate(property.purchase_date)
  const purchaseYear = purchase.getFullYear()
  const currentYear = asOf.getFullYear()
  const currentMonth = asOf.getMonth() + 1

  const inputs = buildLoanInputs(mortgage, transactions, summaries)
  const summaryByYear = new Map(summaries.map((s) => [s.year, s]))
  const assets = depreciableAssets(property, transactions.filter((t) => t.category === 'capital_improvement'))

  const initialCash = Number(property.down_payment) + Number(property.closing_costs ?? 0)

  const years: ReportYear[] = []
  let investedSoFar = 0

  for (let y = purchaseYear; y <= currentYear; y++) {
    const partial = y === currentYear
    const cf = summarizeTransactions(transactions.filter((t) => t.year === y))

    let interest = 0, principal = 0, endingBalance = 0
    let interestSource: ReportYear['interestSource'] = 'schedule'
    if (mortgage) {
      const totals = getYearScheduleTotals(mortgage, y, partial ? currentMonth : undefined, inputs)
      principal = totals.beginningBalance - totals.endingBalance
      endingBalance = totals.endingBalance
      const s = summaryByYear.get(y)
      if (s?.interest_paid) {
        interest = Number(s.interest_paid)
        interestSource = '1098'
      } else {
        interest = totals.interest
      }
    }

    const yearInitial = y === purchaseYear ? initialCash : 0
    investedSoFar += yearInitial + cf.capitalImprovements
    const cashFlowAfterInterest = cf.income - cf.operatingExpenses - interest
    const cashFlow = cashFlowAfterInterest - principal - cf.capitalImprovements - yearInitial

    years.push({
      year: y,
      partial,
      rentalIncome: cf.rentalIncome,
      otherIncome: cf.otherIncome,
      escrowRefund: cf.escrowRefund,
      operatingExpenses: cf.operatingExpenses,
      noi: cf.noi,
      interest,
      interestSource,
      principal,
      capitalImprovements: cf.capitalImprovements,
      initialCash: yearInitial,
      cashFlow,
      cashFlowAfterInterest,
      endingBalance,
      depreciation: depreciationForYear(assets, y, partial ? currentMonth : 12),
      cashOnCash: !partial && investedSoFar > 0 ? (cashFlowAfterInterest / investedSoFar) * 100 : null,
    })
  }

  const sum = (k: keyof ReportYear) => years.reduce((s, r) => s + (Number(r[k]) || 0), 0)
  const income = sum('rentalIncome') + sum('otherIncome')
  const cashIn = initialCash + sum('operatingExpenses') + sum('capitalImprovements') + sum('interest') + sum('principal')

  const loanBalance = mortgage ? getBalanceAsOf(mortgage, inputs, asOf) : 0
  const purchasePrice = Number(property.purchase_price)
  const value = Number(property.current_value) > 0 ? Number(property.current_value) : purchasePrice
  const sellingCosts = value * (sale.sellingCostPct / 100) + sale.sellingFixed
  const netProceedsIfSold = value - sellingCosts - loanBalance
  const netCash = income - cashIn

  // IRR: purchase cash at t=0, each year's cash flow at the middle of the time owned that year, sale today.
  const yearsBetween = (a: Date, b: Date) => (b.getTime() - a.getTime()) / (365.25 * 24 * 3600 * 1000)
  const yearsOwned = Math.max(0, yearsBetween(purchase, asOf))
  const flows: { t: number; amount: number }[] = [{ t: 0, amount: -initialCash }]
  for (const r of years) {
    const from = r.year === purchaseYear ? purchase : new Date(r.year, 0, 1)
    const to = r.partial ? asOf : new Date(r.year, 11, 31)
    const mid = new Date((from.getTime() + to.getTime()) / 2)
    flows.push({ t: yearsBetween(purchase, mid), amount: r.cashFlow + r.initialCash })
  }
  flows.push({ t: yearsOwned, amount: netProceedsIfSold })

  return {
    asOf: asOf.toISOString().slice(0, 10),
    years,
    totals: {
      income,
      operatingExpenses: sum('operatingExpenses'),
      interest: sum('interest'),
      principal: sum('principal'),
      capitalImprovements: sum('capitalImprovements'),
      initialCash,
      cashIn,
      netCash,
      depreciation: sum('depreciation'),
    },
    snapshot: {
      purchasePrice,
      value,
      valueIsEstimate: !(Number(property.current_value) > 0),
      valueSource: property.current_value_source ?? null,
      loanBalance,
      balanceSource: balanceSource(inputs, asOf).source,
      equity: value - loanBalance,
      principalPaid: mortgage ? Number(mortgage.original_balance) - loanBalance : 0,
      appreciation: value - purchasePrice,
      sellingCosts,
      netProceedsIfSold,
      netPositionIfSold: netCash + netProceedsIfSold,
      annualizedReturn: yearsOwned >= 1 ? irr(flows) : null,
      yearsOwned,
    },
  }
}

/** CSV of the yearly rows, for spreadsheets. */
export function reportToCsv(report: PropertyReport): string {
  const head = [
    'Year', 'Rent', 'Other income', 'Operating expenses', 'NOI', 'Interest', 'Interest source',
    'Principal paid', 'Capital improvements', 'Down payment + closing', 'Cash flow after interest',
    'Net cash flow', 'Loan balance (end)', 'Depreciation', 'Cash-on-cash %', 'Escrow refund (info)',
  ]
  const n = (v: number | null) => (v === null ? '' : v.toFixed(2))
  const rows = report.years.map((r) => [
    r.partial ? `${r.year} (to date)` : String(r.year),
    n(r.rentalIncome), n(r.otherIncome), n(r.operatingExpenses), n(r.noi), n(r.interest), r.interestSource,
    n(r.principal), n(r.capitalImprovements), n(r.initialCash), n(r.cashFlowAfterInterest),
    n(r.cashFlow), n(r.endingBalance), n(r.depreciation), n(r.cashOnCash), n(r.escrowRefund),
  ])
  const t = report.totals
  rows.push([
    'Total', n(t.income), '', n(t.operatingExpenses), '', n(t.interest), '', n(t.principal),
    n(t.capitalImprovements), n(t.initialCash), '', n(t.netCash), '', n(t.depreciation), '', '',
  ])
  return [head, ...rows].map((r) => r.map((c) => (/[",\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(',')).join('\n')
}
