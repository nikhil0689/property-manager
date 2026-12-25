'use client'

import { useState, useMemo } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import { AlertTriangle, Pencil, Trash2 } from 'lucide-react'
import {
  IconLock, IconPlus, IconReceipt, IconAdjustmentsHorizontal, IconSearch, IconX,
  IconChevronRight, IconFilterOff, IconCalendarRepeat, IconBuildingBank,
} from '@tabler/icons-react'
import { QuickAddDialog, type QuickAddConfig } from '@/components/quick-add-dialog'
import { AddEntryFab } from '@/components/add-entry-fab'
import { CategoryIcon } from '@/components/category-icon'
import { PageHeader } from '@/components/page-header'
import { Form1098Manager } from '@/components/form-1098-manager'
import { loanSpans, type LoanHistory } from '@/lib/loans'
import { rentalStartYear } from '@/lib/former-home'
import {
  CATEGORY_LABELS, EXPENSE_CATEGORIES_USER, INCOME_CATEGORIES,
  type Transaction, type TransactionCategory, type YearlyMortgageSummary,
} from '@/lib/types'
import { formatUSD, formatSignedUSD, formatDateShort, monthName, currentYear } from '@/lib/format'
import type { Property } from '@/lib/types'
import { cn } from '@/lib/utils'
import { useViewOnly } from '@/components/view-only'

interface Props {
  properties: Property[]
  property: Property
  transactions: Transaction[]
  filterYear: string
  mortgage: LoanHistory | null
  summaries: YearlyMortgageSummary[]   // every 1098 on the property
}

type TypeFilter = '' | 'income' | 'expense'

interface GroupedMonth { month: number; entries: Transaction[] }
interface GroupedYear  { year: number; months: GroupedMonth[]; annualLumps: Transaction[]; entries: Transaction[] }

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
      entries: txns,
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

/** Money in, money out and the difference for a list of entries (same rule as the old month subtotal). */
function totals(entries: Transaction[]) {
  let moneyIn = 0, moneyOut = 0
  for (const t of entries) {
    if (t.type === 'income') moneyIn += Number(t.amount)
    else moneyOut += Number(t.amount)
  }
  return { moneyIn, moneyOut, net: moneyIn - moneyOut }
}

/** Text a search matches against: category, notes, amount (with and without commas), date and month. */
function searchText(t: Transaction): string {
  const amount = Number(t.amount)
  return [
    CATEGORY_LABELS[t.category] ?? t.category,
    t.notes ?? '',
    String(Math.round(amount)),
    amount.toFixed(2),
    formatUSD(amount),
    t.month ? monthName(t.month) : 'yearly total',
    t.date ? formatDateShort(t.date) : '',
    String(t.year),
    t.auto_generated ? 'auto mortgage loan schedule' : '',
    t.paid_via_escrow ? 'escrow' : '',
  ].join(' ').toLowerCase()
}

const ALL = '__all__'

const TYPE_OPTIONS: { value: TypeFilter; label: string }[] = [
  { value: '',        label: 'All' },
  { value: 'income',  label: 'Income' },
  { value: 'expense', label: 'Expenses' },
]

// ── Filters ──────────────────────────────────────────────────────────────────

function TypeSegmented({ value, onChange, className }: { value: TypeFilter; onChange: (v: TypeFilter) => void; className?: string }) {
  return (
    <div role="radiogroup" aria-label="Type" className={cn('inline-flex gap-0.5 rounded-[10px] bg-[var(--bg-elevated)] p-1', className)}>
      {TYPE_OPTIONS.map((o) => {
        const active = value === o.value
        return (
          <button
            key={o.label}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(o.value)}
            className={cn(
              'h-7 flex-1 whitespace-nowrap rounded-[7px] px-3 text-[13px] font-medium transition-all duration-150',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/50',
              active
                ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-[0_1px_2px_rgba(0,0,0,0.4)] ring-1 ring-[var(--border)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            )}
          >
            {o.label}
          </button>
        )
      })}
    </div>
  )
}

interface FilterSelectsProps {
  yearFilter: string
  categoryFilter: string
  onYearChange: (v: string) => void
  setCategoryFilter: (v: string) => void
  yearOptions: number[]
  allCategories: { value: TransactionCategory; label: string }[]
  stacked?: boolean
}

const triggerClass =
  'h-9 rounded-[10px] border-[var(--border)] bg-[var(--bg-input)] text-[13px] text-[var(--text-primary)] hover:border-[#3d3934] dark:bg-[var(--bg-input)] dark:hover:bg-[var(--bg-input)]'

function FilterSelects({
  yearFilter, categoryFilter, onYearChange, setCategoryFilter, yearOptions, allCategories, stacked,
}: FilterSelectsProps) {
  const categoryLabel = (v: string) => (v === ALL ? 'All categories' : CATEGORY_LABELS[v] ?? v)
  return (
    <div className={cn('flex gap-2', stacked ? 'flex-col' : 'items-center')}>
      {stacked && <p className="text-[12px] font-medium text-[var(--text-secondary)]">Year</p>}
      <Select value={yearFilter || ALL} onValueChange={(v) => onYearChange(!v || v === ALL ? '' : String(v))}>
        <SelectTrigger aria-label="Year" className={cn(triggerClass, stacked ? 'w-full' : 'w-[124px]')}>
          <SelectValue>{(v: string) => (v === ALL ? 'All years' : v)}</SelectValue>
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL}>All years</SelectItem>
          {yearOptions.map((y) => <SelectItem key={y} value={String(y)}>{y}</SelectItem>)}
        </SelectContent>
      </Select>
      {stacked && <p className="mt-2 text-[12px] font-medium text-[var(--text-secondary)]">Category</p>}
      <Select value={categoryFilter || ALL} onValueChange={(v) => setCategoryFilter(!v || v === ALL ? '' : String(v))}>
        <SelectTrigger aria-label="Category" className={cn(triggerClass, stacked ? 'w-full' : 'w-[184px]')}>
          <SelectValue>
            {(v: string) => (
              <span className="flex min-w-0 items-center gap-2">
                {v !== ALL && <CategoryIcon category={v} size={18} />}
                <span className="truncate">{categoryLabel(v)}</span>
              </span>
            )}
          </SelectValue>
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL}>All categories</SelectItem>
          {allCategories.map((c) => (
            <SelectItem key={c.value} value={c.value}>
              <span className="flex items-center gap-2">
                <CategoryIcon category={c.value} size={20} />
                {c.label}
              </span>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}

// ── Totals ───────────────────────────────────────────────────────────────────

function netColor(net: number) {
  return Math.round(net) === 0 ? 'var(--text-secondary)' : net > 0 ? 'var(--positive)' : 'var(--negative)'
}

function SummaryStrip({ entries, scope }: { entries: Transaction[]; scope: string }) {
  const { moneyIn, moneyOut, net } = totals(entries)
  const max = Math.max(moneyIn, moneyOut, 1)
  const stats = [
    { label: 'Money in',  value: formatUSD(moneyIn),  color: 'var(--positive)', share: moneyIn / max },
    { label: 'Money out', value: formatUSD(moneyOut), color: 'var(--negative)', share: moneyOut / max },
  ]
  return (
    <section
      aria-label={`Totals for ${scope}`}
      className="rounded-2xl border border-[var(--border)] bg-[var(--bg-surface)] p-4 md:p-5"
    >
      <div className="flex items-center justify-between gap-3">
        <p className="truncate text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--text-secondary)]">{scope}</p>
        <p className="shrink-0 text-[12px] tabular-nums text-[var(--text-muted)]">
          {entries.length.toLocaleString('en-US')} {entries.length === 1 ? 'entry' : 'entries'}
        </p>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-4 md:grid-cols-[1fr_1fr_auto] md:items-end md:gap-x-8">
        {stats.map((s) => (
          <div key={s.label} className="min-w-0">
            <p className="text-[12px] text-[var(--text-secondary)]">{s.label}</p>
            <p className="mt-1 text-[20px] font-bold tabular-nums tracking-[-0.02em] text-[var(--text-primary)] md:text-[24px]">{s.value}</p>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[var(--bg-elevated)]">
              <div
                className="h-full rounded-full transition-[width] duration-500"
                style={{ width: `${s.share > 0 ? Math.max(s.share * 100, 2) : 0}%`, background: s.color }}
              />
            </div>
          </div>
        ))}
        <div className="col-span-2 flex items-baseline justify-between border-t border-[var(--border-subtle)] pt-3 md:col-span-1 md:block md:border-0 md:pt-0 md:text-right">
          <p className="text-[12px] text-[var(--text-secondary)]">Net</p>
          <p className="text-[20px] font-bold tabular-nums tracking-[-0.02em] md:mt-1 md:text-[24px]" style={{ color: netColor(net) }}>
            {formatSignedUSD(net)}
          </p>
        </div>
      </div>
    </section>
  )
}

function InOutNet({ entries }: { entries: Transaction[] }) {
  const { moneyIn, moneyOut, net } = totals(entries)
  const zero = Math.round(net) === 0
  return (
    <div className="flex items-center gap-3 text-[12px] tabular-nums">
      <span className="hidden text-[var(--text-muted)] sm:inline">
        In <span className="font-medium text-[var(--text-secondary)]">{formatUSD(moneyIn)}</span>
      </span>
      <span className="hidden text-[var(--text-muted)] sm:inline">
        Out <span className="font-medium text-[var(--text-secondary)]">{formatUSD(moneyOut)}</span>
      </span>
      <span
        className="rounded-full px-2 py-0.5 font-semibold"
        style={{
          color: netColor(net),
          background: zero ? 'var(--bg-elevated)' : net > 0 ? 'var(--positive-soft)' : 'var(--negative-soft)',
        }}
        title={`In ${formatUSD(moneyIn)} · Out ${formatUSD(moneyOut)}`}
      >
        <span className="sr-only">Net </span>{formatSignedUSD(net)}
      </span>
    </div>
  )
}

// ── Page ─────────────────────────────────────────────────────────────────────

export function TransactionsClient({ property, transactions, filterYear, mortgage, summaries }: Props) {
  const { blockIfDemo } = useViewOnly()
  const router   = useRouter()
  const supabase = createClient()

  const [yearFilter, setYearFilter]         = useState(filterYear)
  const [typeFilter, setTypeFilter]         = useState<TypeFilter>('')
  const [categoryFilter, setCategoryFilter] = useState('')
  const [query, setQuery]                   = useState('')
  const [filterSheetOpen, setFilterSheetOpen] = useState(false)

  const [quickAddOpen, setQuickAddOpen]             = useState(false)
  const [quickAddConfig, setQuickAddConfig]         = useState<QuickAddConfig>({})
  const [editingTransaction, setEditingTransaction] = useState<Transaction | null>(null)
  const [deleteTransaction, setDeleteTransaction]   = useState<Transaction | null>(null)
  const [deleting, setDeleting]                     = useState(false)
  const [year1098, setYear1098]                     = useState<number | null>(null)   // year whose 1098s are open

  // Years that have entries, newest first
  const yearOptions = useMemo(() => {
    const ys = new Set(transactions.map((t) => t.year))
    if (filterYear) ys.add(parseInt(filterYear))
    return [...ys].sort((a, b) => b - a)
  }, [transactions, filterYear])

  // The server loads only one year when the page opens with ?year=. Picking any
  // other year then needs a fresh load; otherwise the filter works in place.
  function onYearChange(v: string) {
    if (filterYear && v !== filterYear) {
      router.push(`/transactions?propertyId=${property.id}${v ? `&year=${v}` : ''}`)
    }
    setYearFilter(v)
  }

  const sheetFilterCount = [yearFilter, categoryFilter].filter(Boolean).length
  const hasActiveFilters = !!(yearFilter || typeFilter || categoryFilter || query.trim())

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return transactions.filter((t) => {
      if (yearFilter && t.year !== parseInt(yearFilter)) return false
      if (typeFilter && t.type !== typeFilter) return false
      if (categoryFilter && t.category !== categoryFilter) return false
      if (q && !searchText(t).includes(q)) return false
      return true
    })
  }, [transactions, yearFilter, typeFilter, categoryFilter, query])

  const grouped  = useMemo(() => groupTransactions(filtered), [filtered])
  const overlaps = useMemo(() => findOverlaps(transactions), [transactions])

  // Years a 1098 can be entered for: from the first loan (or the rental date of
  // a former home) to now, plus any year that already has one.
  const years1098 = useMemo(() => {
    if (!mortgage) return []
    const first = Math.max(Math.floor(loanSpans(mortgage)[0].openMonth / 12), rentalStartYear(property))
    const ys = new Set(summaries.map((s) => s.year))
    for (let y = first; y <= currentYear(); y++) ys.add(y)
    return [...ys].sort((a, b) => b - a)
  }, [mortgage, property, summaries])

  // The header button starts on the year being looked at, else last year's forms.
  function open1098() {
    const wanted = [yearFilter ? parseInt(yearFilter) : null, currentYear() - 1].find((y) => y && years1098.includes(y))
    setYear1098(wanted ?? years1098[0])
  }

  const count1098 = (year: number) => summaries.filter((s) => s.year === year).length

  async function confirmDelete() {

    if (blockIfDemo()) { setDeleteTransaction(null); return }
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
    onYearChange('')
    setTypeFilter('')
    setCategoryFilter('')
    setQuery('')
  }

  const allCategories = [
    ...INCOME_CATEGORIES,
    { value: 'mortgage_pi' as TransactionCategory, label: 'Mortgage P&I' },
    ...EXPENSE_CATEGORIES_USER,
  ]

  const scopeParts = [
    yearFilter || 'All years',
    typeFilter === 'income' ? 'Income' : typeFilter === 'expense' ? 'Expenses' : null,
    categoryFilter ? CATEGORY_LABELS[categoryFilter] : null,
    query.trim() ? `“${query.trim()}”` : null,
  ].filter(Boolean)

  const filterSelectProps: FilterSelectsProps = {
    yearFilter, categoryFilter, onYearChange, setCategoryFilter, yearOptions, allCategories,
  }

  const thisYear = currentYear()

  return (
    <div className="mx-auto w-full max-w-[1080px] px-4 pt-5 pb-32 md:px-6 md:pt-7 lg:px-10 lg:pt-9">

      <PageHeader
        title="Transactions"
        subtitle={<>{property.name} · {transactions.length.toLocaleString('en-US')} {transactions.length === 1 ? 'entry' : 'entries'}</>}
        actions={
          <>
            {years1098.length > 0 && (
              <Button variant="outline" onClick={open1098} className="h-9 rounded-[10px] px-3.5 font-semibold">
                <IconBuildingBank size={16} /> Enter 1098
              </Button>
            )}
            <Button onClick={() => openQuickAdd()} className="hidden h-9 rounded-[10px] px-3.5 font-semibold md:inline-flex">
              <IconPlus size={16} stroke={2.25} /> Add entry
            </Button>
          </>
        }
      />

      {/* Toolbar: stays in view while the list scrolls */}
      <div className="sticky top-0 z-20 -mx-4 mt-5 border-b border-[var(--border-subtle)] bg-[var(--bg-base)]/85 px-4 py-3 backdrop-blur-md md:-mx-6 md:px-6 lg:-mx-10 lg:px-10">
        <div className="flex flex-wrap items-center gap-2">
          <label className="relative min-w-[180px] flex-1">
            <span className="sr-only">Search entries</span>
            <IconSearch size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search entries"
              className="h-9 w-full rounded-[10px] border border-[var(--border)] bg-[var(--bg-input)] pl-9 pr-8 text-[13px] text-[var(--text-primary)] transition-all placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:shadow-[0_0_0_3px_rgba(232,168,48,0.15)] focus:outline-none [&::-webkit-search-cancel-button]:hidden"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                <IconX size={14} />
              </button>
            )}
          </label>

          <TypeSegmented value={typeFilter} onChange={setTypeFilter} className="hidden md:inline-flex" />

          <div className="hidden md:block">
            <FilterSelects {...filterSelectProps} />
          </div>

          {/* Phone: one button opens year and category */}
          <button
            type="button"
            onClick={() => setFilterSheetOpen(true)}
            className="flex h-9 items-center gap-1.5 rounded-[10px] border border-[var(--border)] bg-[var(--bg-input)] px-3 text-[13px] text-[var(--text-secondary)] md:hidden"
          >
            <IconAdjustmentsHorizontal size={16} />
            Filters
            {sheetFilterCount > 0 && (
              <span className="h-4 min-w-4 rounded-full bg-[var(--accent)] px-1 text-center text-[10px] font-bold leading-4 text-[#0F0E0D]">
                {sheetFilterCount}
              </span>
            )}
          </button>
          <TypeSegmented value={typeFilter} onChange={setTypeFilter} className="w-full md:hidden" />
        </div>

        {hasActiveFilters && (
          <div className="mt-2 flex items-center gap-2 text-[12px] text-[var(--text-muted)]">
            <span className="truncate">Showing {scopeParts.join(' · ')}</span>
            <button type="button" onClick={clearFilters} className="shrink-0 font-medium text-[var(--accent)] hover:opacity-80">
              Clear all
            </button>
          </div>
        )}
      </div>

      {/* Body */}
      {transactions.length === 0 ? (
        <EmptyState
          icon={<IconReceipt size={26} />}
          title="No entries yet"
          body="Log rent and bills as they happen, or add one total for the whole year. Mortgage payments fill in on their own once your loan is set up."
          action={<Button onClick={() => openQuickAdd()} className="h-9 rounded-[10px] px-4 font-semibold"><IconPlus size={16} stroke={2.25} /> Add your first entry</Button>}
        />
      ) : grouped.length === 0 ? (
        <EmptyState
          icon={<IconFilterOff size={26} />}
          title="Nothing matches"
          body="No entries fit these filters. Try another year or category, or clear the search."
          action={<Button variant="outline" onClick={clearFilters} className="h-9 rounded-[10px] px-4">Clear filters</Button>}
        />
      ) : (
        <div className="mt-5 space-y-8 md:space-y-10">
          <SummaryStrip entries={filtered} scope={scopeParts.join(' · ')} />

          {grouped.map(({ year, months, annualLumps, entries }) => (
            <section key={year} aria-labelledby={`year-${year}`}>
              {/* Year heading */}
              <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                <div className="flex items-center gap-2.5">
                  <h2 id={`year-${year}`} className="text-[20px] font-bold tabular-nums tracking-[-0.02em] text-[var(--text-primary)] md:text-[22px]">{year}</h2>
                  {year === thisYear && (
                    <span className="rounded-full border border-[var(--accent-border)] bg-[var(--accent-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--accent)]">In progress</span>
                  )}
                </div>
                <div className="flex items-center gap-3">
                  <InOutNet entries={entries} />
                  {years1098.includes(year) && (
                    <button
                      type="button"
                      onClick={() => setYear1098(year)}
                      className="inline-flex h-7 items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--bg-surface)] px-3 text-[12px] font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--accent-border)] hover:text-[var(--text-primary)]"
                    >
                      {count1098(year) === 0 ? 'Add 1098' : count1098(year) === 1 ? '1098 ✓' : `${count1098(year)} 1098s ✓`}
                    </button>
                  )}
                  <Link
                    href={`/transactions/${year}?propertyId=${property.id}`}
                    className="inline-flex h-7 items-center gap-0.5 rounded-full border border-[var(--border)] bg-[var(--bg-surface)] pl-3 pr-2 text-[12px] font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--accent-border)] hover:text-[var(--text-primary)]"
                  >
                    Year summary <IconChevronRight size={14} />
                  </Link>
                </div>
              </div>

              <div className="space-y-3">
                {months.map(({ month, entries: monthEntries }) => (
                  <div key={month} className="overflow-clip rounded-2xl border border-[var(--border)] bg-[var(--bg-surface)]">
                    <div className="flex items-center justify-between gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40 px-4 py-2.5 md:px-5">
                      <h3 className="text-[13px] font-semibold text-[var(--text-primary)]">
                        {monthName(month)} <span className="font-normal text-[var(--text-muted)]">{year}</span>
                      </h3>
                      <InOutNet entries={monthEntries} />
                    </div>
                    <ul>
                      {monthEntries.map((t) => (
                        <TransactionRow
                          key={t.id}
                          transaction={t}
                          onEdit={() => setEditingTransaction(t)}
                          onDelete={() => setDeleteTransaction(t)}
                        />
                      ))}
                    </ul>
                  </div>
                ))}

                {annualLumps.length > 0 && (
                  <div className="overflow-clip rounded-2xl border border-[var(--border)] bg-[var(--bg-surface)]">
                    <div className="flex items-center justify-between gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40 px-4 py-2.5 md:px-5">
                      <h3 className="flex items-center gap-1.5 text-[13px] font-semibold text-[var(--text-primary)]">
                        <IconCalendarRepeat size={15} className="text-[var(--text-muted)]" />
                        Yearly totals <span className="font-normal text-[var(--text-muted)]">{year}</span>
                      </h3>
                      <InOutNet entries={annualLumps} />
                    </div>
                    <ul>
                      {annualLumps.map((t) => {
                        const overlapKey = `${t.year}-${t.category}`
                        const hasOverlap = overlaps.has(overlapKey)
                        const { dated } = hasOverlap ? computeLumpAmounts(transactions, t.year, t.category) : { dated: 0 }
                        return (
                          <TransactionRow
                            key={t.id}
                            transaction={t}
                            onEdit={() => setEditingTransaction(t)}
                            onDelete={() => setDeleteTransaction(t)}
                          >
                            {hasOverlap && (
                              <div className="-mt-1 px-4 pb-3 md:px-5">
                                <div className="flex items-start gap-2 rounded-lg border border-[var(--accent-border)] bg-[var(--accent-soft)] px-3 py-2 text-xs text-[var(--accent)]">
                                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                                  <span>
                                    You have both monthly entries ({formatUSD(dated)}) and an annual total ({formatUSD(t.amount)}) for {CATEGORY_LABELS[t.category] ?? t.category} in {t.year}. The annual total may overlap with your monthly entries. Please review.
                                  </span>
                                </div>
                              </div>
                            )}
                          </TransactionRow>
                        )
                      })}
                    </ul>
                  </div>
                )}
              </div>
            </section>
          ))}
        </div>
      )}

      <AddEntryFab onClick={() => openQuickAdd()} />

      {mortgage && year1098 !== null && (
        <Form1098Manager
          propertyId={property.id}
          mortgage={mortgage}
          summaries={summaries}
          years={years1098}
          initialYear={year1098}
          onClose={() => setYear1098(null)}
        />
      )}

      {/* Phone filter sheet */}
      <Dialog open={filterSheetOpen} onOpenChange={setFilterSheetOpen}>
        <DialogContent className="bottom-0 top-auto mx-0 max-w-full translate-y-0 rounded-t-2xl rounded-b-none sm:mx-auto sm:max-w-lg sm:-translate-y-0 sm:rounded-2xl">
          <DialogHeader>
            <DialogTitle>Filter entries</DialogTitle>
          </DialogHeader>
          <div className="py-2">
            <FilterSelects {...filterSelectProps} stacked />
          </div>
          <DialogFooter>
            <Button onClick={() => setFilterSheetOpen(false)} className="h-10 w-full">
              Show {filtered.length.toLocaleString('en-US')} {filtered.length === 1 ? 'entry' : 'entries'}
            </Button>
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
        onDelete={editingTransaction ? () => {
          const t = editingTransaction
          setEditingTransaction(null)
          setDeleteTransaction(t)
        } : undefined}
      />

      <Dialog open={!!deleteTransaction} onOpenChange={(o) => { if (!o) setDeleteTransaction(null) }}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Delete entry?</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-[var(--text-secondary)]">
            Delete this{' '}
            <span className="font-medium text-[var(--text-primary)]">
              {CATEGORY_LABELS[deleteTransaction?.category ?? ''] ?? deleteTransaction?.category}
            </span>
            {' '}entry of{' '}
            <span className="font-medium text-[var(--text-primary)]">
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

function EmptyState({ icon, title, body, action }: { icon: React.ReactNode; title: string; body: string; action: React.ReactNode }) {
  return (
    <div className="mt-6 flex flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--border)] bg-[var(--bg-surface)]/50 px-6 py-16 text-center">
      <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)] ring-1 ring-[var(--accent-border)]">
        {icon}
      </div>
      <p className="mt-4 text-[16px] font-semibold text-[var(--text-primary)]">{title}</p>
      <p className="mt-1.5 max-w-sm text-[14px] leading-relaxed text-[var(--text-secondary)]">{body}</p>
      <div className="mt-5">{action}</div>
    </div>
  )
}

function TransactionRow({
  transaction: t,
  onEdit,
  onDelete,
  children,
}: {
  transaction: Transaction
  onEdit: () => void
  onDelete: () => void
  children?: React.ReactNode
}) {
  const isIncome = t.type === 'income'
  const label = CATEGORY_LABELS[t.category] ?? t.category
  const when = t.entry_style === 'dated' && t.date ? formatDateShort(t.date) : `All of ${t.year}`

  const amountColor = t.auto_generated
    ? 'var(--text-secondary)'
    : isIncome ? 'var(--positive)' : 'var(--text-primary)'

  const details = (
    <>
      <CategoryIcon category={t.category} size={36} />
      <span className="min-w-0 flex-1">
        <span className="flex min-w-0 items-center gap-2">
          <span className="truncate text-[14px] font-medium text-[var(--text-primary)]">{label}</span>
          {t.paid_via_escrow && (
            <span className="shrink-0 rounded-full bg-[var(--bg-elevated)] px-1.5 py-px text-[10px] font-medium text-[var(--text-secondary)]">Escrow</span>
          )}
        </span>
        <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-[12px] text-[var(--text-muted)]">
          <span className="shrink-0 tabular-nums">{when}</span>
          {t.auto_generated && (
            <span className="inline-flex shrink-0 items-center gap-1">
              · <IconBuildingBank size={12} /> From loan schedule
            </span>
          )}
          {t.notes && <span className="truncate">· {t.notes}</span>}
        </span>
      </span>
    </>
  )

  return (
    <li className="border-b border-[var(--border-subtle)] last:border-b-0">
      <div className="group relative flex items-center gap-3 px-4 py-3 transition-colors duration-150 hover:bg-[var(--bg-elevated)]/60 md:px-5">
        {t.auto_generated ? (
          <div className="flex min-w-0 flex-1 items-center gap-3">{details}</div>
        ) : (
          <button
            type="button"
            onClick={onEdit}
            aria-label={`Edit ${label}, ${when}, ${formatUSD(t.amount)}`}
            className="flex min-w-0 flex-1 items-center gap-3 rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/50"
          >
            {details}
          </button>
        )}

        <div className="flex shrink-0 items-center gap-1">
          {!t.auto_generated && (
            <div className="hidden items-center gap-0.5 opacity-0 transition-opacity duration-150 group-focus-within:opacity-100 group-hover:opacity-100 [@media(hover:hover)]:flex">
              <button
                type="button"
                onClick={onEdit}
                title="Edit"
                aria-label={`Edit ${label}`}
                className="rounded-md p-1.5 text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-base)] hover:text-[var(--text-primary)]"
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={onDelete}
                title="Delete"
                aria-label={`Delete ${label}`}
                className="rounded-md p-1.5 text-[var(--text-muted)] transition-colors hover:bg-[var(--negative-soft)] hover:text-[var(--negative)]"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
          {t.auto_generated && (
            <span title="Auto-generated from mortgage schedule. Edit in Settings to change." className="p-1.5 text-[var(--text-muted)]">
              <IconLock size={14} aria-label="Auto-generated from mortgage schedule. Edit in Settings to change." />
            </span>
          )}
          <span className="min-w-[76px] text-right text-[15px] font-semibold tabular-nums tracking-[-0.01em]" style={{ color: amountColor }}>
            {isIncome ? '+' : '−'}{formatUSD(t.amount)}
          </span>
        </div>
      </div>
      {children}
    </li>
  )
}
