export interface Property {
  id: string
  owner_uid: string
  name: string
  address: string | null
  purchase_price: number
  purchase_date: string
  down_payment: number
  closing_costs: number
  cash_to_close: number
  // Optional: market value the owner entered (Zillow, appraisal, etc.)
  current_value: number | null
  current_value_source: string | null
  current_value_date: string | null
  // Optional: share of the purchase price that is the building, not land (0–100).
  // Find it on the county tax bill: improvements ÷ (land + improvements). Defaults to 80.
  building_pct: number | null
  // Optional: for a home the owner lived in before renting it out, the day it
  // became a rental and its market value that day. Empty for a home bought as a rental.
  rental_start_date?: string | null
  value_at_conversion?: number | null
  created_at: string
}

export interface Mortgage {
  id: string
  property_id: string
  original_balance: number
  interest_rate: number
  term_months: number
  origination_date: string | null
  start_date: string
  // Optional: the balance on a recent statement, after that month's payment
  actual_balance: number | null
  actual_balance_date: string | null
  // Closing costs of a refinance. Empty for the first loan, whose costs are on the property.
  closing_costs?: number | null
}

export interface AmortizationEntry {
  month: number
  year: number
  principal: number    // regular principal from the required payment
  interest: number
  extra: number        // extra principal recorded for this month
  adjustment: number   // correction to match a known balance (1098 or statement)
  balance: number
}

export interface YearlyMortgageSummary {
  id: string
  property_id: string
  year: number
  interest_paid: number
  beginning_balance: number
  ending_balance: number
  principal_paid: number
  pmi_paid: number | null
  escrow_insurance: number | null
  escrow_taxes: number | null
  escrow_closing_balance: number | null
  interest_on_escrow: number | null
  escrow_refund: number | null
  source: string
  entered_at: string
  // Several 1098s can cover one year: a refinance, or a new mortgage company.
  mortgage_id?: string | null        // which loan; empty on older rows
  lender?: string | null             // who sent the form
  period_start_month?: number        // months the form covers, 1–12 (default all year)
  period_end_month?: number
}

export type TransactionType = 'income' | 'expense'
export type EntryStyle = 'dated' | 'annual_lump'

export type TransactionCategory =
  | 'rental_income'
  | 'escrow_refund'
  | 'mortgage_pi'
  | 'extra_principal'
  | 'water'
  | 'sewer'
  | 'home_warranty'
  | 'repairs'
  | 'capital_improvement'
  | 'cleaning'
  | 'home_insurance'
  | 'flood_insurance'
  | 'pest_control'
  | 'property_tax'
  | 'pmi'
  | 'hoa'
  | 'property_management'
  | 'utilities'
  | 'other'

export const CATEGORY_LABELS: Record<string, string> = {
  rental_income:       'Rental Income',
  escrow_refund:       'Escrow Refund',
  mortgage_pi:         'Mortgage P&I',
  extra_principal:     'Extra Principal',
  water:               'Water',
  sewer:               'Sewer',
  home_warranty:       'Home Warranty',
  repairs:             'Repairs',
  capital_improvement: 'Capital Improvement',
  cleaning:            'Cleaning',
  home_insurance:      'Home Insurance',
  flood_insurance:     'Flood Insurance',
  pest_control:        'Pest Control',
  property_tax:        'Property Tax',
  pmi:                 'PMI',
  hoa:                 'HOA Dues',
  property_management: 'Property Management',
  utilities:           'Utilities',
  other:               'Other',
}

export const INCOME_CATEGORIES: { value: TransactionCategory; label: string }[] = [
  { value: 'rental_income', label: 'Rental Income' },
  { value: 'escrow_refund', label: 'Escrow Refund' },
]

export const EXPENSE_CATEGORIES_USER: { value: TransactionCategory; label: string }[] = [
  { value: 'extra_principal',     label: 'Extra Principal' },
  { value: 'hoa',                 label: 'HOA Dues' },
  { value: 'property_management', label: 'Property Management' },
  { value: 'utilities',           label: 'Utilities' },
  { value: 'water',               label: 'Water' },
  { value: 'sewer',               label: 'Sewer' },
  { value: 'home_warranty',       label: 'Home Warranty' },
  { value: 'repairs',             label: 'Repairs' },
  { value: 'capital_improvement', label: 'Capital Improvement' },
  { value: 'cleaning',            label: 'Cleaning' },
  { value: 'home_insurance',      label: 'Home Insurance' },
  { value: 'flood_insurance',     label: 'Flood Insurance' },
  { value: 'pest_control',        label: 'Pest Control' },
  { value: 'property_tax',        label: 'Property Tax' },
  { value: 'pmi',                 label: 'PMI' },
  { value: 'other',               label: 'Other' },
]

// The bills every rental has. Water, sewer and other utilities aren't here
// because many owners don't pay them (the tenant or HOA does).
export const KEY_CATEGORIES = [
  'rental_income', 'mortgage_pi', 'property_tax', 'home_insurance',
] as const

/** Categories a year needs to count as complete. A property bought with cash has no mortgage payment. */
export function keyCategories(hasLoan = true): readonly string[] {
  return hasLoan ? KEY_CATEGORIES : KEY_CATEGORIES.filter((c) => c !== 'mortgage_pi')
}

export interface Transaction {
  id: string
  property_id: string
  type: TransactionType
  category: TransactionCategory
  amount: number
  entry_style: EntryStyle
  date: string | null
  year: number
  month: number | null
  notes: string | null
  paid_via_escrow: boolean
  auto_generated: boolean
  created_at: string
}

export interface SaleScenario {
  id: string
  property_id: string
  name: string
  sale_price: number
  listing_agent_pct: number
  buyers_agent_pct: number
  seller_pays_buyers: boolean
  transfer_tax_pct: number
  title_escrow_fee: number
  home_warranty: number
  buyer_credit: number
  repair_credit: number
  staging_cleaning: number
  presale_repairs: number
  other_prep: number
  include_tax: boolean
  use_custom_rates: boolean
  cg_rate: number
  recapture_rate: number
  state_tax_rate: number
  include_state_tax: boolean
  depreciation_entry_mode: string | null
  depreciation_total: number | null
  depreciation_per_year: Record<string, number> | null
  projection_prices: Record<string, number> | null
  created_at: string
}

export type YearStatus = 'complete' | 'partial' | 'empty'

export function getYearStatus(transactions: Transaction[], year: number, hasLoan = true): YearStatus {
  const yearTxns = transactions.filter((t) => t.year === year)
  if (!yearTxns.some((t) => !t.auto_generated)) return 'empty'
  const categories = new Set(yearTxns.map((t) => t.category))
  const allPresent = keyCategories(hasLoan).every((c) => categories.has(c as TransactionCategory))
  return allPresent ? 'complete' : 'partial'
}
