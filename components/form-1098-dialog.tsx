'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { AlertTriangle, CheckCircle2, Trash2 } from 'lucide-react'
import { formatUSD, formatMonthYear } from '@/lib/format'
import { loanSpans, heldMonths, type LoanHistory } from '@/lib/loans'
import { plan1098, summarizeYear1098s, suggestPeriod, loanSpanOfForm, periodLabel, MONTH_NAMES } from '@/lib/form-1098'
import type { YearlyMortgageSummary, Transaction } from '@/lib/types'
import { useViewOnly } from '@/components/view-only'

interface Props {
  open: boolean
  propertyId: string
  year: number
  mortgage: LoanHistory
  forms: YearlyMortgageSummary[]           // every 1098 already entered for this year
  existingSummary: YearlyMortgageSummary | null
  yearTransactions: Transaction[]
  onClose: () => void
  onSuccess: () => void
}

interface FormState {
  lender: string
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
  extras: { amount: number; month: number | null }[]
  totals: { escrowRefund: number }
  duplicates: { category: string; manualTotal: number; escrowAmount: number; manualIds: string[] }[]
  deletingId: string | null
  extraPrincipalStatus: ExtraPrincipalStatus
  manualExtraTotal: number
  manualExtraIds: string[]
  escrowRefundDuplicate: { manualTotal: number; refundAmount: number; manualIds: string[] } | null
}

const SELECT_CLASS = 'w-full bg-[var(--bg-input)] border border-[var(--border)] rounded-lg px-3 py-2 text-sm text-[var(--text-primary)]'

function numVal(s: string): number {
  const v = parseFloat(s.replace(/,/g, ''))
  return isNaN(v) ? 0 : v
}

function toStr(v: number | null | undefined): string {
  if (v == null || v === 0) return ''
  return String(v)
}

const DETECTED_NOTE = 'Detected from 1098 data'

export function Form1098Dialog({
  open, propertyId, year, mortgage, forms, existingSummary, yearTransactions, onClose, onSuccess,
}: Props) {
  const { blockIfDemo } = useViewOnly()
  const router = useRouter()
  const supabase = createClient()

  const loanChoices = loanSpans(mortgage).filter((span) => heldMonths(span, year))

  const [period, setPeriod] = useState(() => {
    if (!existingSummary) return suggestPeriod(mortgage, forms, year)
    return {
      loanId: loanSpanOfForm(mortgage, existingSummary).loan.id,
      from: existingSummary.period_start_month ?? 1,
      to: existingSummary.period_end_month ?? 12,
    }
  })
  const [confirmingDelete, setConfirmingDelete] = useState(false)

  const span = loanChoices.find((c) => c.loan.id === period.loanId)
  const held = span ? heldMonths(span, year) : null
  const paidOff = !!span && !!held && span.closeMonth !== Infinity && span.closeMonth < year * 12 + 12 && period.to >= held.to
  const moved = !paidOff && period.to < 12

  const [form, setForm] = useState<FormState>(() => ({
    lender:                 existingSummary?.lender ?? '',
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

  function draft() {
    return {
      id: existingSummary?.id,
      loanId: period.loanId,
      from: period.from,
      to: period.to,
      beginningBalance: numVal(form.beginning_balance),
      endingBalance: form.ending_balance.trim() === '' ? null : numVal(form.ending_balance),
    }
  }

  // Shown before saving: what this form changes on the year's other forms.
  const preview = plan1098(mortgage, year, forms, draft())
  const changedForms = 'error' in preview ? [] : preview.updates.flatMap((u) => {
    const before = forms.find((f) => f.id === u.id)!
    const sameMonths = (before.period_start_month ?? 1) === u.period_start_month && (before.period_end_month ?? 12) === u.period_end_month
    return sameMonths ? [] : [{ id: u.id, lender: before.lender, months: periodLabel(u.period_start_month!, u.period_end_month!) }]
  })

  // Entries the app derives from the 1098s are rebuilt from all of the year's forms together.
  async function rebuildEntries() {
    const { data, error: readError } = await supabase
      .from('yearly_mortgage_summaries')
      .select('*')
      .eq('property_id', propertyId)
      .eq('year', year)
    if (readError) throw readError
    const totals = summarizeYear1098s(mortgage, (data ?? []) as YearlyMortgageSummary[])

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
      .eq('notes', DETECTED_NOTE)

    // Delete escrow_refund income created from prior 1098 entry
    await supabase
      .from('transactions')
      .delete()
      .eq('property_id', propertyId)
      .eq('year', year)
      .eq('category', 'escrow_refund')
      .eq('notes', 'Escrow refund from 1098')

    const rows: object[] = []
    const escrow = [
      { category: 'home_insurance', amount: totals.escrowInsurance, notes: 'From 1098 escrow disbursement' },
      { category: 'property_tax',   amount: totals.escrowTaxes,     notes: 'From 1098 escrow disbursement' },
      { category: 'pmi',            amount: totals.pmi,             notes: 'From 1098 PMI' },
    ]
    for (const e of escrow) {
      if (e.amount <= 0) continue
      rows.push({
        property_id: propertyId, type: 'expense', category: e.category, amount: e.amount,
        entry_style: 'annual_lump', year, paid_via_escrow: true, auto_generated: false, notes: e.notes,
      })
    }
    if (totals.escrowRefund > 0) {
      rows.push({
        property_id: propertyId, type: 'income', category: 'escrow_refund', amount: totals.escrowRefund,
        entry_style: 'annual_lump', year, paid_via_escrow: false, auto_generated: false,
        notes: 'Escrow refund from 1098',
      })
    }
    // Extra principal already entered by hand is reconciled, never added again —
    // otherwise the same payment would be counted twice.
    if (manualExtraEntries().length === 0) rows.push(...totals.extras.map(detectedExtra))

    if (rows.length > 0) {
      const { error: err } = await supabase.from('transactions').insert(rows)
      if (err) throw err
    }
    return totals
  }

  function manualExtraEntries() {
    return yearTransactions.filter(
      (t) => t.category === 'extra_principal' && !t.auto_generated && t.notes !== DETECTED_NOTE
    )
  }

  function detectedExtra(extra: { amount: number; month: number | null }) {
    return {
      property_id: propertyId, type: 'expense', category: 'extra_principal',
      amount: extra.amount, entry_style: 'annual_lump', year, month: extra.month,
      paid_via_escrow: false, auto_generated: false,
      notes: DETECTED_NOTE,
    }
  }

  async function handleSave() {

    if (blockIfDemo()) return
    setError(null)
    const interestPaid   = numVal(form.interest_paid)
    const beginBalance   = numVal(form.beginning_balance)

    if (!interestPaid || !beginBalance) {
      setError('Interest paid and beginning balance are required.')
      return
    }
    const plan = plan1098(mortgage, year, forms, draft())
    if ('error' in plan) {
      setError(plan.error)
      return
    }

    setSaving(true)
    try {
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
        // With one loan there's nothing to record, and a refinance added later can still claim this form.
        mortgage_id:            mortgage.later?.length ? period.loanId : null,
        lender:                 form.lender.trim() || null,
        period_start_month:     plan.from,
        period_end_month:       plan.to,
        interest_paid:          interestPaid,
        beginning_balance:      beginBalance,
        ending_balance:         plan.endingBalance,
        principal_paid:         plan.principalPaid,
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

      // Hand the other forms their new months and balances
      for (const { id, ...changes } of plan.updates) {
        const { error: err } = await supabase.from('yearly_mortgage_summaries').update(changes).eq('id', id)
        if (err) throw err
      }

      const totals = await rebuildEntries()
      const extraPrincipal = totals.extraTotal

      const manualExtras = manualExtraEntries()
      const manualExtraTotal = manualExtras.reduce((s, t) => s + t.amount, 0)
      const manualExtraIds   = manualExtras.map((t) => t.id)

      let extraPrincipalStatus: ExtraPrincipalStatus = 'none'
      if (manualExtras.length > 0) {
        const diff = Math.abs(manualExtraTotal - extraPrincipal)
        extraPrincipalStatus = diff <= 50 ? 'reconciled' : 'mismatch'
      } else if (totals.extras.length > 0) {
        extraPrincipalStatus = 'created'
      }

      // Duplicate detection: expense escrow categories
      const escrowAmounts = [
        { category: 'home_insurance', amount: totals.escrowInsurance },
        { category: 'property_tax',   amount: totals.escrowTaxes },
        { category: 'pmi',            amount: totals.pmi },
      ]
      const duplicates: PostSaveState['duplicates'] = []
      for (const { category, amount } of escrowAmounts) {
        if (amount <= 0) continue
        const manual = yearTransactions.filter(
          (t) => t.category === category && !t.paid_via_escrow && !t.auto_generated
        )
        if (manual.length > 0) {
          const manualTotal = manual.reduce((s, t) => s + t.amount, 0)
          duplicates.push({
            category, manualTotal, escrowAmount: amount,
            manualIds: manual.map((t) => t.id),
          })
        }
      }

      // Duplicate detection: escrow_refund income
      let escrowRefundDuplicate: PostSaveState['escrowRefundDuplicate'] = null
      if (totals.escrowRefund > 0) {
        const manualRefunds = yearTransactions.filter(
          (t) => t.category === 'escrow_refund' && t.notes !== 'Escrow refund from 1098'
        )
        if (manualRefunds.length > 0) {
          escrowRefundDuplicate = {
            manualTotal:  manualRefunds.reduce((s, t) => s + t.amount, 0),
            refundAmount: totals.escrowRefund,
            manualIds:    manualRefunds.map((t) => t.id),
          }
        }
      }

      setPostSave({
        extraPrincipal, extras: totals.extras, totals, duplicates, deletingId: null,
        extraPrincipalStatus, manualExtraTotal, manualExtraIds,
        escrowRefundDuplicate,
      })
    } catch (err: unknown) {
      setError((err as { message?: string })?.message ?? 'Failed to save.')
    } finally {
      setSaving(false)
    }
  }

  async function handleDelete() {

    if (blockIfDemo() || !existingSummary) return
    setError(null)
    setSaving(true)
    try {
      const { error: err } = await supabase.from('yearly_mortgage_summaries').delete().eq('id', existingSummary.id)
      if (err) throw err
      await rebuildEntries()
      onSuccess()
      onClose()
    } catch (err: unknown) {
      setError((err as { message?: string })?.message ?? 'Failed to delete.')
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
      if (postSave.extras.length > 0) {
        await supabase.from('transactions').insert(postSave.extras.map(detectedExtra))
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
              {postSave.totals.escrowRefund > 0 && !postSave.escrowRefundDuplicate && (
                <div className="rounded-lg bg-[var(--positive-soft)] border border-[var(--positive)]/30 px-3 py-2.5 text-sm text-[var(--positive)]">
                  An escrow refund of <strong>{formatUSD(postSave.totals.escrowRefund)}</strong> has been recorded for {year}. It&apos;s listed for reference and not counted as income.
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
              <DialogTitle>{existingSummary ? 'Edit' : forms.length ? 'Add another' : 'Enter'} 1098 — {year}</DialogTitle>
            </DialogHeader>

            <div className="space-y-4 py-2">
              <div className="space-y-3">
                <p className="text-xs font-semibold uppercase tracking-[0.08em] text-[var(--text-secondary)]">Who and when</p>
                {loanChoices.length > 1 && (
                  <div className="space-y-1.5">
                    <Label htmlFor="f1098-loan" className="text-sm">Which loan</Label>
                    <select
                      id="f1098-loan"
                      value={period.loanId}
                      onChange={(e) => {
                        const next = loanChoices.find((c) => c.loan.id === e.target.value)!
                        const months = heldMonths(next, year)!
                        setPeriod({ loanId: next.loan.id, from: months.from, to: next.closeMonth === Infinity ? 12 : months.to })
                      }}
                      className={SELECT_CLASS}
                    >
                      {loanChoices.map(({ loan }) => (
                        <option key={loan.id} value={loan.id}>
                          {formatMonthYear((loan.origination_date ?? loan.start_date).slice(0, 7))} loan · {formatUSD(loan.original_balance)} at {+(loan.interest_rate * 100).toFixed(3)}%
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                <div className="space-y-1.5">
                  <Label htmlFor="f1098-lender" className="text-sm">
                    Lender or servicer
                    <span className="ml-1.5 text-xs text-muted-foreground font-normal">optional</span>
                  </Label>
                  <Input
                    id="f1098-lender"
                    value={form.lender}
                    onChange={(e) => setForm((prev) => ({ ...prev, lender: e.target.value }))}
                    placeholder="Who sent this form"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  {(['from', 'to'] as const).map((key) => (
                    <div key={key} className="space-y-1.5">
                      <Label htmlFor={`f1098-${key}`} className="text-sm">{key === 'from' ? 'First month' : 'Last month'}</Label>
                      <select
                        id={`f1098-${key}`}
                        value={period[key]}
                        onChange={(e) => setPeriod((p) => ({ ...p, [key]: Number(e.target.value) }))}
                        className={SELECT_CLASS}
                      >
                        {MONTH_NAMES.map((name, i) => <option key={name} value={i + 1}>{name}</option>)}
                      </select>
                    </div>
                  ))}
                </div>
                <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                  Leave it at the whole year unless you got a second 1098, after a refinance or because your loan
                  moved to another company. Then enter each form with the months it covers.
                </p>
                {changedForms.map((f) => (
                  <p key={f.id} className="text-xs text-[var(--accent)] leading-relaxed">
                    Saving also changes your {f.lender ? `${f.lender} ` : 'other '}1098 to {f.months}.
                  </p>
                ))}
              </div>

              <div className="space-y-3">
                <p className="text-xs font-semibold uppercase tracking-[0.08em] text-[var(--text-secondary)]">From your 1098</p>
                {field('interest_paid',     'Mortgage interest paid (Box 1)')}
                {field('beginning_balance', 'Outstanding principal (Box 2)')}
                {field(
                  'ending_balance',
                  paidOff ? 'Balance the new loan paid off' : moved ? 'Balance when it moved companies' : 'Remaining balance at end of year',
                  paidOff || moved ? 'optional' : undefined,
                )}
                {(paidOff || moved) && (
                  <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                    {paidOff
                      ? 'It’s on your payoff statement. Leave it blank to work it out from the loan.'
                      : 'It’s Box 2 on the new company’s 1098. Leave it blank and it’s filled in when you enter that one.'}
                  </p>
                )}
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

              {existingSummary && (
                confirmingDelete ? (
                  <div className="rounded-lg border border-[var(--negative)]/30 bg-[var(--negative-soft)] p-3 space-y-2">
                    <p className="text-sm text-[var(--text-primary)]">
                      Delete this 1098? The escrow and extra principal entries it created are updated to match.
                    </p>
                    <div className="flex gap-2">
                      <Button size="sm" variant="destructive" onClick={handleDelete} disabled={saving}>Delete 1098</Button>
                      <Button size="sm" variant="outline" onClick={() => setConfirmingDelete(false)} disabled={saving}>Keep it</Button>
                    </div>
                  </div>
                ) : (
                  <button type="button" onClick={() => setConfirmingDelete(true)} className="text-xs text-[var(--negative)] hover:opacity-80">
                    Delete this 1098
                  </button>
                )
              )}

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
