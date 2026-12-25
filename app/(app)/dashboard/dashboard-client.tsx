'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  IconCalculator, IconChevronRight, IconInfoCircle, IconPencil, IconCircleCheckFilled, IconAlertCircle,
} from '@tabler/icons-react'
import { Badge } from '@/components/ui/badge'
import { buttonVariants } from '@/components/ui/button'
import { QuickAddDialog, type QuickAddConfig } from '@/components/quick-add-dialog'
import { AddEntryFab } from '@/components/add-entry-fab'
import { PageHeader } from '@/components/page-header'
import { computeCurrentEquity } from '@/lib/equity'
import { buildLoanInputs, yearInterest } from '@/lib/amortization'
import type { LoanHistory } from '@/lib/loans'
import { summarizeTransactions } from '@/lib/cashflow'
import { createClient } from '@/lib/supabase/client'
import { formatUSD, formatSignedUSD, formatUSDCompact, formatMonthYear, MONTHS, monthName, currentYear } from '@/lib/format'
import { keyCategories, type Transaction, type YearStatus, type YearlyMortgageSummary } from '@/lib/types'
import type { Property } from '@/lib/types'
import { cn } from '@/lib/utils'
import { useViewOnly } from '@/components/view-only'
import { isFormerHome, rentalStartDate, rentalStartYear } from '@/lib/former-home'

interface Props {
  properties: Property[]
  property: Property
  mortgage: LoanHistory | null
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

// Rent can't come in before the rental starts: through the purchase month for a
// home bought as a rental, or before the rental month for a former home.
function isMonthLockedForIncome(year: number, month: number, startDate: string, startMonthOpen = false): boolean {
  const pd = new Date(startDate + 'T12:00:00')
  if (year < pd.getFullYear()) return true
  if (year === pd.getFullYear() && (startMonthOpen ? month < pd.getMonth() + 1 : month <= pd.getMonth() + 1)) return true
  const now = new Date()
  if (year > now.getFullYear()) return true
  if (year === now.getFullYear() && month > now.getMonth() + 1) return true
  return false
}

function isFutureMonth(year: number, month: number): boolean {
  const now = new Date()
  return year > now.getFullYear() || (year === now.getFullYear() && month > now.getMonth() + 1)
}

function signColor(v: number): string {
  return Math.round(v) === 0 ? 'var(--text-primary)' : v > 0 ? 'var(--positive)' : 'var(--negative)'
}

export function DashboardClient({ property, mortgage, transactions, yearStatuses, year, years, yearlySummaries, extraPrincipalTxns }: Props) {
  const { blockIfDemo } = useViewOnly()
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

  // Interest for selected year: the 1098s entered for it, plus the schedule for anything they don't cover
  let interestPaid = 0
  let interestSource: 'verified' | 'partly' | 'estimated' = 'estimated'
  if (mortgage) {
    const now = new Date()
    const upToMonth = year === now.getFullYear() ? now.getMonth() + 1 : undefined
    const result = yearInterest(mortgage, yearlySummaries, year, upToMonth, loanInputs)
    interestPaid = result.interest
    interestSource = result.source === '1098' ? 'verified' : result.source === 'mixed' ? 'partly' : 'estimated'
  }

  // Operating CF = income − operating expenses − interest (excl. principal only)
  const operatingCF = totalIncome - operatingExpenses - interestPaid
  // Net CF = income − all expenses (unchanged)
  const netCF = totalIncome - totalExpenses

  // ── Property value & equity ─────────────────────────────────────────────────

  const effectivePropertyValue = customValue?.value ?? equity.currentPropertyValue ?? property.purchase_price
  const appreciation = customValue ? (customValue.value - Number(property.purchase_price)) : null
  const effectiveEquityTotal = effectivePropertyValue - equity.currentLoanBalance
  // Share of today's value that is the owner's (display only)
  const ownedShare = effectivePropertyValue > 0
    ? Math.min(Math.max(effectiveEquityTotal / effectivePropertyValue, 0), 1)
    : 0

  // ── Data quality ────────────────────────────────────────────────────────────

  const emptyYears = Object.entries(yearStatuses)
    .filter(([, s]) => s === 'empty')
    .map(([y]) => parseInt(y))
    .sort((a, b) => a - b)

  const rentByMonth = new Map<number, number>()
  for (const t of transactions) {
    if (t.category === 'rental_income' && t.entry_style === 'dated' && t.month !== null) {
      rentByMonth.set(t.month, (rentByMonth.get(t.month) ?? 0) + Number(t.amount))
    }
  }

  // Money in and out by month for the chart. Income uses the same rule as the
  // income card (no escrow refunds); money out is every expense, as in Net CF.
  const monthly = MONTHS.map((_, i) => {
    const m = i + 1
    let moneyIn = 0, moneyOut = 0
    for (const t of transactions) {
      if (t.entry_style !== 'dated' || t.month !== m) continue
      if (t.type === 'income') { if (t.category !== 'escrow_refund') moneyIn += Number(t.amount) }
      else moneyOut += Number(t.amount)
    }
    return { month: m, moneyIn, moneyOut, future: isFutureMonth(year, m) }
  })
  const yearlyLumpOut = transactions
    .filter((t) => t.entry_style === 'annual_lump' && t.type === 'expense')
    .reduce((s, t) => s + Number(t.amount), 0)
  const yearlyLumpIn = transactions
    .filter((t) => t.entry_style === 'annual_lump' && t.type === 'income' && t.category !== 'escrow_refund')
    .reduce((s, t) => s + Number(t.amount), 0)

  function dotColor(status: YearStatus): string {
    if (status === 'complete') return 'bg-[var(--positive)]'
    if (status === 'partial')  return 'bg-[var(--accent)]'
    return 'bg-[#3A3835]'
  }

  const categories   = new Set<string>(transactions.map((t) => t.category))
  const neededKeys   = keyCategories(!!mortgage)
  const missingKey   = neededKeys.filter((c) => !categories.has(c))
  const isPartialYear = year === rentalStartYear(property) || year === currentYear()

  const loanBalanceSub = !mortgage ? 'No loan · paid cash'
    : equity.balanceSource === 'statement'
      ? 'From your statement balance + schedule'
      : equity.balanceSource === '1098'
        ? `From your ${equity.balanceSourceYear} 1098 + schedule`
        : 'Estimated · schedule + extra principal'

  const operatingCFSub = interestSource === 'verified'
    ? `Interest from your ${year} 1098${yearlySummaries.filter((y) => y.year === year).length > 1 ? 's' : ''}`
    : interestSource === 'partly'
      ? 'Interest from 1098 and schedule'
      : 'Interest estimated from schedule'

  const netCFSub = emptyYears.length > 0
    ? `No data for ${emptyYears.join(', ')}`
    : 'From your transaction records'

  const equitySub = customValue
    ? `${customValue.source} estimate · ${formatMonthYear(customValue.date)}`
    : 'Using purchase price. Add a current value for full accuracy.'

  // Value modal handlers — the value is saved on the property so it sticks
  async function saveValue(next: CustomValue | null) {
    if (blockIfDemo()) return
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

  const incomeTitle = escrowRefundYTD > 0 ? 'Total income' : 'Rental income'
  const incomeSub = escrowRefundYTD > 0
    ? `Rent ${formatUSD(rentalIncome)} · Escrow refund ${formatUSD(escrowRefundYTD)}`
    : undefined

  return (
    <div className="mx-auto w-full max-w-[1180px] px-4 pt-5 pb-32 md:px-6 md:pt-7 lg:px-10 lg:pt-9 space-y-6 lg:space-y-7">

      <PageHeader
        title={property.name}
        subtitle={property.address ?? `Bought ${formatMonthYear(property.purchase_date)}`}
        actions={
          <>
            <Link
              href={`/transactions/${year}?propertyId=${property.id}`}
              className={cn(buttonVariants({ variant: 'outline' }), 'hidden sm:inline-flex h-9 rounded-[10px] px-3.5')}
            >
              {year} summary
            </Link>
            <Link
              href={`/sell/${property.id}?propertyId=${property.id}`}
              className={cn(buttonVariants({ variant: 'outline' }), 'h-9 rounded-[10px] px-3.5 border-[var(--accent-border)] text-[var(--accent)] hover:text-[var(--accent)] hover:bg-[var(--accent-soft)]')}
            >
              <IconCalculator size={16} /> Sell Now
            </Link>
          </>
        }
      />

      {/* ── Hero: equity + the selected year's cash flow ─────────────────────── */}
      <div className="grid gap-4 lg:grid-cols-[1.45fr_1fr] [&>*]:min-w-0">
        <section
          aria-label="Current equity"
          className="relative overflow-hidden rounded-2xl border border-[var(--accent-border)] bg-gradient-to-br from-[var(--bg-surface)] via-[var(--bg-surface)] to-[var(--accent-soft)] p-5 md:p-7"
        >
          <div className="pointer-events-none absolute -right-24 -top-24 h-64 w-64 rounded-full bg-[radial-gradient(circle,rgba(232,168,48,0.16),transparent_65%)]" />
          <div className="relative">
            <div className="flex items-start justify-between gap-3">
              <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--text-secondary)]">Current equity</p>
              <button
                type="button"
                onClick={() => setValueModalOpen(true)}
                className="inline-flex items-center gap-1 rounded-full border border-[var(--accent-border)] bg-[var(--bg-base)]/40 px-2.5 py-1 text-[12px] font-medium text-[var(--accent)] hover:bg-[var(--accent-soft)] transition-colors"
              >
                <IconPencil size={13} /> Update value
              </button>
            </div>
            <p className="mt-3 text-[40px] md:text-[52px] font-bold leading-none tracking-[-0.03em] tabular-nums text-[var(--accent)]">
              {formatUSD(effectiveEquityTotal)}
            </p>
            <p className="mt-2 text-[13px] text-[var(--text-secondary)]">{equitySub}</p>

            {/* How much of the home is yours */}
            <div className="mt-6">
              <div className="flex items-baseline justify-between text-[12px]">
                <span className="font-medium text-[var(--text-primary)]">You own {Math.round(ownedShare * 100)}%</span>
                <span className="text-[var(--text-muted)]">{mortgage ? `Loan ${100 - Math.round(ownedShare * 100)}%` : 'No loan'}</span>
              </div>
              <div
                className="mt-2 flex h-2.5 gap-[2px] overflow-hidden rounded-full bg-[var(--bg-elevated)]"
                role="img"
                aria-label={`You own ${Math.round(ownedShare * 100)}% of the home's value`}
              >
                <div className="h-full rounded-l-full bg-[var(--accent)] transition-[width] duration-700" style={{ width: `${ownedShare * 100}%` }} />
                {ownedShare < 1 && <div className="h-full flex-1 rounded-r-full bg-[var(--neutral)]/35" />}
              </div>
            </div>

            <dl className="mt-6 grid grid-cols-3 gap-3 border-t border-[var(--border)]/70 pt-5">
              <HeroFigure label="Home value" value={formatUSD(effectivePropertyValue)} sub={customValue ? customValue.source : 'Purchase price'} />
              <HeroFigure label="Loan balance" value={formatUSD(equity.currentLoanBalance)} sub={loanBalanceSub} />
              <HeroFigure label="Principal paid" value={formatUSD(equity.principalPaid)} sub={mortgage ? 'Since you bought' : undefined} />
            </dl>
          </div>
        </section>

        <section aria-label={`${year} cash flow`} className="rounded-2xl border border-[var(--border)] bg-[var(--bg-surface)] p-5 md:p-6 flex flex-col">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--text-secondary)]">{year} cash flow</p>
            {isPartialYear && <Badge variant="outline" className="text-[11px] border-[var(--border)] text-[var(--text-secondary)]">Partial year</Badge>}
          </div>
          <div className="mt-2 flex flex-1 flex-col justify-between divide-y divide-[var(--border-subtle)]">
            <YearFigure label={incomeTitle} value={formatUSD(totalIncome)} color={totalIncome > 0 ? 'var(--positive)' : 'var(--text-primary)'} sub={incomeSub} />
            <YearFigure label="Operating cash flow" value={formatUSD(operatingCF)} color={signColor(operatingCF)} sub={operatingCFSub} />
            <YearFigure
              label="Net cash flow"
              value={formatUSD(netCF)}
              color={signColor(netCF)}
              sub={netCFSub}
              warn={emptyYears.length > 0}
            />
          </div>
        </section>
      </div>

      {/* ── Year picker ───────────────────────────────────────────────────────── */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="max-w-full overflow-x-auto scrollbar-hide">
            <div className="inline-flex min-w-max gap-0.5 rounded-[12px] bg-[var(--bg-elevated)] p-1" role="tablist" aria-label="Year">
              {years.map((y) => {
                const status   = yearStatuses[y] ?? 'empty'
                const isActive = y === year
                return (
                  <button
                    key={y}
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => router.push(`/dashboard?propertyId=${property.id}&year=${y}`)}
                    className={cn(
                      'flex items-center gap-1.5 rounded-[9px] font-medium tabular-nums transition-all duration-150',
                      'px-3 py-1.5 text-[12px] md:px-4 md:text-[13px]',
                      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/50',
                      isActive
                        ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] ring-1 ring-[var(--border)] shadow-[0_1px_2px_rgba(0,0,0,0.4)]'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    )}
                  >
                    {y}
                    <span className={cn('inline-block h-1.5 w-1.5 rounded-full', dotColor(status))} />
                  </button>
                )
              })}
            </div>
          </div>
          <div className="flex items-center gap-2 text-[12px]">
            {missingKey.length === 0
              ? <span className="inline-flex items-center gap-1 text-[var(--positive)]"><IconCircleCheckFilled size={14} /> Data complete</span>
              : missingKey.length < neededKeys.length
                ? <span className="inline-flex items-center gap-1 text-[var(--accent)]"><IconAlertCircle size={14} /> {missingKey.length} {missingKey.length === 1 ? 'category' : 'categories'} missing</span>
                : <span className="text-[var(--text-muted)]">No data entered for {year}</span>
            }
          </div>
        </div>

        {year === currentYear() && (
          <p className="flex items-start gap-2 text-[12px] leading-relaxed text-[var(--neutral)]">
            <IconInfoCircle size={15} className="mt-px shrink-0" />
            <span>
              {year} is in progress. {mortgage
                ? <>Numbers are estimated from your mortgage schedule + entries so far. Enter your 1098 in January {year + 1} for exact figures.</>
                : <>Numbers come from your entries so far.</>}
            </span>
          </p>
        )}
      </div>

      {/* ── Monthly chart + rent log ──────────────────────────────────────────── */}
      <div className="grid gap-4 xl:grid-cols-[1.6fr_1fr] [&>*]:min-w-0">
        <MonthlyChart year={year} monthly={monthly} lumpIn={yearlyLumpIn} lumpOut={yearlyLumpOut} totalIn={totalIncome} totalOut={totalExpenses} />

        <section className="rounded-2xl border border-[var(--border)] bg-[var(--bg-surface)] p-5 md:p-6">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="text-[15px] font-semibold text-[var(--text-primary)]">Rent log</h2>
            <span className="text-[12px] text-[var(--text-muted)] tabular-nums">{rentByMonth.size} of 12 months</span>
          </div>
          <p className="mt-0.5 text-[12px] text-[var(--text-muted)]">Tap an open month to log rent</p>
          <div className="mt-4 grid grid-cols-4 gap-1.5 sm:grid-cols-6 xl:grid-cols-4">
            {MONTHS.map((m, i) => {
              const monthNum  = i + 1
              const locked    = isMonthLockedForIncome(year, monthNum, rentalStartDate(property), isFormerHome(property))
              const rent      = rentByMonth.get(monthNum)
              const hasIncome = rent !== undefined
              return (
                <button
                  key={m}
                  disabled={locked}
                  onClick={() => openQuickAdd({ type: 'income', category: 'rental_income', year, month: monthNum })}
                  aria-label={`${monthName(monthNum)} ${year}: ${hasIncome ? `rent ${formatUSD(rent)} logged, add more` : locked ? 'not available' : 'no rent logged, add rent'}`}
                  className={cn(
                    'rounded-[10px] px-1 py-2 text-center transition-all duration-150',
                    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/50',
                    hasIncome
                      ? 'bg-[var(--positive-soft)] ring-1 ring-inset ring-[var(--positive)]/30 hover:ring-[var(--positive)]/60'
                      : locked
                        ? 'cursor-not-allowed bg-transparent ring-1 ring-inset ring-dashed ring-[var(--border-subtle)] opacity-45'
                        : 'bg-[var(--bg-elevated)] ring-1 ring-inset ring-[var(--border-subtle)] hover:ring-[var(--accent-border)] cursor-pointer'
                  )}
                >
                  <div className={cn('text-[10px] font-semibold uppercase tracking-[0.06em]', hasIncome ? 'text-[var(--positive)]' : 'text-[var(--text-muted)]')}>{m}</div>
                  <div className={cn('mt-0.5 text-[12px] font-semibold tabular-nums', hasIncome ? 'text-[var(--text-primary)]' : 'text-[var(--text-muted)]')}>
                    {hasIncome ? formatUSDCompact(rent) : locked ? '—' : '+'}
                  </div>
                </button>
              )
            })}
          </div>
        </section>
      </div>

      {/* ── Equity breakdown + value projection ───────────────────────────────── */}
      <div className="grid gap-4 lg:grid-cols-2 lg:items-start [&>*]:min-w-0">
        <section className="rounded-2xl border border-[var(--border)] bg-[var(--bg-surface)] p-5 md:p-6">
          <h2 className="text-[15px] font-semibold text-[var(--text-primary)]">Equity breakdown</h2>
          <div className="mt-3">
            <div className="flex items-baseline justify-between gap-3 border-b border-[var(--border-subtle)] py-[10px]">
              <div className="min-w-0 sm:flex sm:items-baseline sm:gap-2">
                <span className="text-sm text-[var(--text-secondary)]">Property value</span>
                <span className="mt-0.5 block truncate text-xs text-[var(--text-muted)] sm:mt-0">
                  {customValue ? `${customValue.source} · ${formatMonthYear(customValue.date)}` : 'purchase price'}
                </span>
              </div>
              <div className="flex shrink-0 items-baseline gap-2">
                <span className="text-sm font-medium tabular-nums text-[var(--text-primary)]">{formatUSD(effectivePropertyValue)}</span>
                <button
                  onClick={() => setValueModalOpen(true)}
                  className="text-xs text-[var(--accent)] transition-opacity hover:opacity-80"
                >
                  Update →
                </button>
              </div>
            </div>
            <Row label="Loan balance" value={formatUSD(equity.currentLoanBalance)} sub={loanBalanceSub} />
            <div className="h-2" />
            <Row label={mortgage ? 'Down payment' : 'Paid in cash'} value={formatUSD(equity.downPayment)} />
            <Row label="Principal paid" value={formatUSD(equity.principalPaid)} />
            {Math.abs(equity.refinanceAdded) >= 1 && (
              <Row
                label={equity.refinanceAdded > 0 ? 'Added to the loan at refinance' : 'Paid down at refinance'}
                value={formatSignedUSD(-equity.refinanceAdded)}
              />
            )}
            <Row
              label="Appreciation"
              value={appreciation !== null ? formatSignedUSD(appreciation) : '—'}
              muted={appreciation === null}
            />
            <Row label="Total equity" value={formatUSD(effectiveEquityTotal)} bold />
          </div>
          {!customValue && (
            <p className="mt-4 text-xs text-[var(--text-muted)]">
              Property value is set to purchase price.{' '}
              <button onClick={() => setValueModalOpen(true)} className="text-[var(--accent)] transition-opacity hover:opacity-80">
                Add current estimate →
              </button>
            </p>
          )}
        </section>

        <ValueProjectionCard
          currentValue={effectivePropertyValue}
          currentLoanBalance={equity.currentLoanBalance}
          usingCustomValue={!!customValue}
          customValueSource={customValue?.source}
        />
      </div>

      <div className="text-center">
        <Link
          href={`/transactions/${year}?propertyId=${property.id}`}
          className="inline-flex items-center gap-1 text-sm text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)]"
        >
          View the full {year} summary <IconChevronRight size={15} />
        </Link>
      </div>

      <AddEntryFab onClick={() => openQuickAdd()} />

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
          className="fixed inset-0 z-50 flex items-center justify-center p-4 backdrop-blur-sm"
          style={{ background: 'rgba(0,0,0,0.6)' }}
          onClick={(e) => { if (e.target === e.currentTarget) setValueModalOpen(false) }}
        >
          <div role="dialog" aria-modal="true" aria-labelledby="value-modal-title" className="w-full max-w-sm rounded-2xl border border-[var(--border)] bg-[var(--bg-surface)] p-6 shadow-2xl">
            <p id="value-modal-title" className="mb-1 text-[15px] font-semibold text-[var(--text-primary)]">Update property value</p>
            <p className="mb-5 text-[12px] text-[var(--text-muted)]">Enter your current estimated value from Zillow, Redfin, or an appraisal.</p>

            <div className="space-y-4">
              <div>
                <label htmlFor="value-input" className="mb-1.5 block text-[11px] font-medium text-[var(--text-secondary)]">Estimated value</label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[13px] text-[var(--text-muted)]">$</span>
                  <input
                    id="value-input"
                    type="text"
                    inputMode="numeric"
                    value={valueInput}
                    onChange={(e) => setValueInput(e.target.value)}
                    placeholder="429,000"
                    autoFocus
                    className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg-input)] py-2.5 pl-7 pr-3 text-[13px] text-[var(--text-primary)] transition-all placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:shadow-[0_0_0_3px_rgba(232,168,48,0.15)] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <p className="mb-1.5 block text-[11px] font-medium text-[var(--text-secondary)]">Source</p>
                <div className="flex flex-wrap gap-2">
                  {['Zillow', 'Redfin', 'Appraisal', 'Other'].map((s) => (
                    <button
                      key={s}
                      onClick={() => setValueSource(s)}
                      aria-pressed={valueSource === s}
                      className={cn(
                        'rounded-full border px-3 py-1.5 text-[12px] font-medium transition-all duration-150',
                        valueSource === s
                          ? 'border-transparent bg-[var(--accent)] text-[#0F0E0D]'
                          : 'border-[var(--border)] bg-[var(--bg-elevated)] text-[var(--text-muted)] hover:text-[var(--text-secondary)]'
                      )}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label htmlFor="value-date" className="mb-1.5 block text-[11px] font-medium text-[var(--text-secondary)]">Date of estimate</label>
                <input
                  id="value-date"
                  type="month"
                  value={valueDate}
                  onChange={(e) => setValueDate(e.target.value)}
                  className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg-input)] px-3 py-2.5 text-[13px] text-[var(--text-primary)] transition-all focus:border-[var(--accent)] focus:outline-none"
                />
              </div>
            </div>

            {valueError && <p className="mt-4 text-[12px] text-[var(--negative)]">{valueError}</p>}
            <div className="mt-6 flex gap-2">
              <button
                onClick={handleValueSave}
                disabled={!valueInput}
                className="flex-1 rounded-lg bg-[var(--accent)] px-4 py-2.5 text-[13px] font-semibold text-[#0F0E0D] transition-all hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Update equity
              </button>
              <button
                onClick={() => setValueModalOpen(false)}
                className="rounded-lg border border-[var(--border)] px-4 py-2.5 text-[13px] text-[var(--text-secondary)] transition-all hover:bg-[var(--bg-elevated)]"
              >
                Cancel
              </button>
            </div>
            {customValue && (
              <button
                onClick={handleValueClear}
                className="mt-2 w-full text-center text-[12px] text-[var(--text-muted)] transition-colors hover:text-[var(--negative)]"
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

function HeroFigure({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] text-[var(--text-secondary)]">{label}</dt>
      <dd className="mt-1 text-[15px] md:text-[18px] font-semibold tabular-nums tracking-[-0.01em] text-[var(--text-primary)]">{value}</dd>
      {sub && <dd className="mt-0.5 text-[11px] leading-snug text-[var(--text-muted)] line-clamp-2">{sub}</dd>}
    </div>
  )
}

function YearFigure({ label, value, color, sub, warn }: { label: string; value: string; color: string; sub?: string; warn?: boolean }) {
  return (
    <div className="py-3.5 first:pt-2 last:pb-0">
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-[13px] text-[var(--text-secondary)]">{label}</p>
        <p className="text-[24px] md:text-[26px] font-bold leading-none tabular-nums tracking-[-0.02em]" style={{ color }}>{value}</p>
      </div>
      {sub && (
        <p className={cn('mt-1.5 text-[11px]', warn ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]')}>
          {warn && '⚠ '}{sub}
        </p>
      )}
    </div>
  )
}

// ── Monthly chart ─────────────────────────────────────────────────────────────

interface MonthPoint { month: number; moneyIn: number; moneyOut: number; future: boolean }

/** Round the top of the axis up to a clean number with four even steps. */
function niceAxis(max: number): number[] {
  if (max <= 0) return [0, 250, 500, 750, 1000]
  const rough = max / 4
  const pow = Math.pow(10, Math.floor(Math.log10(rough)))
  const step = [1, 2, 2.5, 5, 10].map((m) => m * pow).find((s) => s >= rough) ?? 10 * pow
  return [0, 1, 2, 3, 4].map((i) => i * step)
}

function MonthlyChart({
  year, monthly, lumpIn, lumpOut, totalIn, totalOut,
}: {
  year: number; monthly: MonthPoint[]; lumpIn: number; lumpOut: number; totalIn: number; totalOut: number
}) {
  const [active, setActive] = useState<number | null>(null)
  const ticks = niceAxis(Math.max(...monthly.map((m) => Math.max(m.moneyIn, m.moneyOut))))
  const top = ticks[ticks.length - 1]
  const hasData = totalIn > 0 || totalOut > 0
  const shown = active !== null ? monthly[active] : null

  return (
    <section className="rounded-2xl border border-[var(--border)] bg-[var(--bg-surface)] p-5 md:p-6">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div>
          <h2 className="text-[15px] font-semibold text-[var(--text-primary)]">Money in and out · {year}</h2>
          <p className="mt-0.5 text-[12px] text-[var(--text-muted)] tabular-nums">
            In {formatUSD(totalIn)} · Out {formatUSD(totalOut)} · Net <span style={{ color: signColor(totalIn - totalOut) }}>{formatSignedUSD(totalIn - totalOut)}</span>
          </p>
        </div>
        <div className="flex items-center gap-3 text-[12px] text-[var(--text-secondary)]" aria-hidden>
          <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-[3px] bg-[var(--positive)]" />Money in</span>
          <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-[3px] bg-[var(--negative)]" />Money out</span>
        </div>
      </div>

      {!hasData ? (
        <p className="mt-6 rounded-xl border border-dashed border-[var(--border)] py-12 text-center text-[13px] text-[var(--text-muted)]">
          Nothing logged for {year} yet.
        </p>
      ) : (
        <div className="relative mt-6" onMouseLeave={() => setActive(null)}>
          {/* Grid and y axis */}
          <div className="pointer-events-none absolute inset-x-0 top-0 h-[180px]" aria-hidden>
            {ticks.map((t) => (
              <div key={t} className="absolute inset-x-0 flex items-center" style={{ bottom: `${(t / top) * 100}%` }}>
                <span className="w-10 shrink-0 -translate-y-[1px] pr-2 text-right text-[10px] tabular-nums text-[var(--text-muted)]">{formatUSDCompact(t)}</span>
                <span className={cn('h-px flex-1', t === 0 ? 'bg-[var(--border)]' : 'bg-[var(--border-subtle)]')} />
              </div>
            ))}
          </div>

          {/* Columns */}
          <div className="relative ml-10 flex h-[180px] items-end">
            {monthly.map((m, i) => (
              <button
                key={m.month}
                type="button"
                onMouseEnter={() => setActive(i)}
                onFocus={() => setActive(i)}
                onBlur={() => setActive(null)}
                onClick={() => setActive(active === i ? null : i)}
                aria-label={`${monthName(m.month)}: in ${formatUSD(m.moneyIn)}, out ${formatUSD(m.moneyOut)}`}
                className={cn(
                  'group relative flex h-full flex-1 items-end justify-center gap-[2px] rounded-md transition-colors focus-visible:outline-none',
                  active === i && 'bg-[var(--bg-elevated)]/60'
                )}
              >
                <span
                  className="w-[min(12px,32%)] rounded-t-[4px] bg-[var(--positive)] transition-[height] duration-500"
                  style={{ height: `${(m.moneyIn / top) * 100}%`, opacity: active === null || active === i ? 1 : 0.45 }}
                />
                <span
                  className="w-[min(12px,32%)] rounded-t-[4px] bg-[var(--negative)] transition-[height] duration-500"
                  style={{ height: `${(m.moneyOut / top) * 100}%`, opacity: active === null || active === i ? 1 : 0.45 }}
                />
              </button>
            ))}
          </div>

          {/* Month labels */}
          <div className="ml-10 mt-2 flex" aria-hidden>
            {monthly.map((m, i) => (
              <span
                key={m.month}
                className={cn(
                  'flex-1 text-center text-[10px] font-medium uppercase tracking-[0.04em]',
                  active === i ? 'text-[var(--text-primary)]' : m.future ? 'text-[var(--text-muted)]/50' : 'text-[var(--text-muted)]'
                )}
              >
                <span className="hidden sm:inline">{MONTHS[m.month - 1]}</span>
                <span className="sm:hidden">{MONTHS[m.month - 1][0]}</span>
              </span>
            ))}
          </div>

          {/* Tooltip */}
          {shown && active !== null && (
            <div
              className="pointer-events-none absolute top-0 z-10 w-[164px] -translate-x-1/2 -translate-y-3 rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-2.5 text-[12px] shadow-[0_12px_30px_-8px_rgba(0,0,0,0.7)]"
              style={{ left: `calc(2.5rem + (100% - 2.5rem) * ${(active + 0.5) / 12})`, marginLeft: active < 2 ? 40 : active > 9 ? -40 : 0 }}
              role="status"
            >
              <p className="font-semibold text-[var(--text-primary)]">{monthName(shown.month)} {year}</p>
              <div className="mt-1.5 space-y-1 tabular-nums">
                <p className="flex justify-between gap-3"><span className="inline-flex items-center gap-1.5 text-[var(--text-secondary)]"><span className="h-2 w-2 rounded-[2px] bg-[var(--positive)]" />In</span><span className="text-[var(--text-primary)]">{formatUSD(shown.moneyIn)}</span></p>
                <p className="flex justify-between gap-3"><span className="inline-flex items-center gap-1.5 text-[var(--text-secondary)]"><span className="h-2 w-2 rounded-[2px] bg-[var(--negative)]" />Out</span><span className="text-[var(--text-primary)]">{formatUSD(shown.moneyOut)}</span></p>
                <p className="flex justify-between gap-3 border-t border-[var(--border)] pt-1"><span className="text-[var(--text-secondary)]">Net</span><span className="font-semibold" style={{ color: signColor(shown.moneyIn - shown.moneyOut) }}>{formatSignedUSD(shown.moneyIn - shown.moneyOut)}</span></p>
              </div>
            </div>
          )}

          {/* Same numbers for screen readers */}
          <table className="sr-only">
            <caption>Money in and out by month, {year}</caption>
            <thead><tr><th>Month</th><th>Money in</th><th>Money out</th><th>Net</th></tr></thead>
            <tbody>
              {monthly.map((m) => (
                <tr key={m.month}>
                  <td>{monthName(m.month)}</td><td>{formatUSD(m.moneyIn)}</td><td>{formatUSD(m.moneyOut)}</td><td>{formatSignedUSD(m.moneyIn - m.moneyOut)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {(lumpIn > 0 || lumpOut > 0) && (
        <p className="mt-4 text-[12px] text-[var(--text-muted)]">
          Plus yearly totals not tied to a month:
          {lumpIn > 0 && <> in {formatUSD(lumpIn)}</>}
          {lumpIn > 0 && lumpOut > 0 && ','}
          {lumpOut > 0 && <> out {formatUSD(lumpOut)}</>}.
        </p>
      )}
    </section>
  )
}

// ── Value projection ──────────────────────────────────────────────────────────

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
    <section className="rounded-2xl border border-[var(--border)] bg-[var(--bg-surface)] p-5 md:p-6">
      <h2 className="text-[15px] font-semibold text-[var(--text-primary)]">Estimated value</h2>
      <p className="mt-0.5 text-[12px] text-[var(--text-muted)]">
        {usingCustomValue
          ? `Growing from ${formatUSD(currentValue)}, your ${customValueSource ?? 'entered'} value`
          : `Growing from ${formatUSD(currentValue)}, the purchase price. Add a current value for accuracy.`}
      </p>

      {/* Year selector */}
      <div className="-mx-1 mt-4 overflow-x-auto px-1 scrollbar-hide">
        <div className="flex min-w-max gap-1.5">
          {PROJ_YEARS.map((y) => (
            <button
              key={y}
              onClick={() => setSelectedYear(y)}
              aria-pressed={selectedYear === y}
              className={cn(
                'rounded-full border px-3 py-1 text-[12px] font-medium tabular-nums transition-all duration-150',
                selectedYear === y
                  ? 'border-transparent bg-[var(--accent)] text-[#0F0E0D]'
                  : 'border-[var(--border)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:border-[var(--accent)]/40'
              )}
            >
              {y}
            </button>
          ))}
        </div>
      </div>

      {/* Scenario rows */}
      <div className="mt-4 space-y-2">
        {SCENARIOS.map(({ key, label, rate, color, dotColor }) => {
          const projected = projValue(rate, selectedYear)
          const gain = projected - currentValue
          const gainPct = currentValue > 0 ? (gain / currentValue) * 100 : 0
          const isFeatured = key === 'base'
          return (
            <div
              key={key}
              className={cn(
                'flex items-center justify-between rounded-xl border px-4 py-3 transition-all',
                isFeatured
                  ? 'border-[var(--border)] bg-[var(--bg-elevated)]'
                  : 'border-[var(--border-subtle)] bg-transparent'
              )}
            >
              <div className="flex items-center gap-2">
                <span className="inline-block h-2 w-2 shrink-0 rounded-full" style={{ background: dotColor }} />
                <span className="text-[13px] font-medium text-[var(--text-secondary)]">{label}</span>
                <span className="text-[11px] text-[var(--text-muted)]">{rate}%/yr</span>
              </div>
              <div className="text-right">
                <p className="text-[15px] font-semibold tabular-nums text-[var(--text-primary)]">
                  {formatUSD(Math.round(projected))}
                </p>
                <p className="text-[11px] tabular-nums" style={{ color }}>
                  {gain >= 0 ? '+' : ''}{gainPct.toFixed(1)}% · {gain >= 0 ? '+' : ''}{formatUSD(Math.round(gain))}
                </p>
              </div>
            </div>
          )
        })}
      </div>

      {/* Base scenario equity */}
      <div className="mt-3 flex items-baseline justify-between rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] px-4 py-3">
        <span className="text-[13px] text-[var(--text-secondary)]">Equity in {selectedYear}, base case</span>
        <span className={cn(
          'text-[16px] font-bold tabular-nums',
          baseEquity >= 0 ? 'text-[var(--accent)]' : 'text-[var(--negative)]'
        )}>
          {formatUSD(Math.round(baseEquity))}
        </span>
      </div>
      <p className="mt-3 text-[11px] leading-relaxed text-[var(--text-muted)]">
        Market estimates only. Actual value may vary significantly.
      </p>
    </section>
  )
}

function Row({ label, value, bold, muted, sub }: { label: string; value: string; bold?: boolean; muted?: boolean; sub?: string }) {
  return (
    <div className={cn(
      'flex items-baseline justify-between gap-3 border-b border-[var(--border-subtle)] py-[10px]',
      bold && 'mt-1 border-b-0 border-t border-[var(--border)] pt-[14px] pb-0'
    )}>
      <div className="min-w-0">
        <span className={cn(
          'text-sm',
          bold ? 'text-[16px] font-bold text-[var(--text-primary)]' : 'text-[var(--text-secondary)]'
        )}>
          {label}
        </span>
        {sub && <span className="mt-0.5 block text-xs font-normal text-[var(--text-muted)] sm:ml-2 sm:mt-0 sm:inline">{sub}</span>}
      </div>
      <span className={cn(
        'shrink-0 text-sm font-medium tabular-nums',
        bold ? 'text-[16px] font-bold text-[var(--accent)]' : muted ? 'text-[var(--text-muted)]' : 'text-[var(--text-primary)]'
      )}>
        {value}
      </span>
    </div>
  )
}
