'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { IconPlus, IconCalculator } from '@tabler/icons-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Badge } from '@/components/ui/badge'
import { QuickAddDialog, type QuickAddConfig } from '@/components/quick-add-dialog'
import { computeCurrentEquity } from '@/lib/equity'
import { formatUSD, MONTHS, currentYear } from '@/lib/format'
import { KEY_CATEGORIES, type Transaction, type YearStatus, type YearlyMortgageSummary } from '@/lib/types'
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
  latestSummary: YearlyMortgageSummary | null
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

export function DashboardClient({ properties, property, mortgage, transactions, yearStatuses, year, years, latestSummary }: Props) {
  const router = useRouter()
  const equity = mortgage ? computeCurrentEquity(property, mortgage, latestSummary) : null

  const [quickAddOpen, setQuickAddOpen]     = useState(false)
  const [quickAddConfig, setQuickAddConfig] = useState<QuickAddConfig>({})

  function openQuickAdd(config: QuickAddConfig = {}) {
    setQuickAddConfig(config)
    setQuickAddOpen(true)
  }

  const totalIncome     = transactions.filter((t) => t.type === 'income').reduce((s, t) => s + t.amount, 0)
  const rentalIncome    = transactions.filter((t) => t.category === 'rental_income').reduce((s, t) => s + t.amount, 0)
  const escrowRefundYTD = transactions.filter((t) => t.category === 'escrow_refund').reduce((s, t) => s + t.amount, 0)
  const totalExpenses   = transactions.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amount, 0)
  const mortgagePI      = transactions.filter((t) => t.category === 'mortgage_pi').reduce((s, t) => s + t.amount, 0)
  const extraPrincipal  = transactions.filter((t) => t.category === 'extra_principal').reduce((s, t) => s + t.amount, 0)
  const capitalImprov   = transactions.filter((t) => t.category === 'capital_improvement').reduce((s, t) => s + t.amount, 0)
  const operatingCF     = totalIncome - (totalExpenses - mortgagePI - extraPrincipal - capitalImprov)
  const netCF           = totalIncome - totalExpenses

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
  const missingKey   = (KEY_CATEGORIES as readonly string[]).filter((c) => !categories.has(c))
  const purchaseYear = new Date(property.purchase_date + 'T12:00:00').getFullYear()
  const isPartialYear = year === purchaseYear || year === currentYear()

  const maxBar = Math.max(totalIncome, totalExpenses, 1)

  const loanBalanceSub = equity?.verifiedYear
    ? `Verified · ${equity.verifiedYear} 1098`
    : 'Estimated · based on schedule'

  return (
    <div className="px-4 pt-4 pb-6 md:px-6 md:pt-6 lg:px-10 lg:pt-8 space-y-5 lg:space-y-6 max-w-[1200px]">

      {/* Property selector — only shown when multiple properties (desktop sidebar handles it otherwise) */}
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
        {/* Address on mobile/tablet */}
        {property.address && (
          <p className="text-sm text-[var(--text-secondary)] lg:hidden">{property.address}</p>
        )}
        <div className="flex items-center gap-3 shrink-0">
          <Link
            href={`/sell/${property.id}?propertyId=${property.id}`}
            className="flex items-center gap-1.5 text-xs font-medium text-[var(--accent)] border border-[var(--accent-border)] rounded-lg px-3 py-1.5 hover:bg-[var(--accent-soft)] transition-all duration-150"
          >
            <IconCalculator size={13} />
            Sell Now
          </Link>
          <Link
            href={`/settings?propertyId=${property.id}`}
            className="text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors mt-0.5"
          >
            Settings
          </Link>
        </div>
      </div>

      {/* Year selector tabs — horizontally scrollable on mobile */}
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
              : missingKey.length < KEY_CATEGORIES.length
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

      {/* Current-year informational banner */}
      {year === currentYear() && (
        <div className="rounded-lg border border-[var(--neutral)]/25 bg-[var(--bg-elevated)] px-4 py-3">
          <p className="text-sm text-[var(--neutral)] leading-relaxed">
            {year} is in progress. Numbers are estimated from your mortgage schedule + entries so far.
            Enter your 1098 in January {year + 1} for exact figures.
          </p>
        </div>
      )}

      {/* ── Metric cards ──────────────────────────────────────────────── */}
      {equity ? (
        <>
          {/* Mobile: equity card full-width, then loan+principal side by side, then CF cards */}
          <div className="grid grid-cols-1 gap-3 md:hidden">
            <MetricCard
              title="Current Equity"
              value={formatUSD(equity.total)}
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
                sub="excl. P&I"
                valueColor={operatingCF >= 0 ? 'text-[var(--positive)]' : 'text-[var(--negative)]'}
                compact
              />
            </div>
            <MetricCard
              title="Net Cash Flow"
              value={formatUSD(netCF)}
              sub="incl. mortgage P&I"
              valueColor={netCF >= 0 ? 'text-[var(--positive)]' : 'text-[var(--negative)]'}
              compact
            />
          </div>

          {/* Tablet (md): 2-col grid */}
          <div className="hidden md:grid lg:hidden grid-cols-2 gap-4">
            <MetricCard title="Current Equity" value={formatUSD(equity.total)} featured />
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
              sub="excl. mortgage P&I"
              valueColor={operatingCF >= 0 ? 'text-[var(--positive)]' : 'text-[var(--negative)]'}
            />
            <MetricCard
              title="Net Cash Flow"
              value={formatUSD(netCF)}
              sub="incl. mortgage P&I"
              valueColor={netCF >= 0 ? 'text-[var(--positive)]' : 'text-[var(--negative)]'}
            />
          </div>

          {/* Desktop (lg): 3-col grid */}
          <div className="hidden lg:grid grid-cols-3 gap-4">
            <MetricCard title="Current Equity" value={formatUSD(equity.total)} featured />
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
              sub="excl. mortgage P&I"
              valueColor={operatingCF >= 0 ? 'text-[var(--positive)]' : 'text-[var(--negative)]'}
            />
            <MetricCard
              title="Net Cash Flow"
              value={formatUSD(netCF)}
              sub="incl. mortgage P&I"
              valueColor={netCF >= 0 ? 'text-[var(--positive)]' : 'text-[var(--negative)]'}
            />
          </div>
        </>
      ) : (
        /* No mortgage: simple 3-col grid */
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
            sub="excl. mortgage P&I"
            valueColor={operatingCF >= 0 ? 'text-[var(--positive)]' : 'text-[var(--negative)]'}
          />
          <MetricCard
            title="Net Cash Flow"
            value={formatUSD(netCF)}
            sub="incl. mortgage P&I"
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
          {/* Mobile: 4 cols × 3 rows | Tablet: 6 cols × 2 rows | Desktop: 12 cols */}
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
              <Row label="Property value"  value={formatUSD(equity.currentPropertyValue)} />
              <Row label="Loan balance"    value={formatUSD(equity.currentLoanBalance)} sub={loanBalanceSub} />
              <div className="border-t border-[var(--border-subtle)]" />
              <Row label="Down payment"    value={formatUSD(equity.downPayment)} />
              <Row label="Principal paid"  value={formatUSD(equity.principalPaid)} />
              <Row label="Appreciation"    value="—" muted />
              <div className="border-t border-[var(--border)]" />
              <Row label="Total equity"    value={formatUSD(equity.total)} bold />
            </div>
            <p className="text-xs text-[var(--text-muted)] mt-4">
              Property value is set to purchase price. More details coming in a future update.
            </p>
          </CardContent>
        </Card>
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
      {/* Desktop/tablet: bottom-right fixed | Mobile: centered above bottom nav */}
      <button
        onClick={() => openQuickAdd()}
        className={cn(
          'fixed z-50 flex items-center justify-center rounded-full transition-all duration-150',
          'hover:scale-105 active:scale-[0.97]',
          // Mobile: centered, 48px, above bottom nav
          'bottom-[72px] left-1/2 -translate-x-1/2 h-12 w-12',
          // Desktop/tablet: bottom-right, 52px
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
