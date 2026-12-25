import type { Property, Transaction, YearlyMortgageSummary } from './types'
import type { LoanHistory } from './loans'
import {
  buildLoanInputs, getBalanceAsOf, getYearScheduleTotals, balanceSource, yearInterest, refinances, loanCash,
} from './amortization'
import { summarizeTransactions } from './cashflow'
import { depreciableAssets, depreciationForYear } from './depreciation'
import { isFormerHome, rentalStartDate } from './former-home'

// A year-by-year record of what the property has done since purchase, built
// only from what the owner entered. Every figure is cash, before income tax.
// For a former home the record starts on the rental date: the cash put in before
// then (down payment, closing costs, principal and improvements while they lived
// there) is counted once, as the starting investment.

export interface ReportYear {
  year: number
  partial: boolean
  rentalIncome: number
  otherIncome: number
  escrowRefund: number          // shown for information only
  operatingExpenses: number
  noi: number
  interest: number
  interestSource: '1098' | 'mixed' | 'schedule'
  principal: number             // drop in loan balance this year (regular + extra)
  capitalImprovements: number
  refinanceCash: number         // cash out of a refinance, less its closing costs (negative: paid at closing)
  initialCash: number           // down payment + closing costs (former home: + principal and improvements before renting), first year only
  cashFlow: number              // income − every dollar spent, including principal
  cashFlowAfterInterest: number // income − operating costs − interest (principal treated as savings)
  endingBalance: number
  depreciation: number
  cashOnCash: number | null     // cashFlowAfterInterest ÷ cash invested so far, %
}

export interface ReportEquity {
  loanBalance: number
  purchasePrice: number
  atPurchasePrice: number       // purchase price − loan balance: down payment + principal paid
  estimate: {                   // the owner's own estimate of today's value, if entered
    value: number
    source: string | null
    date: string | null         // YYYY-MM-DD the estimate was entered or dated
  } | null
  atEstimate: number | null     // estimate − loan balance
  appreciation: number | null   // estimate − purchase price
  appreciationPct: number | null
}

export interface PropertyReport {
  asOf: string
  rentalStart: string | null    // the day a former home became a rental; null if bought as a rental
  years: ReportYear[]
  totals: {
    income: number
    operatingExpenses: number
    interest: number
    principal: number
    capitalImprovements: number
    initialCash: number
    refinanceCash: number
    cashIn: number              // every dollar put in: initial + operating + capex + interest + principal
    netCash: number             // income − cashIn, plus refinance cash
    depreciation: number
  }
  snapshot: {
    loanBalance: number
    balanceSource: 'statement' | '1098' | 'schedule'
    principalPaid: number
    yearsOwned: number
  }
  equity: ReportEquity
}

/**
 * Equity today, with no selling costs or tax (those live on Sell Now).
 * At purchase price it is the down payment plus principal paid; at the
 * owner's estimate it adds the change in value.
 */
export function reportEquity(property: Property, loanBalance: number): ReportEquity {
  const purchasePrice = Number(property.purchase_price)
  const value = Number(property.current_value)
  const estimate = value > 0
    ? { value, source: property.current_value_source ?? null, date: property.current_value_date?.slice(0, 10) ?? null }
    : null
  const appreciation = estimate ? estimate.value - purchasePrice : null
  return {
    loanBalance,
    purchasePrice,
    atPurchasePrice: purchasePrice - loanBalance,
    estimate,
    atEstimate: estimate ? estimate.value - loanBalance : null,
    appreciation,
    appreciationPct: appreciation !== null && purchasePrice > 0 ? (appreciation / purchasePrice) * 100 : null,
  }
}

function parseDate(d: string): Date {
  return new Date(d.split('T')[0] + 'T12:00:00')
}

export function buildPropertyReport(
  property: Property,
  mortgage: LoanHistory | null,
  transactions: Transaction[],
  summaries: YearlyMortgageSummary[],
  asOf: Date = new Date(),
): PropertyReport {
  const purchase = parseDate(property.purchase_date)
  const former = isFormerHome(property)
  const start = parseDate(rentalStartDate(property))
  const startYear = start.getFullYear()
  const startMonth = start.getMonth() + 1
  const currentYear = asOf.getFullYear()
  const currentMonth = asOf.getMonth() + 1

  const inputs = buildLoanInputs(mortgage, transactions, summaries)
  const assets = depreciableAssets(property, transactions.filter((t) => t.category === 'capital_improvement'))

  // A former home: only what happened from the rental date counts as the rental.
  const beforeRental = (t: Pick<Transaction, 'year' | 'month'>) =>
    former && (t.year < startYear || (t.year === startYear && t.month != null && t.month < startMonth))
  const rentalTxns = transactions.filter((t) => !beforeRental(t))

  // Refinances up to today, and the cash each one moved.
  const asOfMonth = currentYear * 12 + currentMonth - 1
  const refis = mortgage ? refinances(mortgage, inputs).filter((r) => r.month <= asOfMonth) : []
  const startIdx = startYear * 12 + startMonth - 1
  const refiCash = (r: (typeof refis)[number]) => r.added - r.costs

  let initialCash = Number(property.down_payment) + Number(property.closing_costs ?? 0)
  if (former) {
    // What they put in while living there: principal paid down and improvements.
    if (mortgage) {
      const beforeStart = new Date(startYear, startMonth - 2, 15)
      const balanceAtStart = getBalanceAsOf(mortgage, inputs, beforeStart)
      initialCash += loanCash(mortgage, inputs, balanceAtStart, beforeStart).net
    }
    initialCash += transactions
      .filter((t) => beforeRental(t) && t.category === 'capital_improvement')
      .reduce((s, t) => s + Number(t.amount), 0)
  }

  const years: ReportYear[] = []
  let investedSoFar = 0

  for (let y = startYear; y <= currentYear; y++) {
    const partial = y === currentYear
    const cf = summarizeTransactions(rentalTxns.filter((t) => t.year === y))

    let interest = 0, principal = 0, endingBalance = 0
    let interestSource: ReportYear['interestSource'] = 'schedule'
    if (mortgage) {
      const totals = getYearScheduleTotals(mortgage, y, partial ? currentMonth : undefined, inputs)
      principal = totals.totalPrincipal
      endingBalance = totals.endingBalance
      if (former && y === startYear && startMonth > 1) {
        // The year it became a rental: only the months from the rental date.
        // A 1098 covers the whole year, so the schedule splits it.
        const lived = getYearScheduleTotals(mortgage, y, startMonth - 1, inputs)
        interest = totals.interest - lived.interest
        principal = totals.totalPrincipal - lived.totalPrincipal
      } else {
        const result = yearInterest(mortgage, summaries, y, partial ? currentMonth : undefined, inputs)
        interest = result.interest
        interestSource = result.source
      }
    }

    const refinanceCash = refis
      .filter((r) => r.month >= startIdx && Math.floor(r.month / 12) === y)
      .reduce((s, r) => s + refiCash(r), 0)
    const yearInitial = y === startYear ? initialCash : 0
    investedSoFar += yearInitial + cf.capitalImprovements - refinanceCash
    const cashFlowAfterInterest = cf.income - cf.operatingExpenses - interest
    const cashFlow = cashFlowAfterInterest - principal - cf.capitalImprovements - yearInitial + refinanceCash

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
      refinanceCash,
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
  const netCash = income - cashIn + sum('refinanceCash')
  const yearsOwned = Math.max(0, (asOf.getTime() - purchase.getTime()) / (365.25 * 24 * 3600 * 1000))

  return {
    asOf: asOf.toISOString().slice(0, 10),
    rentalStart: former ? rentalStartDate(property) : null,
    years,
    totals: {
      income,
      operatingExpenses: sum('operatingExpenses'),
      interest: sum('interest'),
      principal: sum('principal'),
      capitalImprovements: sum('capitalImprovements'),
      initialCash,
      refinanceCash: sum('refinanceCash'),
      cashIn,
      netCash,
      depreciation: sum('depreciation'),
    },
    snapshot: {
      loanBalance,
      balanceSource: balanceSource(inputs, asOf).source,
      principalPaid: mortgage ? loanCash(mortgage, inputs, loanBalance, asOf).paydown : 0,
      yearsOwned,
    },
    equity: reportEquity(property, loanBalance),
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
  // Only loans that were refinanced get the extra column.
  const refinanced = report.years.some((r) => r.refinanceCash !== 0)
  if (refinanced) head.push('Refinance cash (to you +, paid -)')
  const rows = report.years.map((r) => [
    r.partial ? `${r.year} (to date)` : String(r.year),
    n(r.rentalIncome), n(r.otherIncome), n(r.operatingExpenses), n(r.noi), n(r.interest), r.interestSource,
    n(r.principal), n(r.capitalImprovements), n(r.initialCash), n(r.cashFlowAfterInterest),
    n(r.cashFlow), n(r.endingBalance), n(r.depreciation), n(r.cashOnCash), n(r.escrowRefund),
    ...(refinanced ? [n(r.refinanceCash)] : []),
  ])
  const t = report.totals
  rows.push([
    'Total', n(t.income), '', n(t.operatingExpenses), '', n(t.interest), '', n(t.principal),
    n(t.capitalImprovements), n(t.initialCash), '', n(t.netCash), '', n(t.depreciation), '', '',
    ...(refinanced ? [n(t.refinanceCash)] : []),
  ])
  const e = report.equity
  const est = e.estimate
  rows.push(
    [],
    ['Equity today (no selling costs or tax)'],
    ['Loan balance', n(e.loanBalance)],
    ['Purchase price', n(e.purchasePrice)],
    ['Equity at purchase price', n(e.atPurchasePrice)],
    ['Your estimated value', est ? n(est.value) : ''],
    ['Estimate source and date', est ? [est.source, est.date].filter(Boolean).join(' ') : ''],
    ['Equity at your estimate', n(e.atEstimate)],
    ['Appreciation', n(e.appreciation)],
    ['Appreciation %', n(e.appreciationPct)],
  )
  return [head, ...rows].map((r) => r.map((c) => (/[",\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(',')).join('\n')
}
