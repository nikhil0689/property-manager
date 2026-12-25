'use client'

import React, { useState, useMemo, useCallback } from 'react'
import Link from 'next/link'
import {
  IconArrowLeft, IconCalculator, IconChevronDown, IconChevronUp,
  IconX, IconCheck, IconHomeDollar, IconReceiptTax,
  IconSparkles, IconCamera, IconStar, IconTool, IconLeaf, IconPlus,
  IconClipboard, IconPrinter,
} from '@tabler/icons-react'
import { createClient } from '@/lib/supabase/client'
import { formatUSD, formatPercent, formatDateShort } from '@/lib/format'
import { cn } from '@/lib/utils'
import {
  getYearScheduleTotals, generateAmortizationSchedule, getYearEndBalance, buildLoanInputs, yearInterest, loanCash,
  type LoanInputs, type LoanCash,
} from '@/lib/amortization'
import type { LoanHistory } from '@/lib/loans'
import {
  depreciableAssets, depreciationForYear, accumulatedDepreciation, totalDepreciableBasis, buildingPct,
  RESIDENTIAL_LIFE_YEARS, type DepreciableAsset,
} from '@/lib/depreciation'
import { zeroRateCeiling } from '@/lib/tax'
import { saleTax, type SaleTax } from '@/lib/sale-tax'
import { isFormerHome, rentalStartDate, rentalStartYear, homeSaleExclusion } from '@/lib/former-home'
import { STATE_TAX, stateInfo, defaultStateRate, guessStateFromAddress, stateRateHint } from '@/lib/state-tax'
import { keepPeriod, compareKeepVsSell, keepDefaults, type KeepAssumptions } from '@/lib/keep-vs-sell'
import type { Property, YearlyMortgageSummary, SaleScenario, Transaction, AmortizationEntry } from '@/lib/types'
import { useViewOnly } from '@/components/view-only'

// ── Types ─────────────────────────────────────────────────────────────────────

interface FormState {
  sale_price: number
  listing_agent_pct: number
  buyers_agent_pct: number
  seller_pays_buyers: boolean
  transfer_tax_pct: number
  title_escrow_fee: number
  home_warranty_offer: number
  buyer_credit: number
  repair_credit: number
  cleaning: number
  staging: number
  presale_repairs: number
  photography: number
  landscaping: number
  other_prep: number
}

interface TaxState {
  includeTax: boolean
  activeTab: 'estimate' | 'custom'
  filingStatus: 'MFJ' | 'single'
  estimatedIncome: number
  cgRate: number
  recaptureRate: number
  stateCode: string | null   // two-letter state, or null when not picked
  stateTaxRate: number       // percent, applied to the whole gain; 0 = no state tax
  suspendedLosses: number    // past rental losses not yet deducted (Form 8582), released at sale
  deprMode: 'total' | 'per_year'
  deprTotal: number
  deprPerYear: Record<number, number>
  // A former home: the dates it was lived in, and whether to apply the home-sale
  // exclusion when the sale qualifies (off if it was used on another home lately).
  homeSale: { purchase_date: string; rental_start_date: string; apply: boolean } | null
}

interface CalcResults {
  listingFee: number
  buyerFee: number
  transferTax: number
  totalSellingCosts: number
  totalConcessions: number
  totalPrep: number
  allCosts: number
  netSaleProceeds: number
  grossProceeds: number
  totalInvested: number
  upfrontInvested: number     // down payment + closing costs + capital improvements
  principalPaid: number       // principal the owner paid (scheduled + extra)
  refinanceAdded: number      // added to the loan by refinancing (negative: paid down at closing)
  refinanceCosts: number      // closing costs of refinances
  netProfit: number
  totalReturn: number
  yearsOwned: number
  annualizedReturn: number
  breakEvenLoan: number
  breakEvenInvestment: number
  breakEven50k: number
  salePrice: number
  baseCostBasis: number
  annualDepr: number
  depreciableBasis: number
  totalDepreciation: number
  adjustedCostBasis: number
  taxableGain: number
}

// Shared inputs for every sale calculation: the loan (with extra principal and
// known balances) and the depreciable assets (home + capital improvements).
interface SaleContext {
  loanInputs: LoanInputs
  assets: DepreciableAsset[]
  upfrontInvested: number
  costBasis: number   // purchase price + closing costs + capital improvements
  rentToDate: number  // rent − operating costs − interest since purchase (already earned)
  futureOperatingCF?: (year: number) => number  // the same, from now through December of `year`
}

interface TaxResults {
  adjustedCostBasis: number
  taxableGain: number
  effectiveDepreciation: number
  recapturedAmount: number   // min(depr, gain) — portion taxed at recapture rate
  excludedGain: number       // left out by the home-sale exclusion (former home)
  exclusionCap: number       // most the exclusion could leave out for this sale (0 = doesn't qualify)
  remainingGain: number      // gain − recapturedAmount − excludedGain — portion taxed at CG rates
  gainAt0pct: number
  gainAt15pct: number
  gainAt20pct: number
  recaptureRatePct: number   // effective rate on the depreciation part of the gain
  niit: number               // 3.8% net investment income tax
  lossSavings: number        // federal tax saved on other income by released losses
  lossesUsed: number
  incomeEntered: boolean
  capitalGainsTax: number
  recaptureTax: number
  caGainTax: number
  caRecaptureTax: number     // always 0 — states tax the whole gain at one rate
  stateTax: number
  totalTax: number
  netCashBeforeTax: number
  netCashAfterTax: number
  trueInvestmentProfit: number
  afterTaxNetProfit: number
  afterTaxAnnualized: number
  noTaxOwed: boolean
}

interface SellCalculatorProps {
  property: Property
  mortgage: LoanHistory | null
  currentLoanBalance: number
  capitalImprovementTxns: Transaction[]
  allTransactions: Transaction[]
  yearlySummaries: YearlyMortgageSummary[]
  scenarios: SaleScenario[]
}

// ── Init helpers ──────────────────────────────────────────────────────────────

function initTaxState(assets: DepreciableAsset[], property: Property): TaxState {
  const address = property.address
  const today = new Date()
  const currentYear = today.getFullYear()
  const currentMonth = today.getMonth() + 1
  const firstYear = assets.length ? Math.min(...assets.map((a) => a.startYear)) : currentYear

  // Per-year straight-line depreciation (mid-month convention) through this month.
  const perYear: Record<number, number> = {}
  for (let y = firstYear; y <= currentYear; y++) {
    // A sale this month counts half the month (mid-month convention on disposal).
    perYear[y] = Math.round(depreciationForYear(assets, y, y === currentYear ? currentMonth - 0.5 : 12))
  }
  const formulaTotal = Object.values(perYear).reduce((sum, v) => sum + v, 0)

  return {
    includeTax: false,
    activeTab: 'estimate',
    filingStatus: 'MFJ',
    estimatedIncome: 0,
    cgRate: 15,
    recaptureRate: 25,
    stateCode: guessStateFromAddress(address),
    stateTaxRate: defaultStateRate(guessStateFromAddress(address)),
    suspendedLosses: 0,
    deprMode: 'per_year',
    deprTotal: formulaTotal,
    deprPerYear: perYear,
    homeSale: isFormerHome(property)
      ? { purchase_date: property.purchase_date, rental_start_date: rentalStartDate(property), apply: true }
      : null,
  }
}

function computeEffectiveDepreciation(taxState: TaxState): number {
  if (taxState.deprMode === 'per_year') {
    return Object.values(taxState.deprPerYear).reduce((s, v) => s + v, 0)
  }
  return taxState.deprTotal
}

// ── Pure computation ──────────────────────────────────────────────────────────

const DEFAULT_FORM: FormState = {
  sale_price: 0,
  listing_agent_pct: 3.0,
  buyers_agent_pct: 3.0,
  seller_pays_buyers: true,
  // Transfer tax depends on the state, county and city, so it starts at 0 and
  // the owner sets theirs (it's remembered from their last saved scenario).
  transfer_tax_pct: 0,
  title_escrow_fee: 2500,
  home_warranty_offer: 0,
  buyer_credit: 0,
  repair_credit: 0,
  cleaning: 400,
  staging: 0,
  presale_repairs: 0,
  photography: 300,
  landscaping: 0,
  other_prep: 0,
}

/** The starting form: defaults, with the last saved scenario's transfer tax and title fee. */
function initialForm(last?: Pick<SaleScenario, 'transfer_tax_pct' | 'title_escrow_fee'>): FormState {
  if (!last) return DEFAULT_FORM
  return {
    ...DEFAULT_FORM,
    transfer_tax_pct: Number(last.transfer_tax_pct) || 0,
    title_escrow_fee: Number(last.title_escrow_fee) || 0,
  }
}

function compute(
  form: FormState,
  loanBalance: number,
  property: Property,
  capitalImprovements: number,
  loan: LoanCash,
  assets: DepreciableAsset[],
  rentToDate = 0,
): CalcResults {
  const downPayment = property.down_payment
  const closingCosts = property.closing_costs
  const purchasePrice = property.purchase_price
  const purchaseDate = property.purchase_date
  const sp = form.sale_price || 0

  const listingFee  = sp * (form.listing_agent_pct / 100)
  const buyerFee    = form.seller_pays_buyers ? sp * (form.buyers_agent_pct / 100) : 0
  const transferTax = sp * (form.transfer_tax_pct / 100)
  const totalSellingCosts = listingFee + buyerFee + transferTax + form.title_escrow_fee + form.home_warranty_offer

  const totalConcessions = form.buyer_credit + form.repair_credit
  const totalPrep = form.cleaning + form.staging + form.presale_repairs + form.photography + form.landscaping + form.other_prep
  const allCosts = totalSellingCosts + totalConcessions + totalPrep

  const netSaleProceeds = sp - allCosts
  const grossProceeds   = netSaleProceeds - loanBalance
  // Every dollar you put in: up-front cash, improvements, and the principal you
  // paid down (scheduled and extra). Principal is your cash too — the lower
  // payoff at sale only gives it back, so it is not a gain.
  const upfrontInvested = Number(downPayment) + Number(closingCosts ?? 0) + capitalImprovements
  const totalInvested   = upfrontInvested + loan.net
  const netProfit       = grossProceeds - totalInvested

  const yearsOwned = yearsOwnedSince(purchaseDate)
  const totalReturn      = totalInvested > 0 ? (netProfit / totalInvested) * 100 : 0
  const annualizedReturn = totalInvested > 0
    ? (Math.pow(Math.max(0.0001, grossProceeds / totalInvested), 1 / yearsOwned) - 1) * 100
    : 0

  const pctRate    = (form.listing_agent_pct + (form.seller_pays_buyers ? form.buyers_agent_pct : 0) + form.transfer_tax_pct) / 100
  const safeRate   = Math.min(pctRate, 0.99)
  const fixedCosts = form.title_escrow_fee + form.home_warranty_offer + totalConcessions + totalPrep
  const breakEvenLoan       = (loanBalance + fixedCosts) / (1 - safeRate)
  // Rent already earned (after costs and interest) counts toward getting your money back,
  // and each extra dollar of price loses the percentage selling costs.
  const breakEvenInvestment = (loanBalance + totalInvested - rentToDate + fixedCosts) / (1 - safeRate)
  const breakEven50k        = (loanBalance + totalInvested - rentToDate + fixedCosts + 50000) / (1 - safeRate)

  const baseCostBasis     = Number(purchasePrice) + Number(closingCosts ?? 0) + capitalImprovements
  const today             = new Date()
  const depreciableBasis  = totalDepreciableBasis(assets)
  const annualDepr        = depreciableBasis / RESIDENTIAL_LIFE_YEARS
  const totalDepreciation = accumulatedDepreciation(assets, today.getFullYear(), today.getMonth() + 0.5)
  const adjustedCostBasis = baseCostBasis - totalDepreciation
  const taxableGain       = sp - allCosts - adjustedCostBasis

  return {
    listingFee, buyerFee, transferTax, totalSellingCosts,
    totalConcessions, totalPrep, allCosts, netSaleProceeds, grossProceeds,
    totalInvested, upfrontInvested,
    principalPaid: loan.paydown, refinanceAdded: loan.added, refinanceCosts: loan.costs,
    netProfit, totalReturn, yearsOwned, annualizedReturn,
    breakEvenLoan, breakEvenInvestment, breakEven50k,
    salePrice: sp, baseCostBasis, annualDepr, depreciableBasis, totalDepreciation,
    adjustedCostBasis, taxableGain,
  }
}

// Safe years-owned helper — strips any time/TZ suffix before parsing
function yearsOwnedSince(purchaseDateStr: string): number {
  const datePart = (purchaseDateStr ?? '').split('T')[0]
  if (!datePart) return 0
  const pd = new Date(datePart + 'T12:00:00')
  if (isNaN(pd.getTime())) return 0
  return Math.max(0.001, (Date.now() - pd.getTime()) / (365.25 * 24 * 60 * 60 * 1000))
}

// Binary search: the sale price where profit after tax = targetProfit. Profit counts
// the rent already earned (after costs and interest), as the sale report's total does.
function findAfterTaxBreakeven(
  targetProfit: number,
  loanBalance: number,
  totalInvested: number,
  rentToDate: number,
  adjustedCostBasis: number,
  pctRate: number,           // commission + transfer tax as decimal
  fixedSellingCosts: number, // fixed dollar costs (title, concessions, prep)
  taxOnGain: (gain: number) => number,
): number {
  let low = 0
  let high = Math.max(loanBalance, totalInvested, 100000) * 5

  for (let i = 0; i < 100; i++) {
    const mid = (low + high) / 2
    const sellingCosts = mid * pctRate + fixedSellingCosts
    const netBeforeTax = mid - sellingCosts - loanBalance
    const gain = mid - sellingCosts - adjustedCostBasis
    const actualProfit = netBeforeTax - taxOnGain(gain) - totalInvested + rentToDate

    if (actualProfit < targetProfit) {
      low = mid
    } else {
      high = mid
    }

    if (high - low < 1) break
  }

  return Math.ceil((low + high) / 2)
}

// The home-sale exclusion a former home's sale would get. A sale this year is
// taken as today; a later year as mid-December, like the projections.
function exclusionFor(taxState: TaxState, year: number): number {
  if (!taxState.homeSale?.apply) return 0
  const now = new Date()
  const saleDate = year <= now.getFullYear() ? now : new Date(year, 11, 15, 12)
  return homeSaleExclusion(taxState.homeSale, saleDate, taxState.filingStatus).cap
}

// Tax on a sale's gain with the owner's tax situation (see lib/sale-tax.ts).
function taxFor(taxState: TaxState, year: number, gain: number, depreciation: number): SaleTax {
  return saleTax({
    exclusion: exclusionFor(taxState, year),
    year,
    status: taxState.filingStatus,
    taxableIncome: taxState.estimatedIncome,
    gain,
    depreciation,
    suspendedLosses: taxState.suspendedLosses,
    stateRatePct: taxState.stateTaxRate,
    custom: taxState.activeTab === 'custom'
      ? { recapturePct: taxState.recaptureRate, cgPct: taxState.cgRate }
      : null,
  })
}


interface ProjectionYear {
  year: number
  n: number
  salePrice: number
  loanBalance: number
  sellingCosts: number
  netBeforeTax: number
  accumulatedDepr: number
  adjustedBasis: number
  taxableGain: number
  recapturedAmount: number
  remainingGain: number
  recaptureTax: number
  capitalGainsTax: number
  federalTax: number
  stateTax: number
  niit: number
  lossSavings: number
  totalTax: number
  netAfterTax: number
  rentToDate: number       // rent after costs and interest, already earned
  rentFuture: number       // the same, from now until the sale
  saleGain: number         // profit: after-tax cash − everything put in + rent earned
  tax: SaleTax
}

function computeProjectionYear(
  year: number,
  salePrice: number,
  form: FormState,
  taxState: TaxState,
  mortgage: LoanHistory | null,
  currentYear: number,
  ctx: SaleContext,
): ProjectionYear {
  const n = year - currentYear

  // Sale at the end of `year`: balance after December's payment, depreciation
  // through December, and every dollar of principal paid by then counted as invested.
  const loanBalance = mortgage ? getYearEndBalance(mortgage, year, ctx.loanInputs) : 0
  const loanNet = mortgage ? loanCash(mortgage, ctx.loanInputs, loanBalance, new Date(year, 11, 15)).net : 0
  const totalInvested = ctx.upfrontInvested + loanNet

  // Sold in December: the sale month counts half (mid-month convention on disposal).
  const accumulatedDepr = accumulatedDepreciation(ctx.assets, year, 11.5)
  const adjustedBasis = ctx.costBasis - accumulatedDepr

  const pctRate = (form.listing_agent_pct + (form.seller_pays_buyers ? form.buyers_agent_pct : 0) + form.transfer_tax_pct) / 100
  const fixedCosts = form.title_escrow_fee + form.home_warranty_offer + form.buyer_credit + form.repair_credit +
    form.cleaning + form.staging + form.presale_repairs + form.photography + form.landscaping + form.other_prep
  const sellingCosts = salePrice * pctRate + fixedCosts

  const netBeforeTax = salePrice - sellingCosts - loanBalance
  const taxableGain = salePrice - sellingCosts - adjustedBasis

  const t = taxFor(taxState, year, taxableGain, accumulatedDepr)
  const netAfterTax = netBeforeTax - t.totalTax
  const rentToDate = ctx.rentToDate
  const rentFuture = ctx.futureOperatingCF ? ctx.futureOperatingCF(year) : 0
  const saleGain = netAfterTax - totalInvested + rentToDate + rentFuture

  return {
    year, n, salePrice, loanBalance, sellingCosts, netBeforeTax,
    accumulatedDepr, adjustedBasis, taxableGain,
    recapturedAmount: t.recaptured, remainingGain: t.remaining,
    recaptureTax: t.recaptureTax, capitalGainsTax: t.capitalGainsTax, lossSavings: t.lossSavings,
    federalTax: t.federalTax, stateTax: t.stateTax, niit: t.niit, totalTax: t.totalTax,
    netAfterTax, rentToDate, rentFuture, saleGain, tax: t,
  }
}

interface OperatingData {
  totalRentalIncome: number
  regularOperatingExpenses: number
  capitalImprovementExpenses: number
  totalInterestPaid: number
  verifiedInterestYears: number[]
  estimatedInterestYears: number[]
  allInterestVerified: boolean
  totalOperatingExpenses: number
  totalMortgagePi: number
  operatingCF: number
  missingYears: number[]
}


function stateTaxLabel(taxState: TaxState): string {
  const info = stateInfo(taxState.stateCode)
  return info ? `${info.name} tax` : 'State tax'
}

interface TaxLine { label: string; amount: number; saving?: boolean; display?: string }

const pct = (n: number) => `${Number(n.toFixed(1))}%`

// The federal lines of a sale's tax, shared by the tax card and both reports.
function federalTaxLines(t: Pick<TaxResults,
  'recapturedAmount' | 'recaptureTax' | 'recaptureRatePct' | 'gainAt0pct' | 'gainAt15pct' | 'gainAt20pct' |
  'remainingGain' | 'capitalGainsTax' | 'niit' | 'lossSavings' | 'incomeEntered' | 'excludedGain'>, taxState: TaxState): TaxLine[] {
  const L: TaxLine[] = []
  if (t.excludedGain > 0) {
    L.push({ label: `Home-sale exclusion (${formatUSD(t.excludedGain)} of gain tax-free)`, amount: 0, display: '$0' })
  }
  if (t.recapturedAmount > 0) {
    const how = t.incomeEntered ? 'your bracket, at most 25%' : pct(t.recaptureRatePct)
    L.push({ label: `Depreciation recapture (${formatUSD(t.recapturedAmount)} at ${how})`, amount: t.recaptureTax })
  }
  if (taxState.activeTab === 'custom') {
    if (t.remainingGain > 0) L.push({ label: `Capital gains (${formatUSD(t.remainingGain)} × ${taxState.cgRate}%)`, amount: t.capitalGainsTax })
  } else {
    if (t.gainAt0pct > 0) L.push({ label: `Capital gains (0% on ${formatUSD(t.gainAt0pct)})`, amount: 0 })
    if (t.gainAt15pct > 0) L.push({ label: `Capital gains (15% on ${formatUSD(t.gainAt15pct)})`, amount: t.gainAt15pct * 0.15 })
    if (t.gainAt20pct > 0) L.push({ label: `Capital gains (20% on ${formatUSD(t.gainAt20pct)})`, amount: t.gainAt20pct * 0.2 })
  }
  if (t.niit > 0) L.push({ label: 'Net investment income tax (3.8%)', amount: t.niit })
  if (t.lossSavings > 0) L.push({ label: 'Past rental losses released', amount: t.lossSavings, saving: true })
  return L
}

// The same lines from a projection year's tax.
function saleTaxLines(t: SaleTax, taxState: TaxState): TaxLine[] {
  const lines = federalTaxLines({
    recapturedAmount: t.recaptured, recaptureTax: t.recaptureTax, recaptureRatePct: t.recaptureRatePct,
    gainAt0pct: t.gainAt0, gainAt15pct: t.gainAt15, gainAt20pct: t.gainAt20, remainingGain: t.remaining,
    capitalGainsTax: t.capitalGainsTax, niit: t.niit, lossSavings: t.lossSavings, incomeEntered: t.incomeEntered,
    excludedGain: t.excluded,
  }, taxState)
  const st = stateTaxLine({ taxableGain: t.gain, lossesUsed: t.lossesUsed, stateTax: t.stateTax, excludedGain: t.excluded }, taxState)
  return st ? [...lines, { ...st, label: `${stateTaxLabel(taxState)}: ${st.label}` }] : lines
}

function stateTaxLine(t: Pick<TaxResults, 'taxableGain' | 'lossesUsed' | 'stateTax' | 'excludedGain'>, taxState: TaxState): TaxLine | null {
  if (taxState.stateTaxRate <= 0) return null
  const base = Math.max(0, t.taxableGain - t.excludedGain - t.lossesUsed)
  const what = t.excludedGain > 0
    ? `Gain after the home-sale exclusion${t.lossesUsed > 0 ? ' and released losses' : ''} (${formatUSD(base)}`
    : t.lossesUsed > 0 ? `Gain less released losses (${formatUSD(base)}` : `Whole gain (${formatUSD(t.taxableGain)}`
  return { label: `${what} × ${taxState.stateTaxRate}%)`, amount: t.stateTax }
}

interface BreakEven {
  loan: number              // pays off the loan and selling costs, nothing more
  investment: number        // after tax, gets back everything you put in (rent earned counts)
  investmentPreTax: number
  profit50k: number         // after tax, $50,000 more than you put in
  profit50kPreTax: number
}

function breakEvenPrices(
  form: FormState,
  taxState: TaxState,
  loanBalance: number,
  totalInvested: number,
  adjustedCostBasis: number,
  depreciation: number,
  rentToDate: number,
): BreakEven {
  const pctRate = (form.listing_agent_pct + (form.seller_pays_buyers ? form.buyers_agent_pct : 0) + form.transfer_tax_pct) / 100
  const safeRate = Math.min(pctRate, 0.99)
  const fixed = form.title_escrow_fee + form.home_warranty_offer + form.buyer_credit + form.repair_credit +
    form.cleaning + form.staging + form.presale_repairs + form.photography + form.landscaping + form.other_prep
  const year = new Date().getFullYear()
  const taxOnGain = (gain: number) => taxFor(taxState, year, gain, depreciation).totalTax
  const search = (target: number) =>
    findAfterTaxBreakeven(target, loanBalance, totalInvested, rentToDate, adjustedCostBasis, pctRate, fixed, taxOnGain)
  const preTax = (target: number) => (loanBalance + totalInvested - rentToDate + fixed + target) / (1 - safeRate)
  return {
    loan: (loanBalance + fixed) / (1 - safeRate),
    investment: search(0),
    investmentPreTax: preTax(0),
    profit50k: search(50000),
    profit50kPreTax: preTax(50000),
  }
}

function computeTax(
  results: CalcResults,
  taxState: TaxState,
  effectiveDepreciation: number,
): TaxResults {
  const { baseCostBasis, salePrice, allCosts, grossProceeds, totalInvested, yearsOwned, netProfit } = results

  const adjustedCostBasis = baseCostBasis - effectiveDepreciation
  const taxableGain       = salePrice - allCosts - adjustedCostBasis
  const t = taxFor(taxState, new Date().getFullYear(), isFinite(taxableGain) ? taxableGain : 0, effectiveDepreciation)
  const noTaxOwed = !isFinite(taxableGain) || taxableGain <= 0

  const totalTax             = t.totalTax
  const netCashAfterTax      = grossProceeds - totalTax
  const trueInvestmentProfit = netCashAfterTax - totalInvested
  const afterTaxAnnualized   = totalInvested > 0 && !noTaxOwed
    ? (Math.pow(Math.max(0.0001, netCashAfterTax / totalInvested), 1 / yearsOwned) - 1) * 100
    : 0

  return {
    adjustedCostBasis, taxableGain, effectiveDepreciation,
    recapturedAmount: t.recaptured, remainingGain: t.remaining,
    excludedGain: t.excluded, exclusionCap: exclusionFor(taxState, new Date().getFullYear()),
    gainAt0pct: t.gainAt0, gainAt15pct: t.gainAt15, gainAt20pct: t.gainAt20,
    recaptureRatePct: t.recaptureRatePct, niit: t.niit, lossSavings: t.lossSavings,
    lossesUsed: t.lossesUsed, incomeEntered: t.incomeEntered,
    capitalGainsTax: t.capitalGainsTax, recaptureTax: t.recaptureTax,
    caGainTax: t.stateTax, caRecaptureTax: 0, stateTax: t.stateTax,
    totalTax,
    netCashBeforeTax: grossProceeds,
    netCashAfterTax,
    trueInvestmentProfit,
    afterTaxNetProfit: noTaxOwed ? netProfit : trueInvestmentProfit,
    afterTaxAnnualized,
    noTaxOwed,
  }
}

function scenarioToForm(s: SaleScenario): FormState {
  return {
    sale_price:          s.sale_price,
    listing_agent_pct:   s.listing_agent_pct,
    buyers_agent_pct:    s.buyers_agent_pct,
    seller_pays_buyers:  s.seller_pays_buyers,
    transfer_tax_pct:    s.transfer_tax_pct,
    title_escrow_fee:    s.title_escrow_fee,
    home_warranty_offer: s.home_warranty,
    buyer_credit:        s.buyer_credit,
    repair_credit:       s.repair_credit,
    cleaning:            s.staging_cleaning,
    staging:             0,
    presale_repairs:     s.presale_repairs,
    photography:         s.other_prep,
    landscaping:         0,
    other_prep:          0,
  }
}

function scenarioToTaxState(s: SaleScenario, base: TaxState): TaxState {
  const rawPerYear = s.depreciation_per_year as Record<string, number> | null
  return {
    ...base,
    includeTax:      s.include_tax ?? false,
    activeTab:       s.use_custom_rates ? 'custom' : 'estimate',
    // filingStatus and estimatedIncome are UI-only; not persisted in DB — keep from base
    filingStatus:    base.filingStatus,
    estimatedIncome: base.estimatedIncome,
    cgRate:          s.cg_rate ?? 15,
    recaptureRate:   s.recapture_rate ?? 25,
    // The rate is what counts; the state picker itself is not saved.
    // Older scenarios on the estimate tab always applied 9.3%, whatever the flag said.
    stateTaxRate:    s.include_state_tax
      ? (s.state_tax_rate ?? 0)
      : (s.use_custom_rates ? 0 : (s.state_tax_rate ?? 9.3)),
    deprMode:        (s.depreciation_entry_mode as 'total' | 'per_year') ?? 'per_year',
    deprTotal:       s.depreciation_total ?? base.deprTotal,
    deprPerYear:     rawPerYear
      ? Object.fromEntries(Object.entries(rawPerYear).map(([k, v]) => [parseInt(k), v]))
      : base.deprPerYear,
  }
}

// ── UI primitives ─────────────────────────────────────────────────────────────

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <p className="text-[11px] font-semibold tracking-[0.08em] uppercase text-[var(--text-muted)] mb-4">
      {children}
    </p>
  )
}

function MoneyInput({ value, onChange, placeholder }: {
  value: number; onChange: (v: number) => void; placeholder?: string
}) {
  return (
    <div className="relative">
      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)] text-[13px]">$</span>
      <input
        type="number"
        min="0"
        value={value || ''}
        onChange={(e) => onChange(parseFloat(e.target.value) || 0)}
        placeholder={placeholder ?? '0'}
        className="w-full bg-[var(--bg-input)] border border-[var(--border)] rounded-lg pl-7 pr-3 py-2.5 text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)] focus:shadow-[0_0_0_3px_rgba(232,168,48,0.15)] transition-all"
      />
    </div>
  )
}

function CompactMoneyInput({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  return (
    <div className="relative w-[100px]">
      <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] text-[12px]">$</span>
      <input
        type="number"
        min="0"
        value={value || ''}
        onChange={(e) => onChange(parseFloat(e.target.value) || 0)}
        placeholder="0"
        className="w-full bg-[var(--bg-input)] border border-[var(--border)] rounded-lg pl-6 pr-2 py-2 text-[13px] text-right text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)] transition-all"
      />
    </div>
  )
}

function PillToggle({ checked, onChange, labelTrue = 'YES', labelFalse = 'NO' }: {
  checked: boolean
  onChange: (v: boolean) => void
  labelTrue?: string
  labelFalse?: string
}) {
  return (
    <div className="flex gap-1.5">
      {([true, false] as const).map((val) => (
        <button
          key={String(val)}
          onClick={() => onChange(val)}
          className={cn(
            'px-5 py-1.5 rounded-md text-[13px] font-medium transition-all duration-150',
            checked === val
              ? 'bg-[var(--accent)] text-[#0F0E0D] font-semibold'
              : 'bg-[var(--bg-elevated)] text-[var(--text-muted)] border border-[var(--border)]',
          )}
        >
          {val ? labelTrue : labelFalse}
        </button>
      ))}
    </div>
  )
}

function Toggle({ checked, onChange }: { checked: boolean; onChange: () => void }) {
  return (
    <button
      role="switch"
      aria-checked={checked}
      onClick={onChange}
      className={cn(
        'relative w-10 h-[22px] rounded-full transition-colors duration-200 shrink-0',
        checked ? 'bg-[var(--accent)]' : 'bg-[var(--bg-elevated)] border border-[var(--border)]',
      )}
    >
      <span className={cn(
        'absolute top-[3px] w-4 h-4 rounded-full bg-white shadow-sm transition-transform duration-200',
        checked ? 'translate-x-[19px]' : 'translate-x-[3px]',
      )} />
    </button>
  )
}

function RateInput({ value, onChange, min = 0, max = 37, helper }: {
  value: number; onChange: (v: number) => void; min?: number; max?: number; helper?: string
}) {
  return (
    <div>
      <div className="flex items-center gap-2">
        <button
          onClick={() => onChange(Math.max(min, value - 1))}
          className="w-8 h-9 rounded-lg border border-[var(--border)] bg-[var(--bg-input)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition-all text-[14px] flex items-center justify-center shrink-0"
        >
          −
        </button>
        <div className="relative flex-1">
          <input
            type="number"
            min={min} max={max}
            value={value}
            onChange={(e) => onChange(Math.min(max, Math.max(min, parseFloat(e.target.value) || 0)))}
            className="w-full bg-[var(--bg-input)] border border-[var(--border)] rounded-lg pr-8 pl-3 py-2 text-[14px] font-semibold text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)] focus:shadow-[0_0_0_3px_rgba(232,168,48,0.15)] transition-all text-center"
          />
          <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)] text-[12px]">%</span>
        </div>
        <button
          onClick={() => onChange(Math.min(max, value + 1))}
          className="w-8 h-9 rounded-lg border border-[var(--border)] bg-[var(--bg-input)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition-all text-[14px] flex items-center justify-center shrink-0"
        >
          +
        </button>
      </div>
      {helper && <p className="text-[11px] text-[var(--text-muted)] mt-1.5 leading-snug">{helper}</p>}
    </div>
  )
}

function DepreciationInput({
  mode, total, perYear, years, formulaTotal,
  onModeChange, onTotalChange, onPerYearChange,
}: {
  mode: 'total' | 'per_year'
  total: number
  perYear: Record<number, number>
  years: number[]
  formulaTotal: number
  onModeChange: (m: 'total' | 'per_year') => void
  onTotalChange: (v: number) => void
  onPerYearChange: (year: number, v: number) => void
}) {
  const perYearSum = years.reduce((s, y) => s + (perYear[y] ?? 0), 0)
  const isPerYear = mode === 'per_year'
  const isFormulaInTotal = Math.abs(total - formulaTotal) <= 1
  const usingUserFigures = isPerYear || !isFormulaInTotal

  return (
    <div className="rounded-lg bg-[var(--bg-elevated)] p-4 space-y-3">
      <p className="text-[11px] font-semibold tracking-[0.08em] uppercase text-[var(--text-muted)]">
        Depreciation Taken
      </p>

      {/* Source badge */}
      <div className={cn(
        'flex items-center gap-1.5 rounded-lg px-3 py-2 text-[12px] font-medium',
        usingUserFigures
          ? 'bg-[var(--positive-soft)] text-[var(--positive)]'
          : 'bg-[var(--accent-soft)] text-[var(--accent)]',
      )}>
        {usingUserFigures ? (
          <>
            <IconCheck size={13} className="shrink-0" />
            <span>Using your entered figures: {formatUSD(isPerYear ? perYearSum : total)}</span>
          </>
        ) : (
          <>
            <span className="shrink-0">⚠</span>
            <span>Using formula estimate: {formatUSD(total)} — switch to &ldquo;Enter per year&rdquo; to use your CPA figures</span>
          </>
        )}
      </div>
      <div className="flex gap-2">
        {(['total', 'per_year'] as const).map((m) => (
          <button
            key={m}
            onClick={() => onModeChange(m)}
            className={cn(
              'px-4 py-1.5 rounded-full text-[12px] font-medium transition-all duration-150',
              mode === m
                ? 'bg-[var(--accent)] text-[#0F0E0D]'
                : 'bg-[var(--bg-input)] text-[var(--text-muted)] border border-[var(--border)]',
            )}
          >
            {m === 'total' ? 'Enter total' : 'Enter per year'}
          </button>
        ))}
      </div>

      {mode === 'total' && (
        <div>
          <p className="text-[12px] text-[var(--text-muted)] mb-2 leading-snug">
            Add up depreciation from all years on your Schedule E. Ask your CPA for this.
          </p>
          <MoneyInput value={total} onChange={onTotalChange} />
        </div>
      )}

      {mode === 'per_year' && (
        <div className="space-y-0.5">
          <p className="text-[12px] text-[var(--text-muted)] mb-2 leading-snug">
            Use exact figures from each year&apos;s Schedule E for the most accurate result.
          </p>
          {years.map((y, i) => (
            <div key={y} className="flex items-center gap-3 py-2 border-b border-[var(--border-subtle)] last:border-0">
              <span className={cn(
                'w-10 text-[12px] font-medium shrink-0',
                i === years.length - 1 ? 'text-[var(--text-muted)]' : 'text-[var(--text-secondary)]',
              )}>
                {y}
              </span>
              <div className="flex-1">
                <MoneyInput
                  value={perYear[y] ?? 0}
                  onChange={(v) => onPerYearChange(y, v)}
                  placeholder={i === years.length - 1 ? 'optional' : '0'}
                />
              </div>
            </div>
          ))}
          <div className="flex justify-between items-center pt-2">
            <span className="text-[12px] font-medium text-[var(--text-secondary)]">Total</span>
            <span className="text-[13px] font-semibold text-[var(--accent)] tabular-nums">
              {formatUSD(perYearSum)}
            </span>
          </div>
        </div>
      )}
    </div>
  )
}

// ── Right panel components ────────────────────────────────────────────────────

function EmptyStatePanel() {
  return (
    <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-xl px-9 py-16 flex flex-col items-center text-center">
      <IconHomeDollar size={40} style={{ color: 'var(--text-muted)', opacity: 0.2 }} className="mb-4" />
      <p className="text-[15px] font-medium text-[var(--text-secondary)] mb-1">Enter a sale price to begin</p>
      <p className="text-[13px] text-[var(--text-muted)]">Your sale analysis will appear here</p>
    </div>
  )
}


// ── Document report helpers ───────────────────────────────────────────────────

function DocRow({ label, value, negative = false, positive = false }: {
  label: React.ReactNode; value: string; negative?: boolean; positive?: boolean
}) {
  return (
    <div className="flex justify-between items-baseline py-[5px]">
      <span className="text-[14px] text-[var(--text-secondary)] leading-snug">{label}</span>
      <span className={cn(
        'text-[14px] font-medium tabular-nums shrink-0 ml-4',
        negative ? 'text-[var(--negative)]' : positive ? 'text-[var(--positive)]' : 'text-[var(--text-primary)]',
      )}>{value}</span>
    </div>
  )
}

function DocSubtotal({ label, value, negative = false, positive = false }: {
  label: string; value: string; negative?: boolean; positive?: boolean
}) {
  return (
    <div className="flex justify-between items-baseline pt-2 mt-[3px] border-t border-[var(--border-subtle)]">
      <span className="text-[14px] font-semibold text-[var(--text-primary)]">{label}</span>
      <span className={cn(
        'text-[14px] font-semibold tabular-nums shrink-0 ml-4',
        negative ? 'text-[var(--negative)]' : positive ? 'text-[var(--positive)]' : 'text-[var(--text-primary)]',
      )}>{value}</span>
    </div>
  )
}

function DocSectionTitle({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <p className={cn('text-[11px] font-semibold tracking-[0.08em] uppercase text-[var(--text-muted)] mt-6 mb-2', className)}>
      {children}
    </p>
  )
}

function DocDivider() {
  return <div className="border-t border-[var(--border)] my-4" />
}

function DocNote({ children }: { children: React.ReactNode }) {
  return <p className="text-[11px] text-[var(--text-muted)] leading-snug mt-0.5">{children}</p>
}

// ── Report text for clipboard ─────────────────────────────────────────────────

function generateReportText(
  results: CalcResults,
  taxResults: TaxResults,
  taxState: TaxState,
  form: FormState,
  property: Property,
  capitalImprovements: number,
  currentLoanBalance: number,
  effectiveDepr: number,
  operatingData: OperatingData,
  originalLoanBalance: number,
): string {
  const today = new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })
  const D = '─'.repeat(45)
  const commPct = form.listing_agent_pct + (form.seller_pays_buyers ? form.buyers_agent_pct : 0)
  const netCashFromSale = taxState.includeTax ? taxResults.netCashAfterTax : results.grossProceeds
  const incrementalCashGain = netCashFromSale - results.totalInvested

  function r(label: string, value: string): string {
    const width = 47
    const full = `  ${label}`
    return `${full}${' '.repeat(Math.max(1, width - full.length - value.length))}${value}`
  }
  function neg(n: number) { return `−${formatUSD(n)}` }

  const L: string[] = [
    D,
    `SALE ANALYSIS — ${property.name.toUpperCase()}`,
    `Generated: ${today}`,
    D, '',
    'SECTION 1 — SALE TRANSACTION',
    '',
    r('Sale price:', formatUSD(results.salePrice)),
    r(`Commission (${commPct.toFixed(1)}%):`, neg(results.listingFee + results.buyerFee)),
    r('Transfer tax:', neg(results.transferTax)),
    r('Title & escrow:', neg(form.title_escrow_fee)),
  ]
  if (form.home_warranty_offer > 0) L.push(r('Home warranty:', neg(form.home_warranty_offer)))
  if ((form.buyer_credit + form.repair_credit) > 0) L.push(r('Buyer concessions:', neg(form.buyer_credit + form.repair_credit)))
  if (results.totalPrep > 0) L.push(r('Preparation:', neg(results.totalPrep)))
  L.push(
    r('Total selling costs:', neg(results.allCosts)),
    r('Loan payoff:', neg(currentLoanBalance)),
    D, r('Net cash before tax:', formatUSD(results.grossProceeds)),
  )
  if (taxState.includeTax && !taxResults.noTaxOwed) {
    const stateLabel = stateTaxLabel(taxState)
    const sl = stateTaxLine(taxResults, taxState)
    L.push(
      '',
      '  TAX BREAKDOWN',
      '  Federal Tax',
      ...federalTaxLines(taxResults, taxState).map((x) =>
        r(`  ${x.label}:`, x.saving ? `+${formatUSD(x.amount)}` : x.amount > 0 ? neg(x.amount) : '$0')),
      r('  Federal total:', neg(taxResults.totalTax - taxResults.stateTax)),
      '',
      `  ${stateLabel}`,
      sl ? r(`  ${sl.label}:`, neg(sl.amount)) : '  No state income tax on this gain',
      '',
      r('Total estimated tax:', neg(taxResults.totalTax)),
      r('Filing status:', taxState.filingStatus === 'MFJ' ? 'Married Filing Jointly' : 'Single / HOH'),
    )
    if (taxState.estimatedIncome > 0) L.push(r('Est. base income:', formatUSD(taxState.estimatedIncome)))
    L.push(D, r('Net cash after tax:', formatUSD(taxResults.netCashAfterTax)))
  } else if (taxState.includeTax && taxResults.noTaxOwed) {
    L.push('  No capital gains tax owed — costs exceed gain.', D, r('Net cash after tax:', formatUSD(taxResults.netCashAfterTax)))
  } else {
    L.push('  (Tax calculation not enabled)')
  }

  L.push(
    '', D, '',
    'SECTION 2 — CASH POSITION',
    '',
    r(taxState.includeTax ? 'Net cash after tax:' : 'Net cash before tax:', formatUSD(netCashFromSale)),
    r('− Cash invested:', neg(results.totalInvested)),
    '  (Down payment + closing costs + capital improvements',
    `   + ${formatUSD(results.principalPaid)} principal paid down from your pocket.)`,
    ...(results.refinanceAdded || results.refinanceCosts ? [
      `  Refinance: ${formatUSD(results.refinanceAdded)} added to the loan comes off that total,`,
      `  and ${formatUSD(results.refinanceCosts)} of closing costs is added to it.`,
    ] : []),
    D,
    r('INCREMENTAL CASH GAIN:', formatUSD(incrementalCashGain)),
    '',
    '  This is the cash returned above everything you put in.',
    '  It does not include rental income or operating cash',
    '  flows during ownership.',
    '', D, '',
    'SECTION 3 — RENTAL PERFORMANCE (FROM YOUR RECORDS)',
    '',
    r('Gross rental income (all years):', formatUSD(operatingData.totalRentalIncome)),
    '',
    '  OPERATING EXPENSES',
    r('  Regular expenses:', neg(operatingData.regularOperatingExpenses)),
    r('  Mortgage interest:', neg(operatingData.totalInterestPaid)),
    D,
    r('  Total expenses:', neg(operatingData.totalOperatingExpenses)),
    D,
    r('True operating CF:', formatUSD(operatingData.operatingCF)),
    '',
    '  Principal and capital improvements are counted once, as',
    '  cash invested in Section 2. Escrow refunds are not income.',
  )
  if (operatingData.estimatedInterestYears.length > 0) {
    L.push(
      '',
      `  ⚠ Interest estimated from schedule for: ${operatingData.estimatedInterestYears.join(', ')}`,
      '  Enter 1098 data for verified figures.',
    )
  } else if (operatingData.allInterestVerified) {
    L.push('  ✓ Interest based on verified 1098 figures')
  }
  if (operatingData.missingYears.length > 0) {
    L.push(
      '',
      `  ⚠ Transaction data incomplete for: ${operatingData.missingYears.join(', ')}`,
      '  Enter transactions for a complete picture.',
    )
  }
  const principalPaidDown = results.principalPaid
  const totalEconomicGain = incrementalCashGain + operatingData.operatingCF
  const totalReturn = results.totalInvested > 0 ? (totalEconomicGain / results.totalInvested) * 100 : 0
  const annualizedTotal = results.totalInvested > 0 && results.yearsOwned > 0
    ? (Math.pow(Math.max(0.0001, (results.totalInvested + totalEconomicGain) / results.totalInvested), 1 / results.yearsOwned) - 1) * 100
    : 0
  L.push(
    '', D, '',
    'SECTION 4 — EQUITY CONTEXT',
    '',
    '  EQUITY BUILT VIA MORTGAGE',
    '',
    r('Original loan:', formatUSD(originalLoanBalance)),
    ...(results.refinanceAdded ? [r('Added at refinance:', formatUSD(results.refinanceAdded))] : []),
    r('Current payoff:', neg(currentLoanBalance)),
    D,
    r('Principal paid down:', formatUSD(principalPaidDown)),
    '',
    '  You paid this principal out of pocket, so it is counted',
    '  as cash invested. The lower payoff at sale returns it.',
    '', D, '',
    'TOTAL ECONOMIC GAIN',
    '',
    r(taxState.includeTax ? 'Sale gain (after tax):' : 'Sale gain (before tax):', formatUSD(incrementalCashGain)),
    r('Operating CF (after interest):', formatUSD(operatingData.operatingCF)),
    D,
    r('Total:', formatUSD(totalEconomicGain)),
    r(`On ${formatUSD(results.totalInvested)} invested:`, `${totalReturn.toFixed(1)}%`),
    r('Annualized:', `${annualizedTotal.toFixed(1)}%`),
    '',
    '  Total = sale proceeds − everything you put in (down payment,',
    '  closing costs, improvements, principal) + rent − expenses',
    '  − interest. Each dollar is counted once.',
    '', D, '',
  )

  L.push(
    '', D, '',
    'COST BASIS (FOR CPA)',
    '',
    r('Purchase price:', formatUSD(property.purchase_price)),
  )
  if ((property.closing_costs ?? 0) > 0) L.push(r('+ Buying closing costs:', formatUSD(property.closing_costs!)))
  if (capitalImprovements > 0) L.push(r('+ Capital improvements:', formatUSD(capitalImprovements)))
  L.push(
    r('− Accumulated depreciation:', neg(effectiveDepr)),
    r('Adjusted cost basis:', formatUSD(taxResults.adjustedCostBasis)),
    r('Taxable gain:', formatUSD(Math.max(0, taxResults.taxableGain))),
    `  (${formatUSD(results.salePrice)} − ${formatUSD(results.allCosts)} − ${formatUSD(taxResults.adjustedCostBasis)})`,
  )
  {
    const be = breakEvenPrices(form, taxState, currentLoanBalance, results.totalInvested, taxResults.adjustedCostBasis, effectiveDepr, operatingData.operatingCF)
    const atInvestment = be.investment
    const at50k        = be.profit50k
    L.push(
      '', D, '',
      'BREAK-EVEN ANALYSIS (AFTER TAX)',
      '  Sale prices needed to achieve each goal after federal and state tax',
      '',
      r('Cover loan + selling costs:', formatUSD(results.breakEvenLoan)),
      '  (no gain at this price — no tax owed)',
      '',
      r('Break even on investment (after tax):', `~${formatUSD(atInvestment)}`),
      r('  Pre-tax equivalent:', formatUSD(results.breakEvenInvestment)),
      '',
      r('Make $50K profit (after tax):', `~${formatUSD(at50k)}`),
      r('  Pre-tax equivalent:', formatUSD(results.breakEven50k)),
    )
    if (operatingData.operatingCF !== 0) L.push(
      '',
      `  These count ${formatUSD(operatingData.operatingCF)} of rent kept so far (after costs and interest).`,
    )
  }
  L.push(
    '', D, 'DISCLAIMER',
    'This is an estimate for planning purposes.',
    'Actual taxes depend on your complete tax situation.',
    'Consult a CPA before selling.',
    D,
  )
  return L.join('\n')
}

// ── Sale report document ──────────────────────────────────────────────────────

function SaleReport({ results, taxResults, taxState, form, property, capitalImprovements, currentLoanBalance, effectiveDepr, operatingData, originalLoanBalance }: {
  results: CalcResults
  taxResults: TaxResults
  taxState: TaxState
  form: FormState
  property: Property
  capitalImprovements: number
  currentLoanBalance: number
  effectiveDepr: number
  operatingData: OperatingData
  originalLoanBalance: number
}) {
  const [toastVisible, setToastVisible] = useState(false)
  const netCashFromSale = taxState.includeTax ? taxResults.netCashAfterTax : results.grossProceeds
  const incrementalCashGain = netCashFromSale - results.totalInvested
  const commPct = form.listing_agent_pct + (form.seller_pays_buyers ? form.buyers_agent_pct : 0)
  const concessions = form.buyer_credit + form.repair_credit
  const today = new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })

  function handleCopy() {
    const text = generateReportText(results, taxResults, taxState, form, property, capitalImprovements, currentLoanBalance, effectiveDepr, operatingData, originalLoanBalance)
    navigator.clipboard.writeText(text).then(() => {
      setToastVisible(true)
      setTimeout(() => setToastVisible(false), 2000)
    }).catch(() => {})
  }

  return (
    <div className="relative">
      {/* Toast */}
      {toastVisible && (
        <div className="fixed bottom-24 left-1/2 -translate-x-1/2 z-50 bg-[var(--bg-elevated)] border border-[var(--border)] rounded-lg px-4 py-2.5 text-[13px] text-[var(--positive)] font-medium flex items-center gap-2 shadow-xl pointer-events-none print:hidden">
          <IconCheck size={14} />
          Report copied to clipboard
        </div>
      )}

      {/* Action buttons */}
      <div className="flex gap-2 justify-end mb-3 print:hidden">
        <button
          onClick={handleCopy}
          className="flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-transparent px-3 py-1.5 text-[13px] text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] transition-colors duration-150"
        >
          <IconClipboard size={14} style={{ color: 'var(--accent)' }} />
          Copy report
        </button>
        <button
          onClick={() => window.print()}
          className="flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-transparent px-3 py-1.5 text-[13px] text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] transition-colors duration-150"
        >
          <IconPrinter size={14} style={{ color: 'var(--accent)' }} />
          Print
        </button>
      </div>

      {/* Document */}
      <div id="sale-report" className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-xl px-9 py-8 print:border-0 print:rounded-none print:px-4 print:py-0">

        {/* Print-only confidential header */}
        <div className="hidden print:block text-center text-[9pt] font-bold border-b-2 border-black pb-2 mb-5 tracking-widest uppercase">
          Confidential — For CPA Use
        </div>

        {/* Document header */}
        <div className="flex justify-between items-start pb-4 border-b border-[var(--border)]">
          <div>
            <p className="text-[16px] font-semibold text-[var(--text-primary)]">{property.name}</p>
            <p className="text-[13px] text-[var(--text-muted)] mt-0.5">Sale Analysis</p>
          </div>
          <p className="text-[12px] text-[var(--text-muted)] mt-0.5 shrink-0">{today}</p>
        </div>

        {/* ── SECTION 1: SALE TRANSACTION ── */}
        <DocSectionTitle className="mt-5">Section 1 — Sale Transaction</DocSectionTitle>
        <DocRow label="Sale price" value={formatUSD(results.salePrice)} positive />
        <DocRow label={`Commission (${commPct.toFixed(1)}%)`} value={`−${formatUSD(results.listingFee + results.buyerFee)}`} negative />
        <DocRow label="Transfer tax" value={`−${formatUSD(results.transferTax)}`} negative />
        <DocRow label="Title & escrow" value={`−${formatUSD(form.title_escrow_fee)}`} negative />
        {form.home_warranty_offer > 0 && <DocRow label="Home warranty" value={`−${formatUSD(form.home_warranty_offer)}`} negative />}
        {concessions > 0 && <DocRow label="Buyer concessions" value={`−${formatUSD(concessions)}`} negative />}
        {results.totalPrep > 0 && <DocRow label="Preparation" value={`−${formatUSD(results.totalPrep)}`} negative />}
        <DocSubtotal label="Total selling costs" value={`−${formatUSD(results.allCosts)}`} negative />
        <DocRow label="Loan payoff" value={`−${formatUSD(currentLoanBalance)}`} negative />
        <div className="flex justify-between items-baseline pt-2.5 mt-1 border-t-2 border-[var(--border)]">
          <span className="text-[15px] font-bold text-[var(--text-primary)]">Net cash before tax</span>
          <span className={cn('text-[15px] font-bold tabular-nums', results.grossProceeds >= 0 ? 'text-[var(--positive)]' : 'text-[var(--negative)]')}>
            {formatUSD(results.grossProceeds)}
          </span>
        </div>

        {/* Tax breakdown — within Section 1 */}
        {!taxState.includeTax && (
          <p className="text-[12px] text-[var(--text-muted)] mt-3 py-1">
            Enable Capital Gains Tax in the settings panel to see tax impact.
          </p>
        )}
        {taxState.includeTax && taxResults.noTaxOwed && (
          <div className="rounded-lg bg-[var(--positive-soft)] border border-[var(--positive)]/30 px-4 py-3 mt-3">
            <p className="text-[13px] text-[var(--positive)] font-medium">No capital gains tax owed — costs exceed gain.</p>
          </div>
        )}
        {taxState.includeTax && !taxResults.noTaxOwed && (
          <div className="mt-4 space-y-4">
            <p className="text-[10px] font-semibold tracking-[0.08em] uppercase text-[var(--text-muted)]">Tax Breakdown</p>
            {/* Federal */}
            <div>
              <p className="text-[10px] font-semibold tracking-[0.07em] uppercase text-[var(--text-muted)] mb-2">Federal Tax</p>
              <div className="pl-3 border-l-2 border-[var(--border-subtle)]">
                {federalTaxLines(taxResults, taxState).map((x) => (
                  <DocRow
                    key={x.label}
                    label={x.label}
                    value={x.saving ? `+${formatUSD(x.amount)}` : x.amount > 0 ? `−${formatUSD(x.amount)}` : '$0'}
                    negative={!x.saving && x.amount > 0}
                    positive={x.saving}
                  />
                ))}
              </div>
              <DocSubtotal label="Federal total" value={`−${formatUSD(taxResults.totalTax - taxResults.stateTax)}`} negative />
            </div>
            {/* State */}
            <div>
              <p className="text-[10px] font-semibold tracking-[0.07em] uppercase text-[var(--text-muted)] mb-2">{stateTaxLabel(taxState)}</p>
              {taxState.stateTaxRate > 0 ? (
                <>
                  <div className="pl-3 border-l-2 border-[var(--border-subtle)]">
                    <DocRow
                      label={stateTaxLine(taxResults, taxState)?.label ?? ""}
                      value={`−${formatUSD(taxResults.caGainTax)}`}
                      negative
                    />
                    <DocNote>States tax the whole gain at one rate, with no separate recapture rate</DocNote>
                  </div>
                  <DocSubtotal label="State total" value={`−${formatUSD(taxResults.caGainTax)}`} negative />
                </>
              ) : (
                <DocNote>No state income tax on this gain</DocNote>
              )}
            </div>
            {/* Total + filing */}
            <div className="pt-3 border-t-2 border-[var(--border)]">
              <div className="flex justify-between items-baseline">
                <span className="text-[15px] font-bold text-[var(--text-primary)]">Total estimated tax</span>
                <span className="text-[15px] font-bold text-[var(--negative)] tabular-nums">
                  −{formatUSD(taxResults.totalTax)}
                </span>
              </div>
              <div className="flex flex-wrap gap-x-5 mt-1.5">
                <span className="text-[12px] text-[var(--text-muted)]">
                  Filing: {taxState.filingStatus === 'MFJ' ? 'Married Filing Jointly' : 'Single / HOH'}
                </span>
                {taxState.estimatedIncome > 0 ? (
                  <span className="text-[12px] text-[var(--text-muted)]">Base income: {formatUSD(taxState.estimatedIncome)}</span>
                ) : (
                  <span className="text-[12px] text-[var(--accent)]">Enter income for accurate bracket</span>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Net cash after tax — end of Section 1 */}
        {taxState.includeTax && (
          <div className="flex justify-between items-baseline pt-2.5 mt-3 border-t-2 border-[var(--border)]">
            <span className="text-[15px] font-bold text-[var(--text-primary)]">Net cash after tax</span>
            <span className={cn('text-[15px] font-bold tabular-nums', taxResults.netCashAfterTax >= 0 ? 'text-[var(--positive)]' : 'text-[var(--negative)]')}>
              {formatUSD(taxResults.netCashAfterTax)}
            </span>
          </div>
        )}

        <DocDivider />

        {/* ── SECTION 2: CASH POSITION ── */}
        <DocSectionTitle>Section 2 — Cash Position</DocSectionTitle>
        <DocRow
          label={taxState.includeTax ? 'Net cash after tax' : 'Net cash before tax'}
          value={formatUSD(netCashFromSale)}
          positive={netCashFromSale >= 0}
          negative={netCashFromSale < 0}
        />
        <div className="space-y-0.5">
          <DocRow label="− Down payment" value={`−${formatUSD(property.down_payment)}`} />
          {(property.closing_costs ?? 0) > 0 && (
            <DocRow label="− Purchase closing costs" value={`−${formatUSD(property.closing_costs ?? 0)}`} />
          )}
          {capitalImprovements > 0 && (
            <DocRow label="− Capital improvements" value={`−${formatUSD(capitalImprovements)}`} />
          )}
          {results.principalPaid > 0 && (
            <DocRow label="− Principal paid down (scheduled + extra)" value={`−${formatUSD(results.principalPaid)}`} />
          )}
          {Math.abs(results.refinanceAdded) >= 1 && (
            <DocRow
              label={results.refinanceAdded > 0 ? '+ Added to the loan at refinance' : '− Paid down at refinance'}
              value={`${results.refinanceAdded > 0 ? '+' : '−'}${formatUSD(Math.abs(results.refinanceAdded))}`}
            />
          )}
          {results.refinanceCosts > 0 && (
            <DocRow label="− Refinance closing costs" value={`−${formatUSD(results.refinanceCosts)}`} />
          )}
        </div>
        <DocNote>Principal is cash you paid in. The lower loan payoff at sale gives it back, so it isn&apos;t a gain.</DocNote>
        <div className={cn('rounded-lg px-5 py-4 mt-3', incrementalCashGain >= 0 ? 'bg-[var(--positive-soft)]' : 'bg-[var(--negative-soft)]')}>
          <div className="flex justify-between items-baseline">
            <span className="text-[12px] font-semibold tracking-[0.06em] uppercase text-[var(--text-secondary)]">
              Incremental Cash Gain
            </span>
            <span className={cn('text-[26px] font-extrabold tracking-tight tabular-nums', incrementalCashGain >= 0 ? 'text-[var(--positive)]' : 'text-[var(--negative)]')}>
              {formatUSD(incrementalCashGain)}
            </span>
          </div>
        </div>
        <p className="text-[11px] text-[var(--text-muted)] leading-relaxed mt-2">
          Cash returned above everything you put in. Does not include rental income or operating cash flows earned during ownership.
        </p>

        <DocDivider />

        {/* ── SECTION 3: RENTAL PERFORMANCE ── */}
        <DocSectionTitle>Section 3 — Rental Performance</DocSectionTitle>
        <div className="flex items-center gap-1.5 mb-3">
          <span className="text-[10px] font-semibold tracking-[0.06em] uppercase rounded px-1.5 py-0.5 bg-[var(--positive-soft)] text-[var(--positive)]">
            From your records
          </span>
        </div>
        <DocRow
          label="Gross rental income (all years)"
          value={formatUSD(operatingData.totalRentalIncome)}
          positive={operatingData.totalRentalIncome > 0}
        />
        <div className="mt-2 mb-1">
          <p className="text-[10px] font-semibold tracking-[0.07em] uppercase text-[var(--text-muted)] mb-1.5">Operating Expenses</p>
          <div className="pl-3 border-l-2 border-[var(--border-subtle)] space-y-0.5">
            <DocRow
              label="Regular expenses"
              value={`−${formatUSD(operatingData.regularOperatingExpenses)}`}
              negative={operatingData.regularOperatingExpenses > 0}
            />
            <DocRow
              label="Mortgage interest"
              value={`−${formatUSD(operatingData.totalInterestPaid)}`}
              negative={operatingData.totalInterestPaid > 0}
            />
          </div>
        </div>
        <DocSubtotal
          label="Total expenses"
          value={`−${formatUSD(operatingData.totalOperatingExpenses)}`}
          negative={operatingData.totalOperatingExpenses > 0}
        />
        <div className="flex justify-between items-baseline pt-3 mt-2 border-t-2 border-[var(--border)]">
          <span className="text-[15px] font-bold text-[var(--text-primary)]">True operating CF</span>
          <span className={cn('text-[15px] font-bold tabular-nums ml-4', operatingData.operatingCF >= 0 ? 'text-[var(--positive)]' : 'text-[var(--negative)]')}>
            {formatUSD(operatingData.operatingCF)}
          </span>
        </div>
        <div className="rounded-lg bg-[var(--bg-elevated)] px-4 py-3 mt-3">
          <p className="text-[12px] text-[var(--text-secondary)] leading-snug">
            Principal and capital improvements are counted once, as cash invested in Section 2. Escrow refunds aren&apos;t income. Mortgage interest is a real cash expense.
          </p>
        </div>
        {/* Interest data quality */}
        {operatingData.estimatedInterestYears.length > 0 ? (
          <div className="rounded-lg border border-[var(--accent-border)] bg-[var(--accent-soft)] px-4 py-3 mt-3">
            <p className="text-[12px] font-medium text-[var(--accent)] leading-snug">
              ⚠ Interest estimated from schedule for: {operatingData.estimatedInterestYears.join(', ')}. Enter 1098 data for verified figures.
            </p>
          </div>
        ) : operatingData.allInterestVerified ? (
          <div className="rounded-lg bg-[var(--positive-soft)] border border-[var(--positive)]/30 px-4 py-2.5 mt-3">
            <p className="text-[12px] font-medium text-[var(--positive)]">✓ Based on verified 1098 interest figures</p>
          </div>
        ) : null}
        {/* Missing transaction years */}
        {operatingData.missingYears.length > 0 && (
          <div className="rounded-lg border border-[var(--accent-border)] bg-[var(--accent-soft)] px-4 py-3 mt-3">
            <p className="text-[12px] font-medium text-[var(--accent)] leading-snug">
              ⚠ Transaction data incomplete for {operatingData.missingYears.join(', ')}. Enter transactions for a complete picture.
            </p>
            <div className="flex flex-wrap gap-2 mt-2">
              {operatingData.missingYears.map((y) => (
                <Link
                  key={y}
                  href={`/transactions/${y}?propertyId=${property.id}`}
                  className="text-[12px] text-[var(--accent)] underline decoration-[var(--accent)]/40 underline-offset-2 hover:opacity-80 transition-opacity"
                >
                  Add {y} data →
                </Link>
              ))}
            </div>
          </div>
        )}

        <DocDivider />

        {/* ── SECTION 4: EQUITY CONTEXT ── */}
        <DocSectionTitle>Section 4 — Equity Context</DocSectionTitle>
        <p className="text-[10px] font-semibold tracking-[0.07em] uppercase text-[var(--text-muted)] mb-3">Equity Built via Mortgage</p>
        <DocRow label="Original loan" value={formatUSD(originalLoanBalance)} />
        {Math.abs(results.refinanceAdded) >= 1 && (
          <DocRow
            label={results.refinanceAdded > 0 ? 'Added at refinance' : 'Paid down at refinance'}
            value={`${results.refinanceAdded > 0 ? '+' : '−'}${formatUSD(Math.abs(results.refinanceAdded))}`}
          />
        )}
        <DocRow label="Current payoff" value={`−${formatUSD(currentLoanBalance)}`} negative />
        <DocSubtotal
          label="Principal paid down"
          value={formatUSD(results.principalPaid)}
          positive={results.principalPaid > 0}
        />
        <div className="rounded-lg bg-[var(--bg-elevated)] px-4 py-3 mt-3">
          <p className="text-[12px] text-[var(--text-secondary)] leading-snug">
            You paid this principal out of pocket, so it&apos;s counted as cash invested in Section 2. The lower payoff at sale returns it.
          </p>
        </div>

        <DocDivider />

        {/* ── TOTAL ECONOMIC GAIN ── */}
        {(() => {
          const totalEconomicGain = incrementalCashGain + operatingData.operatingCF
          const totalReturnPct = results.totalInvested > 0 ? (totalEconomicGain / results.totalInvested) * 100 : 0
          const annualizedPct = results.totalInvested > 0 && results.yearsOwned > 0
            ? (Math.pow(Math.max(0.0001, (results.totalInvested + totalEconomicGain) / results.totalInvested), 1 / results.yearsOwned) - 1) * 100
            : 0
          return (
            <>
              <DocSectionTitle>Total Economic Gain</DocSectionTitle>
              <DocRow
                label={taxState.includeTax ? 'Sale gain (after tax)' : 'Sale gain (before tax)'}
                value={formatUSD(incrementalCashGain)}
                positive={incrementalCashGain >= 0}
                negative={incrementalCashGain < 0}
              />
              <DocRow
                label="Operating CF (after interest)"
                value={formatUSD(operatingData.operatingCF)}
                positive={operatingData.operatingCF >= 0}
                negative={operatingData.operatingCF < 0}
              />
              <div className={cn('rounded-lg px-5 py-4 mt-3', totalEconomicGain >= 0 ? 'bg-[var(--positive-soft)]' : 'bg-[var(--negative-soft)]')}>
                <div className="flex justify-between items-baseline mb-3">
                  <span className="text-[12px] font-semibold tracking-[0.06em] uppercase text-[var(--text-secondary)]">Total</span>
                  <span className={cn('text-[26px] font-extrabold tracking-tight tabular-nums', totalEconomicGain >= 0 ? 'text-[var(--positive)]' : 'text-[var(--negative)]')}>
                    {formatUSD(totalEconomicGain)}
                  </span>
                </div>
                <div className="space-y-1 border-t border-[var(--border-subtle)] pt-2.5">
                  <div className="flex justify-between text-[13px]">
                    <span className="text-[var(--text-secondary)]">On {formatUSD(results.totalInvested)} invested</span>
                    <span className={cn('font-semibold tabular-nums', totalReturnPct >= 0 ? 'text-[var(--positive)]' : 'text-[var(--negative)]')}>
                      {totalReturnPct.toFixed(1)}%
                    </span>
                  </div>
                  <div className="flex justify-between text-[13px]">
                    <span className="text-[var(--text-secondary)]">Annualized</span>
                    <span className={cn('font-semibold tabular-nums', annualizedPct >= 0 ? 'text-[var(--positive)]' : 'text-[var(--negative)]')}>
                      {annualizedPct.toFixed(1)}%/yr
                    </span>
                  </div>
                </div>
              </div>
              <p className="text-[11px] text-[var(--text-muted)] leading-relaxed mt-2">
                Total = {taxState.includeTax ? 'after-tax' : 'pre-tax'} sale proceeds − everything you put in (down payment, closing costs, improvements, principal) + rent − expenses − interest. Each dollar is counted once.
              </p>
            </>
          )
        })()}

        <DocDivider />

        {/* Cost Basis — for CPA reference */}
        <DocSectionTitle>Cost Basis (For CPA Reference)</DocSectionTitle>
        <DocRow label="Purchase price" value={formatUSD(property.purchase_price)} />
        {(property.closing_costs ?? 0) > 0 && (
          <DocRow label="+ Buying closing costs" value={formatUSD(property.closing_costs ?? 0)} />
        )}
        {capitalImprovements > 0 && (
          <DocRow label="+ Capital improvements" value={formatUSD(capitalImprovements)} />
        )}
        <DocRow label="− Accumulated depreciation" value={`−${formatUSD(effectiveDepr)}`} negative />
        <DocSubtotal label="Adjusted cost basis" value={formatUSD(taxResults.adjustedCostBasis)} />
        <div className="mt-3">
          <DocRow label="Taxable gain" value={formatUSD(Math.max(0, taxResults.taxableGain))} positive={taxResults.taxableGain > 0} />
          <DocNote>
            {formatUSD(results.salePrice)} − {formatUSD(results.allCosts)} selling costs − {formatUSD(taxResults.adjustedCostBasis)} adjusted basis
          </DocNote>
        </div>

        <DocDivider />

        {/* Break-Even */}
        {(() => {
          const be = breakEvenPrices(form, taxState, currentLoanBalance, results.totalInvested, taxResults.adjustedCostBasis, effectiveDepr, operatingData.operatingCF)
          const atInvestment = be.investment
          const at50k        = be.profit50k
          return (
            <>
              <DocSectionTitle>Break-Even Analysis (after tax)</DocSectionTitle>
              <p className="text-[11px] text-[var(--text-muted)] mb-3 leading-snug">
                Sale prices needed to achieve each goal after paying federal and state tax
              </p>

              {/* Row 1: Cover loan + costs — no gain = no tax, stays pre-tax */}
              <DocRow
                label="Cover loan + selling costs"
                value={formatUSD(results.breakEvenLoan)}
                positive={results.salePrice >= results.breakEvenLoan}
              />
              <DocNote>No gain at this price — no tax owed</DocNote>
              {results.salePrice >= results.breakEvenLoan && <DocNote>✓ Covered at current price</DocNote>}

              {/* Row 2: Break even on investment */}
              <div className="mt-3">
                <DocRow
                  label="Break even on investment (after tax)"
                  value={`~${formatUSD(atInvestment)}`}
                  positive={results.salePrice >= atInvestment}
                />
                <DocNote>Pre-tax equivalent: {formatUSD(results.breakEvenInvestment)}</DocNote>
                {results.salePrice >= atInvestment && <DocNote>✓ Covered at current price</DocNote>}
              </div>

              {/* Row 3: Make $50K profit */}
              <div className="mt-3">
                <DocRow
                  label="Make $50K profit (after tax)"
                  value={`~${formatUSD(at50k)}`}
                  positive={results.salePrice >= at50k}
                />
                <DocNote>Pre-tax equivalent: {formatUSD(results.breakEven50k)}</DocNote>
                {results.salePrice >= at50k && <DocNote>✓ Covered at current price</DocNote>}
              </div>
              {operatingData.operatingCF !== 0 && (
                <DocNote>
                  These count {formatUSD(operatingData.operatingCF)} of rent kept so far (after costs and interest).
                </DocNote>
              )}
            </>
          )
        })()}

        {/* Disclaimer */}
        <div className="border-t border-[var(--border-subtle)] mt-6 pt-4">
          <p className="text-[11px] text-[var(--text-muted)] italic leading-relaxed">
            Estimate for planning purposes only. Actual taxes depend on your complete tax situation.
            Consult a CPA for accurate tax advice.
          </p>
        </div>
      </div>
    </div>
  )
}

function StateTaxPicker({ taxState, onChange }: {
  taxState: TaxState
  onChange: (patch: Partial<TaxState>) => void
}) {
  const info = stateInfo(taxState.stateCode)
  return (
    <div>
      <label className="text-[12px] font-medium text-[var(--text-secondary)] block mb-1.5">
        State where you&apos;ll owe income tax
      </label>
      <div className="flex gap-2 items-start">
        <select
          value={taxState.stateCode ?? ''}
          onChange={(e) => {
            const code = e.target.value || null
            onChange({ stateCode: code, stateTaxRate: defaultStateRate(code) })
          }}
          className="flex-1 min-w-0 bg-[var(--bg-input)] border border-[var(--border)] rounded-lg px-2.5 py-2 text-[13px] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)] transition-all"
        >
          <option value="">Pick a state…</option>
          {STATE_TAX.map((st) => (
            <option key={st.code} value={st.code}>{st.name}</option>
          ))}
        </select>
        <div className="relative w-24 shrink-0">
          <input
            type="number"
            min={0} max={20} step={0.1}
            value={taxState.stateTaxRate}
            onChange={(e) => onChange({ stateTaxRate: Math.min(20, Math.max(0, parseFloat(e.target.value) || 0)) })}
            aria-label="State tax rate"
            className="w-full bg-[var(--bg-input)] border border-[var(--border)] rounded-lg pr-6 pl-2.5 py-2 text-[13px] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)] transition-all text-right"
          />
          <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--text-muted)] text-[12px]">%</span>
        </div>
      </div>
      <p className={cn('text-[11px] mt-1.5 leading-snug', info ? 'text-[var(--text-muted)]' : 'text-[var(--accent)]')}>
        {info
          ? `${stateRateHint(info)} City or county income tax is not included.`
          : 'Pick your state, or type your rate. No state tax is applied until you do.'}
      </p>
    </div>
  )
}

function TaxLineRows({ lines }: { lines: TaxLine[] }) {
  return (
    <>
      {lines.map((x) => (
        <div key={x.label} className="flex justify-between gap-3 mb-1.5">
          <span className="text-[var(--text-secondary)]">{x.label}</span>
          <span className={cn(
            'font-medium tabular-nums shrink-0',
            x.saving ? 'text-[var(--positive)]' : x.amount > 0 ? 'text-[var(--negative)]' : 'text-[var(--text-muted)]',
          )}>
            {x.display ?? (x.saving ? `+${formatUSD(x.amount)}` : x.amount > 0 ? `−${formatUSD(x.amount)}` : '$0')}
          </span>
        </div>
      ))}
    </>
  )
}

function longDate(d: string): string {
  return new Date(d + 'T12:00:00').toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })
}

// For a home the owner lived in before renting it out: whether a sale today gets
// the home-sale exclusion, how long it lasts, and a switch to leave it out.
function HomeSaleExclusionPanel({ taxState, onChange }: {
  taxState: TaxState
  onChange: (patch: Partial<TaxState>) => void
}) {
  const hs = taxState.homeSale
  if (!hs) return null
  const ex = homeSaleExclusion(hs, new Date(), taxState.filingStatus)
  const years = (ex.daysLivedInWindow / 365.25).toFixed(1)
  return (
    <div className="pt-1 space-y-2">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[12px] font-medium text-[var(--text-secondary)]">Home-sale exclusion</p>
          <p className="text-[11px] text-[var(--text-muted)] mt-0.5 leading-snug">
            You lived here until {longDate(hs.rental_start_date)}.{' '}
            {ex.eligible
              ? <>A sale today qualifies: you lived here {years} of the last 5 years, so up to {formatUSD(ex.cap)} of gain is tax-free. Sell by {longDate(ex.lastDayToSell)} to keep it.</>
              : ex.lastDayToSell
                ? <>A sale today doesn&apos;t qualify, because the 2 years you lived here are no longer within the last 5 (the last day was {longDate(ex.lastDayToSell)}).</>
                : <>A sale doesn&apos;t qualify, because you lived here less than 2 years.</>}
          </p>
        </div>
        <Toggle checked={hs.apply} onChange={() => onChange({ homeSale: { ...hs, apply: !hs.apply } })} />
      </div>
      <p className="text-[11px] text-[var(--text-muted)] leading-snug">
        The depreciation part of the gain is still taxed. Turn this off if you used the exclusion on another home in the 2 years before this sale
        {taxState.filingStatus === 'MFJ' ? '. The $500,000 limit needs both of you to have lived here 2 years; if only one did, it\'s $250,000.' : '.'}
      </p>
    </div>
  )
}

function CapGainsTaxCard({
  results, taxState, taxResults, deprYears, property, capitalImprovementTxns, hasPrice,
  onTaxToggle, onTaxTabChange, onTaxStateChange,
}: {
  results: CalcResults
  taxState: TaxState
  taxResults: TaxResults
  deprYears: number[]
  property: Property
  capitalImprovementTxns: Transaction[]
  hasPrice: boolean
  onTaxToggle: () => void
  onTaxTabChange: (tab: 'estimate' | 'custom') => void
  onTaxStateChange: (patch: Partial<TaxState>) => void
}) {
  const [deprOpen, setDeprOpen] = useState(false)
  const capitalImprovements = capitalImprovementTxns.reduce((s, t) => s + t.amount, 0)
  const [capImprovOpen, setCapImprovOpen] = useState(false)

  return (
    <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] overflow-hidden">
      {/* Header — always visible */}
      <div
        className="px-6 py-4 flex items-center justify-between cursor-pointer hover:bg-[var(--bg-elevated)] transition-colors duration-150"
        onClick={onTaxToggle}
      >
        <div className="flex items-start gap-3">
          <IconReceiptTax size={20} style={{ color: 'var(--accent)', marginTop: 2 }} />
          <div>
            <p className="text-[15px] font-medium text-[var(--text-primary)]">Capital Gains Tax</p>
            <p className="text-[12px] text-[var(--text-muted)] mt-0.5">
              See after-tax proceeds · Includes federal recapture and state tax
            </p>
          </div>
        </div>
        <button
          onClick={(e) => { e.stopPropagation(); onTaxToggle() }}
          className={cn(
            'shrink-0 text-[13px] px-4 py-1.5 rounded-full border transition-all duration-150',
            taxState.includeTax
              ? 'bg-[var(--accent-soft)] border-[var(--accent-border)] text-[var(--accent)]'
              : 'bg-[var(--bg-elevated)] border-[var(--border)] text-[var(--text-secondary)]',
          )}
        >
          {taxState.includeTax ? 'Hide' : 'Calculate'}
        </button>
      </div>

      {/* Expanded content */}
      <div className={cn(
        'overflow-hidden transition-[max-height] duration-300 ease-in-out',
        taxState.includeTax ? 'max-h-[3000px]' : 'max-h-0',
      )}>
        <div className="px-6 pb-6 pt-2 space-y-4 border-t border-[var(--border-subtle)]">

          {/* Depreciation input */}
          <DepreciationInput
            mode={taxState.deprMode}
            total={taxState.deprTotal}
            perYear={taxState.deprPerYear}
            years={deprYears}
            formulaTotal={results.totalDepreciation}
            onModeChange={(m) => onTaxStateChange({ deprMode: m })}
            onTotalChange={(v) => onTaxStateChange({ deprTotal: v })}
            onPerYearChange={(year, v) => onTaxStateChange({
              deprPerYear: { ...taxState.deprPerYear, [year]: v },
            })}
          />

          {/* Filing status + income — visible in both tabs */}
          <div className="rounded-lg bg-[var(--bg-elevated)] px-4 py-4 space-y-3">
            <p className="text-[11px] font-semibold tracking-[0.08em] uppercase text-[var(--text-muted)]">
              Your Tax Situation
            </p>
            <div>
              <label className="text-[12px] font-medium text-[var(--text-secondary)] block mb-1.5">
                Filing status
              </label>
              <div className="flex gap-2">
                {(['MFJ', 'single'] as const).map((fs) => (
                  <button
                    key={fs}
                    onClick={() => onTaxStateChange({ filingStatus: fs })}
                    className={cn(
                      'px-4 py-1.5 rounded-full text-[12px] font-medium transition-all duration-150',
                      taxState.filingStatus === fs
                        ? 'bg-[var(--accent)] text-[#0F0E0D]'
                        : 'bg-[var(--bg-input)] text-[var(--text-muted)] border border-[var(--border)]',
                    )}
                  >
                    {fs === 'MFJ' ? 'Married Filing Jointly' : 'Single / HOH'}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className="text-[12px] font-medium text-[var(--text-secondary)] block mb-1">
                Your taxable income before this sale — from last year&apos;s 1040 line 15
              </label>
              <p className="text-[11px] text-[var(--text-muted)] mb-1.5 leading-snug">
                Used to determine your capital gains bracket ({new Date().getFullYear()} 0% rate tops out at {formatUSD(zeroRateCeiling(new Date().getFullYear(), taxState.filingStatus))} for {taxState.filingStatus === 'MFJ' ? 'married filing jointly' : 'single filers'}).
              </p>
              <MoneyInput
                value={taxState.estimatedIncome}
                onChange={(v) => onTaxStateChange({ estimatedIncome: v })}
                placeholder="0"
              />
              {taxState.estimatedIncome > 0 ? (
                <p className="text-[11px] text-[var(--text-muted)] mt-1.5">
                  {`${formatUSD(Math.max(0, zeroRateCeiling(new Date().getFullYear(), taxState.filingStatus) - taxState.estimatedIncome))} of headroom before 15% bracket`}
                </p>
              ) : (
                <p className="text-[11px] text-[var(--accent)] mt-1.5">
                  Enter your income for your real rates. Until then this uses 25% on depreciation and 15% on the rest, with no 3.8% tax.
                </p>
              )}
            </div>
            <div>
              <label className="text-[12px] font-medium text-[var(--text-secondary)] block mb-1">
                Past rental losses you couldn&apos;t deduct
              </label>
              <p className="text-[11px] text-[var(--text-muted)] mb-1.5 leading-snug">
                The carryover on Form 8582 from your last return. Selling the whole property frees these losses to offset this year&apos;s income. Leave at 0 if you have none.
              </p>
              <MoneyInput
                value={taxState.suspendedLosses}
                onChange={(v) => onTaxStateChange({ suspendedLosses: v })}
                placeholder="0"
              />
            </div>
            <StateTaxPicker taxState={taxState} onChange={onTaxStateChange} />
            <HomeSaleExclusionPanel taxState={taxState} onChange={onTaxStateChange} />
          </div>

          {/* Tab selector */}
          <div className="flex rounded-lg bg-[var(--bg-elevated)] p-1 gap-1">
            {(['estimate', 'custom'] as const).map((tab) => (
              <button
                key={tab}
                onClick={() => onTaxTabChange(tab)}
                className={cn(
                  'flex-1 py-2 rounded-md text-[13px] font-medium transition-all duration-150',
                  taxState.activeTab === tab
                    ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]',
                )}
              >
                {tab === 'estimate' ? 'Use estimate' : 'Use my rate'}
              </button>
            ))}
          </div>

          {/* Tab A — Auto estimate */}
          {taxState.activeTab === 'estimate' && (
            <div className="space-y-4">

              {/* Cost basis */}
              <div className="rounded-lg bg-[var(--bg-elevated)] px-4 py-3 space-y-1.5 text-[12px]">
                <div className="flex justify-between">
                  <span className="text-[var(--text-secondary)]">Purchase price</span>
                  <span className="text-[var(--text-primary)] tabular-nums">{formatUSD(property.purchase_price)}</span>
                </div>
                {(property.closing_costs ?? 0) > 0 && (
                  <div className="flex justify-between">
                    <span className="text-[var(--text-secondary)]">+ Buying closing costs</span>
                    <span className="text-[var(--text-primary)] tabular-nums">{formatUSD(property.closing_costs)}</span>
                  </div>
                )}
                {capitalImprovements > 0 && (
                  <div>
                    <button
                      onClick={() => setCapImprovOpen((v) => !v)}
                      className="w-full flex justify-between items-center"
                    >
                      <span className="text-[var(--text-secondary)]">+ Capital improvements</span>
                      <span className="flex items-center gap-1">
                        <span className="text-[var(--text-primary)] tabular-nums">{formatUSD(capitalImprovements)}</span>
                        {capImprovOpen ? <IconChevronUp size={11} className="text-[var(--text-muted)]" /> : <IconChevronDown size={11} className="text-[var(--text-muted)]" />}
                      </span>
                    </button>
                    {capImprovOpen && (
                      <div className="mt-1 ml-2 border-l border-[var(--border-subtle)] pl-2.5 space-y-1">
                        {capitalImprovementTxns.map((t) => (
                          <div key={t.id} className="flex justify-between">
                            <span className="text-[var(--text-muted)] truncate mr-2">
                              {t.date ? formatDateShort(t.date) : String(t.year)}
                              {t.notes ? ` · ${t.notes}` : ''}
                            </span>
                            <span className="text-[var(--text-muted)] tabular-nums shrink-0">{formatUSD(t.amount)}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-[var(--text-secondary)]">− Depreciation taken</span>
                  <span className="text-[var(--negative)] tabular-nums">−{formatUSD(taxResults.effectiveDepreciation)}</span>
                </div>
                <div className="flex justify-between pt-1.5 border-t border-[var(--border-subtle)]">
                  <span className="text-[var(--text-secondary)] font-medium">Adjusted cost basis</span>
                  <span className="text-[var(--text-primary)] font-semibold tabular-nums">{formatUSD(taxResults.adjustedCostBasis)}</span>
                </div>
              </div>

              <div className="flex justify-between text-[13px]">
                <span className="text-[var(--text-secondary)]">Taxable gain</span>
                <span className={cn(
                  'font-medium tabular-nums',
                  hasPrice && taxResults.taxableGain > 0 ? 'text-[var(--text-primary)]' : 'text-[var(--positive)]',
                )}>
                  {hasPrice ? formatUSD(Math.max(0, taxResults.taxableGain)) : '—'}
                </span>
              </div>

              {taxResults.noTaxOwed ? (
                <div className="rounded-lg bg-[var(--positive-soft)] border border-[var(--positive)]/30 px-4 py-3">
                  <p className="text-[13px] text-[var(--positive)] font-medium">
                    No capital gains tax owed — your costs exceed your gain.
                  </p>
                </div>
              ) : (
                <>
                  {/* Tax breakdown */}
                  <div className="rounded-lg bg-[var(--bg-elevated)] px-4 py-3 space-y-0 text-[13px]">

                    {/* Federal tax */}
                    <p className="text-[10px] font-semibold tracking-[0.08em] uppercase text-[var(--text-muted)] mb-2">Federal Tax</p>
                    {hasPrice ? (
                      <TaxLineRows lines={federalTaxLines(taxResults, taxState)} />
                    ) : (
                      <p className="text-[12px] text-[var(--text-muted)] mb-1.5">Enter a sale price to see the tax.</p>
                    )}

                    {/* State tax */}
                    <div className="pt-2 mt-2 border-t border-[var(--border-subtle)]">
                      <p className="text-[10px] font-semibold tracking-[0.08em] uppercase text-[var(--text-muted)] mb-2">{stateTaxLabel(taxState)}</p>
                      {hasPrice && stateTaxLine(taxResults, taxState) && (
                        <TaxLineRows lines={[stateTaxLine(taxResults, taxState)!]} />
                      )}
                      <p className="text-[11px] text-[var(--text-muted)] leading-snug">
                        {taxState.stateTaxRate > 0
                          ? 'States tax the whole gain as ordinary income. Change the state or rate above.'
                          : 'No state income tax on this gain. Change the state above.'}
                      </p>
                    </div>

                    <div className="flex justify-between pt-3 mt-3 border-t border-[var(--border)]">
                      <span className="font-semibold text-[var(--text-secondary)]">Total estimated tax</span>
                      <span className="text-[var(--negative)] font-semibold tabular-nums">
                        {hasPrice ? `−${formatUSD(taxResults.totalTax)}` : '—'}
                      </span>
                    </div>
                  </div>

                  {/* Formula helper */}
                  <button
                    onClick={() => setDeprOpen((v) => !v)}
                    className="w-full flex items-center justify-between text-left py-1"
                  >
                    <span className="text-[12px] text-[var(--accent)] hover:opacity-80 transition-opacity">
                      How is the formula estimate calculated?
                    </span>
                    {deprOpen
                      ? <IconChevronUp size={13} className="text-[var(--accent)]" />
                      : <IconChevronDown size={13} className="text-[var(--accent)]" />
                    }
                  </button>
                  <div className={cn(
                    'overflow-hidden transition-[max-height] duration-200 ease-in-out',
                    deprOpen ? 'max-h-40' : 'max-h-0',
                  )}>
                    <div className="rounded-lg bg-[var(--bg-elevated)] px-4 py-3 text-[12px] text-[var(--text-secondary)] space-y-1 leading-relaxed">
                      <p>Depreciable basis: {formatUSD(results.depreciableBasis)} (building share {buildingPct(property)}% of price + closing costs, plus improvements)</p>
                      <p>÷ 27.5 years = {formatUSD(results.annualDepr)}/yr (IRS straight-line)</p>
                      <p>× {results.yearsOwned.toFixed(1)} years owned ≈ {formatUSD(results.totalDepreciation)} formula total</p>
                      <p className="text-[var(--text-muted)]">Per-year rows use the IRS mid-month convention for the first and last year.</p>
                    </div>
                  </div>
                </>
              )}

              <p className="text-[11px] text-[var(--text-muted)] leading-snug border-t border-[var(--border-subtle)] pt-3">
                ⚠ This is an estimate. Actual taxes depend on your total income, filing status, and prior depreciation claimed. Consult a CPA before selling.
              </p>
            </div>
          )}

          {/* Tab B — Custom rates */}
          {taxState.activeTab === 'custom' && (
            <div className="space-y-5">
              <div>
                <label className="text-[12px] font-medium text-[var(--text-secondary)] block mb-2">Capital gains rate</label>
                <RateInput
                  value={taxState.cgRate}
                  onChange={(v) => onTaxStateChange({ cgRate: v })}
                  helper="Common rates: 0%, 15%, 20% depending on your taxable income."
                />
              </div>
              <div>
                <label className="text-[12px] font-medium text-[var(--text-secondary)] block mb-2">Depreciation recapture rate</label>
                <RateInput
                  value={taxState.recaptureRate}
                  onChange={(v) => onTaxStateChange({ recaptureRate: v })}
                  helper="Usually 25% for real estate. Cannot exceed your ordinary income tax rate."
                />
              </div>
              {hasPrice && (
                <>
                  <div className="rounded-lg bg-[var(--bg-elevated)] px-4 py-3 space-y-2 text-[13px]">
                    <div className="flex justify-between pb-1.5 border-b border-[var(--border-subtle)]">
                      <span className="text-[var(--text-secondary)]">Taxable gain</span>
                      <span className="text-[var(--text-primary)] tabular-nums font-medium">{formatUSD(Math.max(0, taxResults.taxableGain))}</span>
                    </div>
                    <TaxLineRows lines={[
                      ...(taxResults.lossesUsed > 0 ? [{ label: 'Gain lowered by past rental losses', amount: 0, display: `−${formatUSD(taxResults.lossesUsed)} gain` }] : []),
                      { label: `Depreciation recapture (${taxState.recaptureRate}% on ${formatUSD(taxResults.recapturedAmount)})`, amount: taxResults.recaptureTax },
                      { label: `Capital gains (${taxState.cgRate}% on ${formatUSD(taxResults.remainingGain)})`, amount: taxResults.capitalGainsTax },
                      ...(stateTaxLine(taxResults, taxState) ? [{ ...stateTaxLine(taxResults, taxState)!, label: `${stateTaxLabel(taxState)}: ${stateTaxLine(taxResults, taxState)!.label}` }] : []),
                    ]} />
                    <div className="flex justify-between pt-2 border-t border-[var(--border-subtle)]">
                      <span className="font-semibold text-[var(--text-secondary)]">Total tax estimate</span>
                      <span className="text-[var(--negative)] font-semibold tabular-nums">−{formatUSD(taxResults.totalTax)}</span>
                    </div>
                  </div>
                </>
              )}
              <p className="text-[11px] text-[var(--text-muted)] leading-snug border-t border-[var(--border-subtle)] pt-3">
                Your own rates replace the bracket math, so the 3.8% net investment income tax is not added here.
                ⚠ This is an estimate. Actual taxes depend on your total income, filing status, and prior depreciation claimed. Consult a CPA before selling.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

// ── Keep renting vs sell now ─────────────────────────────────────────────────

function signedUSD(n: number): string {
  return `${n >= 0 ? '+' : '−'}${formatUSD(Math.abs(Math.round(n)))}`
}

function SmallNumberInput({ label, value, onChange, prefix, suffix, step = 1, max }: {
  label: string
  value: number
  onChange: (v: number) => void
  prefix?: string
  suffix?: string
  step?: number
  max?: number
}) {
  return (
    <label className="block">
      <span className="text-[11px] text-[var(--text-muted)] block mb-1">{label}</span>
      <span className="relative flex items-center">
        {prefix && <span className="absolute left-2.5 text-[var(--text-muted)] text-[12px] pointer-events-none">{prefix}</span>}
        <input
          type="number"
          min={0}
          max={max}
          step={step}
          value={value}
          onChange={(e) => {
            const v = Math.max(0, parseFloat(e.target.value) || 0)
            onChange(max !== undefined ? Math.min(max, v) : v)
          }}
          className={cn(
            'w-full bg-[var(--bg-input)] border border-[var(--border)] rounded-lg py-1.5 text-[13px] text-[var(--text-primary)] tabular-nums focus:outline-none focus:border-[var(--accent)] transition-all',
            prefix ? 'pl-6' : 'pl-2.5',
            suffix ? 'pr-12' : 'pr-2.5',
          )}
        />
        {suffix && <span className="absolute right-2.5 text-[var(--text-muted)] text-[11px] pointer-events-none">{suffix}</span>}
      </span>
    </label>
  )
}

function KeepVsSellPanel({ show, onToggle, a, onChange, basisYear }: {
  show: boolean
  onToggle: () => void
  a: KeepAssumptions
  onChange: (patch: Partial<KeepAssumptions>) => void
  basisYear: number | null
}) {
  return (
    <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-5 py-4 mb-5">
      <p className="text-[13px] font-medium text-[var(--text-primary)]">Rent until you sell</p>
      <p className="text-[12px] text-[var(--text-muted)] mt-0.5 leading-snug max-w-[460px]">
        Each year&apos;s profit counts the rent you keep until that sale, after these costs and your mortgage interest.
      </p>
      <div className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-3">
        <SmallNumberInput label="Rent per month" prefix="$" value={a.monthlyRent} onChange={(v) => onChange({ monthlyRent: v })} step={50} />
        <SmallNumberInput label="Costs per month, not the mortgage" prefix="$" value={a.monthlyCosts} onChange={(v) => onChange({ monthlyCosts: v })} step={25} />
        <SmallNumberInput label="Rent grows" suffix="%/yr" value={a.rentGrowthPct} onChange={(v) => onChange({ rentGrowthPct: v })} step={0.5} max={20} />
        <SmallNumberInput label="Costs grow" suffix="%/yr" value={a.costGrowthPct} onChange={(v) => onChange({ costGrowthPct: v })} step={0.5} max={20} />
      </div>
      <p className="text-[11px] text-[var(--text-muted)] leading-snug mt-2">
        {basisYear
          ? `Rent and costs start from your ${basisYear} records. Costs cover property tax, insurance, HOA, repairs and the like; mortgage interest and principal come from your loan schedule.`
          : 'Enter your expected rent and costs. Costs cover property tax, insurance, HOA, repairs and the like; mortgage interest and principal come from your loan schedule.'}
      </p>
      <div className="flex items-start justify-between gap-4 mt-4 pt-4 border-t border-[var(--border-subtle)]">
        <div>
          <p className="text-[13px] font-medium text-[var(--text-primary)]">Compare with selling now</p>
          <p className="text-[12px] text-[var(--text-muted)] mt-0.5 leading-snug max-w-[460px]">
            Compares keeping it until each sale year with selling today and investing the cash.
          </p>
        </div>
        <Toggle checked={show} onChange={onToggle} />
      </div>
      {show && (
        <div className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-3">
          <SmallNumberInput label="If sold, cash earns" suffix="%/yr" value={a.investReturnPct} onChange={(v) => onChange({ investReturnPct: v })} step={0.5} max={30} />
        </div>
      )}
    </div>
  )
}

function KeepVsSellBreakdown({ year, saleCash, kv, investReturnPct }: {
  year: number
  saleCash: number
  kv: { period: ReturnType<typeof keepPeriod>; keepValue: number; sellNowValue: number; advantage: number }
  investReturnPct: number
}) {
  const p = kv.period
  const line = (label: string, value: string, tone?: 'pos' | 'neg') => (
    <div className="flex justify-between">
      <span className="text-[var(--text-secondary)]">{label}</span>
      <span className={cn('tabular-nums', tone === 'pos' && 'text-[var(--positive)]', tone === 'neg' && 'text-[var(--negative)]')}>{value}</span>
    </div>
  )
  return (
    <div className="mt-3 pt-3 border-t border-[var(--border-subtle)] space-y-1">
      <p className="text-[10px] font-semibold tracking-[0.08em] uppercase text-[var(--text-muted)] mb-2">
        Keep it until {year} ({p.months} months) vs sell now
      </p>
      {line('Rent', `+${formatUSD(Math.round(p.rent))}`, 'pos')}
      {line('− Costs', `−${formatUSD(Math.round(p.costs))}`, 'neg')}
      {line('− Mortgage interest', `−${formatUSD(Math.round(p.interest))}`, 'neg')}
      {line('− Principal you pay down', `−${formatUSD(Math.round(p.principal))}`, 'neg')}
      {line('Cash while kept', signedUSD(p.netCashFlow), p.netCashFlow >= 0 ? 'pos' : 'neg')}
      {line(`+ Cash from the ${year} sale`, formatUSD(saleCash))}
      <div className="flex justify-between pt-1.5 border-t border-[var(--border-subtle)]">
        <span className="font-medium text-[var(--text-secondary)]">Keep, then sell</span>
        <span className="font-semibold tabular-nums text-[var(--text-primary)]">{formatUSD(Math.round(kv.keepValue))}</span>
      </div>
      {line(`Sell now, invested at ${investReturnPct}%/yr`, formatUSD(Math.round(kv.sellNowValue)))}
      <div className="flex justify-between">
        <span className="font-semibold text-[var(--text-secondary)]">{kv.advantage >= 0 ? 'Keeping comes out ahead by' : 'Selling now comes out ahead by'}</span>
        <span className={cn('font-semibold tabular-nums', kv.advantage >= 0 ? 'text-[var(--positive)]' : 'text-[var(--negative)]')}>
          {formatUSD(Math.abs(Math.round(kv.advantage)))}
        </span>
      </div>
    </div>
  )
}

function KeepVsSellNote({ investReturnPct }: { investReturnPct: number }) {
  return (
    <div className="mt-3 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] px-4 py-3">
      <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
        Keep vs sell compares cash in hand at the end of each year, both after sale taxes. Keeping counts the later sale plus rent minus costs, interest and principal from now on. Selling now counts today&apos;s after-tax cash growing at {investReturnPct}%/yr. Monthly cash is not assumed to earn anything, and tax on rent or investment returns is not included.
      </p>
    </div>
  )
}

// ── Future sale projections component ────────────────────────────────────────

function FutureSaleProjections({
  form, taxState, results, taxResults, property,
  capitalImprovements, mortgage, currentLoanBalance, projPrices, onProjPricesChange,
  onCopyProj, ctx, allTransactions,
}: {
  allTransactions: Transaction[]
  form: FormState
  taxState: TaxState
  ctx: SaleContext
  results: CalcResults
  taxResults: TaxResults
  property: Property
  capitalImprovements: number
  mortgage: LoanHistory | null
  currentLoanBalance: number
  projPrices: Record<number, number>
  onProjPricesChange: (prices: Record<number, number>) => void
  onCopyProj: (text: string) => void
}) {
  const [expandedYear, setExpandedYear] = useState<number | null>(null)
  const [showKeep, setShowKeep] = useState(false)
  const [keepA, setKeepA] = useState<KeepAssumptions>(() => {
    const now = new Date()
    const d = keepDefaults(allTransactions, now.getFullYear(), now.getMonth() + 1)
    return { monthlyRent: d.monthlyRent, monthlyCosts: d.monthlyCosts, rentGrowthPct: 3, costGrowthPct: 3, investReturnPct: 7 }
  })
  const keepBasisYear = React.useMemo(() => {
    const now = new Date()
    return keepDefaults(allTransactions, now.getFullYear(), now.getMonth() + 1).basisYear
  }, [allTransactions])
  const [projMode, setProjMode] = useState<'manual' | 'scenario'>('manual')
  const currentYear = new Date().getFullYear()
  const projYears = React.useMemo(
    () => Array.from({ length: 10 }, (_, i) => currentYear + 1 + i),
    [currentYear],
  )

  // Refs for tab-key navigation between inputs
  const inputRefs = React.useRef<Record<number, HTMLInputElement | null>>({})

  const schedule = React.useMemo(
    () => (mortgage ? generateAmortizationSchedule(mortgage, ctx.loanInputs) : []),
    [mortgage, ctx.loanInputs],
  )
  const currentMonth = new Date().getMonth() + 1

  // Profit in a later year counts the rent you keep until then: rent less costs and
  // interest from next month through December of the sale year (principal is already
  // counted as money put in).
  const ctxR: SaleContext = React.useMemo(() => ({
    ...ctx,
    futureOperatingCF: (year: number) => keepPeriod(schedule, currentYear, currentMonth, year, keepA).operatingCF,
  }), [ctx, schedule, currentYear, currentMonth, keepA])

  const projRows: (ProjectionYear | null)[] = React.useMemo(() => {
    return projYears.map((year) => {
      const price = projPrices[year]
      if (!price || price <= 0) return null
      return computeProjectionYear(year, price, form, taxState, mortgage, currentYear, ctxR)
    })
  }, [projPrices, projYears, form, taxState, mortgage, currentYear, ctxR])

  const anyEntered = projYears.some((y) => (projPrices[y] ?? 0) > 0)

  // Milestone detection
  const firstProfitRow = projRows.find((r) => r && r.saleGain > 0) ?? null
  const first50kRow = projRows.find((r) => r && r.saleGain >= 50000) ?? null

  // Loan paid-off year from schedule
  const loanPayoffYear = schedule.length ? schedule[schedule.length - 1].year : null

  const noProfitFound = anyEntered && !firstProfitRow

  function setPrice(year: number, raw: string) {
    const v = parseFloat(raw.replace(/[^0-9.]/g, '')) || 0
    onProjPricesChange({ ...projPrices, [year]: v })
  }

  function clearPrice(year: number) {
    const next = { ...projPrices }
    delete next[year]
    onProjPricesChange(next)
    if (expandedYear === year) setExpandedYear(null)
  }

  function fillFromCurrent() {
    if (!results.salePrice) return
    const next: Record<number, number> = {}
    for (const y of projYears) next[y] = results.salePrice
    onProjPricesChange(next)
  }

  // "Now" row numbers
  const nowNetAfterTax = taxState.includeTax ? taxResults.netCashAfterTax : results.grossProceeds
  const nowSaleGain = nowNetAfterTax - results.totalInvested + ctx.rentToDate

  // Keep vs sell: always after tax on both sides, so the two paths compare fairly.
  const sellNowCash = results.salePrice > 0 ? taxResults.netCashAfterTax : null
  function keepFor(year: number, laterSaleCash: number) {
    if (sellNowCash === null) return null
    const period = keepPeriod(schedule, currentYear, currentMonth, year, keepA)
    return { period, ...compareKeepVsSell(sellNowCash, laterSaleCash, period, keepA.investReturnPct) }
  }

  function generateProjCopyText(): string {
    const D = '─'.repeat(60)
    const pctRate = (form.listing_agent_pct + (form.seller_pays_buyers ? form.buyers_agent_pct : 0) + form.transfer_tax_pct)
    const status = taxState.filingStatus === 'MFJ' ? 'MFJ' : 'Single'
    const income = taxState.estimatedIncome > 0 ? ` · ${formatUSD(taxState.estimatedIncome)} income` : ''
    const L: string[] = [
      D,
      'FUTURE SALE PROJECTIONS',
      `(user-entered sale prices)`,
      `Selling costs: ${pctRate.toFixed(1)}% · ${status}${income}`,
      D,
      '',
      'Year   Price       Loan        Tax          After tax    Profit',
    ]
    function row(label: string, price: number, loan: number, tax: number, after: number, gain: number): string {
      const pad = (s: string, w: number) => s.padEnd(w)
      return `${pad(label, 7)}${pad(formatUSD(price), 12)}${pad(formatUSD(loan), 12)}${pad(`−${formatUSD(tax)}`, 13)}${pad(formatUSD(after), 13)}${gain >= 0 ? '+' : ''}${formatUSD(gain)}`
    }
    L.push(row('Now', results.salePrice, currentLoanBalance, taxResults.totalTax, nowNetAfterTax, nowSaleGain))
    for (let i = 0; i < projYears.length; i++) {
      const year = projYears[i]
      const r = projRows[i]
      if (r) {
        L.push(row(String(year), r.salePrice, r.loanBalance, r.totalTax, r.netAfterTax, r.saleGain))
      } else {
        L.push(`${year}    —`)
      }
    }
    L.push('')
    L.push('Accumulated depreciation by year:')
    const deprBasis = totalDepreciableBasis(ctx.assets)
    L.push(`  Depreciable basis: ${formatUSD(deprBasis)}  |  ${formatUSD(deprBasis / RESIDENTIAL_LIFE_YEARS)}/yr over ${RESIDENTIAL_LIFE_YEARS} years`)
    for (let i = 0; i < projYears.length; i++) {
      const year = projYears[i]
      const depr = accumulatedDepreciation(ctx.assets, year, 11.5)
      const capped = depr >= deprBasis - 0.5
      L.push(`  ${year}: ${formatUSD(depr)}${capped ? '  (fully depreciated)' : ''}`)
    }
    L.push('')
    L.push(`Profit counts ${formatUSD(ctx.rentToDate)} of rent kept so far, plus rent of ${formatUSD(keepA.monthlyRent)}/mo`)
    L.push(`less costs of ${formatUSD(keepA.monthlyCosts)}/mo and mortgage interest until each sale.`)
    L.push('')
    L.push('⚠ Projections assume current tax rates and no additional capital')
    L.push('  improvements. Consult CPA.')
    L.push(D)
    return L.join('\n')
  }

  return (
    <div className="mt-10 rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] px-6 py-6 print:hidden">

      {/* Header */}
      <div className="flex items-start justify-between mb-4">
        <div>
          <p className="text-[11px] font-semibold tracking-[0.08em] uppercase text-[var(--text-muted)] mb-1">
            What If I Sell Later?
          </p>
          <p className="text-[13px] text-[var(--text-secondary)] max-w-[460px]">
            Project future outcomes using your own prices or market appreciation scenarios.
          </p>
        </div>
        {projMode === 'manual' && (
          <div className="flex items-center gap-2 shrink-0 ml-4">
            {anyEntered && (
              <button
                onClick={() => onCopyProj(generateProjCopyText())}
                className="flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-transparent px-3 py-1.5 text-[12px] text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] transition-colors"
              >
                <IconClipboard size={13} style={{ color: 'var(--accent)' }} />
                Copy
              </button>
            )}
            {results.salePrice > 0 && (
              <button
                onClick={fillFromCurrent}
                className="text-[12px] text-[var(--accent)] border border-[var(--accent-border)] bg-[var(--accent-soft)] rounded-lg px-3 py-1.5 hover:opacity-80 transition-opacity"
              >
                Fill from current
              </button>
            )}
          </div>
        )}
      </div>

      {/* Mode toggle */}
      <div className="flex rounded-lg bg-[var(--bg-elevated)] p-1 gap-1 mb-5">
        {(['manual', 'scenario'] as const).map((mode) => (
          <button
            key={mode}
            onClick={() => setProjMode(mode)}
            className={cn(
              'flex-1 py-2 rounded-md text-[13px] font-medium transition-all duration-150',
              projMode === mode
                ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]',
            )}
          >
            {mode === 'manual' ? 'Enter my own prices' : 'Use market scenarios'}
          </button>
        ))}
      </div>

      <KeepVsSellPanel
        show={showKeep}
        onToggle={() => setShowKeep((v) => !v)}
        a={keepA}
        onChange={(patch) => setKeepA((prev) => ({ ...prev, ...patch }))}
        basisYear={keepBasisYear}
      />

      {/* Market scenarios mode */}
      {projMode === 'scenario' && (
        <MarketScenarioProjections
          form={form}
          taxState={taxState}
          mortgage={mortgage}
          currentLoanBalance={currentLoanBalance}
          ctx={ctxR}
          defaultValue={form.sale_price || Number(property.current_value) || Math.round(currentLoanBalance * 1.4)}
          keep={showKeep ? { a: keepA, schedule } : null}
        />
      )}

      {/* Manual mode */}
      {projMode === 'manual' && (<>

      {/* Price entry table */}
      <div className="mt-5 overflow-x-auto">
        <table className="w-full border-collapse">
          <thead>
            <tr className="border-b border-[var(--border-subtle)]">
              <th className="text-left text-[10px] font-semibold tracking-[0.08em] uppercase text-[var(--text-muted)] pb-2 w-16">Year</th>
              <th className="text-left text-[10px] font-semibold tracking-[0.08em] uppercase text-[var(--text-muted)] pb-2">Est. sale price</th>
              <th className="text-right text-[10px] font-semibold tracking-[0.08em] uppercase text-[var(--text-muted)] pb-2">Quick result</th>
            </tr>
          </thead>
          <tbody>
            {projYears.map((year, i) => {
              const price = projPrices[year] ?? 0
              const row = projRows[i]
              return (
                <tr key={year} className="border-b border-[var(--border-subtle)] last:border-0">
                  <td className="py-2 pr-3">
                    <span className="text-[13px] font-medium text-[var(--text-secondary)]">{year}</span>
                  </td>
                  <td className="py-2 pr-3">
                    <div className="relative flex items-center max-w-[180px]">
                      <span className="absolute left-3 text-[var(--text-muted)] text-[13px] pointer-events-none">$</span>
                      <input
                        ref={(el) => { inputRefs.current[year] = el }}
                        type="text"
                        inputMode="numeric"
                        value={price ? price.toLocaleString('en-US') : ''}
                        onChange={(e) => setPrice(year, e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Tab' && !e.shiftKey) {
                            const nextYear = projYears[i + 1]
                            if (nextYear && inputRefs.current[nextYear]) {
                              e.preventDefault()
                              inputRefs.current[nextYear]!.focus()
                            }
                          }
                        }}
                        placeholder="000,000"
                        className="w-full bg-[var(--bg-input)] border border-[var(--border)] rounded-lg pl-7 pr-7 py-2 text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)] focus:shadow-[0_0_0_3px_rgba(232,168,48,0.15)] transition-all"
                      />
                      {price > 0 && (
                        <button
                          onClick={() => clearPrice(year)}
                          className="absolute right-2 text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors"
                        >
                          <IconX size={13} />
                        </button>
                      )}
                    </div>
                  </td>
                  <td className="py-2 text-right">
                    {row ? (
                      <div>
                        <p className="text-[12px] text-[var(--text-secondary)]">After tax</p>
                        <p className={cn('text-[14px] font-semibold tabular-nums', row.netAfterTax >= 0 ? 'text-[var(--positive)]' : 'text-[var(--negative)]')}>
                          {formatUSD(row.netAfterTax)}
                        </p>
                        <p className={cn('text-[12px] font-medium tabular-nums', row.saleGain >= 0 ? 'text-[var(--positive)]' : 'text-[var(--negative)]')}>
                          {row.saleGain >= 0 ? '+' : ''}{formatUSD(row.saleGain)}
                        </p>
                      </div>
                    ) : (
                      <span className="text-[var(--text-muted)] text-[13px]">—</span>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {/* Results table */}
      {anyEntered && (
        <div className="mt-8">

          {/* Fixed-price explanatory note */}
          <div className="rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] px-4 py-3 mb-4">
            <p className="text-[12px] text-[var(--text-secondary)] leading-relaxed">
              At a fixed sale price, profit improves over time because mortgage paydown grows faster than the tax increase. This is mechanical, not appreciation. A higher future sale price would shift all figures significantly.
            </p>
          </div>

          <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
            <p className="text-[11px] font-semibold tracking-[0.08em] uppercase text-[var(--text-muted)]">Projected Outcomes</p>
            {showKeep && sellNowCash === null && (
              <p className="text-[11px] text-[var(--accent)]">Enter today&apos;s sale price above to compare with selling now.</p>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-[12px]">
              <thead>
                <tr className="border-b border-[var(--border)]">
                  <th className="text-left pb-2 text-[10px] font-semibold tracking-[0.08em] uppercase text-[var(--text-muted)] pr-3">Year</th>
                  <th className="text-right pb-2 text-[10px] font-semibold tracking-[0.08em] uppercase text-[var(--text-muted)] pr-3">Sale price</th>
                  <th className="text-right pb-2 text-[10px] font-semibold tracking-[0.08em] uppercase text-[var(--text-muted)] pr-3">Loan</th>
                  <th className="text-right pb-2 text-[10px] font-semibold tracking-[0.08em] uppercase text-[var(--text-muted)] pr-3">Recap</th>
                  <th className="text-right pb-2 text-[10px] font-semibold tracking-[0.08em] uppercase text-[var(--text-muted)] pr-3">CG</th>
                  <th className="text-right pb-2 text-[10px] font-semibold tracking-[0.08em] uppercase text-[var(--text-muted)] pr-3">State</th>
                  <th className="text-right pb-2 text-[10px] font-semibold tracking-[0.08em] uppercase text-[var(--text-muted)] pr-3">After tax</th>
                  <th className="text-right pb-2 text-[10px] font-semibold tracking-[0.08em] uppercase text-[var(--text-muted)]">Profit</th>
                  {showKeep && <>
                    <th className="text-right pb-2 text-[10px] font-semibold tracking-[0.08em] uppercase text-[var(--text-muted)] pl-4 pr-3">Cash while kept</th>
                    <th className="text-right pb-2 text-[10px] font-semibold tracking-[0.08em] uppercase text-[var(--text-muted)] pr-3">Sell now, invested</th>
                    <th className="text-right pb-2 text-[10px] font-semibold tracking-[0.08em] uppercase text-[var(--text-muted)]">Keep vs sell</th>
                  </>}
                </tr>
              </thead>
              <tbody>
                {/* Now row */}
                {results.salePrice > 0 && (() => {
                  const nowRecap = taxState.includeTax ? taxResults.recaptureTax : 0
                  const nowCG = taxState.includeTax ? taxResults.capitalGainsTax : 0
                  const nowState = taxState.includeTax ? taxResults.caGainTax : 0
                  return (
                    <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)]/50">
                      <td className="py-2.5 pr-3 font-semibold text-[var(--text-secondary)]">Now</td>
                      <td className="py-2.5 pr-3 text-right tabular-nums text-[var(--text-primary)]">{formatUSD(results.salePrice)}</td>
                      <td className="py-2.5 pr-3 text-right tabular-nums text-[var(--text-secondary)]">−{formatUSD(currentLoanBalance)}</td>
                      <td className="py-2.5 pr-3 text-right tabular-nums text-[var(--negative)]">
                        {taxState.includeTax && nowRecap > 0 ? `−${formatUSD(nowRecap)}` : <span className="text-[var(--text-muted)]">—</span>}
                      </td>
                      <td className="py-2.5 pr-3 text-right tabular-nums text-[var(--negative)]">
                        {taxState.includeTax && nowCG > 0 ? `−${formatUSD(nowCG)}` : <span className="text-[var(--text-muted)]">$0</span>}
                      </td>
                      <td className="py-2.5 pr-3 text-right tabular-nums text-[var(--negative)]">
                        {taxState.includeTax && nowState > 0 ? `−${formatUSD(nowState)}` : <span className="text-[var(--text-muted)]">—</span>}
                      </td>
                      <td className={cn('py-2.5 pr-3 text-right tabular-nums font-medium', nowNetAfterTax >= 0 ? 'text-[var(--positive)]' : 'text-[var(--negative)]')}>
                        {formatUSD(nowNetAfterTax)}
                      </td>
                      <td className={cn('py-2.5 text-right tabular-nums font-semibold', nowSaleGain >= 0 ? 'text-[var(--positive)]' : 'text-[var(--negative)]')}>
                        {nowSaleGain >= 0 ? '+' : ''}{formatUSD(nowSaleGain)}
                      </td>
                      {showKeep && <>
                        <td className="py-2.5 pl-4 pr-3 text-right tabular-nums text-[var(--text-muted)]">—</td>
                        <td className="py-2.5 pr-3 text-right tabular-nums text-[var(--text-muted)]">—</td>
                        <td className="py-2.5 text-right tabular-nums text-[var(--text-muted)]">—</td>
                      </>}
                    </tr>
                  )
                })()}

                {/* Future year rows */}
                {projYears.map((year, i) => {
                  const r = projRows[i]
                  // Sign flip: find last populated row before this one that had negative gain
                  const lastPopulated = projRows.slice(0, i).reverse().find((x) => x !== null) ?? null
                  const isSignFlip = !!(r && r.saleGain >= 0 && lastPopulated && lastPopulated.saleGain < 0)
                  const isExpanded = expandedYear === year
                  const colSpan = showKeep ? 11 : 8

                  // Keep renting until this year vs sell now and invest
                  const kv = r && showKeep ? keepFor(year, r.netAfterTax) : null

                  return (
                    <React.Fragment key={year}>
                      <tr
                        className={cn(
                          'border-b border-[var(--border-subtle)] transition-colors duration-150',
                          r ? 'cursor-pointer' : '',
                          isSignFlip ? 'bg-[var(--accent-soft)]' : '',
                          isExpanded ? 'bg-[var(--bg-elevated)]' : r && !isSignFlip ? 'hover:bg-[var(--bg-elevated)]/60' : '',
                        )}
                        onClick={() => r && setExpandedYear(isExpanded ? null : year)}
                      >
                        <td className="py-2.5 pr-3">
                          <div className="flex items-center gap-1.5">
                            {r && (
                              isExpanded
                                ? <IconChevronUp size={12} className="text-[var(--text-muted)] shrink-0" />
                                : <IconChevronDown size={12} className="text-[var(--text-muted)] shrink-0" />
                            )}
                            <span className={cn('font-medium', isSignFlip ? 'text-[var(--accent)]' : 'text-[var(--text-secondary)]')}>
                              {year}
                            </span>
                          </div>
                        </td>
                        <td className="py-2.5 pr-3 text-right tabular-nums text-[var(--text-primary)]">
                          {r ? formatUSD(r.salePrice) : <span className="text-[var(--text-muted)]">—</span>}
                        </td>
                        <td className="py-2.5 pr-3 text-right tabular-nums text-[var(--text-secondary)]">
                          {r ? `−${formatUSD(r.loanBalance)}` : <span className="text-[var(--text-muted)]">—</span>}
                        </td>
                        {/* Recap */}
                        <td className="py-2.5 pr-3 text-right tabular-nums text-[var(--negative)]">
                          {r && r.recaptureTax > 0 ? `−${formatUSD(r.recaptureTax)}` : r ? <span className="text-[var(--text-muted)]">$0</span> : <span className="text-[var(--text-muted)]">—</span>}
                        </td>
                        {/* CG */}
                        <td className="py-2.5 pr-3 text-right tabular-nums text-[var(--negative)]">
                          {r && r.capitalGainsTax > 0 ? `−${formatUSD(r.capitalGainsTax)}` : r ? <span className="text-[var(--text-muted)]">$0</span> : <span className="text-[var(--text-muted)]">—</span>}
                        </td>
                        {/* State */}
                        <td className="py-2.5 pr-3 text-right tabular-nums text-[var(--negative)]">
                          {r && r.stateTax > 0 ? `−${formatUSD(r.stateTax)}` : r ? <span className="text-[var(--text-muted)]">$0</span> : <span className="text-[var(--text-muted)]">—</span>}
                        </td>
                        <td className={cn('py-2.5 pr-3 text-right tabular-nums font-medium', r ? (r.netAfterTax >= 0 ? 'text-[var(--positive)]' : 'text-[var(--negative)]') : '')}>
                          {r ? formatUSD(r.netAfterTax) : <span className="text-[var(--text-muted)]">—</span>}
                        </td>
                        <td className={cn('py-2.5 text-right tabular-nums font-semibold', r ? (r.saleGain >= 0 ? 'text-[var(--positive)]' : 'text-[var(--negative)]') : '')}>
                          {r ? `${r.saleGain >= 0 ? '+' : ''}${formatUSD(r.saleGain)}` : <span className="text-[var(--text-muted)]">—</span>}
                        </td>
                        {showKeep && kv ? <>
                          <td className={cn('py-2.5 pl-4 pr-3 text-right tabular-nums', kv.period.netCashFlow >= 0 ? 'text-[var(--positive)]' : 'text-[var(--negative)]')}>
                            {signedUSD(kv.period.netCashFlow)}
                          </td>
                          <td className="py-2.5 pr-3 text-right tabular-nums text-[var(--neutral)]">{formatUSD(Math.round(kv.sellNowValue))}</td>
                          <td className={cn('py-2.5 text-right tabular-nums font-semibold', kv.advantage >= 0 ? 'text-[var(--positive)]' : 'text-[var(--negative)]')}>
                            {kv.advantage >= 0 ? 'Keep +' : 'Sell +'}{formatUSD(Math.abs(Math.round(kv.advantage)))}
                          </td>
                        </> : showKeep ? <>
                          <td className="py-2.5 pl-4 pr-3 text-right text-[var(--text-muted)]">—</td>
                          <td className="py-2.5 pr-3 text-right text-[var(--text-muted)]">—</td>
                          <td className="py-2.5 text-right text-[var(--text-muted)]">—</td>
                        </> : null}
                      </tr>

                      {/* Sign flip note */}
                      {isSignFlip && r && !isExpanded && (
                        <tr className="border-b border-[var(--border-subtle)]">
                          <td colSpan={colSpan} className="px-0 py-0">
                            <div className="border-l-2 border-[var(--accent)] ml-6 px-4 py-2 bg-[var(--accent-soft)]">
                              <p className="text-[11px] text-[var(--accent)] leading-snug">
                                ↑ Profitable from this year at this price — driven by mortgage paydown ({formatUSD(Math.round(currentLoanBalance - r.loanBalance))}) outpacing tax increase ({formatUSD(Math.round(r.totalTax - (taxState.includeTax ? taxResults.totalTax : 0)))}). Price held constant — real appreciation would shift this earlier.
                              </p>
                            </div>
                          </td>
                        </tr>
                      )}

                      {/* Drill-down */}
                      {isExpanded && r && (
                        <tr className="border-b border-[var(--border-subtle)]">
                          <td colSpan={colSpan} className="px-0 py-0">
                            <div className="bg-[var(--bg-elevated)] border-l-2 border-[var(--accent)] ml-6 px-5 py-4 text-[13px] space-y-1">
                              <p className="text-[11px] font-semibold tracking-[0.08em] uppercase text-[var(--text-muted)] mb-3">{year} — {formatUSD(r.salePrice)}</p>

                              <div className="space-y-1">
                                <div className="flex justify-between">
                                  <span className="text-[var(--text-secondary)]">Sale price</span>
                                  <span className="text-[var(--text-primary)] tabular-nums font-medium">{formatUSD(r.salePrice)}</span>
                                </div>
                                <div className="flex justify-between">
                                  <span className="text-[var(--text-secondary)]">− Selling costs</span>
                                  <span className="text-[var(--negative)] tabular-nums">−{formatUSD(r.sellingCosts)}</span>
                                </div>
                                <div className="flex justify-between">
                                  <span className="text-[var(--text-secondary)]">− Loan payoff</span>
                                  <span className="text-[var(--negative)] tabular-nums">−{formatUSD(r.loanBalance)}</span>
                                </div>
                                <div className="flex justify-between pt-1.5 border-t border-[var(--border-subtle)]">
                                  <span className="font-semibold text-[var(--text-primary)]">Net before tax</span>
                                  <span className={cn('font-semibold tabular-nums', r.netBeforeTax >= 0 ? 'text-[var(--positive)]' : 'text-[var(--negative)]')}>{formatUSD(r.netBeforeTax)}</span>
                                </div>
                              </div>

                              <div className="mt-3 pt-3 border-t border-[var(--border-subtle)]">
                                <p className="text-[10px] font-semibold tracking-[0.08em] uppercase text-[var(--text-muted)] mb-2">Adjusted Basis</p>
                                <div className="space-y-1">
                                  <div className="flex justify-between">
                                    <span className="text-[var(--text-secondary)]">Purchase price</span>
                                    <span className="text-[var(--text-primary)] tabular-nums">{formatUSD(property.purchase_price)}</span>
                                  </div>
                                  {(property.closing_costs ?? 0) > 0 && (
                                    <div className="flex justify-between">
                                      <span className="text-[var(--text-secondary)]">+ Closing costs</span>
                                      <span className="text-[var(--text-primary)] tabular-nums">{formatUSD(property.closing_costs)}</span>
                                    </div>
                                  )}
                                  {capitalImprovements > 0 && (
                                    <div className="flex justify-between">
                                      <span className="text-[var(--text-secondary)]">+ Improvements</span>
                                      <span className="text-[var(--text-primary)] tabular-nums">{formatUSD(capitalImprovements)}</span>
                                    </div>
                                  )}
                                  <div className="flex justify-between">
                                    <span className="text-[var(--text-secondary)]">− Depreciation ({year})</span>
                                    <span className="text-[var(--negative)] tabular-nums">−{formatUSD(r.accumulatedDepr)}</span>
                                  </div>
                                  <div className="flex justify-between pt-1.5 border-t border-[var(--border-subtle)]">
                                    <span className="font-medium text-[var(--text-secondary)]">Basis</span>
                                    <span className="font-semibold text-[var(--text-primary)] tabular-nums">{formatUSD(r.adjustedBasis)}</span>
                                  </div>
                                </div>
                              </div>

                              {r.taxableGain > 0 && (
                                <div className="mt-3 pt-3 border-t border-[var(--border-subtle)] space-y-1">
                                  <div className="flex justify-between">
                                    <span className="text-[var(--text-secondary)]">Taxable gain</span>
                                    <span className="text-[var(--text-primary)] tabular-nums">{formatUSD(r.taxableGain)}</span>
                                  </div>
                                  <TaxLineRows lines={saleTaxLines(r.tax, taxState)} />
                                  <div className="flex justify-between pt-1.5 border-t border-[var(--border-subtle)]">
                                    <span className="font-semibold text-[var(--text-secondary)]">Total tax</span>
                                    <span className="font-semibold text-[var(--negative)] tabular-nums">−{formatUSD(r.totalTax)}</span>
                                  </div>
                                </div>
                              )}

                              <div className="mt-3 pt-3 border-t border-[var(--border)] space-y-1">
                                <div className="flex justify-between">
                                  <span className="font-bold text-[var(--text-primary)]">Net after tax</span>
                                  <span className={cn('font-bold tabular-nums', r.netAfterTax >= 0 ? 'text-[var(--positive)]' : 'text-[var(--negative)]')}>{formatUSD(r.netAfterTax)}</span>
                                </div>
                                <div className="flex justify-between">
                                  <span className="text-[var(--text-secondary)]">− Money put in (down payment, closing costs, improvements, principal)</span>
                                  <span className="text-[var(--negative)] tabular-nums">−{formatUSD(r.netAfterTax - r.saleGain + r.rentToDate + r.rentFuture)}</span>
                                </div>
                                <div className="flex justify-between">
                                  <span className="text-[var(--text-secondary)]">+ Rent kept so far (after costs and interest)</span>
                                  <span className={cn('tabular-nums', r.rentToDate >= 0 ? 'text-[var(--positive)]' : 'text-[var(--negative)]')}>{signedUSD(r.rentToDate)}</span>
                                </div>
                                <div className="flex justify-between">
                                  <span className="text-[var(--text-secondary)]">+ Rent until the {year} sale (after costs and interest)</span>
                                  <span className={cn('tabular-nums', r.rentFuture >= 0 ? 'text-[var(--positive)]' : 'text-[var(--negative)]')}>{signedUSD(r.rentFuture)}</span>
                                </div>
                                <div className="flex justify-between pt-1.5 border-t border-[var(--border-subtle)]">
                                  <span className="text-[var(--text-secondary)]">True profit</span>
                                  <span className={cn('font-semibold tabular-nums', r.saleGain >= 0 ? 'text-[var(--positive)]' : 'text-[var(--negative)]')}>
                                    {r.saleGain >= 0 ? '+' : ''}{formatUSD(r.saleGain)}
                                  </span>
                                </div>
                                {kv && <KeepVsSellBreakdown year={year} saleCash={r.netAfterTax} kv={kv} investReturnPct={keepA.investReturnPct} />}
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  )
                })}
              </tbody>
            </table>
          </div>

          {/* Keep vs sell note */}
          {showKeep && <KeepVsSellNote investReturnPct={keepA.investReturnPct} />}

          {/* Milestone callouts */}
          <div className="mt-6 space-y-2">
            {noProfitFound && (
              <div className="rounded-lg border border-[var(--accent-border)] bg-[var(--accent-soft)] px-4 py-3">
                <p className="text-[13px] text-[var(--accent)] font-medium">
                  ⚠ None of your entered prices result in a profit after tax. Try higher sale prices or holding longer.
                </p>
              </div>
            )}
            {firstProfitRow && (
              <div className="rounded-lg border border-[var(--positive)]/30 bg-[var(--positive-soft)] px-4 py-3 flex items-start gap-2">
                <span className="text-[15px] shrink-0">✅</span>
                <div>
                  <p className="text-[13px] font-semibold text-[var(--positive)]">Earliest profit year</p>
                  <p className="text-[12px] text-[var(--positive)]/80">
                    {firstProfitRow.year} — first profitable year at {formatUSD(firstProfitRow.salePrice)} sale price ({formatUSD(firstProfitRow.saleGain)} profit)
                  </p>
                </div>
              </div>
            )}
            {first50kRow && (
              <div className="rounded-lg border border-[var(--accent-border)] bg-[var(--accent-soft)] px-4 py-3 flex items-start gap-2">
                <span className="text-[15px] shrink-0">🎯</span>
                <div>
                  <p className="text-[13px] font-semibold text-[var(--accent)]">First $50K profit year</p>
                  <p className="text-[12px] text-[var(--accent)]/80">
                    {first50kRow.year} — projected {formatUSD(first50kRow.saleGain)} profit at {formatUSD(first50kRow.salePrice)} sale price
                  </p>
                </div>
              </div>
            )}
            {loanPayoffYear && (
              <div className="rounded-lg border border-[var(--border)] bg-[var(--bg-elevated)] px-4 py-3 flex items-start gap-2">
                <span className="text-[15px] shrink-0">🏠</span>
                <div>
                  <p className="text-[13px] font-semibold text-[var(--text-primary)]">Loan paid off</p>
                  <p className="text-[12px] text-[var(--text-secondary)]">
                    {loanPayoffYear} — mortgage fully paid (from amortization schedule)
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Notes */}
      <div className="mt-6 pt-4 border-t border-[var(--border-subtle)] space-y-2">
        <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
          Depreciation: {formatUSD(totalDepreciableBasis(ctx.assets) / RESIDENTIAL_LIFE_YEARS)}/yr on a {formatUSD(totalDepreciableBasis(ctx.assets))} depreciable basis (building share of price and closing costs, plus improvements), straight-line over {RESIDENTIAL_LIFE_YEARS} years.
        </p>
        <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
          Note: Loan balances are December of each year, starting from your extra principal and latest known balance.
        </p>
      </div>
      </>)}
    </div>
  )
}

// ── Market scenario projections ───────────────────────────────────────────────

interface ScenarioRow {
  year: number
  price: number
  loanBalance: number
  netBeforeTax: number
  totalTax: number
  netAfterTax: number
  profit: number
}

interface ScenarioSet {
  label: string
  rate: number
  rows: ScenarioRow[]
}

function computeScenarioRows(
  rate: number,
  startingValue: number,
  thisYear: number,
  form: FormState,
  taxState: TaxState,
  mortgage: LoanHistory | null,
  ctx: SaleContext,
): ScenarioRow[] {
  const projYears = Array.from({ length: 11 }, (_, i) => thisYear + i)
  return projYears.map((year) => {
    const n = year - thisYear
    const price = Math.round(startingValue * Math.pow(1 + rate / 100, n))
    const py = computeProjectionYear(year, price, form, taxState, mortgage, thisYear, ctx)
    return {
      year,
      price,
      loanBalance: py.loanBalance,
      netBeforeTax: py.netBeforeTax,
      totalTax: py.totalTax,
      netAfterTax: py.netAfterTax,
      profit: py.saleGain,
    }
  })
}

function RateSliderInput({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  return (
    <div>
      <div className="flex items-center justify-between mb-1">
        <label className="text-[12px] font-medium text-[var(--text-secondary)]">{label}</label>
        <div className="flex items-center gap-1.5">
          <input
            type="number"
            min={0} max={15} step={0.5}
            value={value}
            onChange={(e) => onChange(Math.min(15, Math.max(0, parseFloat(e.target.value) || 0)))}
            className="w-16 bg-[var(--bg-input)] border border-[var(--border)] rounded px-2 py-1 text-[12px] text-center text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)] transition-all"
          />
          <span className="text-[11px] text-[var(--text-muted)]">%/yr</span>
        </div>
      </div>
      <input
        type="range"
        min={0} max={15} step={0.5}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className="w-full h-1.5 rounded-full appearance-none bg-[var(--bg-elevated)] accent-[var(--accent)] cursor-pointer"
      />
    </div>
  )
}

function MarketScenarioProjections({
  form, taxState, mortgage, ctx, defaultValue, keep,
}: {
  form: FormState
  taxState: TaxState
  mortgage: LoanHistory | null
  currentLoanBalance: number
  ctx: SaleContext
  defaultValue: number
  keep: { a: KeepAssumptions; schedule: AmortizationEntry[] } | null
}) {
  const thisYear = new Date().getFullYear()
  const thisMonth = new Date().getMonth() + 1
  // Keep vs sell inside one scenario: selling "now" is this year's row.
  function keepAdvantage(rows: ScenarioRow[], r: ScenarioRow): number | null {
    if (!keep || r.year === thisYear) return null
    const now = rows[0]
    const period = keepPeriod(keep.schedule, thisYear, thisMonth, r.year, keep.a)
    return compareKeepVsSell(now.netAfterTax, r.netAfterTax, period, keep.a.investReturnPct).advantage
  }
  const [bearRate, setBearRate] = useState(1.5)
  const [baseRate, setBaseRate] = useState(3.0)
  const [bullRate, setBullRate] = useState(5.0)
  const [startingValue, setStartingValue] = useState(() => Math.round(defaultValue))
  const [startingInput, setStartingInput] = useState('')
  const [activeTab, setActiveTab] = useState<'bear' | 'base' | 'bull'>('base')
  const [compareYear, setCompareYear] = useState(thisYear + 4)

  const SCENARIO_DEFS = [
    { key: 'bear' as const, label: 'Bear', rate: bearRate, color: 'var(--negative)', dotColor: '#E05C4B' },
    { key: 'base' as const, label: 'Base ★', rate: baseRate, color: 'var(--neutral)', dotColor: '#8B9BB4' },
    { key: 'bull' as const, label: 'Bull', rate: bullRate, color: 'var(--positive)', dotColor: '#4CAF7D' },
  ] as const

  const scenarios: ScenarioSet[] = React.useMemo(() => {
    return SCENARIO_DEFS.map(({ label, rate }) => ({
      label,
      rate,
      rows: computeScenarioRows(rate, startingValue, thisYear, form, taxState, mortgage, ctx),
    }))
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bearRate, baseRate, bullRate, startingValue, form, taxState, mortgage, ctx, thisYear])

  const activeScenario = scenarios.find((s, i) => (['bear', 'base', 'bull'] as const)[i] === activeTab) ?? scenarios[1]
  const firstProfit = activeScenario.rows.find((r) => r.profit > 0) ?? null
  const first50k = activeScenario.rows.find((r) => r.profit >= 50000) ?? null

  const compareRowByScenario = scenarios.map((s) => s.rows.find((r) => r.year === compareYear))
  const bearRow = compareRowByScenario[0]
  const bullRow = compareRowByScenario[2]
  const bearBullDiff = (bullRow && bearRow) ? bullRow.netAfterTax - bearRow.netAfterTax : null

  return (
    <div className="space-y-5">
      {/* Inputs */}
      <div className="rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] px-5 py-4 space-y-4">
        <p className="text-[11px] font-semibold tracking-[0.08em] uppercase text-[var(--text-muted)]">Appreciation Rates</p>
        <RateSliderInput label="Bear" value={bearRate} onChange={setBearRate} />
        <RateSliderInput label="Base" value={baseRate} onChange={setBaseRate} />
        <RateSliderInput label="Bull" value={bullRate} onChange={setBullRate} />

        <div>
          <p className="text-[11px] font-semibold tracking-[0.08em] uppercase text-[var(--text-muted)] mb-2">Current Estimated Value</p>
          <div className="relative">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)] text-[13px]">$</span>
            <input
              type="text"
              inputMode="numeric"
              value={startingInput || startingValue.toLocaleString('en-US')}
              onChange={(e) => {
                setStartingInput(e.target.value)
                const v = parseFloat(e.target.value.replace(/[^0-9.]/g, ''))
                if (v > 0) setStartingValue(v)
              }}
              onBlur={() => setStartingInput('')}
              className="w-full bg-[var(--bg-input)] border border-[var(--border)] rounded-lg pl-7 pr-3 py-2.5 text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)] focus:shadow-[0_0_0_3px_rgba(232,168,48,0.15)] transition-all"
            />
          </div>
          <p className="text-[11px] text-[var(--text-muted)] mt-1.5">
            Used as starting point for all appreciation calculations
          </p>
        </div>
      </div>

      {/* Scenario tabs */}
      <div>
        <div className="flex rounded-lg bg-[var(--bg-elevated)] p-1 gap-1 mb-4">
          {(['bear', 'base', 'bull'] as const).map((key, i) => {
            const def = SCENARIO_DEFS[i]
            return (
              <button
                key={key}
                onClick={() => setActiveTab(key)}
                className={cn(
                  'flex-1 py-2 rounded-md text-[13px] font-medium transition-all duration-150 flex items-center justify-center gap-1.5',
                  activeTab === key
                    ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]',
                )}
              >
                <span className="inline-block w-2 h-2 rounded-full shrink-0" style={{ background: def.dotColor }} />
                {def.label}
              </button>
            )
          })}
        </div>

        {/* Active scenario table */}
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-[12px]">
            <thead>
              <tr className="border-b border-[var(--border)]">
                <th className="text-left pb-2 text-[10px] font-semibold tracking-[0.08em] uppercase text-[var(--text-muted)] pr-3">Year</th>
                <th className="text-right pb-2 text-[10px] font-semibold tracking-[0.08em] uppercase text-[var(--text-muted)] pr-3">Est. Value</th>
                <th className="text-right pb-2 text-[10px] font-semibold tracking-[0.08em] uppercase text-[var(--text-muted)] pr-3">Loan</th>
                <th className="text-right pb-2 text-[10px] font-semibold tracking-[0.08em] uppercase text-[var(--text-muted)] pr-3">Tax</th>
                <th className="text-right pb-2 text-[10px] font-semibold tracking-[0.08em] uppercase text-[var(--text-muted)] pr-3">After Tax</th>
                <th className="text-right pb-2 text-[10px] font-semibold tracking-[0.08em] uppercase text-[var(--text-muted)]">Profit</th>
                {keep && <th className="text-right pb-2 pl-3 text-[10px] font-semibold tracking-[0.08em] uppercase text-[var(--text-muted)]">Keep vs sell now</th>}
              </tr>
            </thead>
            <tbody>
              {activeScenario.rows.map((r) => {
                const adv = keepAdvantage(activeScenario.rows, r)
                const isFirstProfit = firstProfit?.year === r.year
                const isFirst50k = first50k?.year === r.year
                return (
                  <tr
                    key={r.year}
                    className={cn(
                      'border-b border-[var(--border-subtle)] transition-colors',
                      isFirst50k ? 'bg-[var(--accent-soft)]' : isFirstProfit ? 'bg-[var(--positive-soft)]' : '',
                    )}
                  >
                    <td className="py-2.5 pr-3">
                      <span className={cn(
                        'font-medium text-[13px]',
                        isFirst50k ? 'text-[var(--accent)]' : isFirstProfit ? 'text-[var(--positive)]' : 'text-[var(--text-secondary)]'
                      )}>{r.year}</span>
                    </td>
                    <td className="py-2.5 pr-3 text-right tabular-nums text-[var(--text-primary)]">{formatUSD(r.price)}</td>
                    <td className="py-2.5 pr-3 text-right tabular-nums text-[var(--text-secondary)]">−{formatUSD(r.loanBalance)}</td>
                    <td className="py-2.5 pr-3 text-right tabular-nums text-[var(--negative)]">
                      {r.totalTax > 0 ? `−${formatUSD(r.totalTax)}` : <span className="text-[var(--text-muted)]">$0</span>}
                    </td>
                    <td className={cn('py-2.5 pr-3 text-right tabular-nums font-medium', r.netAfterTax >= 0 ? 'text-[var(--positive)]' : 'text-[var(--negative)]')}>
                      {formatUSD(r.netAfterTax)}
                    </td>
                    <td className={cn('py-2.5 text-right tabular-nums font-semibold', r.profit >= 0 ? 'text-[var(--positive)]' : 'text-[var(--negative)]')}>
                      {r.profit >= 0 ? '+' : ''}{formatUSD(r.profit)}
                    </td>
                    {keep && (
                      <td className={cn('py-2.5 pl-3 text-right tabular-nums font-semibold', adv === null ? 'text-[var(--text-muted)]' : adv >= 0 ? 'text-[var(--positive)]' : 'text-[var(--negative)]')}>
                        {adv === null ? '—' : `${adv >= 0 ? 'Keep +' : 'Sell +'}${formatUSD(Math.abs(Math.round(adv)))}`}
                      </td>
                    )}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>

        {/* Milestone callouts */}
        <div className="mt-4 space-y-2">
          {firstProfit && (
            <div className="rounded-lg border border-[var(--positive)]/30 bg-[var(--positive-soft)] px-4 py-3">
              <p className="text-[12px] font-semibold text-[var(--positive)]">
                First profitable year ({activeTab}): {firstProfit.year} — {formatUSD(firstProfit.profit)} profit at {formatUSD(firstProfit.price)}
              </p>
            </div>
          )}
          {first50k && (
            <div className="rounded-lg border border-[var(--accent-border)] bg-[var(--accent-soft)] px-4 py-3">
              <p className="text-[12px] font-semibold text-[var(--accent)]">
                First $50K profit year ({activeTab}): {first50k.year} — {formatUSD(first50k.profit)} profit at {formatUSD(first50k.price)}
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Side-by-side comparison for a selected year */}
      <div className="rounded-lg border border-[var(--border)] bg-[var(--bg-elevated)] px-5 py-4">
        <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
          <p className="text-[11px] font-semibold tracking-[0.08em] uppercase text-[var(--text-muted)]">
            If selling in {compareYear}
          </p>
          <div className="flex gap-1.5 flex-wrap">
            {Array.from({ length: 11 }, (_, i) => thisYear + i).map((y) => (
              <button
                key={y}
                onClick={() => setCompareYear(y)}
                className={cn(
                  'px-2.5 py-1 rounded text-[11px] font-medium transition-all duration-150 border',
                  compareYear === y
                    ? 'bg-[var(--accent)] text-[#0F0E0D] border-transparent'
                    : 'bg-transparent text-[var(--text-muted)] border-[var(--border)] hover:border-[var(--accent)]/40'
                )}
              >
                {y}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-[12px]">
            <thead>
              <tr className="border-b border-[var(--border-subtle)]">
                <th className="text-left pb-2 text-[10px] font-semibold tracking-[0.08em] uppercase text-[var(--text-muted)] pr-3">Scenario</th>
                <th className="text-right pb-2 text-[10px] font-semibold tracking-[0.08em] uppercase text-[var(--text-muted)] pr-3">Price</th>
                <th className="text-right pb-2 text-[10px] font-semibold tracking-[0.08em] uppercase text-[var(--text-muted)] pr-3">After Tax</th>
                <th className="text-right pb-2 text-[10px] font-semibold tracking-[0.08em] uppercase text-[var(--text-muted)]">Profit</th>
                {keep && <th className="text-right pb-2 pl-3 text-[10px] font-semibold tracking-[0.08em] uppercase text-[var(--text-muted)]">Keep vs sell now</th>}
              </tr>
            </thead>
            <tbody>
              {SCENARIO_DEFS.map(({ label, dotColor }, i) => {
                const r = compareRowByScenario[i]
                const adv = r ? keepAdvantage(scenarios[i].rows, r) : null
                return (
                  <tr key={label} className="border-b border-[var(--border-subtle)] last:border-0">
                    <td className="py-2.5 pr-3">
                      <div className="flex items-center gap-2">
                        <span className="inline-block w-2 h-2 rounded-full shrink-0" style={{ background: dotColor }} />
                        <span className="text-[13px] font-medium text-[var(--text-secondary)]">{label}</span>
                      </div>
                    </td>
                    <td className="py-2.5 pr-3 text-right tabular-nums text-[var(--text-primary)]">
                      {r ? formatUSD(r.price) : '—'}
                    </td>
                    <td className={cn('py-2.5 pr-3 text-right tabular-nums font-medium', r && r.netAfterTax >= 0 ? 'text-[var(--positive)]' : 'text-[var(--negative)]')}>
                      {r ? formatUSD(r.netAfterTax) : '—'}
                    </td>
                    <td className={cn('py-2.5 text-right tabular-nums font-semibold', r && r.profit >= 0 ? 'text-[var(--positive)]' : 'text-[var(--negative)]')}>
                      {r ? `${r.profit >= 0 ? '+' : ''}${formatUSD(r.profit)}` : '—'}
                    </td>
                    {keep && (
                      <td className={cn('py-2.5 pl-3 text-right tabular-nums font-semibold', adv === null ? 'text-[var(--text-muted)]' : adv >= 0 ? 'text-[var(--positive)]' : 'text-[var(--negative)]')}>
                        {adv === null ? '—' : `${adv >= 0 ? 'Keep +' : 'Sell +'}${formatUSD(Math.abs(Math.round(adv)))}`}
                      </td>
                    )}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>

        {bearBullDiff !== null && Math.abs(bearBullDiff) > 0 && (
          <p className="text-[11px] text-[var(--text-muted)] mt-3 leading-snug">
            {formatUSD(Math.abs(Math.round(bearBullDiff)))} more after tax in bull vs bear scenario in {compareYear}
          </p>
        )}
      </div>

      <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
        ⚠ Projections use current selling costs and tax settings. Loan balances from amortization schedule (December of each year). Consult a CPA before selling.
      </p>
      {keep && <KeepVsSellNote investReturnPct={keep.a.investReturnPct} />}
    </div>
  )
}

// ── Home value range ─────────────────────────────────────────────────────────

interface ValueOutcome {
  label: string
  price: number
  cash: number      // cash at closing (after tax when tax is on)
  tax: number
  profit: number    // cash − everything put in + rent kept so far
}

function RangePriceInput({ label, value, auto, onChange, onReset, autoLabel }: {
  label: string
  value: number
  auto: boolean
  onChange: (v: number) => void
  onReset: () => void
  autoLabel: string
}) {
  return (
    <div>
      <div className="flex items-baseline justify-between mb-1">
        <span className="text-[12px] font-medium text-[var(--text-secondary)]">{label}</span>
        {auto ? (
          <span className="text-[10px] font-medium text-[var(--accent)] bg-[var(--accent-soft)] border border-[var(--accent-border)] rounded px-1.5 py-0.5">{autoLabel}</span>
        ) : (
          <button onClick={onReset} className="text-[10px] text-[var(--text-muted)] hover:text-[var(--accent)] transition-colors">Reset</button>
        )}
      </div>
      <MoneyInput value={value} onChange={onChange} />
    </div>
  )
}

function ValueRangeCard({ outcomes, breakEven, afterTax, rentToDate }: {
  outcomes: ValueOutcome[]
  breakEven: number
  afterTax: boolean
  rentToDate: number
}) {
  if (outcomes.length !== 3) return null
  const tone = (n: number) => (n >= 0 ? 'text-[var(--positive)]' : 'text-[var(--negative)]')
  return (
    <div className="mb-4 rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] px-6 py-5 print:border-0 print:px-4">
      <div className="flex items-baseline justify-between mb-3 gap-3 flex-wrap">
        <p className="text-[11px] font-semibold tracking-[0.08em] uppercase text-[var(--text-muted)]">If the home sells for</p>
        <p className="text-[12px] text-[var(--text-muted)]">
          Break even{afterTax ? ' after tax' : ''} at <span className="font-medium text-[var(--text-secondary)]">~{formatUSD(breakEven)}</span>
        </p>
      </div>
      <div className="grid grid-cols-[auto_1fr_1fr_1fr] gap-x-4 gap-y-2 text-[13px] items-baseline">
        <span />
        {outcomes.map((o) => (
          <span key={o.label} className={cn('text-right text-[11px] font-semibold tracking-[0.06em] uppercase', o.label === 'Likely' ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]')}>
            {o.label}
          </span>
        ))}
        <span className="text-[var(--text-secondary)]">Sale price</span>
        {outcomes.map((o) => (
          <span key={o.label} className="text-right tabular-nums text-[var(--text-primary)]">{formatUSD(o.price)}</span>
        ))}
        {afterTax && <>
          <span className="text-[var(--text-secondary)]">Tax</span>
          {outcomes.map((o) => (
            <span key={o.label} className="text-right tabular-nums text-[var(--negative)]">{o.tax > 0 ? `−${formatUSD(o.tax)}` : '$0'}</span>
          ))}
        </>}
        <span className="text-[var(--text-secondary)]">{afterTax ? 'Cash after tax' : 'Cash before tax'}</span>
        {outcomes.map((o) => (
          <span key={o.label} className={cn('text-right tabular-nums font-medium', tone(o.cash))}>{formatUSD(o.cash)}</span>
        ))}
        <span className="font-semibold text-[var(--text-primary)]">Profit</span>
        {outcomes.map((o) => (
          <span key={o.label} className={cn('text-right tabular-nums font-semibold', tone(o.profit))}>
            {o.profit >= 0 ? '+' : '−'}{formatUSD(Math.abs(o.profit))}
          </span>
        ))}
      </div>
      <p className="text-[11px] text-[var(--text-muted)] leading-snug mt-3">
        Profit is the cash left after everything you put in (down payment, closing costs, improvements and principal paid), plus the {formatUSD(rentToDate)} of rent you kept so far after costs and interest. Section 3 below has the details.
      </p>
    </div>
  )
}

// ── Main component ────────────────────────────────────────────────────────────

export function SellCalculator({
  property,
  mortgage,
  currentLoanBalance,
  capitalImprovementTxns,
  allTransactions,
  yearlySummaries,
  scenarios: initialScenarios,
}: SellCalculatorProps) {
  const { blockIfDemo } = useViewOnly()
  const supabase = createClient()

  // Start from the closing costs the owner set last time for this property, so
  // their county's transfer tax and their title quote carry over.
  const [form, setForm]       = useState<FormState>(() => initialForm(initialScenarios[0]))
  const [taxState, setTaxState] = useState<TaxState>(() =>
    initTaxState(depreciableAssets(property, capitalImprovementTxns), property),
  )
  const [scenarios, setScenarios]   = useState<SaleScenario[]>(initialScenarios)
  const [saveOpen, setSaveOpen]     = useState(false)
  const [saveName, setSaveName]     = useState('')
  const [saving, setSaving]         = useState(false)
  const [compareIds, setCompareIds] = useState<string[]>([])
  const [compareOpen, setCompareOpen] = useState(false)
  const [buyerCreditIsAuto, setBuyerCreditIsAuto] = useState(true)
  const [zillowOpen, setZillowOpen]   = useState(false)
  const [zillowValue, setZillowValue] = useState('')
  const [activeScenarioId, setActiveScenarioId] = useState<string | null>(null)
  const [salePriceFocused, setSalePriceFocused] = useState(false)
  const [projPrices, setProjPrices] = useState<Record<number, number>>({})
  // Low and high home values; null follows the likely price at −5% / +5%.
  const [rangeLow, setRangeLow]   = useState<number | null>(null)
  const [rangeHigh, setRangeHigh] = useState<number | null>(null)
  const [projToastVisible, setProjToastVisible] = useState(false)

  const originalLoanBalance = mortgage?.original_balance ?? 0

  const capitalImprovements = useMemo(
    () => capitalImprovementTxns.reduce((s, t) => s + Number(t.amount), 0),
    [capitalImprovementTxns],
  )

  // Loan inputs (extra principal, 1098 year-end balances, statement balance)
  // and depreciable assets (home + improvements) shared by every calculation.
  const loanInputs = useMemo(
    () => buildLoanInputs(mortgage, allTransactions, yearlySummaries),
    [mortgage, allTransactions, yearlySummaries],
  )
  const deprAssets = useMemo(
    () => depreciableAssets(property, capitalImprovementTxns),
    [property, capitalImprovementTxns],
  )
  const loan = useMemo(
    (): LoanCash => mortgage
      ? loanCash(mortgage, loanInputs, currentLoanBalance)
      : { paydown: 0, added: 0, costs: 0, net: 0 },
    [mortgage, loanInputs, currentLoanBalance],
  )

  const operatingData = useMemo((): OperatingData => {
    let totalRentalIncome = 0, regularOperatingExpenses = 0, capitalImprovementExpenses = 0, totalMortgagePi = 0
    const txnYears = new Set<number>()
    // A former home's rent and costs count from the day it became a rental.
    const former = isFormerHome(property)
    const rsYear = rentalStartYear(property)
    const rsMonth = new Date(rentalStartDate(property) + 'T12:00:00').getMonth() + 1
    const beforeRental = (t: Pick<Transaction, 'year' | 'month'>) =>
      former && (t.year < rsYear || (t.year === rsYear && t.month != null && t.month < rsMonth))
    for (const t of allTransactions) {
      if (beforeRental(t)) continue
      txnYears.add(t.year)
      const amt = Number(t.amount)
      if (t.category === 'escrow_refund') {
        // excluded — escrow refunds return your own money; only escrow disbursements are recorded as expenses
      } else if (t.type === 'income') {
        totalRentalIncome += amt
      } else if (t.category === 'mortgage_pi') {
        totalMortgagePi += amt
      } else if (t.category === 'extra_principal') {
        // excluded — principal building only
      } else if (t.category === 'capital_improvement') {
        capitalImprovementExpenses += amt
      } else {
        regularOperatingExpenses += amt
      }
    }

    // Year range for missing-data check
    const currentYear = new Date().getFullYear()
    const missingYears: number[] = []
    for (let y = rsYear; y <= currentYear; y++) {
      if (!txnYears.has(y)) missingYears.push(y)
    }

    // Interest: prefer 1098 verified data, fall back to amortization schedule
    let totalInterestPaid = 0
    const verifiedInterestYears: number[] = []
    const estimatedInterestYears: number[] = []

    if (mortgage) {
      const startYear = new Date(mortgage.start_date.split('T')[0] + 'T12:00:00').getFullYear()
      const originationYear = mortgage.origination_date
        ? new Date(mortgage.origination_date.split('T')[0] + 'T12:00:00').getFullYear()
        : startYear
      const firstYear = Math.max(Math.min(startYear, originationYear), former ? rsYear : -Infinity)

      for (let y = firstYear; y <= currentYear; y++) {
        if (former && y === rsYear && rsMonth > 1) {
          // The year it became a rental: only the interest from the rental month on.
          const upTo = y === currentYear ? new Date().getMonth() + 1 : undefined
          const all = getYearScheduleTotals(mortgage, y, upTo, loanInputs).interest
          const lived = getYearScheduleTotals(mortgage, y, rsMonth - 1, loanInputs).interest
          totalInterestPaid += Math.max(0, all - lived)
          if (all - lived > 0) estimatedInterestYears.push(y)
        } else {
          // Current year: only the payments made so far
          const upTo = y === currentYear ? new Date().getMonth() + 1 : undefined
          const { interest, source } = yearInterest(mortgage, yearlySummaries, y, upTo, loanInputs)
          totalInterestPaid += interest
          if (source === '1098') verifiedInterestYears.push(y)
          else if (interest > 0) estimatedInterestYears.push(y)
        }
      }
    }

    // Capital improvements are counted once, as cash invested (with down payment
    // and closing costs), so they stay out of operating cash flow.
    const totalOperatingExpenses = regularOperatingExpenses + totalInterestPaid
    const allInterestVerified = mortgage
      ? estimatedInterestYears.length === 0 && verifiedInterestYears.length > 0
      : true

    return {
      totalRentalIncome,
      regularOperatingExpenses,
      capitalImprovementExpenses,
      totalInterestPaid,
      verifiedInterestYears,
      estimatedInterestYears,
      allInterestVerified,
      totalOperatingExpenses,
      totalMortgagePi,
      operatingCF: totalRentalIncome - totalOperatingExpenses,
      missingYears,
    }
  }, [allTransactions, property, mortgage, yearlySummaries, loanInputs])

  // Depreciation years: from the purchase, or from the rental date for a former home.
  const deprYears = useMemo(() => {
    const firstYear   = rentalStartYear(property)
    const currentYear = new Date().getFullYear()
    return Array.from({ length: currentYear - firstYear + 1 }, (_, i) => firstYear + i)
  }, [property])

  const results = useMemo(() =>
    compute(form, currentLoanBalance, property, capitalImprovements, loan, deprAssets, operatingData.operatingCF),
    [form, currentLoanBalance, property, capitalImprovements, loan, deprAssets, operatingData.operatingCF],
  )

  const saleCtx = useMemo((): SaleContext => ({
    loanInputs,
    assets: deprAssets,
    upfrontInvested: results.upfrontInvested,
    costBasis: results.baseCostBasis,
    rentToDate: operatingData.operatingCF,
  }), [loanInputs, deprAssets, results.upfrontInvested, results.baseCostBasis, operatingData.operatingCF])

  const effectiveDepr = useMemo(() => computeEffectiveDepreciation(taxState), [taxState])

  const taxResults = useMemo(() =>
    computeTax(results, taxState, effectiveDepr),
    [results, taxState, effectiveDepr],
  )

  const compareResults = useMemo(() => {
    return compareIds.map((id) => {
      const s = scenarios.find((sc) => sc.id === id)
      if (!s) return null
      return {
        scenario: s,
        results: compute(
          scenarioToForm(s),
          currentLoanBalance, property, capitalImprovements, loan, deprAssets, operatingData.operatingCF,
        ),
      }
    }).filter(Boolean) as { scenario: SaleScenario; results: CalcResults }[]
  }, [compareIds, scenarios, currentLoanBalance, property, capitalImprovements, loan, deprAssets, operatingData.operatingCF])

  const set = useCallback(<K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }))
  }, [])

  const patchTax = useCallback((patch: Partial<TaxState>) => {
    setTaxState((prev) => ({ ...prev, ...patch }))
  }, [])

  function handleSalePriceChange(v: number) {
    setForm((prev) => ({
      ...prev,
      sale_price: v,
      buyer_credit: buyerCreditIsAuto ? v * 0.01 : prev.buyer_credit,
    }))
    setActiveScenarioId(null)
  }

  function applyZillow() {
    const v = parseFloat(zillowValue.replace(/[^0-9.]/g, '')) || 0
    if (v > 0) {
      handleSalePriceChange(v)
      setZillowOpen(false)
      setZillowValue('')
    }
  }

  const hasPrice    = form.sale_price > 0
  const equityAtPrice = form.sale_price - currentLoanBalance
  const vsPurchase    = form.sale_price - property.purchase_price

  const pctRate    = (form.listing_agent_pct + (form.seller_pays_buyers ? form.buyers_agent_pct : 0) + form.transfer_tax_pct) / 100
  const fixedCosts = form.title_escrow_fee + form.home_warranty_offer + form.buyer_credit + form.repair_credit +
                     form.cleaning + form.staging + form.presale_repairs + form.photography + form.landscaping + form.other_prep
  const breakEvenPreview = Math.round((currentLoanBalance + fixedCosts) / (1 - Math.min(pctRate, 0.99)))
  const breakEven = useMemo(
    () => breakEvenPrices(form, taxState, currentLoanBalance, results.totalInvested, taxResults.adjustedCostBasis, effectiveDepr, operatingData.operatingCF),
    [form, taxState, currentLoanBalance, results.totalInvested, taxResults.adjustedCostBasis, effectiveDepr, operatingData.operatingCF],
  )

  // Low / likely / high: the same sale run at three prices.
  const lowPrice  = rangeLow  ?? Math.round((form.sale_price * 0.95) / 1000) * 1000
  const highPrice = rangeHigh ?? Math.round((form.sale_price * 1.05) / 1000) * 1000
  const rangeOutcomes = useMemo((): ValueOutcome[] => {
    if (!hasPrice) return []
    return [
      { label: 'Low', price: lowPrice },
      { label: 'Likely', price: form.sale_price },
      { label: 'High', price: highPrice },
    ].map(({ label, price }) => {
      const f = { ...form, sale_price: price, buyer_credit: buyerCreditIsAuto ? price * 0.01 : form.buyer_credit }
      const r = compute(f, currentLoanBalance, property, capitalImprovements, loan, deprAssets, operatingData.operatingCF)
      const t = computeTax(r, taxState, effectiveDepr)
      const cash = taxState.includeTax ? t.netCashAfterTax : r.grossProceeds
      return { label, price, cash, tax: taxState.includeTax ? t.totalTax : 0, profit: cash - r.totalInvested + operatingData.operatingCF }
    })
  }, [hasPrice, lowPrice, highPrice, form, buyerCreditIsAuto, currentLoanBalance, property, capitalImprovements, loan, deprAssets, taxState, effectiveDepr, operatingData.operatingCF])

  async function handleSave() {

    if (blockIfDemo()) return
    if (!saveName.trim()) return
    setSaving(true)
    const perYearForDb = taxState.deprMode === 'per_year'
      ? Object.fromEntries(Object.entries(taxState.deprPerYear).map(([k, v]) => [String(k), v]))
      : null
    const { data, error } = await supabase.from('sale_scenarios').insert({
      property_id:             property.id,
      name:                    saveName.trim(),
      sale_price:              form.sale_price,
      listing_agent_pct:       form.listing_agent_pct,
      buyers_agent_pct:        form.buyers_agent_pct,
      seller_pays_buyers:      form.seller_pays_buyers,
      transfer_tax_pct:        form.transfer_tax_pct,
      title_escrow_fee:        form.title_escrow_fee,
      home_warranty:           form.home_warranty_offer,
      buyer_credit:            form.buyer_credit,
      repair_credit:           form.repair_credit,
      staging_cleaning:        form.cleaning + form.staging,
      presale_repairs:         form.presale_repairs,
      other_prep:              form.photography + form.landscaping + form.other_prep,
      include_tax:             taxState.includeTax,
      use_custom_rates:        taxState.activeTab === 'custom',
      cg_rate:                 taxState.cgRate,
      recapture_rate:          taxState.recaptureRate,
      state_tax_rate:          taxState.stateTaxRate,
      include_state_tax:       taxState.stateTaxRate > 0,
      depreciation_entry_mode: taxState.deprMode,
      depreciation_total:      taxState.deprMode === 'total' ? taxState.deprTotal : null,
      depreciation_per_year:   perYearForDb,
      projection_prices:       Object.keys(projPrices).length > 0
        ? Object.fromEntries(Object.entries(projPrices).map(([k, v]) => [String(k), v]))
        : null,
    }).select().single()
    setSaving(false)
    if (!error && data) {
      setScenarios((prev) => [data as SaleScenario, ...prev])
      setActiveScenarioId((data as SaleScenario).id)
      setSaveOpen(false)
      setSaveName('')
    }
  }

  async function handleDeleteScenario(id: string) {

    if (blockIfDemo()) return
    await supabase.from('sale_scenarios').delete().eq('id', id)
    setScenarios((prev) => prev.filter((s) => s.id !== id))
    setCompareIds((prev) => prev.filter((i) => i !== id))
    if (activeScenarioId === id) setActiveScenarioId(null)
  }

  function loadScenario(s: SaleScenario) {
    const base = { ...initTaxState(deprAssets, property), stateCode: taxState.stateCode, homeSale: taxState.homeSale }
    setForm(scenarioToForm(s))
    setTaxState(scenarioToTaxState(s, base))
    setBuyerCreditIsAuto(false)
    setActiveScenarioId(s.id)
    if (s.projection_prices) {
      setProjPrices(
        Object.fromEntries(Object.entries(s.projection_prices).map(([k, v]) => [parseInt(k), v]))
      )
    } else {
      setProjPrices({})
    }
  }

  function toggleCompare(id: string) {
    setCompareIds((prev) =>
      prev.includes(id) ? prev.filter((i) => i !== id) : prev.length < 2 ? [...prev, id] : [prev[1], id],
    )
  }

  const prepItems = [
    { icon: IconSparkles, label: 'Cleaning', key: 'cleaning' as const },
    { icon: IconCamera,   label: 'Photography', key: 'photography' as const },
    { icon: IconStar,     label: 'Staging', key: 'staging' as const },
    { icon: IconTool,     label: 'Pre-sale repairs', key: 'presale_repairs' as const },
    { icon: IconLeaf,     label: 'Landscaping', key: 'landscaping' as const },
    { icon: IconPlus,     label: 'Other', key: 'other_prep' as const },
  ]

  return (
    <div className="px-4 pt-4 pb-24 md:px-10 md:pt-10 max-w-[1200px] mx-auto">

      {/* Page header */}
      <div className="flex items-center gap-3 mb-8 print:hidden">
        <Link
          href={`/dashboard?propertyId=${property.id}`}
          className="flex items-center gap-1.5 text-[13px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
        >
          <IconArrowLeft size={15} />
          Dashboard
        </Link>
        <span className="text-[var(--border)]">/</span>
        <div className="flex items-center gap-2">
          <IconCalculator size={16} style={{ color: 'var(--accent)' }} />
          <h1 className="text-[15px] font-semibold text-[var(--text-primary)]">
            Sell Now Calculator — {property.name}
          </h1>
        </div>
      </div>

      {/* Two-panel layout */}
      <div className="flex flex-col lg:flex-row gap-8 items-start print:block">

        {/* ── Left panel: inputs ────────────────────────────────────────── */}
        <div className="w-full lg:w-[420px] shrink-0 space-y-3 print:hidden">

          {/* Saved scenarios pills */}
          {scenarios.length > 0 && (
            <div className="overflow-x-auto pb-1">
              <div className="flex gap-2 min-w-max">
                {scenarios.map((s) => {
                  const sr = compute(scenarioToForm(s), currentLoanBalance, property, capitalImprovements, loan, deprAssets, operatingData.operatingCF)
                  const isActive = activeScenarioId === s.id
                  return (
                    <div
                      key={s.id}
                      className={cn(
                        'flex items-center gap-2 rounded-full px-3.5 py-1.5 border transition-all duration-150 cursor-pointer group',
                        isActive
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                          : 'border-[var(--border)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:border-[var(--accent)]/50',
                      )}
                    >
                        <button
                        onClick={() => toggleCompare(s.id)}
                        title="Select for comparison"
                        className={cn(
                          'w-3.5 h-3.5 rounded border flex items-center justify-center shrink-0 transition-all duration-150',
                          compareIds.includes(s.id)
                            ? 'bg-[var(--accent)] border-[var(--accent)]'
                            : 'border-[var(--border)] hover:border-[var(--accent)]/50',
                        )}
                      >
                        {compareIds.includes(s.id) && <IconCheck size={9} style={{ color: '#0F0E0D' }} />}
                      </button>
                      <button
                        onClick={() => loadScenario(s)}
                        className="text-[13px] whitespace-nowrap font-medium"
                      >
                        {s.name} · {formatUSD(sr.netProfit)}
                      </button>
                      <button
                        onClick={() => handleDeleteScenario(s.id)}
                        className="text-[var(--text-muted)] hover:text-[var(--negative)] transition-colors"
                      >
                        <IconX size={12} />
                      </button>
                    </div>
                  )
                })}
                {compareIds.length === 2 && (
                  <button
                    onClick={() => setCompareOpen(true)}
                    className="flex items-center gap-1.5 rounded-full px-3.5 py-1.5 border border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)] text-[13px] font-medium whitespace-nowrap"
                  >
                    Compare →
                  </button>
                )}
                <button
                  onClick={() => setSaveOpen(true)}
                  className="flex items-center gap-1.5 rounded-full px-3.5 py-1.5 border border-dashed border-[var(--border)] text-[var(--text-muted)] text-[13px] hover:text-[var(--text-primary)] hover:border-[var(--border-subtle)] transition-colors whitespace-nowrap"
                >
                  <IconPlus size={12} /> New
                </button>
              </div>
            </div>
          )}

          {/* ── Sale price section ── */}
          <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] px-6 py-5">
            <div className="flex items-start justify-between mb-4">
              <SectionLabel>Sale Price</SectionLabel>
              <button
                onClick={() => setZillowOpen((v) => !v)}
                className="text-[12px] text-[var(--accent)] hover:opacity-80 transition-opacity underline decoration-[var(--accent)]/30 underline-offset-2 -mt-1"
              >
                Use Zillow estimate
              </button>
            </div>

            {zillowOpen && (
              <div className="mb-4 rounded-lg border border-[var(--accent-border)] bg-[var(--accent-soft)] px-3 py-3 flex gap-2 items-center">
                <div className="relative flex-1">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)] text-[13px]">$</span>
                  <input
                    autoFocus
                    type="text"
                    inputMode="numeric"
                    value={zillowValue}
                    onChange={(e) => setZillowValue(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && applyZillow()}
                    placeholder="Enter Zestimate"
                    className="w-full bg-[var(--bg-input)] border border-[var(--border)] rounded-lg pl-7 pr-3 py-2 text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)] transition-all"
                  />
                </div>
                <button
                  onClick={applyZillow}
                  className="shrink-0 rounded-lg px-3 py-2 text-[12px] font-semibold transition-all duration-150"
                  style={{ background: 'var(--accent)', color: '#0F0E0D' }}
                >
                  Apply
                </button>
                <button
                  onClick={() => { setZillowOpen(false); setZillowValue('') }}
                  className="shrink-0 text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors"
                >
                  <IconX size={15} />
                </button>
              </div>
            )}

            {/* Hero input — border-bottom only */}
            <div
              className="flex items-end gap-1 pb-2 mb-4 transition-colors duration-150"
              style={{ borderBottom: `2px solid ${salePriceFocused ? 'var(--accent)' : 'var(--border)'}` }}
            >
              <span className="text-[24px] font-light text-[var(--text-secondary)] leading-none pb-0.5">$</span>
              <input
                type="number"
                min="0"
                value={form.sale_price || ''}
                onChange={(e) => handleSalePriceChange(parseFloat(e.target.value) || 0)}
                onFocus={() => setSalePriceFocused(true)}
                onBlur={() => setSalePriceFocused(false)}
                placeholder="0"
                className="flex-1 bg-transparent border-none outline-none text-[32px] font-bold text-[var(--text-primary)] placeholder:text-[var(--text-muted)] placeholder:font-normal"
              />
            </div>

            {/* Stat pills */}
            <div className="flex gap-2 mb-3">
              <span className={cn(
                'inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] font-semibold',
                hasPrice && equityAtPrice >= 0
                  ? 'bg-[var(--positive-soft)] text-[var(--positive)]'
                  : hasPrice
                  ? 'bg-[var(--negative-soft)] text-[var(--negative)]'
                  : 'bg-[var(--bg-elevated)] text-[var(--text-muted)]',
              )}>
                Equity at this price: {hasPrice ? formatUSD(equityAtPrice) : '—'}
              </span>
              <span className={cn(
                'inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] font-semibold',
                hasPrice && vsPurchase >= 0
                  ? 'bg-[var(--positive-soft)] text-[var(--positive)]'
                  : hasPrice
                  ? 'bg-[var(--negative-soft)] text-[var(--negative)]'
                  : 'bg-[var(--bg-elevated)] text-[var(--text-muted)]',
              )}>
                vs purchase: {hasPrice ? `${vsPurchase >= 0 ? '+' : ''}${formatUSD(vsPurchase)}` : '—'}
              </span>
            </div>

            {/* Low / high around the likely price */}
            {hasPrice && (
              <div className="grid grid-cols-2 gap-3 mb-4">
                <RangePriceInput
                  label="Low"
                  value={lowPrice}
                  auto={rangeLow === null}
                  onChange={setRangeLow}
                  onReset={() => setRangeLow(null)}
                  autoLabel="Auto · −5%"
                />
                <RangePriceInput
                  label="High"
                  value={highPrice}
                  auto={rangeHigh === null}
                  onChange={setRangeHigh}
                  onReset={() => setRangeHigh(null)}
                  autoLabel="Auto · +5%"
                />
              </div>
            )}

            {/* Break-even */}
            <div className="rounded-lg bg-[var(--bg-elevated)] px-4 py-3 space-y-1.5">
              <div className="flex justify-between items-baseline gap-3">
                <span className="text-[12px] text-[var(--text-secondary)]">Get back everything you put in, after tax</span>
                <span className={cn(
                  'text-[14px] font-semibold tabular-nums shrink-0',
                  hasPrice && form.sale_price >= breakEven.investment ? 'text-[var(--positive)]' : 'text-[var(--text-primary)]',
                )}>
                  ~{formatUSD(breakEven.investment)}
                </span>
              </div>
              <div className="flex justify-between items-baseline gap-3">
                <span className="text-[12px] text-[var(--text-muted)]">Pay off the loan and selling costs</span>
                <span className="text-[12px] text-[var(--text-secondary)] tabular-nums shrink-0">{formatUSD(breakEvenPreview)}</span>
              </div>
              <p className="text-[11px] text-[var(--text-muted)] leading-snug pt-0.5">
                What you put in: down payment, closing costs, improvements and principal paid, {formatUSD(results.totalInvested)} so far.
                {!taxState.includeTax && ' The after-tax price uses the tax settings below even while they are hidden.'}
              </p>
            </div>
          </div>

          {/* ── Agent commissions ── */}
          <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] px-6 py-5">
            <SectionLabel>Agent Commissions</SectionLabel>

            {/* Two-column agent inputs */}
            <div className="flex items-start gap-4 mb-5">
              {/* Listing agent */}
              <div className="flex-1 min-w-0">
                <p className="text-[11px] font-semibold tracking-[0.08em] uppercase text-[var(--text-muted)] mb-2">Listing Agent</p>
                <p className="text-[28px] font-bold text-[var(--text-primary)] leading-none tabular-nums">
                  {form.listing_agent_pct.toFixed(2)}
                  <span className="text-[18px] text-[var(--text-secondary)] ml-0.5">%</span>
                </p>
                <p className="text-[12px] text-[var(--text-muted)] tabular-nums mt-1">
                  {hasPrice ? formatUSD(results.listingFee) : '—'}
                </p>
                <input
                  type="range"
                  min={0} max={4} step={0.25}
                  value={form.listing_agent_pct}
                  onChange={(e) => set('listing_agent_pct', parseFloat(e.target.value))}
                  className="w-full mt-3 h-1.5 rounded-full appearance-none bg-[var(--bg-elevated)] accent-[var(--accent)] cursor-pointer"
                />
              </div>

              <div className="text-[var(--text-muted)] text-[16px] font-light pt-8 shrink-0">+</div>

              {/* Buyer's agent */}
              <div className={cn('flex-1 min-w-0 transition-opacity duration-150', !form.seller_pays_buyers && 'opacity-40')}>
                <p className="text-[11px] font-semibold tracking-[0.08em] uppercase text-[var(--text-muted)] mb-2">Buyer&apos;s Agent</p>
                <p className="text-[28px] font-bold text-[var(--text-primary)] leading-none tabular-nums">
                  {form.buyers_agent_pct.toFixed(2)}
                  <span className="text-[18px] text-[var(--text-secondary)] ml-0.5">%</span>
                </p>
                <p className="text-[12px] text-[var(--text-muted)] tabular-nums mt-1">
                  {hasPrice && form.seller_pays_buyers ? formatUSD(results.buyerFee) : '—'}
                </p>
                <input
                  type="range"
                  min={0} max={4} step={0.25}
                  value={form.buyers_agent_pct}
                  onChange={(e) => set('buyers_agent_pct', parseFloat(e.target.value))}
                  disabled={!form.seller_pays_buyers}
                  className="w-full mt-3 h-1.5 rounded-full appearance-none bg-[var(--bg-elevated)] accent-[var(--accent)] cursor-pointer disabled:cursor-default"
                />
              </div>
            </div>

            {/* Total commission row */}
            <div className="flex justify-between items-center py-3 border-t border-[var(--border-subtle)] mb-4">
              <span className="text-[13px] text-[var(--text-secondary)]">Total commission</span>
              <span className="text-[13px] font-medium text-[var(--text-primary)] tabular-nums">
                {hasPrice
                  ? `${formatUSD(results.listingFee + results.buyerFee)} (${formatPercent(form.listing_agent_pct + (form.seller_pays_buyers ? form.buyers_agent_pct : 0), 1)})`
                  : '—'}
              </span>
            </div>

            {/* Seller covers buyer toggle */}
            <div className="rounded-lg bg-[var(--bg-elevated)] px-4 py-3">
              <p className="text-[12px] font-medium text-[var(--text-secondary)] mb-2">Seller covering buyer&apos;s agent</p>
              <PillToggle
                checked={form.seller_pays_buyers}
                onChange={(v) => set('seller_pays_buyers', v)}
              />
              {!form.seller_pays_buyers && (
                <p className="text-[11px] text-[var(--text-muted)] mt-2 leading-snug">
                  Since the August 2024 NAR settlement, buyer&apos;s agent fees are now negotiable. Many sellers no longer pay this.
                </p>
              )}
            </div>
          </div>

          {/* ── Closing costs ── */}
          <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] px-6 py-5">
            <SectionLabel>Closing Costs</SectionLabel>

            {/* Transfer tax — full width */}
            <div className="mb-4">
              <div className="flex items-baseline justify-between mb-1">
                <label className="text-[12px] font-medium text-[var(--text-secondary)]">Transfer tax</label>
                <span className="text-[11px] text-[var(--text-muted)]">Set by your state, county and city</span>
              </div>
              <div className="flex items-center gap-3 mb-1">
                <input
                  type="range"
                  min={0} max={2} step={0.01}
                  value={form.transfer_tax_pct}
                  onChange={(e) => set('transfer_tax_pct', parseFloat(e.target.value))}
                  className="flex-1 h-1.5 rounded-full appearance-none bg-[var(--bg-elevated)] accent-[var(--accent)] cursor-pointer"
                />
                <div className="relative w-20 shrink-0">
                  <input
                    type="number"
                    min={0} max={3} step={0.01}
                    value={form.transfer_tax_pct}
                    onChange={(e) => set('transfer_tax_pct', Math.min(3, Math.max(0, parseFloat(e.target.value) || 0)))}
                    className="w-full bg-[var(--bg-input)] border border-[var(--border)] rounded-lg pr-6 pl-2.5 py-2 text-[13px] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)] transition-all text-right"
                  />
                  <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--text-muted)] text-[12px]">%</span>
                </div>
              </div>
              <p className="text-[11px] text-[var(--text-muted)]">
                {hasPrice ? formatUSD(results.transferTax) : '—'}
              </p>
              {form.transfer_tax_pct === 0 && (
                <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                  Some places charge none. Check your county&rsquo;s rate and enter it here.
                </p>
              )}
            </div>

            {/* Two-column: title & home warranty */}
            <div className="grid grid-cols-2 gap-3 mb-4">
              <div>
                <label className="text-[12px] font-medium text-[var(--text-secondary)] block mb-1.5">Title &amp; escrow</label>
                <MoneyInput value={form.title_escrow_fee} onChange={(v) => set('title_escrow_fee', v)} />
                <p className="mt-1 text-[11px] text-[var(--text-muted)]">Rough estimate. A title or escrow company can quote yours.</p>
              </div>
              <div>
                <label className="text-[12px] font-medium text-[var(--text-secondary)] block mb-1.5">Home warranty</label>
                <MoneyInput value={form.home_warranty_offer} onChange={(v) => set('home_warranty_offer', v)} />
              </div>
            </div>

            {/* Section total */}
            <div className="flex justify-end text-[13px] text-[var(--text-secondary)] border-t border-[var(--border-subtle)] pt-3">
              Closing costs:{' '}
              <span className="font-medium text-[var(--text-primary)] tabular-nums ml-1.5">
                {hasPrice ? formatUSD(results.transferTax + form.title_escrow_fee + form.home_warranty_offer) : '—'}
              </span>
            </div>
          </div>

          {/* ── Concessions & Preparation ── */}
          <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] px-6 py-5">
            <SectionLabel>Concessions &amp; Preparation</SectionLabel>

            {/* Concessions subsection */}
            <div className="mb-4">
              <p className="text-[10px] font-semibold tracking-[0.1em] uppercase text-[var(--text-muted)] mb-3">Concessions</p>
              <div className="space-y-3">
                <div>
                  <div className="flex items-baseline justify-between mb-1">
                    <label className="text-[12px] font-medium text-[var(--text-secondary)]">
                      Buyer closing credit
                      {hasPrice && form.buyer_credit > 0 && (
                        <span className="ml-1.5 text-[11px] text-[var(--text-muted)]">
                          ({formatPercent((form.buyer_credit / form.sale_price) * 100, 1)})
                        </span>
                      )}
                    </label>
                    {buyerCreditIsAuto
                      ? (
                        <span className="text-[10px] font-medium text-[var(--accent)] bg-[var(--accent-soft)] border border-[var(--accent-border)] rounded px-1.5 py-0.5">
                          Auto · 1%
                        </span>
                      ) : (
                        <button
                          onClick={() => {
                            setBuyerCreditIsAuto(true)
                            set('buyer_credit', form.sale_price * 0.01)
                          }}
                          className="text-[10px] text-[var(--text-muted)] hover:text-[var(--accent)] transition-colors"
                        >
                          Reset to 1%
                        </button>
                      )
                    }
                  </div>
                  <MoneyInput
                    value={form.buyer_credit}
                    onChange={(v) => {
                      setBuyerCreditIsAuto(false)
                      set('buyer_credit', v)
                    }}
                  />
                </div>
                <div>
                  <label className="text-[12px] font-medium text-[var(--text-secondary)] block mb-1.5">
                    Inspection / repair credit
                  </label>
                  <MoneyInput value={form.repair_credit} onChange={(v) => set('repair_credit', v)} />
                </div>
              </div>
            </div>

            <div className="border-t border-[var(--border-subtle)] my-4" />

            {/* Preparation subsection */}
            <div>
              <p className="text-[10px] font-semibold tracking-[0.1em] uppercase text-[var(--text-muted)] mb-3">Preparation</p>
              <div className="space-y-2">
                {prepItems.map(({ icon: Icon, label, key }) => (
                  <div key={key} className="flex items-center gap-3 py-1">
                    <div className="w-6 flex items-center justify-center shrink-0">
                      <Icon size={16} style={{ color: 'var(--text-muted)' }} />
                    </div>
                    <span className="flex-1 text-[14px] text-[var(--text-secondary)]">{label}</span>
                    <CompactMoneyInput value={form[key]} onChange={(v) => set(key, v)} />
                  </div>
                ))}
              </div>
              <div className="flex justify-end text-[13px] text-[var(--text-secondary)] border-t border-[var(--border-subtle)] pt-3 mt-3">
                Prep total:{' '}
                <span className="font-medium text-[var(--text-primary)] tabular-nums ml-1.5">
                  {formatUSD(results.totalPrep)}
                </span>
              </div>
            </div>
          </div>

          {/* Capital gains tax settings */}
          <CapGainsTaxCard
            results={results}
            taxState={taxState}
            taxResults={taxResults}
            deprYears={deprYears}
            property={property}
            capitalImprovementTxns={capitalImprovementTxns}
            hasPrice={hasPrice}
            onTaxToggle={() => patchTax({ includeTax: !taxState.includeTax })}
            onTaxTabChange={(tab) => patchTax({ activeTab: tab })}
            onTaxStateChange={patchTax}
          />

          {/* Save scenario */}
          {scenarios.length === 0 && (
            <button
              onClick={() => setSaveOpen(true)}
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] px-5 py-3.5 text-[13px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] transition-all duration-150 text-center"
            >
              Save this scenario
            </button>
          )}
        </div>

        {/* ── Right panel: report document ─────────────────────────────── */}
        <div className="flex-1 w-full lg:sticky lg:top-6 print:static">
          {!hasPrice ? (
            <EmptyStatePanel />
          ) : (
            <>
            <ValueRangeCard outcomes={rangeOutcomes} breakEven={taxState.includeTax ? breakEven.investment : results.breakEvenInvestment} afterTax={taxState.includeTax} rentToDate={operatingData.operatingCF} />
            <SaleReport
              results={results}
              taxResults={taxResults}
              taxState={taxState}
              form={form}
              property={property}
              capitalImprovements={capitalImprovements}
              currentLoanBalance={currentLoanBalance}
              effectiveDepr={effectiveDepr}
              operatingData={operatingData}
              originalLoanBalance={originalLoanBalance}
            />
            </>
          )}
        </div>
      </div>

      {/* ── Future sale projections ───────────────────────────────────────── */}
      <FutureSaleProjections
        form={form}
        taxState={taxState}
        ctx={saleCtx}
        results={results}
        taxResults={taxResults}
        property={property}
        capitalImprovements={capitalImprovements}
        mortgage={mortgage}
        currentLoanBalance={currentLoanBalance}
        projPrices={projPrices}
        onProjPricesChange={setProjPrices}
        allTransactions={allTransactions}
        onCopyProj={(text) => {
          navigator.clipboard.writeText(text).then(() => {
            setProjToastVisible(true)
            setTimeout(() => setProjToastVisible(false), 2000)
          }).catch(() => {})
        }}
      />

      {/* Projection copy toast */}
      {projToastVisible && (
        <div className="fixed bottom-24 left-1/2 -translate-x-1/2 z-50 bg-[var(--bg-elevated)] border border-[var(--border)] rounded-lg px-4 py-2.5 text-[13px] text-[var(--positive)] font-medium flex items-center gap-2 shadow-xl pointer-events-none print:hidden">
          <IconCheck size={14} />
          Projections copied to clipboard
        </div>
      )}

      {/* ── Save dialog ───────────────────────────────────────────────────── */}
      {saveOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/60" onClick={() => setSaveOpen(false)} />
          <div className="relative z-10 w-full max-w-sm rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] p-6 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-[15px] font-semibold text-[var(--text-primary)]">Save scenario</h3>
              <button onClick={() => setSaveOpen(false)} className="text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors">
                <IconX size={18} />
              </button>
            </div>
            <p className="text-[12px] text-[var(--text-secondary)] mb-3">
              {formatUSD(form.sale_price)} · Net {formatUSD(results.netProfit)}
              {taxState.includeTax && ` · After-tax ${formatUSD(taxResults.afterTaxNetProfit)}`}
            </p>
            <label className="text-[12px] font-medium text-[var(--text-secondary)] block mb-1.5">Scenario name</label>
            <input
              autoFocus
              type="text"
              value={saveName}
              onChange={(e) => setSaveName(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleSave()}
              placeholder='e.g. "Optimistic", "Low ball offer"'
              className="w-full bg-[var(--bg-input)] border border-[var(--border)] rounded-lg px-3 py-2.5 text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)] focus:shadow-[0_0_0_3px_rgba(232,168,48,0.15)] transition-all mb-4"
            />
            <button
              onClick={handleSave}
              disabled={saving || !saveName.trim()}
              className="w-full rounded-lg py-2.5 text-[13px] font-semibold transition-all duration-150 disabled:opacity-50"
              style={{ background: 'var(--accent)', color: '#0F0E0D' }}
            >
              {saving ? 'Saving…' : 'Save'}
            </button>
          </div>
        </div>
      )}

      {/* ── Compare dialog ─────────────────────────────────────────────────── */}
      {compareOpen && compareResults.length === 2 && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/60" onClick={() => setCompareOpen(false)} />
          <div className="relative z-10 w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] p-6 shadow-2xl">
            <div className="flex items-center justify-between mb-5">
              <h3 className="text-[15px] font-semibold text-[var(--text-primary)]">Scenario Comparison</h3>
              <button onClick={() => setCompareOpen(false)} className="text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors">
                <IconX size={18} />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-4">
              {compareResults.map(({ scenario, results: sr }) => (
                <div key={scenario.id} className="rounded-lg border border-[var(--border)] p-4">
                  <h4 className="text-[13px] font-semibold text-[var(--text-primary)] mb-3">{scenario.name}</h4>
                  <div className="space-y-2 text-[12px]">
                    <div className="flex justify-between">
                      <span className="text-[var(--text-secondary)]">Sale price</span>
                      <span className="font-medium text-[var(--text-primary)]">{formatUSD(scenario.sale_price)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[var(--text-secondary)]">Total costs</span>
                      <span className="font-medium text-[var(--negative)]">−{formatUSD(sr.allCosts)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[var(--text-secondary)]">Net proceeds</span>
                      <span className={cn('font-medium', sr.grossProceeds >= 0 ? 'text-[var(--positive)]' : 'text-[var(--negative)]')}>
                        {formatUSD(sr.grossProceeds)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[var(--text-secondary)]">True invested</span>
                      <span className="font-medium text-[var(--text-secondary)]">−{formatUSD(sr.totalInvested)}</span>
                    </div>
                    <div className="border-t border-[var(--border-subtle)] pt-2 flex justify-between">
                      <span className="font-semibold text-[var(--text-primary)]">Net profit</span>
                      <span className={cn('font-bold', sr.netProfit >= 0 ? 'text-[var(--positive)]' : 'text-[var(--negative)]')}>
                        {formatUSD(sr.netProfit)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[var(--text-secondary)]">Total return</span>
                      <span className={cn('font-medium', sr.totalReturn >= 0 ? 'text-[var(--accent)]' : 'text-[var(--negative)]')}>
                        {formatPercent(sr.totalReturn, 1)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[var(--text-secondary)]">Annualized</span>
                      <span className={cn('font-medium', sr.annualizedReturn >= 0 ? 'text-[var(--accent)]' : 'text-[var(--negative)]')}>
                        {formatPercent(sr.annualizedReturn, 1)}/yr
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
            {(() => {
              const [a, b] = compareResults
              const priceDiff  = a.scenario.sale_price - b.scenario.sale_price
              const profitDiff = a.results.netProfit - b.results.netProfit
              return (
                <div className="mt-4 rounded-lg border border-[var(--accent-border)] bg-[var(--accent-soft)] px-4 py-3">
                  <p className="text-[11px] font-semibold text-[var(--accent)] uppercase tracking-wider mb-2">Differences</p>
                  <div className="grid grid-cols-2 gap-3 text-[12px]">
                    <div>
                      <span className="text-[var(--text-secondary)]">Sale price gap: </span>
                      <span className="font-medium text-[var(--accent)]">{priceDiff >= 0 ? '+' : ''}{formatUSD(priceDiff)}</span>
                    </div>
                    <div>
                      <span className="text-[var(--text-secondary)]">Net profit gap: </span>
                      <span className="font-medium text-[var(--accent)]">{profitDiff >= 0 ? '+' : ''}{formatUSD(profitDiff)}</span>
                    </div>
                  </div>
                </div>
              )
            })()}
          </div>
        </div>
      )}

      {/* ── Mobile sticky bottom bar ─────────────────────────────────────── */}
      <div
        className="fixed bottom-[60px] md:bottom-0 left-0 right-0 z-30 lg:hidden flex items-center justify-between px-5 border-t border-[var(--border)] bg-[var(--bg-surface)] print:hidden"
        style={{ height: '64px' }}
      >
        <div>
          <p className="text-[11px] text-[var(--text-muted)] uppercase tracking-wider">
            {taxState.includeTax && hasPrice ? 'Net after tax' : 'Net before tax'}
          </p>
          <p className={cn(
            'text-[20px] font-bold tabular-nums',
            !hasPrice ? 'text-[var(--text-muted)]'
              : (taxState.includeTax ? taxResults.netCashAfterTax : results.grossProceeds) >= 0 ? 'text-[var(--positive)]' : 'text-[var(--negative)]',
          )}>
            {hasPrice ? formatUSD(taxState.includeTax ? taxResults.netCashAfterTax : results.grossProceeds) : '—'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {hasPrice && (
            <button
              onClick={() => {
                const text = generateReportText(results, taxResults, taxState, form, property, capitalImprovements, currentLoanBalance, effectiveDepr, operatingData, originalLoanBalance)
                navigator.clipboard.writeText(text).catch(() => {})
              }}
              className="flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-transparent px-3 py-1.5 text-[12px] text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] transition-colors"
            >
              <IconClipboard size={13} style={{ color: 'var(--accent)' }} />
              Copy
            </button>
          )}
          <button
            onClick={() => setSaveOpen(true)}
            className="rounded-lg px-5 py-2 text-[13px] font-semibold transition-all duration-150"
            style={{ background: 'var(--accent)', color: '#0F0E0D' }}
          >
            Save
          </button>
        </div>
      </div>

    </div>
  )
}
