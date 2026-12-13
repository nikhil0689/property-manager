'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import { AlertTriangle, CheckCircle2, Lock, Pencil, Trash2 } from 'lucide-react'
import { Form1098Dialog } from '@/components/form-1098-dialog'
import { QuickAddDialog } from '@/components/quick-add-dialog'
import { scheduledYearFromBalance } from '@/lib/amortization'
import { summarizeTransactions } from '@/lib/cashflow'
import { CATEGORY_LABELS, keyCategories, type Transaction, type Mortgage, type YearlyMortgageSummary } from '@/lib/types'
import { formatUSD, formatDateShort, currentYear } from '@/lib/format'
import { cn } from '@/lib/utils'
import type { Property } from '@/lib/types'
import { useViewOnly } from '@/components/view-only'

interface Props {
  property: Property
  transactions: Transaction[]
  year: number
  mortgage: Mortgage | null
  mortgageSummary: YearlyMortgageSummary | null
}

const OPERATING_EXPENSE_ORDER = [
  'property_tax', 'home_insurance', 'flood_insurance', 'hoa', 'property_management',
  'utilities', 'water', 'sewer', 'home_warranty', 'repairs', 'cleaning', 'pest_control', 'pmi', 'other',
]

function sumByCategory(transactions: Transaction[], type: string) {
  const result: Record<string, number> = {}
  for (const t of transactions) {
    if (t.type !== type) continue
    result[t.category] = (result[t.category] ?? 0) + t.amount
  }
  return result
}

export function YearSummaryClient({ property, transactions, year, mortgage, mortgageSummary }: Props) {
  const { blockIfDemo } = useViewOnly()
  const router = useRouter()
  const supabase = createClient()

  const [dialog1098Open, setDialog1098Open]         = useState(false)
  const [editingTransaction, setEditingTransaction] = useState<Transaction | null>(null)
  const [deleteTransaction, setDeleteTransaction]   = useState<Transaction | null>(null)
  const [deleting, setDeleting]                     = useState(false)

  const purchaseYear  = new Date(property.purchase_date + 'T12:00:00').getFullYear()
  const isPartialYear = year === purchaseYear || year === currentYear()

  const expenses = sumByCategory(transactions, 'expense')

  // Escrow refunds are listed but not counted as income (see lib/cashflow.ts)
  const totalIncome        = summarizeTransactions(transactions).income
  const totalExpenses      = Object.values(expenses).reduce((s, v) => s + v, 0)
  const mortgagePI         = expenses['mortgage_pi'] ?? 0
  const extraPrincipal     = expenses['extra_principal'] ?? 0
  const capitalImprov      = expenses['capital_improvement'] ?? 0
  const totalOperatingExp  = totalExpenses - mortgagePI - extraPrincipal - capitalImprov
  const noi                = totalIncome - totalOperatingExp
  const netCF              = totalIncome - totalExpenses

  const categories = new Set<string>(transactions.map((t) => t.category))
  const missingKey  = keyCategories(!!mortgage).filter((c) => !categories.has(c))

  // What the required payments alone would do this year, starting from the 1098's beginning balance
  const scheduleTotals = mortgage && mortgageSummary
    ? scheduledYearFromBalance(mortgage, Number(mortgageSummary.beginning_balance), year)
    : null

  // Transaction groups for display
  const rentalIncomeTransactions = transactions
    .filter((t) => t.category === 'rental_income')
    .sort((a, b) => (a.month ?? 0) - (b.month ?? 0) || (a.date ?? '').localeCompare(b.date ?? ''))

  const escrowRefundTransactions = transactions
    .filter((t) => t.category === 'escrow_refund')

  const incomeTransactions = [...rentalIncomeTransactions, ...escrowRefundTransactions]

  const operatingTransactions = transactions
    .filter((t) => t.type === 'expense' && OPERATING_EXPENSE_ORDER.includes(t.category) && !t.auto_generated)
    .sort((a, b) =>
      OPERATING_EXPENSE_ORDER.indexOf(a.category) - OPERATING_EXPENSE_ORDER.indexOf(b.category) ||
      (a.month ?? 0) - (b.month ?? 0)
    )

  const capitalTransactions = transactions
    .filter((t) => t.category === 'capital_improvement')

  const extraPrincipalTransactions = transactions
    .filter((t) => t.category === 'extra_principal')

  async function handleDelete() {

    if (blockIfDemo()) { setDeleteTransaction(null); return }
    if (!deleteTransaction) return
    setDeleting(true)
    await supabase.from('transactions').delete().eq('id', deleteTransaction.id)
    setDeleteTransaction(null)
    setDeleting(false)
    router.refresh()
  }

  return (
    <div className="px-4 pt-4 pb-6 md:px-6 md:pt-6 lg:px-10 lg:pt-8 space-y-5 md:space-y-6 max-w-3xl">
      <div className="flex items-center gap-3">
        <Link
          href={`/transactions?propertyId=${property.id}`}
          className="text-sm text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
        >
          ← Transactions
        </Link>
        <span className="text-[var(--text-muted)]">/</span>
        <h1 className="text-[20px] md:text-2xl font-bold text-[var(--text-primary)]">{year}</h1>
        {isPartialYear && (
          <Badge variant="outline" className="border-[var(--border)] text-[var(--text-secondary)]">
            Partial year
          </Badge>
        )}
      </div>

      {/* 1098 section */}
      {mortgage && (
        <Card>
          <CardContent className="pt-5 pb-4">
            {mortgageSummary ? (
              <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-[var(--positive)] shrink-0" />
                  <span className="text-sm font-medium text-[var(--positive)]">1098 entered ✓</span>
                  <span className="text-sm text-[var(--text-secondary)]">
                    · Interest {formatUSD(mortgageSummary.interest_paid)} · Principal {formatUSD(mortgageSummary.principal_paid)}
                  </span>
                </div>
                <Button size="sm" variant="outline" onClick={() => setDialog1098Open(true)}>Edit</Button>
              </div>
            ) : (
              <div className="flex items-center justify-between gap-4">
                <div className="space-y-0.5">
                  <p className="text-sm font-medium text-[var(--text-primary)]">Have your {year} 1098?</p>
                  <p className="text-xs text-[var(--text-secondary)]">Enter it for exact numbers.</p>
                </div>
                <Button size="sm" onClick={() => setDialog1098Open(true)}>Enter 1098</Button>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Reconciliation card */}
      {mortgageSummary && scheduleTotals && (
        <div className="rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] p-6">
          <p className="text-xs font-semibold uppercase tracking-[0.08em] text-[var(--accent)] mb-4">
            Schedule vs Actual — {year}
          </p>
          <div className="space-y-4">
            <ReconcileSection label="Interest">
              <ReconcileRow label="Computed" value={scheduleTotals.interest} />
              <ReconcileRow label="1098" value={mortgageSummary.interest_paid} />
              <ReconcileRow
                label="Difference"
                value={mortgageSummary.interest_paid - scheduleTotals.interest}
                signed
                status={Math.abs(mortgageSummary.interest_paid - scheduleTotals.interest) < 10 ? 'ok' : 'warn'}
              />
            </ReconcileSection>

            <div className="border-t border-[var(--accent-border)]" />

            <ReconcileSection label="Principal">
              <ReconcileRow label="Computed" value={scheduleTotals.principal} />
              <ReconcileRow label="1098" value={mortgageSummary.principal_paid} />
              {mortgageSummary.principal_paid - scheduleTotals.principal > 50 && (
                <ReconcileRow
                  label="Extra principal"
                  value={mortgageSummary.principal_paid - scheduleTotals.principal}
                  signed
                />
              )}
            </ReconcileSection>

            <div className="border-t border-[var(--accent-border)]" />

            <ReconcileSection label="Balance">
              <ReconcileRow label="Computed" value={scheduleTotals.endingBalance} />
              <ReconcileRow label="1098" value={mortgageSummary.ending_balance} />
              <div className="flex items-center gap-1.5 text-xs text-[var(--positive)] pt-0.5">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                <span>Using 1098 balance</span>
              </div>
            </ReconcileSection>
          </div>
        </div>
      )}

      {/* Completeness indicator */}
      {missingKey.length === 0 ? (
        <div className="text-sm text-[var(--positive)] flex items-center gap-1.5">
          <span className="inline-block w-2 h-2 rounded-full bg-[var(--positive)]" />
          Data complete
        </div>
      ) : (
        <div className="text-sm text-[var(--accent)] flex items-center gap-1.5">
          <span className="inline-block w-2 h-2 rounded-full bg-[var(--accent)]" />
          Partial — {missingKey.length} categories missing: {missingKey.map((c) => CATEGORY_LABELS[c] ?? c).join(', ')}
        </div>
      )}

      {/* Income */}
      <Card>
        <CardHeader><CardTitle className="text-sm md:text-base text-[var(--text-primary)]">Income</CardTitle></CardHeader>
        <CardContent>
          {incomeTransactions.length === 0 ? (
            <p className="text-sm text-[var(--text-secondary)]">No income entries for {year}.</p>
          ) : (
            <div className="space-y-0">
              {escrowRefundTransactions.length > 0 ? (
                <>
                  {rentalIncomeTransactions.length > 0 && (
                    <>
                      <SubsectionLabel label="Rental Income" />
                      {rentalIncomeTransactions.map((t) => (
                        <TxRow key={t.id} t={t} onEdit={() => setEditingTransaction(t)} onDelete={() => setDeleteTransaction(t)} />
                      ))}
                    </>
                  )}
                  <SubsectionLabel label="Escrow Refund — not counted as income" topPad={rentalIncomeTransactions.length > 0} />
                  {escrowRefundTransactions.map((t) => (
                    <TxRow key={t.id} t={t} onEdit={() => setEditingTransaction(t)} onDelete={() => setDeleteTransaction(t)} />
                  ))}
                </>
              ) : (
                rentalIncomeTransactions.map((t) => (
                  <TxRow key={t.id} t={t} onEdit={() => setEditingTransaction(t)} onDelete={() => setDeleteTransaction(t)} />
                ))
              )}
              <TotalRow label="Total income" value={totalIncome} bold />
            </div>
          )}
        </CardContent>
      </Card>

      {/* Expenses */}
      <Card>
        <CardHeader><CardTitle className="text-sm md:text-base text-[var(--text-primary)]">Expenses</CardTitle></CardHeader>
        <CardContent>
          {transactions.filter((t) => t.type === 'expense').length === 0 ? (
            <p className="text-sm text-[var(--text-secondary)]">No expense entries for {year}.</p>
          ) : (
            <div className="space-y-0">
              {/* Operating expenses */}
              {operatingTransactions.length > 0 && (
                <>
                  <SubsectionLabel label="Operating Expenses" />
                  {operatingTransactions.map((t) => (
                    <TxRow
                      key={t.id}
                      t={t}
                      onEdit={() => setEditingTransaction(t)}
                      onDelete={() => setDeleteTransaction(t)}
                    />
                  ))}
                  <TotalRow label="Total operating expenses" value={totalOperatingExp} />
                </>
              )}

              {/* Capital improvements */}
              {capitalTransactions.length > 0 && (
                <>
                  <SubsectionLabel label="Capital Improvements" topPad />
                  {capitalTransactions.map((t) => (
                    <TxRow
                      key={t.id}
                      t={t}
                      onEdit={() => setEditingTransaction(t)}
                      onDelete={() => setDeleteTransaction(t)}
                    />
                  ))}
                </>
              )}

              {/* Mortgage */}
              {(mortgagePI > 0 || extraPrincipalTransactions.length > 0) && (
                <>
                  <SubsectionLabel label="Mortgage" topPad />
                  {mortgagePI > 0 && (
                    <LockedRow label={CATEGORY_LABELS['mortgage_pi']} amount={mortgagePI} />
                  )}
                  {extraPrincipalTransactions.map((t) => (
                    <TxRow
                      key={t.id}
                      t={t}
                      onEdit={() => setEditingTransaction(t)}
                      onDelete={() => setDeleteTransaction(t)}
                    />
                  ))}
                </>
              )}

              <TotalRow label="Total cash out" value={totalExpenses} bold />
            </div>
          )}
        </CardContent>
      </Card>

      {/* Cash flow */}
      <Card>
        <CardHeader><CardTitle className="text-sm md:text-base text-[var(--text-primary)]">Cash Flow</CardTitle></CardHeader>
        <CardContent>
          <div className="space-y-0">
            <CashFlowRow label="Net operating income" value={noi} sub="income − operating expenses, before any loan payment" />
            <CashFlowRow label="Net CF" value={netCF} sub="incl. all expenses" bold />
          </div>
        </CardContent>
      </Card>

      {mortgage && (
        <Form1098Dialog
          open={dialog1098Open}
          propertyId={property.id}
          year={year}
          mortgage={mortgage}
          existingSummary={mortgageSummary}
          yearTransactions={transactions}
          onClose={() => setDialog1098Open(false)}
          onSuccess={() => router.refresh()}
        />
      )}

      <QuickAddDialog
        open={!!editingTransaction}
        propertyId={property.id}
        editTransaction={editingTransaction ?? undefined}
        onClose={() => setEditingTransaction(null)}
        onSuccess={() => { router.refresh(); setEditingTransaction(null) }}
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
            <Button variant="destructive" onClick={handleDelete} disabled={deleting}>
              {deleting ? 'Deleting…' : 'Delete'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

// ── Row components ─────────────────────────────────────────────

function TxRow({ t, onEdit, onDelete }: { t: Transaction; onEdit: () => void; onDelete: () => void }) {
  return (
    <div className={cn(
      'group flex items-center justify-between py-2.5 border-b border-[var(--border-subtle)] last:border-b-0',
      t.auto_generated && 'opacity-60'
    )}>
      <div className="flex items-center gap-2 min-w-0">
        <span className="text-sm text-[var(--text-secondary)] truncate">
          {CATEGORY_LABELS[t.category] ?? t.category}
        </span>
        {t.entry_style === 'dated' && t.date && (
          <span className="text-xs text-[var(--text-muted)]">· {formatDateShort(t.date)}</span>
        )}
        {t.entry_style === 'annual_lump' && (
          <Badge variant="outline" className="text-[11px] px-1.5 py-0 border-[var(--border)] text-[var(--text-muted)]">
            annual
          </Badge>
        )}
        {t.notes && (
          <span className="text-xs text-[var(--text-muted)] hidden sm:inline truncate">· {t.notes}</span>
        )}
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <span className={cn(
          'text-sm font-medium',
          t.type === 'income' ? 'text-[var(--positive)]' : 'text-[var(--text-primary)]'
        )}>
          {t.type === 'income' ? '+' : ''}{formatUSD(t.amount)}
        </span>
        {!t.auto_generated ? (
          <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity duration-150">
            <button
              onClick={onEdit}
              className="p-1 rounded hover:bg-[var(--bg-base)] transition-colors"
              title="Edit"
            >
              <Pencil className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
            </button>
            <button
              onClick={onDelete}
              className="p-1 rounded hover:bg-[var(--negative-soft)] transition-colors"
              title="Delete"
            >
              <Trash2 className="h-3.5 w-3.5 text-[var(--text-secondary)] hover:text-[var(--negative)]" />
            </button>
          </div>
        ) : (
          <div className="w-[52px]" />
        )}
      </div>
    </div>
  )
}

function LockedRow({ label, amount }: { label: string; amount: number }) {
  return (
    <div className="flex items-center justify-between py-2.5 border-b border-[var(--border-subtle)] opacity-60">
      <div className="flex items-center gap-2">
        <span className="text-sm text-[var(--text-secondary)]">{label}</span>
        <span title="Auto-generated from mortgage schedule. Edit loan terms in Settings to change.">
          <Lock className="h-3 w-3 text-[var(--text-muted)]" />
        </span>
      </div>
      <span className="text-sm font-medium text-[var(--text-primary)]">{formatUSD(amount)}</span>
    </div>
  )
}

function SubsectionLabel({ label, topPad }: { label: string; topPad?: boolean }) {
  return (
    <p className={cn(
      'text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--text-muted)] pb-1',
      topPad && 'pt-4'
    )}>
      {label}
    </p>
  )
}

function TotalRow({ label, value, bold }: { label: string; value: number; bold?: boolean }) {
  return (
    <div className={cn(
      'flex items-center justify-between py-2.5',
      bold
        ? 'border-t border-[var(--border)] mt-4 pt-3'
        : 'border-t border-[var(--border-subtle)] mt-1 pt-2'
    )}>
      <span className={cn(
        'text-sm',
        bold ? 'text-[var(--text-primary)] font-semibold' : 'text-[var(--text-muted)]'
      )}>
        {label}
      </span>
      <span className={cn(
        'text-sm font-medium',
        bold ? 'text-[var(--text-primary)] font-semibold' : 'text-[var(--text-muted)]'
      )}>
        {formatUSD(value)}
      </span>
    </div>
  )
}

function CashFlowRow({ label, value, sub, bold }: { label: string; value: number; sub?: string; bold?: boolean }) {
  return (
    <div className={cn(
      'flex items-center justify-between py-2.5 border-b border-[var(--border-subtle)] last:border-b-0',
      bold && 'font-semibold'
    )}>
      <div className="flex items-center gap-2">
        <span className={bold ? 'text-[var(--text-primary)]' : 'text-[var(--text-secondary)]'}>{label}</span>
        {sub && <span className="text-xs text-[var(--text-muted)] hidden sm:inline">· {sub}</span>}
      </div>
      <span className={cn(
        'font-medium',
        value >= 0 ? 'text-[var(--positive)]' : 'text-[var(--negative)]'
      )}>
        {value > 0 ? '+' : ''}{formatUSD(value)}
      </span>
    </div>
  )
}

// ── Reconciliation sub-components ─────────────────────────────

function ReconcileSection({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-2">
      <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--accent)]">{label}</p>
      {children}
    </div>
  )
}

function ReconcileRow({
  label, value, signed, status,
}: {
  label: string
  value: number
  signed?: boolean
  status?: 'ok' | 'warn'
}) {
  return (
    <div className="flex items-center justify-between text-sm">
      <div className="flex items-center gap-1.5">
        <span className="text-[var(--text-secondary)]">{label}</span>
        {status === 'ok'   && <CheckCircle2 className="h-3.5 w-3.5 text-[var(--positive)]" />}
        {status === 'warn' && <AlertTriangle className="h-3.5 w-3.5 text-[var(--accent)]" />}
      </div>
      <span className={`font-semibold ${signed ? (value >= 0 ? 'text-[var(--positive)]' : 'text-[var(--negative)]') : 'text-[var(--text-primary)]'}`}>
        {signed && value > 0 ? '+' : ''}{formatUSD(Math.abs(signed ? value : value))}
      </span>
    </div>
  )
}
