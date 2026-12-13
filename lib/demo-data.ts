// Sample data for the public demo. A made-up owner with three rentals of
// different shapes, so every page has something real to show:
//
//   Cedar Lane House     Boise, ID     bought 2019 with a loan, extra principal
//                                      at the end of 2021, a tenant change with a vacant
//                                      month, a new HVAC, 1098s every year and a
//                                      recent mortgage statement
//   Riverside Condo      Columbus, OH  bought 2021 with cash, HOA dues, property
//                                      tax paid twice a year, a vacant month and
//                                      a new water heater
//   Oak Street Townhome  Raleigh, NC   bought 2025 with a loan at today's rates,
//                                      a make-ready month, no 1098 for this year yet
//
// None of it is anyone's real property. Everything is built relative to `now`,
// so the history always runs up to the current month. Loan figures (1098
// interest, balances, the statement) come from the app's own amortization
// math, so the reconciliation card and the dashboard agree with each other.
// demo-data.test.ts checks this.

import { buildMortgageEntries } from './mortgage-auto-gen'
import {
  buildLoanInputs, getBalanceAsOf, getYearScheduleTotals,
} from './amortization'
import type {
  EntryStyle, Mortgage, Property, SaleScenario, Transaction, TransactionCategory, TransactionType,
  YearlyMortgageSummary,
} from './types'

export type DemoProperty = Omit<Property, 'id' | 'owner_uid' | 'created_at' | 'cash_to_close'>
export type DemoMortgage = Omit<Mortgage, 'id' | 'property_id'>
export type DemoTransaction = Omit<Transaction, 'id' | 'property_id' | 'created_at'>
export type DemoSummary = Omit<YearlyMortgageSummary, 'id' | 'property_id' | 'entered_at'>
export type DemoScenario = Omit<SaleScenario, 'id' | 'property_id' | 'created_at'>

export interface DemoPropertySeed {
  property: DemoProperty
  mortgage: DemoMortgage | null
  transactions: DemoTransaction[]
  summaries: DemoSummary[]
  scenarios: DemoScenario[]
}

// ── Helpers ──────────────────────────────────────────────────────────────────

const ym = (year: number, month: number) => year * 12 + (month - 1)
const round2 = (n: number) => Math.round(n * 100) / 100
const pad = (n: number) => String(n).padStart(2, '0')
const isoDate = (year: number, month: number, day: number) => `${year}-${pad(month)}-${pad(day)}`

/** Small, repeatable wobble (−1…1) so monthly bills don't all look the same. */
function wobble(key: string): number {
  let h = 2166136261
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return ((h >>> 0) % 2001) / 1000 - 1
}

interface Clock { year: number; month: number; day: number }

function clockOf(now: Date): Clock {
  return { year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate() }
}

/** Months from (year, month) through (toYear, toMonth), inclusive. */
function* months(year: number, month: number, toYear: number, toMonth: number) {
  for (let i = ym(year, month); i <= ym(toYear, toMonth); i++) {
    yield { year: Math.floor(i / 12), month: (i % 12) + 1 }
  }
}

class Ledger {
  readonly rows: DemoTransaction[] = []
  constructor(private readonly clock: Clock) {}

  /** A dated entry. Skipped if it falls after today. */
  dated(
    type: TransactionType, category: TransactionCategory, amount: number,
    year: number, month: number, day: number,
    notes: string | null = null, paidViaEscrow = false,
  ) {
    const c = this.clock
    if (ym(year, month) > ym(c.year, c.month)) return
    if (ym(year, month) === ym(c.year, c.month) && day > c.day) return
    this.rows.push(row(type, category, amount, 'dated', year, month, isoDate(year, month, day), notes, paidViaEscrow))
  }

  /** A full-year total (no month), as the 1098 dialog records escrow payments. */
  annual(
    type: TransactionType, category: TransactionCategory, amount: number, year: number,
    notes: string | null = null, paidViaEscrow = false,
  ) {
    this.rows.push(row(type, category, amount, 'annual_lump', year, null, null, notes, paidViaEscrow))
  }
}

function row(
  type: TransactionType, category: TransactionCategory, amount: number, entryStyle: EntryStyle,
  year: number, month: number | null, date: string | null, notes: string | null, paidViaEscrow: boolean,
): DemoTransaction {
  return {
    type, category, amount: round2(amount), entry_style: entryStyle,
    date, year, month, notes, paid_via_escrow: paidViaEscrow, auto_generated: false,
  }
}

/** Rent from a list of lease steps ("from this month, rent is X"), skipping vacant months. */
function addRent(
  ledger: Ledger, steps: { from: [number, number]; amount: number }[], vacant: [number, number][],
  until: Clock, day = 3,
) {
  const vacantSet = new Set(vacant.map(([y, m]) => ym(y, m)))
  const [fy, fm] = steps[0].from
  for (const { year, month } of months(fy, fm, until.year, until.month)) {
    if (vacantSet.has(ym(year, month))) continue
    const step = [...steps].reverse().find((s) => ym(s.from[0], s.from[1]) <= ym(year, month))!
    ledger.dated('income', 'rental_income', step.amount, year, month, day, null)
  }
}

/** A monthly bill that grows a little each year and moves a little each month. */
function addMonthlyBill(
  ledger: Ledger, category: TransactionCategory, base: number, growth: number, spread: number,
  from: [number, number], until: Clock, day: number, key: string, notes: string | null = null,
) {
  for (const { year, month } of months(from[0], from[1], until.year, until.month)) {
    const amount = base * Math.pow(1 + growth, year - from[0]) + spread * wobble(`${key}-${year}-${month}`)
    ledger.dated('expense', category, amount, year, month, day, notes)
  }
}

/**
 * 1098s for every full year before this one, built from the app's own
 * schedule, plus the escrow payments the 1098 dialog would record.
 */
function addLoanHistory(
  ledger: Ledger, mortgage: DemoMortgage, clock: Clock,
  escrow: (year: number) => { taxes: number; insurance: number },
): DemoSummary[] {
  const m = { ...mortgage, id: 'demo', property_id: 'demo' } as Mortgage
  const inputs = buildLoanInputs(null, ledger.rows, [])
  const firstYear = new Date(mortgage.start_date + 'T12:00:00').getFullYear()
  const summaries: DemoSummary[] = []
  for (let year = firstYear; year < clock.year; year++) {
    const totals = getYearScheduleTotals(m, year, undefined, inputs)
    const begin = year === firstYear ? mortgage.original_balance : round2(totals.beginningBalance)
    const end = round2(totals.endingBalance)
    const e = escrow(year)
    summaries.push({
      year,
      interest_paid: round2(totals.interest),
      beginning_balance: begin,
      ending_balance: end,
      principal_paid: round2(begin - end),
      pmi_paid: null,
      escrow_insurance: e.insurance || null,
      escrow_taxes: e.taxes || null,
      escrow_closing_balance: round2((e.taxes + e.insurance) / 4),
      interest_on_escrow: null,
      escrow_refund: null,
      source: '1098',
    })
    if (e.insurance > 0) ledger.annual('expense', 'home_insurance', e.insurance, year, 'From 1098 escrow disbursement', true)
    if (e.taxes > 0) ledger.annual('expense', 'property_tax', e.taxes, year, 'From 1098 escrow disbursement', true)
  }
  return summaries
}

/** Balance on the latest monthly statement (last month), from the schedule. */
function statementBalance(
  mortgage: DemoMortgage, ledger: Ledger, summaries: DemoSummary[], clock: Clock,
): { actual_balance: number; actual_balance_date: string } | null {
  const last = ym(clock.year, clock.month) - 1
  const year = Math.floor(last / 12)
  const month = (last % 12) + 1
  const m = { ...mortgage, id: 'demo', property_id: 'demo' } as Mortgage
  const inputs = buildLoanInputs(null, ledger.rows, summaries)
  const balance = getBalanceAsOf(m, inputs, new Date(year, month - 1, 15))
  return { actual_balance: round2(balance), actual_balance_date: isoDate(year, month, 1) }
}

function scenarioDefaults(): Omit<DemoScenario, 'name' | 'sale_price' | 'state_tax_rate' | 'projection_prices'> {
  return {
    listing_agent_pct: 2.5, buyers_agent_pct: 2.5, seller_pays_buyers: true,
    transfer_tax_pct: 0, title_escrow_fee: 2_200, home_warranty: 0,
    buyer_credit: 0, repair_credit: 0, staging_cleaning: 600, presale_repairs: 1_500, other_prep: 0,
    include_tax: true, use_custom_rates: false, cg_rate: 15, recapture_rate: 25,
    include_state_tax: true, depreciation_entry_mode: 'per_year',
    depreciation_total: null, depreciation_per_year: null,
  }
}

const firstOfMonth = (c: Clock) => isoDate(c.year, c.month, 1)

// ── The three properties ─────────────────────────────────────────────────────

function cedarLane(clock: Clock): DemoPropertySeed {
  const ledger = new Ledger(clock)
  const mortgage: DemoMortgage = {
    original_balance: 228_000,
    interest_rate: 0.04125,
    term_months: 360,
    origination_date: '2019-06-14',
    start_date: '2019-08-01',
    actual_balance: null,
    actual_balance_date: null,
  }

  addRent(ledger, [
    { from: [2019, 8], amount: 1_850 },
    { from: [2020, 8], amount: 1_895 },
    { from: [2021, 8], amount: 1_950 },
    { from: [2022, 8], amount: 2_100 },   // new tenant after a vacant July
    { from: [2023, 8], amount: 2_175 },
    { from: [2024, 8], amount: 2_240 },
    { from: [2025, 8], amount: 2_295 },
    { from: [2026, 8], amount: 2_350 },
  ], [[2022, 7]], clock)

  addMonthlyBill(ledger, 'water', 44, 0.04, 9, [2019, 7], clock, 18, 'cedar-water')
  addMonthlyBill(ledger, 'sewer', 37, 0.035, 3, [2019, 7], clock, 18, 'cedar-sewer')

  for (const { year, month } of months(2019, 10, clock.year, clock.month)) {
    if (month % 3 === 1) ledger.dated('expense', 'pest_control', year < 2023 ? 89 : 95, year, month, 12, 'Quarterly service')
  }
  for (let year = 2019; year <= clock.year; year++) {
    ledger.dated('expense', 'home_warranty', 540 + (year - 2019) * 15, year, 8, 1, 'Annual home warranty plan')
  }

  ledger.dated('expense', 'repairs', 285, 2020, 11, 9, 'Garbage disposal replaced')
  ledger.dated('expense', 'extra_principal', 10_000, 2021, 12, 20, 'Year-end bonus toward principal')
  ledger.dated('expense', 'cleaning', 425, 2022, 7, 6, 'Move-out cleaning')
  ledger.dated('expense', 'repairs', 1_350, 2022, 7, 14, 'Paint and drywall patch between tenants')
  ledger.dated('expense', 'capital_improvement', 7_800, 2023, 5, 22, 'New HVAC system')
  ledger.dated('expense', 'repairs', 310, 2024, 2, 7, 'Plumber: kitchen drain')
  ledger.dated('expense', 'repairs', 640, 2025, 9, 19, 'Back fence repair')

  // Property tax and insurance go through escrow. Full years come from the 1098.
  const taxes: Record<number, number> = {
    2019: 1_120, 2020: 2_240, 2021: 2_315, 2022: 2_480, 2023: 2_610, 2024: 2_705, 2025: 2_790, 2026: 2_860,
  }
  const insurance: Record<number, number> = {
    2019: 0,   // the first year's premium was paid at closing
    2020: 1_010, 2021: 1_045, 2022: 1_120, 2023: 1_240, 2024: 1_365, 2025: 1_410, 2026: 1_455,
  }
  const escrow = (year: number) => ({
    taxes: taxes[year] ?? Math.round(2_860 * Math.pow(1.03, year - 2026)),
    insurance: insurance[year] ?? Math.round(1_455 * Math.pow(1.04, year - 2026)),
  })
  ledger.dated('expense', 'home_insurance', 980, 2019, 6, 14, 'First-year premium paid at closing')
  const summaries = addLoanHistory(ledger, mortgage, clock, escrow)

  // This year, before the 1098 arrives: the lender's escrow statement shows each payment.
  const thisYear = escrow(clock.year)
  ledger.dated('expense', 'property_tax', thisYear.taxes / 2, clock.year, 6, 12, 'Paid from escrow (first half)', true)
  ledger.dated('expense', 'home_insurance', thisYear.insurance, clock.year, 7, 1, 'Paid from escrow (renewal)', true)
  ledger.dated('expense', 'property_tax', thisYear.taxes / 2, clock.year, 12, 10, 'Paid from escrow (second half)', true)

  Object.assign(mortgage, statementBalance(mortgage, ledger, summaries, clock))

  return {
    property: {
      name: 'Cedar Lane House',
      address: '214 Cedar Ln, Boise, ID 83702',
      purchase_price: 285_000,
      purchase_date: '2019-06-14',
      down_payment: 57_000,
      closing_costs: 6_200,
      current_value: 418_000,
      current_value_source: 'Zillow',
      current_value_date: firstOfMonth(clock),
      building_pct: 78,
    },
    mortgage,
    transactions: ledger.rows,
    summaries,
    scenarios: [{
      ...scenarioDefaults(),
      name: 'List at $415k',
      sale_price: 415_000,
      state_tax_rate: 5.3,
      projection_prices: {
        [clock.year + 1]: 428_000,
        [clock.year + 2]: 441_000,
        [clock.year + 3]: 454_000,
        [clock.year + 4]: 468_000,
        [clock.year + 5]: 482_000,
      },
    }],
  }
}

function riversideCondo(clock: Clock): DemoPropertySeed {
  const ledger = new Ledger(clock)

  addRent(ledger, [
    { from: [2021, 5], amount: 1_325 },
    { from: [2022, 5], amount: 1_375 },
    { from: [2023, 5], amount: 1_425 },
    { from: [2023, 10], amount: 1_450 },   // new tenant after a vacant September
    { from: [2024, 10], amount: 1_495 },
    { from: [2025, 10], amount: 1_540 },
    { from: [2026, 10], amount: 1_575 },
  ], [[2023, 9]], clock, 1)

  addMonthlyBill(ledger, 'water', 33, 0.04, 6, [2021, 4], clock, 21, 'condo-water')
  addMonthlyBill(ledger, 'sewer', 28, 0.04, 3, [2021, 4], clock, 21, 'condo-sewer')

  const hoa: Record<number, number> = { 2021: 235, 2022: 235, 2023: 245, 2024: 260, 2025: 270, 2026: 270 }
  for (const { year, month } of months(2021, 4, clock.year, clock.month)) {
    ledger.dated('expense', 'other', hoa[year] ?? 280, year, month, 1, 'HOA dues')
  }

  // Paid in cash, so the owner pays property tax (two halves) and insurance directly.
  const taxHalf: Record<number, number> = { 2021: 1_410, 2022: 1_425, 2023: 1_440, 2024: 1_610, 2025: 1_625, 2026: 1_640 }
  const insurance: Record<number, number> = { 2021: 420, 2022: 435, 2023: 455, 2024: 490, 2025: 515, 2026: 540 }
  for (let year = 2021; year <= clock.year; year++) {
    if (year > 2021) ledger.dated('expense', 'property_tax', taxHalf[year] ?? 1_660, year, 2, 15, 'First half')
    ledger.dated('expense', 'property_tax', taxHalf[year] ?? 1_660, year, 7, 15, 'Second half')
    ledger.dated('expense', 'home_insurance', insurance[year] ?? 560, year, 3, 22, 'Condo (HO-6) policy')
  }

  ledger.dated('expense', 'repairs', 180, 2022, 8, 4, 'AC tune-up')
  ledger.dated('expense', 'cleaning', 275, 2023, 9, 2, 'Move-out cleaning')
  ledger.dated('expense', 'repairs', 480, 2023, 9, 11, 'Paint touch-up between tenants')
  ledger.dated('expense', 'capital_improvement', 1_480, 2024, 6, 17, 'Water heater replaced')
  ledger.dated('expense', 'repairs', 265, 2025, 1, 28, 'Dishwasher repair')

  return {
    property: {
      name: 'Riverside Condo',
      address: '88 Riverside Dr, Unit 4B, Columbus, OH 43215',
      purchase_price: 172_000,
      purchase_date: '2021-03-22',
      down_payment: 172_000,   // paid in cash
      closing_costs: 3_400,
      current_value: 198_000,
      current_value_source: 'Redfin',
      current_value_date: firstOfMonth(clock),
      building_pct: 85,
    },
    mortgage: null,
    transactions: ledger.rows,
    summaries: [],
    scenarios: [],
  }
}

function oakStreet(clock: Clock): DemoPropertySeed {
  const ledger = new Ledger(clock)
  const mortgage: DemoMortgage = {
    original_balance: 255_000,
    interest_rate: 0.0675,
    term_months: 360,
    origination_date: '2025-04-18',
    start_date: '2025-06-01',
    actual_balance: null,
    actual_balance_date: null,
  }

  ledger.dated('expense', 'home_insurance', 1_180, 2025, 4, 18, 'First-year premium paid at closing')
  ledger.dated('expense', 'repairs', 2_400, 2025, 5, 9, 'Interior paint and fixes before the first tenant')
  ledger.dated('expense', 'cleaning', 300, 2025, 5, 27, 'Make-ready cleaning')

  addRent(ledger, [
    { from: [2025, 6], amount: 2_150 },
    { from: [2026, 6], amount: 2_210 },
  ], [], clock)

  addMonthlyBill(ledger, 'water', 52, 0.04, 8, [2025, 5], clock, 16, 'oak-water')
  addMonthlyBill(ledger, 'sewer', 44, 0.04, 5, [2025, 5], clock, 16, 'oak-sewer')
  for (const { year, month } of months(2025, 5, clock.year, clock.month)) {
    ledger.dated('expense', 'other', 95, year, month, 1, 'HOA dues')
    if (month % 3 === 0) ledger.dated('expense', 'pest_control', 85, year, month, 10, 'Quarterly service')
  }

  // The first year's insurance was paid at closing; escrow pays it from the second year.
  const escrow = (year: number) => ({
    taxes: year === 2025 ? 2_780 : Math.round(2_860 * Math.pow(1.03, year - 2026)),
    insurance: year === 2025 ? 0 : Math.round(1_240 * Math.pow(1.04, year - 2026)),
  })
  const summaries = addLoanHistory(ledger, mortgage, clock, escrow)
  const thisYear = escrow(clock.year)
  ledger.dated('expense', 'home_insurance', thisYear.insurance, clock.year, 4, 18, 'Paid from escrow (renewal)', true)
  ledger.dated('expense', 'property_tax', thisYear.taxes, clock.year, 11, 20, 'Paid from escrow', true)

  return {
    property: {
      name: 'Oak Street Townhome',
      address: '1407 Oak St, Raleigh, NC 27603',
      purchase_price: 340_000,
      purchase_date: '2025-04-18',
      down_payment: 85_000,
      closing_costs: 7_900,
      current_value: null,
      current_value_source: null,
      current_value_date: null,
      building_pct: 75,
    },
    mortgage,
    transactions: ledger.rows,
    summaries,
    scenarios: [],
  }
}

/**
 * The sample owner's rentals, with history up to `now`. Mortgage payments
 * (auto-generated mortgage_pi entries) are included, the same way the app
 * creates them for a new property.
 */
export function buildDemoPortfolio(now: Date = new Date()): DemoPropertySeed[] {
  const clock = clockOf(now)
  return [cedarLane(clock), riversideCondo(clock), oakStreet(clock)].map((seed) => {
    if (!seed.mortgage) return seed
    const payments: DemoTransaction[] = buildMortgageEntries(seed.mortgage, '', now).map((e) => ({
      type: e.type, category: e.category, amount: e.amount, entry_style: e.entry_style,
      date: e.date, year: e.year, month: e.month, notes: null, paid_via_escrow: false, auto_generated: true,
    }))
    return { ...seed, transactions: [...payments, ...seed.transactions] }
  })
}
