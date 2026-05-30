'use client'

import { useState, useMemo } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import { AlertTriangle, Pencil, Trash2 } from 'lucide-react'
import {
  IconHomeDollar, IconCashBanknote, IconBuildingBank, IconDroplet, IconRipple,
  IconReceiptTax, IconShieldCheck, IconFlood, IconTools, IconHammer,
  IconSparkles, IconCertificate, IconBug, IconLock, IconPlus, IconReceipt,
  IconAdjustmentsHorizontal,
} from '@tabler/icons-react'
import { QuickAddDialog, type QuickAddConfig } from '@/components/quick-add-dialog'
import {
  CATEGORY_LABELS, EXPENSE_CATEGORIES_USER, INCOME_CATEGORIES,
  type Transaction, type TransactionCategory,
} from '@/lib/types'
import { formatUSD, formatDateShort, monthName, currentYear } from '@/lib/format'
import type { Property } from '@/lib/types'
import { cn } from '@/lib/utils'

interface Props {
  properties: Property[]
  property: Property
  transactions: Transaction[]
  filterYear: string
}

interface GroupedMonth { month: number; entries: Transaction[] }
interface GroupedYear  { year: number; months: GroupedMonth[]; annualLumps: Transaction[] }

function groupTransactions(transactions: Transaction[]): GroupedYear[] {
  const byYear = new Map<number, Transaction[]>()
  for (const t of transactions) {
    if (!byYear.has(t.year)) byYear.set(t.year, [])
    byYear.get(t.year)!.push(t)
  }
  const years = [...byYear.keys()].sort((a, b) => b - a)
  return years.map((year) => {
    const txns  = byYear.get(year)!
    const dated = txns.filter((t) => t.entry_style === 'dated')
    const lumps = txns.filter((t) => t.entry_style === 'annual_lump')
    const byMonth = new Map<number, Transaction[]>()
    for (const t of dated) {
      const m = t.month ?? 0
      if (!byMonth.has(m)) byMonth.set(m, [])
      byMonth.get(m)!.push(t)
    }
    const months = [...byMonth.keys()].sort((a, b) => b - a)
    return {
      year,
      months: months.map((m) => ({ month: m, entries: byMonth.get(m)! })),
      annualLumps: lumps,
    }
  })
}

function findOverlaps(transactions: Transaction[]): Set<string> {
  const dated = new Set<string>()
  const lumps = new Set<string>()
  for (const t of transactions) {
    const key = `${t.year}-${t.category}`
    if (t.entry_style === 'dated' && !t.auto_generated) dated.add(key)
    else if (t.entry_style === 'annual_lump') lumps.add(key)
  }
  const overlaps = new Set<string>()
  for (const k of lumps) if (dated.has(k)) overlaps.add(k)
  return overlaps
}

function computeLumpAmounts(transactions: Transaction[], year: number, category: string) {
  const dated = transactions.filter((t) => t.year === year && t.category === category && t.entry_style === 'dated' && !t.auto_generated).reduce((s, t) => s + t.amount, 0)
  const lump  = transactions.filter((t) => t.year === year && t.category === category && t.entry_style === 'annual_lump').reduce((s, t) => s + t.amount, 0)
  return { dated, lump }
}

// ── Category icon config ─────────────────────────────────────────────────────
type CategoryIconConfig = {
  bg: string
  color: string
  Icon: React.ComponentType<{ size?: number; className?: string }>
}

const CATEGORY_ICONS: Record<string, CategoryIconConfig> = {
  rental_income:       { bg: '#2A2210', color: '#E8A830', Icon: IconHomeDollar },
  escrow_refund:       { bg: '#0A2020', color: '#4CAF7D', Icon: IconCashBanknote },
  mortgage_pi:         { bg: '#0F1A2A', color: '#8B9BB4', Icon: IconBuildingBank },
  extra_principal:     { bg: '#0F1A2A', color: '#8B9BB4', Icon: IconBuildingBank },
  water:               { bg: '#0A1E22', color: '#4DB6C8', Icon: IconDroplet },
  sewer:               { bg: '#141820', color: '#6B7A94', Icon: IconRipple },
  property_tax:        { bg: '#2A0E0E', color: '#E05C4B', Icon: IconReceiptTax },
  home_insurance:      { bg: '#1A1228', color: '#9B7FD4', Icon: IconShieldCheck },
  flood_insurance:     { bg: '#0A1428', color: '#5B8DD4', Icon: IconFlood },
  repairs:             { bg: '#221408', color: '#D4854B', Icon: IconTools },
  capital_improvement: { bg: '#221A04', color: '#C4A034', Icon: IconHammer },
  cleaning:            { bg: '#0A2018', color: '#4DB494', Icon: IconSparkles },
  home_warranty:       { bg: '#141228', color: '#7B74D4', Icon: IconCertificate },
  pest_control:        { bg: '#1E1408', color: '#A47840', Icon: IconBug },
  pmi:                 { bg: '#181818', color: '#888888', Icon: IconLock },
  other:               { bg: '#1E1A14', color: '#8B8070', Icon: IconReceipt },
}

function CategoryIcon({ category, size = 32 }: { category: string; size?: number }) {
  const cfg = CATEGORY_ICONS[category] ?? CATEGORY_ICONS.other
  const { Icon } = cfg
  const iconSize = size <= 32 ? 14 : 16
  return (
    <div
      className="shrink-0 flex items-center justify-center rounded-[8px]"
      style={{ width: size, height: size, background: cfg.bg, color: cfg.color }}
    >
      <Icon size={iconSize} />
    </div>
  )
}

function MonthSubtotal({ entries, compact }: { entries: Transaction[]; compact?: boolean }) {
  const income   = entries.filter((t) => t.type === 'income').reduce((s, t) => s + t.amount, 0)
  const expenses = entries.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amount, 0)
  const net      = income - expenses

  if (compact) {
    return (
      <div className="flex justify-end items-center px-4 py-2 border-t border-[var(--border-subtle)]">
        <span className="text-[11px] text-[var(--text-muted)]">
          net{' '}
          <span style={{ color: net >= 0 ? 'var(--positive)' : 'var(--negative)', fontWeight: 600 }}>
            {net >= 0 ? '+' : ''}{formatUSD(net)}
          </span>
        </span>
      </div>
    )
  }

  return (
    <div className="flex justify-end items-center gap-3 px-4 py-2 border-t border-[var(--border-subtle)]">
      <span className="text-[12px] text-[var(--text-muted)]">
        <span style={{ color: 'var(--positive)' }}>↑ {formatUSD(income)}</span>
        {'  '}
        <span className="text-[var(--text-secondary)]">↓ {formatUSD(expenses)}</span>
        {'  '}
        <span style={{ color: net >= 0 ? 'var(--positive)' : 'var(--negative)' }}>
          = {net >= 0 ? '+' : ''}{formatUSD(net)}
        </span>
      </span>
    </div>
  )
}

interface FilterControlsProps {
  yearFilter: string
  typeFilter: string
  categoryFilter: string
  setYearFilter: (v: string) => void
  setTypeFilter: (v: string) => void
  setCategoryFilter: (v: string) => void
  yearOptions: number[]
  allCategories: { value: TransactionCategory; label: string }[]
  hasActiveFilters: boolean
  clearFilters: () => void
  propertyId: string
  router: ReturnType<typeof useRouter>
}

function FilterControls({
  yearFilter, typeFilter, categoryFilter,
  setYearFilter, setTypeFilter, setCategoryFilter,
  yearOptions, allCategories, hasActiveFilters, clearFilters,
  propertyId, router,
}: FilterControlsProps) {
  return (
    <div className="flex flex-wrap items-end gap-4">
      <div className="space-y-1.5">
        <Label className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--text-secondary)]">Year</Label>
        <Select
          value={yearFilter || '__all__'}
          onValueChange={(v) => {
            if (!v || v === '__all__') { setYearFilter(''); return }
            router.push(`/transactions/${v}?propertyId=${propertyId}`)
          }}
        >
          <SelectTrigger className="w-28 h-8 text-sm bg-[var(--bg-input)] border-[var(--border)]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="__all__">All years</SelectItem>
            {yearOptions.map((y) => <SelectItem key={y} value={String(y)}>{y}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
      <div className="space-y-1.5">
        <Label className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--text-secondary)]">Type</Label>
        <Select value={typeFilter || '__all__'} onValueChange={(v) => setTypeFilter(!v || v === '__all__' ? '' : v)}>
          <SelectTrigger className="w-32 h-8 text-sm bg-[var(--bg-input)] border-[var(--border)]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="__all__">All types</SelectItem>
            <SelectItem value="income">Income</SelectItem>
            <SelectItem value="expense">Expense</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <div className="space-y-1.5">
        <Label className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--text-secondary)]">Category</Label>
        <Select value={categoryFilter || '__all__'} onValueChange={(v) => setCategoryFilter(!v || v === '__all__' ? '' : v)}>
          <SelectTrigger className="w-44 h-8 text-sm bg-[var(--bg-input)] border-[var(--border)]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="__all__">All categories</SelectItem>
            {allCategories.map((c) => <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
      {hasActiveFilters && (
        <button
          onClick={clearFilters}
          className="mb-0.5 text-[13px] text-[var(--text-muted)] hover:text-[var(--text-secondary)] transition-colors duration-150 ml-auto"
        >
          Clear filters
        </button>
      )}
    </div>
  )
}

export function TransactionsClient({ properties, property, transactions, filterYear }: Props) {
  const router   = useRouter()
  const supabase = createClient()

  const [yearFilter, setYearFilter]         = useState(filterYear)
  const [typeFilter, setTypeFilter]         = useState('')
  const [categoryFilter, setCategoryFilter] = useState('')
  const [filterSheetOpen, setFilterSheetOpen] = useState(false)

  const [quickAddOpen, setQuickAddOpen]             = useState(false)
  const [quickAddConfig, setQuickAddConfig]         = useState<QuickAddConfig>({})
  const [editingTransaction, setEditingTransaction] = useState<Transaction | null>(null)
  const [deleteTransaction, setDeleteTransaction]   = useState<Transaction | null>(null)
  const [deleting, setDeleting]                     = useState(false)

  const thisYear    = currentYear()
  const yearOptions = Array.from({ length: thisYear - 2015 + 1 }, (_, i) => thisYear - i)

  const activeFilterCount = [yearFilter, typeFilter, categoryFilter].filter(Boolean).length
  const hasActiveFilters  = activeFilterCount > 0

  const filtered = useMemo(() => {
    return transactions.filter((t) => {
      if (yearFilter && t.year !== parseInt(yearFilter)) return false
      if (typeFilter && t.type !== typeFilter) return false
      if (categoryFilter && t.category !== categoryFilter) return false
      return true
    })
  }, [transactions, yearFilter, typeFilter, categoryFilter])

  const grouped  = useMemo(() => groupTransactions(filtered), [filtered])
  const overlaps = useMemo(() => findOverlaps(transactions), [transactions])

  async function confirmDelete() {
    if (!deleteTransaction) return
    setDeleting(true)
    await supabase.from('transactions').delete().eq('id', deleteTransaction.id)
    setDeleteTransaction(null)
    setDeleting(false)
    router.refresh()
  }

  function openQuickAdd(config: QuickAddConfig = {}) {
    setQuickAddConfig(config)
    setQuickAddOpen(true)
  }

  function clearFilters() {
    setYearFilter('')
    setTypeFilter('')
    setCategoryFilter('')
  }

  const allCategories = [
    ...INCOME_CATEGORIES,
    ...EXPENSE_CATEGORIES_USER,
    { value: 'mortgage_pi' as TransactionCategory, label: 'Mortgage P&I' },
  ]

  const filterControlsProps: FilterControlsProps = {
    yearFilter, typeFilter, categoryFilter,
    setYearFilter, setTypeFilter, setCategoryFilter,
    yearOptions, allCategories, hasActiveFilters,
    clearFilters,
    propertyId: property.id,
    router,
  }

  return (
    <div className="px-4 pt-4 pb-6 md:px-6 md:pt-6 lg:px-10 lg:pt-8 space-y-5 lg:space-y-6">

      {/* Page header */}
      <div className="flex items-center justify-between">
        <h1 className="text-[20px] md:text-2xl font-bold text-[var(--text-primary)]">Transactions</h1>
        {properties.length > 1 && (
          <Select
            value={property.id}
            onValueChange={(id) => router.push(`/transactions?propertyId=${id}`)}
          >
            <SelectTrigger className="w-40 text-sm">
              <SelectValue>{(v: string) => properties.find((p) => p.id === v)?.name ?? v}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {properties.map((p) => (
                <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </div>

      {/* Filter bar — desktop/tablet: inline card | mobile: compact button */}
      {/* Desktop/tablet filter bar */}
      <div className="hidden md:block rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] px-4 py-3">
        <FilterControls {...filterControlsProps} />
      </div>

      {/* Mobile filter button */}
      <div className="md:hidden flex items-center gap-2">
        <button
          onClick={() => setFilterSheetOpen(true)}
          className="flex items-center gap-2 px-3 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--bg-surface)] text-[13px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors duration-150"
        >
          <IconAdjustmentsHorizontal size={15} />
          Filters
          {activeFilterCount > 0 && (
            <span className="px-1.5 py-0.5 rounded-full bg-[var(--accent)] text-[#0F0E0D] text-[10px] font-semibold leading-none">
              {activeFilterCount}
            </span>
          )}
        </button>
        {hasActiveFilters && (
          <button
            onClick={clearFilters}
            className="text-[12px] text-[var(--text-muted)] hover:text-[var(--text-secondary)] transition-colors"
          >
            Clear
          </button>
        )}
      </div>

      {/* Transaction list */}
      {grouped.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 gap-4">
          <IconReceipt size={48} className="text-[var(--text-muted)]" />
          <div className="text-center space-y-1">
            <p className="text-[16px] text-[var(--text-secondary)] font-medium">No transactions found</p>
            <p className="text-[14px] text-[var(--text-muted)]">Try adjusting your filters or add your first entry</p>
          </div>
          <button
            onClick={() => openQuickAdd()}
            className="mt-2 px-4 py-2 rounded-lg border border-[var(--border)] bg-[var(--bg-elevated)] text-[14px] text-[var(--text-primary)] hover:border-[var(--accent)] transition-colors duration-150"
          >
            Add entry
          </button>
        </div>
      ) : (
        <div className="space-y-6 md:space-y-8">
          {grouped.map(({ year, months, annualLumps }) => (
            <div key={year}>
              {/* Year heading */}
              <div className="flex items-center gap-3 mb-3">
                <h2 className="text-[16px] md:text-[18px] font-semibold text-[var(--text-primary)]">{year}</h2>
                <Link
                  href={`/transactions/${year}?propertyId=${property.id}`}
                  className="inline-flex items-center px-[10px] py-[4px] rounded-full bg-[var(--bg-elevated)] border border-[var(--border)] text-[11px] md:text-[12px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors duration-150"
                >
                  Year summary →
                </Link>
              </div>

              <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] overflow-hidden">
                {months.map(({ month, entries }, monthIdx) => (
                  <div key={month} className={monthIdx > 0 ? 'border-t border-[var(--border-subtle)]' : ''}>
                    {/* Month heading */}
                    <div className="px-4 pt-3 pb-1.5 border-b border-[var(--border-subtle)]">
                      <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--text-muted)]">
                        {monthName(month)}
                      </span>
                    </div>

                    {entries.map((t) => (
                      <TransactionRow
                        key={t.id}
                        transaction={t}
                        onEdit={() => setEditingTransaction(t)}
                        onDelete={() => setDeleteTransaction(t)}
                      />
                    ))}

                    {/* Monthly subtotal — simplified on mobile */}
                    <div className="md:hidden">
                      <MonthSubtotal entries={entries} compact />
                    </div>
                    <div className="hidden md:block">
                      <MonthSubtotal entries={entries} />
                    </div>
                  </div>
                ))}

                {annualLumps.length > 0 && (
                  <div className={months.length > 0 ? 'border-t border-[var(--border-subtle)]' : ''}>
                    <div className="px-4 pt-3 pb-1.5 border-b border-[var(--border-subtle)]">
                      <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--text-muted)]">
                        Annual totals entered
                      </span>
                    </div>
                    {annualLumps.map((t) => {
                      const overlapKey = `${t.year}-${t.category}`
                      const hasOverlap = overlaps.has(overlapKey)
                      const { dated } = hasOverlap ? computeLumpAmounts(transactions, t.year, t.category) : { dated: 0 }
                      return (
                        <div key={t.id}>
                          <TransactionRow
                            transaction={t}
                            onEdit={() => setEditingTransaction(t)}
                            onDelete={() => setDeleteTransaction(t)}
                          />
                          {hasOverlap && (
                            <div className="px-4 pb-2">
                              <div className="flex items-start gap-2 text-xs text-[var(--accent)] bg-[var(--accent-soft)] border border-[var(--accent-border)] rounded-lg px-3 py-2">
                                <AlertTriangle className="h-3.5 w-3.5 mt-0.5 shrink-0" />
                                <span>
                                  You have both monthly entries ({formatUSD(dated)}) and an annual total ({formatUSD(t.amount)}) for {CATEGORY_LABELS[t.category] ?? t.category} in {t.year}. The annual total may overlap with your monthly entries. Please review.
                                </span>
                              </div>
                            </div>
                          )}
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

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

      {/* Mobile filter bottom sheet */}
      <Dialog open={filterSheetOpen} onOpenChange={setFilterSheetOpen}>
        <DialogContent className="max-w-full sm:max-w-lg mx-0 sm:mx-auto bottom-0 top-auto rounded-t-2xl rounded-b-none sm:rounded-2xl translate-y-0 sm:-translate-y-0">
          <DialogHeader>
            <DialogTitle>Filter transactions</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <FilterControls {...filterControlsProps} />
          </div>
          <DialogFooter>
            <Button onClick={() => setFilterSheetOpen(false)} className="w-full">Apply filters</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <QuickAddDialog
        open={quickAddOpen || !!editingTransaction}
        propertyId={property.id}
        initialConfig={quickAddConfig}
        editTransaction={editingTransaction ?? undefined}
        onClose={() => { setQuickAddOpen(false); setEditingTransaction(null) }}
        onSuccess={() => router.refresh()}
      />

      <Dialog open={!!deleteTransaction} onOpenChange={(o) => { if (!o) setDeleteTransaction(null) }}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Delete entry?</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-[var(--text-secondary)]">
            Delete this{' '}
            <span className="text-[var(--text-primary)] font-medium">
              {CATEGORY_LABELS[deleteTransaction?.category ?? ''] ?? deleteTransaction?.category}
            </span>
            {' '}entry of{' '}
            <span className="text-[var(--text-primary)] font-medium">
              {formatUSD(deleteTransaction?.amount ?? 0)}
            </span>
            ? This cannot be undone.
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteTransaction(null)}>Cancel</Button>
            <Button variant="destructive" onClick={confirmDelete} disabled={deleting}>
              {deleting ? 'Deleting…' : 'Delete'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

function TransactionRow({
  transaction: t,
  onEdit,
  onDelete,
}: {
  transaction: Transaction
  onEdit: () => void
  onDelete: () => void
}) {
  const isIncome = t.type === 'income'
  const amountColor = t.auto_generated
    ? 'var(--text-secondary)'
    : isIncome
      ? 'var(--positive)'
      : 'var(--text-primary)'

  const truncatedNotes = t.notes && t.notes.length > 40
    ? t.notes.slice(0, 40) + '…'
    : t.notes

  return (
    <div className="flex items-center px-3 md:px-4 py-[10px] gap-2.5 md:gap-3 group hover:bg-[var(--bg-elevated)] transition-colors duration-150 border-b border-[var(--border-subtle)] last:border-b-0">
      {/* Category icon */}
      <CategoryIcon category={t.category} size={32} />

      {/* Middle: details */}
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="text-[13px] md:text-[14px] font-[500] text-[var(--text-primary)] truncate">
            {CATEGORY_LABELS[t.category] ?? t.category}
          </span>
          {/* Notes hidden on mobile */}
          {truncatedNotes && (
            <span className="text-[13px] text-[var(--text-muted)] italic truncate hidden md:block">
              · {truncatedNotes}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2 mt-0.5">
          {t.entry_style === 'dated' && t.date ? (
            <span className="text-[11px] text-[var(--text-muted)]">{formatDateShort(t.date)}</span>
          ) : (
            <span className="text-[11px] text-[var(--text-muted)]">{t.year}</span>
          )}
          {t.auto_generated && (
            <span className="text-[10px] px-[6px] py-[2px] rounded-full bg-[var(--bg-elevated)] text-[var(--text-muted)]" style={{ lineHeight: '1.4' }}>
              auto
            </span>
          )}
          {t.entry_style === 'annual_lump' && !t.auto_generated && (
            <span className="text-[10px] px-[6px] py-[2px] rounded-full bg-[var(--bg-elevated)] text-[var(--text-muted)]" style={{ lineHeight: '1.4' }}>
              annual
            </span>
          )}
        </div>
      </div>

      {/* Right: amount + actions */}
      <div className="flex items-center gap-1.5 md:gap-2 shrink-0">
        {!t.auto_generated && (
          <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity duration-150">
            <button onClick={onEdit} className="p-1.5 rounded-md transition-colors duration-150 hover:bg-[var(--bg-base)]" title="Edit">
              <Pencil className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
            </button>
            <button onClick={onDelete} className="p-1.5 rounded-md transition-colors duration-150 hover:bg-[var(--negative-soft)]" title="Delete">
              <Trash2 className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
            </button>
          </div>
        )}
        {t.auto_generated && (
          <IconLock size={13} className="text-[var(--text-muted)]" title="Auto-generated from mortgage schedule" />
        )}
        <span className="text-[14px] md:text-[15px] font-[600] tabular-nums" style={{ color: amountColor }}>
          {isIncome ? '+' : ''}{formatUSD(t.amount)}
        </span>
      </div>
    </div>
  )
}
