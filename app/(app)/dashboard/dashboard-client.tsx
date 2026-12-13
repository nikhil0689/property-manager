'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { IconPlus } from '@tabler/icons-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Badge } from '@/components/ui/badge'
import { QuickAddDialog, type QuickAddConfig } from '@/components/quick-add-dialog'
import { computeCurrentEquity } from '@/lib/equity'
import { getYearScheduleTotals, buildLoanInputs } from '@/lib/amortization'
import { summarizeTransactions } from '@/lib/cashflow'
import { createClient } from '@/lib/supabase/client'
import { formatUSD, MONTHS, currentYear } from '@/lib/format'
import { keyCategories, type Transaction, type YearStatus, type YearlyMortgageSummary } from '@/lib/types'
import type { Property, Mortgage } from '@/lib/types'
import { cn } from '@/lib/utils'

interface Props {
  properties: Property[]
  property: Property
  mortgage: Mortgage | null
  transactions: Transaction[]
  yearStatuses: Record<number, YearStatus>
  year: number
  years: number[]
  yearlySummaries: YearlyMortgageSummary[]
  // Extra principal from every year, so the loan balance follows what was actually paid
  extraPrincipalTxns: Pick<Transaction, 'category' | 'amount' | 'year' | 'month'>[]
}

interface CustomValue {
  value: number
  source: string
  date: string
}

function isMonthLockedForIncome(year: number, month: number, purchaseDate: string): boolean {
  const pd = new Date(purchaseDate + 'T12:00:00')
  if (year < pd.getFullYear()) return true
  if (year === pd.getFullYear() && month <= pd.getMonth() + 1) return true
  const now = new Date()
  if (year > now.getFullYear()) return true
  if (year === now.getFullYear() && month > now.getMonth() + 1) return true
  return false
}

export function DashboardClient({ properties, property, mortgage, transactions, yearStatuses, year, years, yearlySummaries, extraPrincipalTxns }: Props) {
  const router = useRouter()
  const loanInputs = buildLoanInputs(mortgage, extraPrincipalTxns, yearlySummaries)
  const equity = computeCurrentEquity(property, mortgage, loanInputs)

  const [quickAddOpen, setQuickAddOpen]     = useState(false)
  const [quickAddConfig, setQuickAddConfig] = useState<QuickAddConfig>({})
  const [customValue, setCustomValue]       = useState<CustomValue | null>(() =>
    Number(property.current_value) > 0
      ? {
          value: Number(property.current_value),
          source: property.current_value_source ?? 'Estimate',
          date: (property.current_value_date ?? '').slice(0, 7),
        }
      : null
  )
  const [valueError, setValueError]         = useState<string | null>(null)
  const [valueModalOpen, setValueModalOpen] = useState(false)
  const [valueInput, setValueInput]         = useState('')
  const [valueSource, setValueSource]       = useState('Zillow')
  const [valueDate, setValueDate]           = useState(() => new Date().toISOString().slice(0, 7))

  function openQuickAdd(config: QuickAddConfig = {}) {
    setQuickAddConfig(config)
    setQuickAddOpen(true)
  }

  // ── Cash flow calculations ──────────────────────────────────────────────────

  // Escrow refunds are not income: the app records what escrow paid out, not
  // what went into it, so the refund was never counted as spent. See lib/cashflow.ts.
  const cf              = summarizeTransactions(transactions)
  const totalIncome     = cf.income
  const rentalIncome    = cf.rentalIncome
  const escrowRefundYTD = cf.escrowRefund
  const totalExpenses   = transactions.filter((t) => t.type === 'expense').reduce((s, t) => s + Number(t.amount), 0)
  const operatingExpenses = cf.operatingExpenses

  // Interest for selected year: prefer 1098 verified, fall back to amortization schedule
  const yearSummary = yearlySummaries.find((s) => s.year === year) ?? null
  let interestPaid = 0
  let interestSource: 'verified' | 'estimated' = 'estimated'
  if (yearSummary?.interest_paid) {
    interestPaid = yearSummary.interest_paid
    interestSource = 'verified'
  } else if (mortgage) {
    const now = new Date()
    const upToMonth = year === now.getFullYear() ? now.getMonth() + 1 : undefined
    interestPaid = getYearScheduleTotals(mortgage, year, upToMonth, loanInputs).interest
    interestSource = 'estimated'
  }

  // Operating CF = income − operating expenses − interest (excl. principal only)
  const operatingCF = totalIncome - operatingExpenses - interestPaid
  // Net CF = income − all expenses (unchanged)
  const netCF = totalIncome - totalExpenses

  // ── Property value & equity ─────────────────────────────────────────────────

  const effectivePropertyValue = customValue?.value ?? equity?.currentPropertyValue ?? property.purchase_price
  const appreciation = customValue ? (customValue.value - Number(property.purchase_price)) : null
  const effectiveEquityTotal = equity ? (effectivePropertyValue - equity.currentLoanBalance) : null

  // ── Data quality ────────────────────────────────────────────────────────────

  const emptyYears = Object.entries(yearStatuses)
    .filter(([, s]) => s === 'empty')
    .map(([y]) => parseInt(y))
    .sort((a, b) => a - b)

  const incomeMonths = new Set(
    transactions
      .filter((t) => t.category === 'rental_income' && t.entry_style === 'dated' && t.month !== null)
      .map((t) => t.month)
  )

  function dotColor(status: YearStatus): string {
    if (status === 'complete') return 'bg-[var(--positive)]'
    if (status === 'partial')  return 'bg-[var(--accent)]'
    return 'bg-[#3A3835]'
  }

  const categories   = new Set<string>(transactions.map((t) => t.category))
  const neededKeys   = keyCategories(!!mortgage)
  const missingKey   = neededKeys.filter((c) => !categories.has(c))
  const purchaseYear = new Date(property.purchase_date + 'T12:00:00').getFullYear()
  const isPartialYear = year === purchaseYear || year === currentYear()

  const maxBar = Math.max(totalIncome, totalExpenses, 1)

  const loanBalanceSub = !mortgage ? 'No loan · paid cash'
    : equity.balanceSource === 'statement'
      ? 'From your statement balance + schedule'
      : equity.balanceSource === '1098'
        ? `From your ${equity.balanceSourceYear} 1098 + schedule`
        : 'Estimated · schedule + extra principal'

  // Metric card subs
  const operatingCFSub = interestSource === 'verified'
    ? `Interest from ${year} 1098`
    : 'Interest estimated from schedule'

  const netCFSub = emptyYears.length > 0
    ? `⚠ No data for ${emptyYears.join(', ')}`
    : 'From your transaction records'

  const equitySub = customValue
    ? `${customValue.source} est. · ${customValue.date}`
    : 'Add current value for full accuracy'

  // Value modal handlers — the value is saved on the property so it sticks
  async function saveValue(next: CustomValue | null) {
    setValueError(null)
    const { error } = await createClient()
      .from('properties')
      .update({
        current_value:        next?.value ?? null,
        current_value_source: next?.source ?? null,
        current_value_date:   next?.date ? `${next.date}-01` : null,
      })
      .eq('id', property.id)
    if (error) {
      setValueError('Could not save the value. Try again.')
      return false
    }
    setCustomValue(next)
    router.refresh()
    return true
  }

  async function handleValueSave() {
    const v = parseFloat(valueInput.replace(/[^0-9.]/g, ''))
    if (!v || v <= 0) return
    if (await saveValue({ value: v, source: valueSource, date: valueDate })) {
      setValueModalOpen(false)
      setValueInput('')
    }
  }

  async function handleValueClear() {
    if (await saveValue(null)) setValueModalOpen(false)
  }

  return (
    <div className="px-4 pt-4 pb-6 md:px-6 md:pt-6 lg:px-10 lg:pt-8 space-y-5 lg:space-y-6 max-w-[1200px]">

      {/* Property selector */}
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-1 hidden lg:block">
          <Select
            value={property.id}
            onValueChange={(id) => {
              if (id === '__add__') router.push('/onboarding')
              else router.push(`/dashboard?propertyId=${id}`)
            }}
          >
            <SelectTrigger className="w-64 font-semibold">
              <SelectValue>
                {(v: string) => properties.find((p) => p.id === v)?.name ?? v}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {properties.map((p) => (
                <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
              ))}
              <SelectItem value="__add__">+ Add property</SelectItem>
            </SelectContent>
          </Select>
          {property.address && (
            <p className="text-sm text-[var(--text-secondary)] pl-1">{property.address}</p>
          )}
        </div>
        {property.address && (
          <p className="text-sm text-[var(--text-secondary)] lg:hidden">{property.address}</p>
        )}
        <div className="flex items-center gap-3 shrink-0">
          <Link
            href={`/settings?propertyId=${property.id}`}
            className="text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors mt-0.5"
          >
            Settings
          </Link>
        </div>
      </div>

      {/* Year selector tabs */}
      <div className="space-y-2">
        <div className="overflow-x-auto scrollbar-hide">
          <div className="bg-[var(--bg-elevated)] rounded-[10px] p-1 inline-flex gap-0.5 min-w-max">
            {years.map((y) => {
              const status   = yearStatuses[y] ?? 'empty'
              const isActive = y === year
              return (
                <button
                  key={y}
                  onClick={() => router.push(`/dashboard?propertyId=${property.id}&year=${y}`)}
                  className={cn(
                    'flex items-center gap-1.5 rounded-[7px] font-medium transition-all duration-150',
                    'px-3 py-1.5 text-[12px] md:px-4 md:text-[13px]',
                    isActive
                      ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  )}
                >
                  {y}
                  <span className={cn('inline-block w-1.5 h-1.5 rounded-full', dotColor(status))} />
                </button>
              )
            })}
          </div>
        </div>
        <div className="flex items-center justify-between gap-2 pl-1 flex-wrap gap-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            {isPartialYear && <Badge variant="outline" className="text-xs border-[var(--border)] text-[var(--text-secondary)]">Partial year</Badge>}
            {missingKey.length === 0
              ? <span className="text-xs text-[var(--positive)]">Data complete</span>
              : missingKey.length < neededKeys.length
                ? <span className="text-xs text-[var(--accent)]">Partial — {missingKey.length} categories missing</span>
                : <span className="text-xs text-[var(--text-muted)]">No data entered for {year}</span>
            }
          </div>
          <Link
            href={`/transactions/${year}?propertyId=${property.id}`}
            className="text-xs font-medium text-[var(--accent)] hover:opacity-80 transition-opacity"
          >
            View {year} Summary →
          </Link>
        </div>
      </div>

      {/* Current-year banner */}
      {year === currentYear() && (
        <div className="rounded-lg border border-[var(--neutral)]/25 bg-[var(--bg-elevated)] px-4 py-3">
          <p className="text-sm text-[var(--neutral)] leading-relaxed">
            {year} is in progress. {mortgage
              ? <>Numbers are estimated from your mortgage schedule + entries so far. Enter your 1098 in January {year + 1} for exact figures.</>
              : <>Numbers come from your entries so far.</>}
          </p>
        </div>
      )}

      {/* ── Metric cards ──────────────────────────────────────────────────────── */}
      {equity ? (
        <>
          {/* Mobile */}
          <div className="grid grid-cols-1 gap-3 md:hidden">
            <MetricCard
              title="Current Equity"
              value={formatUSD(effectiveEquityTotal ?? equity.total)}
              sub={equitySub}
              featured
              compact
            />
            <div className="grid grid-cols-2 gap-3">
              <MetricCard title="Loan Balance"  value={formatUSD(equity.currentLoanBalance)} sub={loanBalanceSub} compact />
              <MetricCard title="Principal Paid" value={formatUSD(equity.principalPaid)} compact />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <MetricCard
                title={escrowRefundYTD > 0 ? `Total Income` : `Rental Income`}
                value={formatUSD(totalIncome)}
                valueColor="text-[var(--positive)]"
                compact
              />
              <MetricCard
                title="Operating CF"
                value={formatUSD(operatingCF)}
                sub={operatingCFSub}
                valueColor={operatingCF >= 0 ? 'text-[var(--positive)]' : 'text-[var(--negative)]'}
                compact
              />
            </div>
            <MetricCard
              title="Net Cash Flow"
              value={formatUSD(netCF)}
              sub={netCFSub}
              valueColor={netCF >= 0 ? 'text-[var(--positive)]' : 'text-[var(--negative)]'}
              compact
            />
          </div>

          {/* Tablet */}
          <div className="hidden md:grid lg:hidden grid-cols-2 gap-4">
            <MetricCard title="Current Equity" value={formatUSD(effectiveEquityTotal ?? equity.total)} sub={equitySub} featured />
            <MetricCard title="Loan Balance" value={formatUSD(equity.currentLoanBalance)} sub={loanBalanceSub} />
            <MetricCard title="Principal Paid" value={formatUSD(equity.principalPaid)} />
            <MetricCard
              title={escrowRefundYTD > 0 ? `Total Income ${year}` : `Rental Income ${year}`}
              value={formatUSD(totalIncome)}
              sub={escrowRefundYTD > 0 ? `Rent ${formatUSD(rentalIncome)} · Escrow refund ${formatUSD(escrowRefundYTD)}` : undefined}
              valueColor="text-[var(--positive)]"
            />
            <MetricCard
              title="Operating CF"
              value={formatUSD(operatingCF)}
              sub={operatingCFSub}
              valueColor={operatingCF >= 0 ? 'text-[var(--positive)]' : 'text-[var(--negative)]'}
            />
            <MetricCard
              title="Net Cash Flow"
              value={formatUSD(netCF)}
              sub={netCFSub}
              valueColor={netCF >= 0 ? 'text-[var(--positive)]' : 'text-[var(--negative)]'}
            />
          </div>

          {/* Desktop */}
          <div className="hidden lg:grid grid-cols-3 gap-4">
            <MetricCard title="Current Equity" value={formatUSD(effectiveEquityTotal ?? equity.total)} sub={equitySub} featured />
            <MetricCard title="Loan Balance" value={formatUSD(equity.currentLoanBalance)} sub={loanBalanceSub} />
            <MetricCard title="Principal Paid" value={formatUSD(equity.principalPaid)} />
            <MetricCard
              title={escrowRefundYTD > 0 ? `Total Income ${year}` : `Rental Income ${year}`}
              value={formatUSD(totalIncome)}
              sub={escrowRefundYTD > 0 ? `Rent ${formatUSD(rentalIncome)} · Escrow refund ${formatUSD(escrowRefundYTD)}` : undefined}
              valueColor="text-[var(--positive)]"
            />
            <MetricCard
              title="Operating CF"
              value={formatUSD(operatingCF)}
              sub={operatingCFSub}
              valueColor={operatingCF >= 0 ? 'text-[var(--positive)]' : 'text-[var(--negative)]'}
            />
            <MetricCard
              title="Net Cash Flow"
              value={formatUSD(netCF)}
              sub={netCFSub}
              valueColor={netCF >= 0 ? 'text-[var(--positive)]' : 'text-[var(--negative)]'}
            />
          </div>
        </>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 lg:gap-4">
          <MetricCard
            title={escrowRefundYTD > 0 ? `Total Income ${year}` : `Rental Income ${year}`}
            value={formatUSD(totalIncome)}
            sub={escrowRefundYTD > 0 ? `Rent ${formatUSD(rentalIncome)} · Escrow refund ${formatUSD(escrowRefundYTD)}` : undefined}
            valueColor="text-[var(--positive)]"
          />
          <MetricCard
            title="Operating CF"
            value={formatUSD(operatingCF)}
            sub={operatingCFSub}
            valueColor={operatingCF >= 0 ? 'text-[var(--positive)]' : 'text-[var(--negative)]'}
          />
          <MetricCard
            title="Net Cash Flow"
            value={formatUSD(netCF)}
            sub={netCFSub}
            valueColor={netCF >= 0 ? 'text-[var(--positive)]' : 'text-[var(--negative)]'}
          />
        </div>
      )}

      {/* Income vs expense bar */}
      {(totalIncome > 0 || totalExpenses > 0) && (
        <Card>
          <CardContent className="pt-5 pb-4 space-y-3">
            <div className="flex items-center gap-2 md:gap-3 text-sm">
              <span className="w-16 md:w-24 text-[var(--text-secondary)] text-right shrink-0 text-xs md:text-sm">Income</span>
              <div className="flex-1 h-5 md:h-6 bg-[var(--bg-elevated)] rounded overflow-hidden">
                <div className="h-full bg-[var(--positive)] rounded transition-all" style={{ width: `${(totalIncome / maxBar) * 100}%` }} />
              </div>
              <span className="w-20 md:w-24 font-medium shrink-0 text-[var(--text-primary)] text-xs md:text-sm text-right">{formatUSD(totalIncome)}</span>
            </div>
            <div className="flex items-center gap-2 md:gap-3 text-sm">
              <span className="w-16 md:w-24 text-[var(--text-secondary)] text-right shrink-0 text-xs md:text-sm">Expenses</span>
              <div className="flex-1 h-5 md:h-6 bg-[var(--bg-elevated)] rounded overflow-hidden">
                <div className="h-full bg-[var(--negative)] rounded transition-all" style={{ width: `${(totalExpenses / maxBar) * 100}%` }} />
              </div>
              <span className="w-20 md:w-24 font-medium shrink-0 text-[var(--text-primary)] text-xs md:text-sm text-right">{formatUSD(totalExpenses)}</span>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Monthly income grid */}
      <Card>
        <CardHeader>
          <CardTitle className="text-sm md:text-base text-[var(--text-primary)]">Monthly Income — {year}</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-4 md:grid-cols-6 lg:grid-cols-12 gap-1.5">
            {MONTHS.map((m, i) => {
              const monthNum  = i + 1
              const locked    = isMonthLockedForIncome(year, monthNum, property.purchase_date)
              const hasIncome = incomeMonths.has(monthNum)
              return (
                <button
                  key={m}
                  disabled={locked}
                  onClick={() => openQuickAdd({ type: 'income', category: 'rental_income', year, month: monthNum })}
                  className={cn(
                    'rounded-lg p-1.5 md:p-2 text-center text-[10px] uppercase font-medium transition-all duration-150',
                    hasIncome
                      ? 'bg-[var(--positive-soft)] border border-[var(--positive)]/30 text-[var(--positive)]'
                      : locked
                        ? 'bg-[var(--bg-base)] border border-dashed border-[var(--border-subtle)] text-[var(--text-muted)] opacity-40 cursor-not-allowed'
                        : 'bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-muted)] hover:border-[var(--border)] hover:text-[var(--text-secondary)] cursor-pointer'
                  )}
                >
                  <div>{m}</div>
                  <div className="mt-0.5 text-[11px]">
                    {hasIncome ? '✓' : locked ? '—' : '+'}
                  </div>
                </button>
              )
            })}
          </div>
          <p className="text-xs text-[var(--text-muted)] mt-3">Click a month to log rent</p>
        </CardContent>
      </Card>

      {/* Equity breakdown */}
      {equity && (
        <Card>
          <CardHeader>
            <CardTitle className="text-sm md:text-base text-[var(--text-primary)]">Equity Breakdown</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-0">
              {/* Property value row with update link */}
              <div className="flex justify-between items-baseline py-[10px] border-b border-[var(--border-subtle)]">
                <div className="flex items-baseline gap-2">
                  <span className="text-sm text-[var(--text-secondary)]">Property value</span>
                  {customValue
                    ? <span className="text-xs text-[var(--text-muted)]">{customValue.source} · {customValue.date}</span>
                    : <span className="text-xs text-[var(--text-muted)]">purchase price</span>
                  }
                </div>
                <div className="flex items-baseline gap-2">
                  <span className="text-sm font-medium text-[var(--text-primary)]">{formatUSD(effectivePropertyValue)}</span>
                  <button
                    onClick={() => setValueModalOpen(true)}
                    className="text-xs text-[var(--accent)] hover:opacity-80 transition-opacity shrink-0"
                  >
                    Update →
                  </button>
                </div>
              </div>
              <Row label="Loan balance" value={formatUSD(equity.currentLoanBalance)} sub={loanBalanceSub} />
              <div className="border-t border-[var(--border-subtle)]" />
              <Row label={mortgage ? 'Down payment' : 'Paid in cash'} value={formatUSD(equity.downPayment)} />
              <Row label="Principal paid" value={formatUSD(equity.principalPaid)} />
              <Row
                label="Appreciation"
                value={appreciation !== null ? `${appreciation >= 0 ? '+' : ''}${formatUSD(appreciation)}` : '—'}
                muted={appreciation === null}
              />
              <div className="border-t border-[var(--border)]" />
              <Row label="Total equity" value={formatUSD(effectiveEquityTotal ?? equity.total)} bold />
            </div>
            {!customValue && (
              <p className="text-xs text-[var(--text-muted)] mt-4">
                Property value is set to purchase price.{' '}
                <button onClick={() => setValueModalOpen(true)} className="text-[var(--accent)] hover:opacity-80 transition-opacity">
                  Add current estimate →
                </button>
              </p>
            )}
          </CardContent>
        </Card>
      )}

      {/* Value Projection card */}
      {equity && (
        <ValueProjectionCard
          currentValue={effectivePropertyValue}
          currentLoanBalance={equity.currentLoanBalance}
          usingCustomValue={!!customValue}
          customValueSource={customValue?.source}
        />
      )}

      {/* Link to year summary */}
      <div className="text-center">
        <Link
          href={`/transactions/${year}?propertyId=${property.id}`}
          className="text-sm text-[var(--text-secondary)] hover:text-[var(--text-primary)] underline underline-offset-2 transition-colors"
        >
          View full year summary for {year} →
        </Link>
      </div>

      {/* Floating add button */}
      <button
        onClick={() => openQuickAdd()}
        className={cn(
          'fixed z-50 flex items-center justify-center rounded-full transition-all duration-150',
          'hover:scale-105 active:scale-[0.97]',
          'bottom-[72px] left-1/2 -translate-x-1/2 h-12 w-12',
          'md:bottom-7 md:right-7 md:left-auto md:translate-x-0 md:h-[52px] md:w-[52px]'
        )}
        style={{
          background: 'var(--accent)',
          color: '#0F0E0D',
          boxShadow: '0 4px 20px rgba(232, 168, 48, 0.35)',
        }}
        aria-label="Add transaction"
      >
        <IconPlus size={22} />
      </button>

      <QuickAddDialog
        open={quickAddOpen}
        propertyId={property.id}
        initialConfig={quickAddConfig}
        onClose={() => setQuickAddOpen(false)}
        onSuccess={() => router.refresh()}
      />

      {/* Property value modal */}
      {valueModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: 'rgba(0,0,0,0.6)' }}
          onClick={(e) => { if (e.target === e.currentTarget) setValueModalOpen(false) }}
        >
          <div className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-2xl p-6 w-full max-w-sm shadow-2xl">
            <p className="text-[15px] font-semibold text-[var(--text-primary)] mb-1">Update property value</p>
            <p className="text-[12px] text-[var(--text-muted)] mb-5">Enter your current estimated value from Zillow, Redfin, or an appraisal.</p>

            <div className="space-y-4">
              <div>
                <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1.5">Estimated value</label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)] text-[13px]">$</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={valueInput}
                    onChange={(e) => setValueInput(e.target.value)}
                    placeholder="429,000"
                    autoFocus
                    className="w-full bg-[var(--bg-input)] border border-[var(--border)] rounded-lg pl-7 pr-3 py-2.5 text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)] focus:shadow-[0_0_0_3px_rgba(232,168,48,0.15)] transition-all"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1.5">Source</label>
                <div className="flex gap-2 flex-wrap">
                  {['Zillow', 'Redfin', 'Appraisal', 'Other'].map((s) => (
                    <button
                      key={s}
                      onClick={() => setValueSource(s)}
                      className={cn(
                        'px-3 py-1.5 rounded-full text-[12px] font-medium border transition-all duration-150',
                        valueSource === s
                          ? 'bg-[var(--accent)] text-[#0F0E0D] border-transparent'
                          : 'bg-[var(--bg-elevated)] text-[var(--text-muted)] border-[var(--border)]'
                      )}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1.5">Date of estimate</label>
                <input
                  type="month"
                  value={valueDate}
                  onChange={(e) => setValueDate(e.target.value)}
                  className="bg-[var(--bg-input)] border border-[var(--border)] rounded-lg px-3 py-2.5 text-[13px] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)] transition-all w-full"
                />
              </div>
            </div>

            {valueError && <p className="text-[12px] text-[var(--negative)] mt-4">{valueError}</p>}
            <div className="flex gap-2 mt-6">
              <button
                onClick={handleValueSave}
                disabled={!valueInput}
                className="flex-1 bg-[var(--accent)] text-[#0F0E0D] font-semibold text-[13px] rounded-lg px-4 py-2.5 hover:brightness-110 disabled:opacity-40 disabled:cursor-not-allowed transition-all"
              >
                Update equity
              </button>
              <button
                onClick={() => setValueModalOpen(false)}
                className="px-4 py-2.5 rounded-lg border border-[var(--border)] text-[13px] text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] transition-all"
              >
                Cancel
              </button>
            </div>
            {customValue && (
              <button
                onClick={handleValueClear}
                className="w-full mt-2 text-[12px] text-[var(--text-muted)] hover:text-[var(--negative)] transition-colors text-center"
              >
                Clear — revert to purchase price
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

function MetricCard({
  title, value, sub, valueColor, featured, compact,
}: {
  title: string; value: string; sub?: string; valueColor?: string; featured?: boolean; compact?: boolean
}) {
  return (
    <div className={cn(
      'rounded-xl border transition-all duration-150',
      compact ? 'p-4' : 'p-4 md:p-6',
      featured
        ? 'border-[var(--accent-border)] bg-gradient-to-br from-[var(--bg-surface)] to-[var(--accent-soft)]'
        : 'bg-[var(--bg-surface)] border-[var(--border)] hover:bg-[var(--bg-elevated)]'
    )}>
      <p className="text-[10px] md:text-[11px] font-semibold tracking-[0.08em] uppercase text-[var(--text-secondary)]">{title}</p>
      <p className={cn(
        'font-bold mt-2 mb-1 tracking-tight leading-none',
        compact ? 'text-[22px]' : 'text-[22px] md:text-[2rem]',
        featured ? 'text-[var(--accent)]' : valueColor ?? 'text-[var(--text-primary)]'
      )}>
        {value}
      </p>
      {sub && <p className="text-[11px] text-[var(--text-secondary)] leading-tight">{sub}</p>}
    </div>
  )
}

const PROJ_YEARS = Array.from({ length: 11 }, (_, i) => new Date().getFullYear() + i)
const SCENARIOS = [
  { key: 'bear', label: 'Bear', rate: 1.5, color: 'var(--negative)', dotColor: '#E05C4B' },
  { key: 'base', label: 'Base', rate: 3.0, color: 'var(--neutral)', dotColor: '#8B9BB4' },
  { key: 'bull', label: 'Bull', rate: 5.0, color: 'var(--positive)', dotColor: '#4CAF7D' },
] as const

function ValueProjectionCard({
  currentValue,
  currentLoanBalance,
  usingCustomValue,
  customValueSource,
}: {
  currentValue: number
  currentLoanBalance: number
  usingCustomValue: boolean
  customValueSource?: string
}) {
  const thisYear = new Date().getFullYear()
  const [selectedYear, setSelectedYear] = useState(thisYear)

  function projValue(rate: number, year: number): number {
    const n = year - thisYear
    return currentValue * Math.pow(1 + rate / 100, n)
  }

  const baseRow = SCENARIOS[1]
  const baseEquity = projValue(baseRow.rate, selectedYear) - currentLoanBalance

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-sm md:text-base text-[var(--text-primary)]">Estimated Value</CardTitle>
        <p className="text-xs text-[var(--text-secondary)] mt-0.5">Appreciation scenarios from current estimated value</p>
      </CardHeader>
      <CardContent>
        {/* Source badge */}
        <p className="text-[11px] text-[var(--text-muted)] mb-4">
          {usingCustomValue
            ? `Starting from ${formatUSD(currentValue)} (your ${customValueSource ?? 'entered'} valuation)`
            : `Starting from ${formatUSD(currentValue)} (purchase price — add current value via "Update →" for accuracy)`}
        </p>

        {/* Year selector */}
        <div className="flex flex-wrap gap-1.5 mb-5">
          {PROJ_YEARS.map((y) => (
            <button
              key={y}
              onClick={() => setSelectedYear(y)}
              className={cn(
                'px-3 py-1 rounded-full text-[12px] font-medium transition-all duration-150 border',
                selectedYear === y
                  ? 'bg-[var(--accent)] text-[#0F0E0D] border-transparent'
                  : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)] border-[var(--border)] hover:border-[var(--accent)]/40'
              )}
            >
              {y}
            </button>
          ))}
        </div>

        {/* Scenario rows */}
        <div className="space-y-2">
          {SCENARIOS.map(({ key, label, rate, color, dotColor }) => {
            const projected = projValue(rate, selectedYear)
            const gain = projected - currentValue
            const gainPct = currentValue > 0 ? (gain / currentValue) * 100 : 0
            const isFeatured = key === 'base'
            return (
              <div
                key={key}
                className={cn(
                  'flex items-center justify-between rounded-lg px-4 py-3 border transition-all',
                  isFeatured
                    ? 'border-[var(--border)] bg-[var(--bg-elevated)]'
                    : 'border-[var(--border-subtle)] bg-transparent'
                )}
              >
                <div className="flex items-center gap-2">
                  <span className="inline-block w-2 h-2 rounded-full shrink-0" style={{ background: dotColor }} />
                  <span className="text-[13px] font-medium text-[var(--text-secondary)]">{label}</span>
                  <span className="text-[11px] text-[var(--text-muted)]">{rate}%/yr</span>
                  {isFeatured && <span className="text-[10px] font-semibold tracking-wide uppercase text-[var(--accent)] border border-[var(--accent-border)] rounded px-1.5 py-0.5">Base</span>}
                </div>
                <div className="text-right">
                  <p className="text-[15px] font-semibold tabular-nums" style={{ color }}>
                    {formatUSD(Math.round(projected))}
                  </p>
                  <p className="text-[11px] tabular-nums" style={{ color, opacity: 0.75 }}>
                    {gain >= 0 ? '+' : ''}{gainPct.toFixed(1)}% · {gain >= 0 ? '+' : ''}{formatUSD(Math.round(gain))}
                  </p>
                </div>
              </div>
            )
          })}
        </div>

        {/* Base scenario equity */}
        <div className="mt-4 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] px-4 py-3 flex justify-between items-baseline">
          <span className="text-[13px] text-[var(--text-secondary)]">Equity in base scenario ({selectedYear})</span>
          <span className={cn(
            'text-[15px] font-bold tabular-nums',
            baseEquity >= 0 ? 'text-[var(--positive)]' : 'text-[var(--negative)]'
          )}>
            {formatUSD(Math.round(baseEquity))}
          </span>
        </div>
        <p className="text-[11px] text-[var(--text-muted)] mt-3 leading-relaxed">
          Market estimates only. Actual value may vary significantly.
        </p>
      </CardContent>
    </Card>
  )
}

function Row({ label, value, bold, muted, sub }: { label: string; value: string; bold?: boolean; muted?: boolean; sub?: string }) {
  return (
    <div className={cn(
      'flex justify-between items-baseline py-[10px] border-b border-[var(--border-subtle)]',
      bold && 'border-b-0 pt-[14px] pb-0'
    )}>
      <div>
        <span className={cn(
          'text-sm',
          bold ? 'text-[var(--text-primary)] font-bold text-[16px]' : 'text-[var(--text-secondary)]'
        )}>
          {label}
        </span>
        {sub && <span className="ml-2 text-xs text-[var(--text-muted)] font-normal">{sub}</span>}
      </div>
      <span className={cn(
        'text-sm font-medium',
        bold ? 'text-[var(--accent)] font-bold text-[16px]' : muted ? 'text-[var(--text-muted)]' : 'text-[var(--text-primary)]'
      )}>
        {value}
      </span>
    </div>
  )
}
