'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { AlertTriangle, CheckCircle2, Trash2 } from 'lucide-react'
import { scheduledPrincipalFromBalance } from '@/lib/amortization'
import { formatUSD } from '@/lib/format'
import type { Mortgage, YearlyMortgageSummary, Transaction } from '@/lib/types'
import { useViewOnly } from '@/components/view-only'

interface Props {
  open: boolean
  propertyId: string
  year: number
  mortgage: Mortgage
  existingSummary: YearlyMortgageSummary | null
  yearTransactions: Transaction[]
  onClose: () => void
  onSuccess: () => void
}

interface FormState {
  interest_paid: string
  beginning_balance: string
  ending_balance: string
  pmi_paid: string
  escrow_insurance: string
  escrow_taxes: string
  escrow_refund: string
  escrow_closing_balance: string
  interest_on_escrow: string
}

type ExtraPrincipalStatus = 'none' | 'created' | 'reconciled' | 'mismatch' | 'mismatch_resolved'

interface PostSaveState {
  extraPrincipal: number
  scheduledPrincipal: number
  duplicates: { category: string; manualTotal: number; escrowAmount: number; manualIds: string[] }[]
  deletingId: string | null
  extraPrincipalStatus: ExtraPrincipalStatus
  manualExtraTotal: number
  manualExtraIds: string[]
  escrowRefundDuplicate: { manualTotal: number; refundAmount: number; manualIds: string[] } | null
}

function numVal(s: string): number {
  const v = parseFloat(s.replace(/,/g, ''))
  return isNaN(v) ? 0 : v
}

function toStr(v: number | null | undefined): string {
  if (v == null || v === 0) return ''
  return String(v)
}

const ESCROW_EXPENSE_CATEGORIES: { field: keyof FormState; category: string }[] = [
  { field: 'escrow_insurance', category: 'home_insurance' },
  { field: 'escrow_taxes',     category: 'property_tax' },
  { field: 'pmi_paid',         category: 'pmi' },
]

export function Form1098Dialog({
  open, propertyId, year, mortgage, existingSummary, yearTransactions, onClose, onSuccess,
}: Props) {
  const { blockIfDemo } = useViewOnly()
  const router = useRouter()
  const supabase = createClient()

  const [form, setForm] = useState<FormState>(() => ({
    interest_paid:          toStr(existingSummary?.interest_paid),
    beginning_balance:      toStr(existingSummary?.beginning_balance),
    ending_balance:         toStr(existingSummary?.ending_balance),
    pmi_paid:               toStr(existingSummary?.pmi_paid),
    escrow_insurance:       toStr(existingSummary?.escrow_insurance),
    escrow_taxes:           toStr(existingSummary?.escrow_taxes),
    escrow_refund:          toStr(existingSummary?.escrow_refund),
    escrow_closing_balance: toStr(existingSummary?.escrow_closing_balance),
    interest_on_escrow:     toStr(existingSummary?.interest_on_escrow),
  }))

  const [saving, setSaving]     = useState(false)
  const [error, setError]       = useState<string | null>(null)
  const [postSave, setPostSave] = useState<PostSaveState | null>(null)

  function field(key: keyof FormState, label: string, hint?: string) {
    return (
      <div className="space-y-1.5">
        <Label htmlFor={`f1098-${key}`} className="text-sm">
          {label}
          {hint && <span className="ml-1.5 text-xs text-muted-foreground font-normal">{hint}</span>}
        </Label>
        <Input
          id={`f1098-${key}`}
          type="number"
          step="0.01"
          value={form[key]}
          onChange={(e) => setForm((prev) => ({ ...prev, [key]: e.target.value }))}
          placeholder="0.00"
        />
      </div>
    )
  }

  async function handleSave() {

    if (blockIfDemo()) return
    setError(null)
    const interestPaid   = numVal(form.interest_paid)
    const beginBalance   = numVal(form.beginning_balance)
    const endBalance     = numVal(form.ending_balance)

    if (!interestPaid || !beginBalance || !endBalance) {
      setError('Interest paid, beginning balance, and ending balance are required.')
      return
    }

    setSaving(true)
    try {
      const principalPaid    = beginBalance - endBalance
      const pmiPaid          = numVal(form.pmi_paid)
      const escrowInsurance  = numVal(form.escrow_insurance)
      const escrowTaxes      = numVal(form.escrow_taxes)
      const escrowRefund     = numVal(form.escrow_refund)
      const escrowClosingBal = numVal(form.escrow_closing_balance)
      const interestOnEscrow = numVal(form.interest_on_escrow)

      // Upsert the summary
      const summaryPayload = {
        property_id:            propertyId,
        year,
        interest_paid:          interestPaid,
        beginning_balance:      beginBalance,
        ending_balance:         endBalance,
        principal_paid:         principalPaid,
        pmi_paid:               pmiPaid || null,
        escrow_insurance:       escrowInsurance || null,
        escrow_taxes:           escrowTaxes || null,
        escrow_refund:          escrowRefund || null,
        escrow_closing_balance: escrowClosingBal || null,
        interest_on_escrow:     interestOnEscrow || null,
        source:                 '1098',
        entered_at:             new Date().toISOString(),
      }

      if (existingSummary) {
        const { error: err } = await supabase
          .from('yearly_mortgage_summaries')
          .update(summaryPayload)
          .eq('id', existingSummary.id)
        if (err) throw err
      } else {
        const { error: err } = await supabase
          .from('yearly_mortgage_summaries')
          .insert(summaryPayload)
        if (err) throw err
      }

      // Delete all paid_via_escrow expense transactions (re-created below)
      await supabase
        .from('transactions')
        .delete()
        .eq('property_id', propertyId)
        .eq('year', year)
        .eq('paid_via_escrow', true)

      // Delete extra_principal detected from prior 1098 entry
      await supabase
        .from('transactions')
        .delete()
        .eq('property_id', propertyId)
        .eq('year', year)
        .eq('category', 'extra_principal')
        .eq('entry_style', 'annual_lump')
        .eq('notes', 'Detected from 1098 data')

      // Delete escrow_refund income created from prior 1098 entry
      await supabase
        .from('transactions')
        .delete()
        .eq('property_id', propertyId)
        .eq('year', year)
        .eq('category', 'escrow_refund')
        .eq('notes', 'Escrow refund from 1098')

      // Create escrow-sourced expense transactions
      const escrowInserts: object[] = []
      if (escrowInsurance > 0) {
        escrowInserts.push({
          property_id: propertyId, type: 'expense', category: 'home_insurance',
          amount: escrowInsurance, entry_style: 'annual_lump', year,
          paid_via_escrow: true, auto_generated: false,
          notes: 'From 1098 escrow disbursement',
        })
      }
      if (escrowTaxes > 0) {
        escrowInserts.push({
          property_id: propertyId, type: 'expense', category: 'property_tax',
          amount: escrowTaxes, entry_style: 'annual_lump', year,
          paid_via_escrow: true, auto_generated: false,
          notes: 'From 1098 escrow disbursement',
        })
      }
      if (pmiPaid > 0) {
        escrowInserts.push({
          property_id: propertyId, type: 'expense', category: 'pmi',
          amount: pmiPaid, entry_style: 'annual_lump', year,
          paid_via_escrow: true, auto_generated: false,
          notes: 'From 1098 PMI',
        })
      }
      if (escrowInserts.length > 0) {
        const { error: err } = await supabase.from('transactions').insert(escrowInserts)
        if (err) throw err
      }

      // Create escrow_refund income transaction if applicable
      if (escrowRefund > 0) {
        const { error: err } = await supabase.from('transactions').insert({
          property_id: propertyId, type: 'income', category: 'escrow_refund',
          amount: escrowRefund, entry_style: 'annual_lump', year,
          paid_via_escrow: false, auto_generated: false,
          notes: 'Escrow refund from 1098',
        })
        if (err) throw err
      }

      // Extra principal = principal paid − what the required payments alone would have paid,
      // starting from this 1098's own beginning balance. Starting from the original
      // schedule would report phantom extra principal in every year after a prepayment,
      // because a lower balance means more of each payment goes to principal.
      const scheduledPrincipal = scheduledPrincipalFromBalance(mortgage, beginBalance, year)
      const extraPrincipal = principalPaid - scheduledPrincipal

      const manualExtras = yearTransactions.filter(
        (t) => t.category === 'extra_principal' && !t.auto_generated && t.notes !== 'Detected from 1098 data'
      )
      const manualExtraTotal = manualExtras.reduce((s, t) => s + t.amount, 0)
      const manualExtraIds   = manualExtras.map((t) => t.id)

      let extraPrincipalStatus: ExtraPrincipalStatus = 'none'

      // Any year with extra principal already entered by hand is reconciled, never
      // added again — otherwise the same payment would be counted twice.
      if (manualExtras.length > 0) {
        const diff = Math.abs(manualExtraTotal - extraPrincipal)
        extraPrincipalStatus = diff <= 50 ? 'reconciled' : 'mismatch'
      } else if (extraPrincipal > 50) {
        extraPrincipalStatus = 'created'
        await supabase.from('transactions').insert({
          property_id: propertyId, type: 'expense', category: 'extra_principal',
          amount: extraPrincipal, entry_style: 'annual_lump', year,
          paid_via_escrow: false, auto_generated: false,
          notes: 'Detected from 1098 data',
        })
      }

      // Duplicate detection: expense escrow categories
      const escrowCatsAdded = ESCROW_EXPENSE_CATEGORIES
        .filter(({ field }) => numVal(form[field]) > 0)
        .map(({ category }) => category)

      const duplicates: PostSaveState['duplicates'] = []
      for (const cat of escrowCatsAdded) {
        const manual = yearTransactions.filter(
          (t) => t.category === cat && !t.paid_via_escrow && !t.auto_generated
        )
        if (manual.length > 0) {
          const manualTotal = manual.reduce((s, t) => s + t.amount, 0)
          const escrowAmt   = cat === 'home_insurance' ? escrowInsurance
                            : cat === 'property_tax'   ? escrowTaxes
                            : pmiPaid
          duplicates.push({
            category: cat, manualTotal, escrowAmount: escrowAmt,
            manualIds: manual.map((t) => t.id),
          })
        }
      }

      // Duplicate detection: escrow_refund income
      let escrowRefundDuplicate: PostSaveState['escrowRefundDuplicate'] = null
      if (escrowRefund > 0) {
        const manualRefunds = yearTransactions.filter(
          (t) => t.category === 'escrow_refund' && t.notes !== 'Escrow refund from 1098'
        )
        if (manualRefunds.length > 0) {
          escrowRefundDuplicate = {
            manualTotal:  manualRefunds.reduce((s, t) => s + t.amount, 0),
            refundAmount: escrowRefund,
            manualIds:    manualRefunds.map((t) => t.id),
          }
        }
      }

      setPostSave({
        extraPrincipal, scheduledPrincipal, duplicates, deletingId: null,
        extraPrincipalStatus, manualExtraTotal, manualExtraIds,
        escrowRefundDuplicate,
      })
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to save.')
    } finally {
      setSaving(false)
    }
  }

  async function deleteManualEntry(id: string) {

    if (blockIfDemo()) return
    setPostSave((prev) => prev ? { ...prev, deletingId: id } : prev)
    await supabase.from('transactions').delete().eq('id', id)
    setPostSave((prev) => {
      if (!prev) return prev
      const updatedDuplicates = prev.duplicates
        .map((d) => ({ ...d, manualIds: d.manualIds.filter((mid) => mid !== id) }))
        .filter((d) => d.manualIds.length > 0)
      const updatedRefundDuplicate = prev.escrowRefundDuplicate
        ? {
            ...prev.escrowRefundDuplicate,
            manualIds: prev.escrowRefundDuplicate.manualIds.filter((mid) => mid !== id),
          }
        : null
      return {
        ...prev,
        deletingId: null,
        duplicates: updatedDuplicates,
        escrowRefundDuplicate: updatedRefundDuplicate?.manualIds.length ? updatedRefundDuplicate : null,
      }
    })
    router.refresh()
  }

  async function resolveExtraPrincipal(choice: 'keep_manual' | 'use_1098') {

    if (blockIfDemo()) return
    if (!postSave) return
    if (choice === 'use_1098') {
      for (const id of postSave.manualExtraIds) {
        await supabase.from('transactions').delete().eq('id', id)
      }
      if (postSave.extraPrincipal > 50) {
        await supabase.from('transactions').insert({
          property_id: propertyId, type: 'expense', category: 'extra_principal',
          amount: postSave.extraPrincipal, entry_style: 'annual_lump', year,
          paid_via_escrow: false, auto_generated: false,
          notes: 'Detected from 1098 data',
        })
      }
    }
    setPostSave((prev) => prev ? { ...prev, extraPrincipalStatus: 'mismatch_resolved' } : prev)
    router.refresh()
  }

  function handleDone() {
    onSuccess()
    onClose()
  }

  const categoryLabel: Record<string, string> = {
    home_insurance: 'Home Insurance',
    property_tax:   'Property Tax',
    pmi:            'PMI',
  }

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o && !saving) { setPostSave(null); onClose() } }}>
      <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto">
        {postSave ? (
          <>
            <DialogHeader>
              <DialogTitle>1098 Saved</DialogTitle>
            </DialogHeader>

            <div className="space-y-4 py-2">
              <div className="flex items-center gap-2 text-sm text-[var(--positive)]">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>1098 data saved for {year}.</span>
              </div>

              {/* Escrow refund income auto-created */}
              {numVal(form.escrow_refund) > 0 && !postSave.escrowRefundDuplicate && (
                <div className="rounded-lg bg-[var(--positive-soft)] border border-[var(--positive)]/30 px-3 py-2.5 text-sm text-[var(--positive)]">
                  An escrow refund of <strong>{formatUSD(numVal(form.escrow_refund))}</strong> has been recorded for {year}. It&apos;s listed for reference and not counted as income.
                </div>
              )}

              {/* Escrow refund duplicate warning */}
              {postSave.escrowRefundDuplicate && (
                <div className="rounded-lg border border-[var(--accent-border)] overflow-hidden">
                  <div className="flex items-start gap-2 px-3 py-2.5 bg-[var(--accent-soft)] text-sm text-[var(--accent)]">
                    <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                    <span>
                      You have already recorded an escrow refund of{' '}
                      <strong>{formatUSD(postSave.escrowRefundDuplicate.manualTotal)}</strong> for {year}.
                      Your 1098 shows{' '}
                      <strong>{formatUSD(postSave.escrowRefundDuplicate.refundAmount)}</strong>.
                      Please review for duplicates.
                    </span>
                  </div>
                  <div className="divide-y divide-[var(--border-subtle)]">
                    {yearTransactions
                      .filter((t) => postSave.escrowRefundDuplicate?.manualIds.includes(t.id))
                      .map((t) => (
                        <div key={t.id} className="flex items-center justify-between px-3 py-2 text-sm">
                          <span className="text-[var(--text-secondary)]">
                            Manual entry · {formatUSD(t.amount)}
                            {t.notes && ` · ${t.notes}`}
                          </span>
                          <button
                            onClick={() => deleteManualEntry(t.id)}
                            disabled={postSave.deletingId === t.id}
                            className="p-1 rounded hover:bg-[var(--bg-elevated)] transition-colors"
                            title="Delete"
                          >
                            <Trash2 className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                          </button>
                        </div>
                      ))}
                    <div className="flex items-center justify-between px-3 py-2 text-sm">
                      <span className="text-[var(--text-secondary)]">
                        From 1098 · {formatUSD(postSave.escrowRefundDuplicate.refundAmount)}
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {/* Extra principal: auto-created */}
              {postSave.extraPrincipalStatus === 'created' && (
                <div className="rounded-lg bg-[var(--positive-soft)] border border-[var(--positive)]/30 px-3 py-2.5 text-sm text-[var(--positive)]">
                  It looks like you paid <strong>{formatUSD(postSave.extraPrincipal)}</strong> in extra principal in {year}. This has been recorded automatically.
                </div>
              )}

              {/* Extra principal: reconciled */}
              {postSave.extraPrincipalStatus === 'reconciled' && (
                <div className="flex items-center gap-2 rounded-lg bg-[var(--positive-soft)] border border-[var(--positive)]/30 px-3 py-2.5 text-sm text-[var(--positive)]">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>
                    Reconciled ✓ — Your tracked extra principal ({formatUSD(postSave.manualExtraTotal)}) matches the 1098 figure ({formatUSD(postSave.extraPrincipal)}).
                  </span>
                </div>
              )}

              {/* Extra principal: mismatch */}
              {postSave.extraPrincipalStatus === 'mismatch' && (
                <div className="rounded-lg border border-[var(--accent-border)] bg-[var(--accent-soft)] overflow-hidden">
                  <div className="flex items-start gap-2 px-3 py-2.5 text-sm text-[var(--accent)]">
                    <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                    <span>Your extra principal doesn&apos;t match.</span>
                  </div>
                  <div className="px-3 pb-3 space-y-2">
                    <div className="flex justify-between text-sm border-t border-[var(--accent-border)] pt-2">
                      <span className="text-[var(--text-secondary)]">Extra principal you entered</span>
                      <span className="font-medium text-[var(--text-primary)]">{formatUSD(postSave.manualExtraTotal)}</span>
                    </div>
                    <div className="flex justify-between text-sm">
                      <span className="text-[var(--text-secondary)]">1098 auto-detected</span>
                      <span className="font-medium text-[var(--text-primary)]">{formatUSD(postSave.extraPrincipal)}</span>
                    </div>
                    <p className="text-xs text-[var(--text-secondary)] pt-1">Which should we use?</p>
                    <div className="flex gap-2 pt-1">
                      <Button size="sm" variant="outline" className="flex-1 text-xs" onClick={() => resolveExtraPrincipal('keep_manual')}>
                        Keep manual ({formatUSD(postSave.manualExtraTotal)})
                      </Button>
                      <Button size="sm" className="flex-1 text-xs" onClick={() => resolveExtraPrincipal('use_1098')}>
                        Use 1098 ({formatUSD(postSave.extraPrincipal)})
                      </Button>
                    </div>
                  </div>
                </div>
              )}

              {/* Extra principal: mismatch resolved */}
              {postSave.extraPrincipalStatus === 'mismatch_resolved' && (
                <div className="flex items-center gap-2 rounded-lg bg-[var(--positive-soft)] border border-[var(--positive)]/30 px-3 py-2.5 text-sm text-[var(--positive)]">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>Extra principal resolved.</span>
                </div>
              )}

              {/* Low/negative principal warning */}
              {postSave.extraPrincipalStatus === 'none' && postSave.extraPrincipal < -50 && (
                <div className="flex items-start gap-2 rounded-lg bg-[var(--accent-soft)] border border-[var(--accent-border)] px-3 py-2.5 text-sm text-[var(--accent)]">
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>Your 1098 shows less principal paid than expected. Your interest rate or start date may need adjustment. Check Settings.</span>
                </div>
              )}

              {/* Escrow expense duplicate warnings */}
              {postSave.duplicates.map((d) => (
                <div key={d.category} className="rounded-lg border border-[var(--accent-border)] overflow-hidden">
                  <div className="flex items-start gap-2 px-3 py-2.5 bg-[var(--accent-soft)] text-sm text-[var(--accent)]">
                    <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                    <span>
                      You already have <strong>{formatUSD(d.manualTotal)}</strong> in {categoryLabel[d.category] ?? d.category} entries for {year}. Your 1098 shows <strong>{formatUSD(d.escrowAmount)}</strong> was paid via escrow. These may be the same payment. Please review.
                    </span>
                  </div>
                  <div className="divide-y divide-[var(--border-subtle)]">
                    {yearTransactions
                      .filter((t) => d.manualIds.includes(t.id))
                      .map((t) => (
                        <div key={t.id} className="flex items-center justify-between px-3 py-2 text-sm">
                          <span className="text-[var(--text-secondary)]">
                            Manual entry · {formatUSD(t.amount)}
                            {t.notes && ` · ${t.notes}`}
                          </span>
                          <button
                            onClick={() => deleteManualEntry(t.id)}
                            disabled={postSave.deletingId === t.id}
                            className="p-1 rounded hover:bg-[var(--bg-elevated)] transition-colors"
                            title="Delete"
                          >
                            <Trash2 className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                          </button>
                        </div>
                      ))}
                    <div className="flex items-center justify-between px-3 py-2 text-sm">
                      <span className="text-[var(--text-secondary)]">
                        From 1098 escrow · {formatUSD(d.escrowAmount)}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <DialogFooter>
              <Button onClick={handleDone}>Done</Button>
            </DialogFooter>
          </>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>{existingSummary ? 'Edit' : 'Enter'} 1098 — {year}</DialogTitle>
            </DialogHeader>

            <div className="space-y-4 py-2">
              <div className="space-y-3">
                <p className="text-xs font-semibold uppercase tracking-[0.08em] text-[var(--text-secondary)]">From your 1098</p>
                {field('interest_paid',     'Mortgage interest paid (Box 1)')}
                {field('beginning_balance', 'Outstanding principal at start of year (Box 2)')}
                {field('ending_balance',    'Remaining balance at end of year')}
                {field('pmi_paid',          'PMI paid (Box 5)', 'optional')}
              </div>

              <div className="space-y-3">
                <p className="text-xs font-semibold uppercase tracking-[0.08em] text-[var(--text-secondary)]">Escrow disbursements</p>
                {field('escrow_insurance', 'Hazard / home insurance', 'optional')}
                {field('escrow_taxes',     'Property taxes',          'optional')}
              </div>

              <div className="space-y-3">
                <p className="text-xs font-semibold uppercase tracking-[0.08em] text-[var(--text-secondary)]">Escrow refund</p>
                <div className="space-y-1.5">
                  <Label htmlFor="f1098-escrow_refund" className="text-sm">
                    Escrow refund received
                    <span className="ml-1.5 text-xs text-muted-foreground font-normal">optional</span>
                  </Label>
                  <Input
                    id="f1098-escrow_refund"
                    type="number"
                    step="0.01"
                    value={form.escrow_refund}
                    onChange={(e) => setForm((prev) => ({ ...prev, escrow_refund: e.target.value }))}
                    placeholder="0.00"
                  />
                  <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                    If your lender refunded excess escrow at year end, enter the amount here.
                    Found on your 1098 or in a separate letter from your lender.
                    Leave blank if no refund.
                  </p>
                </div>
              </div>

              <div className="space-y-3">
                <p className="text-xs font-semibold uppercase tracking-[0.08em] text-[var(--text-secondary)]">Informational only</p>
                {field('escrow_closing_balance', 'Escrow closing balance', 'optional')}
                {field('interest_on_escrow',     'Interest on escrow',     'optional')}
              </div>

              {error && <p className="text-sm text-destructive">{error}</p>}
            </div>

            <DialogFooter>
              <Button variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
              <Button onClick={handleSave} disabled={saving}>
                {saving ? 'Saving…' : 'Save'}
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}
