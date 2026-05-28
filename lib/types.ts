export type ExpenseCategory =
  | 'mortgage_pi'
  | 'property_tax'
  | 'home_insurance'
  | 'flood_insurance'
  | 'utilities'
  | 'home_warranty'
  | 'maintenance'
  | 'extra_principal'
  | 'pmi'
  | 'other'

export const EXPENSE_CATEGORIES: { value: ExpenseCategory; label: string }[] = [
  { value: 'mortgage_pi', label: 'Mortgage P&I' },
  { value: 'property_tax', label: 'Property Tax' },
  { value: 'home_insurance', label: 'Home Insurance' },
  { value: 'flood_insurance', label: 'Flood Insurance' },
  { value: 'utilities', label: 'Utilities' },
  { value: 'home_warranty', label: 'Home Warranty' },
  { value: 'maintenance', label: 'Maintenance' },
  { value: 'extra_principal', label: 'Extra Principal' },
  { value: 'pmi', label: 'PMI' },
  { value: 'other', label: 'Other' },
]

export interface Property {
  id: string
  owner_uid: string
  name: string
  address: string | null
  purchase_price: number
  purchase_date: string
  down_payment: number
  created_at: string
}

export interface Mortgage {
  id: string
  property_id: string
  original_balance: number
  interest_rate: number
  term_months: number
  start_date: string
  monthly_pi_payment: number
  monthly_escrow: number
  monthly_total_payment: number
}

export interface LoanBalanceSnapshot {
  id: string
  property_id: string
  year: number
  start_balance: number
  end_balance: number
  source: string | null
}

export interface IncomeEntry {
  id: string
  property_id: string
  year: number
  month: number
  amount: number
  notes: string | null
}

export interface ExpenseEntry {
  id: string
  property_id: string
  year: number
  month: number
  category: ExpenseCategory
  amount: number
  notes: string | null
}

export interface PropertyValuation {
  id: string
  property_id: string
  year: number
  estimated_value: number
  source: string | null
}

export interface EscrowBalanceSnapshot {
  id: string
  property_id: string
  year: number
  closing_balance: number
}

export interface AmortizationEntry {
  month: number
  year: number
  payment: number
  principal: number
  interest: number
  balance: number
}
