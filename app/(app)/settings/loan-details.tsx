'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Pencil } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import { useViewOnly } from '@/components/view-only'
import { computeMonthlyPI } from '@/lib/amortization'
import { generateMortgageTransactions } from '@/lib/mortgage-auto-gen'
import { LOAN_TERM_OPTIONS, validateRefinance, type FieldErrors, type RefinanceInput } from '@/lib/onboarding'
import { loanHistory, loansOf, type LoanHistory } from '@/lib/loans'
import { formatUSD, formatPercent, formatMonthYear } from '@/lib/format'
import type { Mortgage } from '@/lib/types'

interface Props {
  history: LoanHistory
  rentalFrom: string | null          // rental date of a former home
  onChange: (history: LoanHistory) => void
}

const EMPTY: RefinanceInput = {
  originalBalance: '', interestRate: '', termMonths: '360', originationDate: '', startDate: '', closingCosts: '',
}

const closedOn = (loan: Mortgage) => formatMonthYear((loan.origination_date ?? loan.start_date).slice(0, 7))

/** Every loan on the property, newest first, with refinancing. */
export function LoanDetails({ history, rentalFrom, onChange }: Props) {
  const { blockIfDemo } = useViewOnly()
  const router = useRouter()
  const supabase = createClient()
  const loans = loansOf(history)

  const [editing, setEditing] = useState<string | null>(null)   // a loan id, or 'refinance'
  const [form, setForm] = useState<RefinanceInput>(EMPTY)
  const [errors, setErrors] = useState<FieldErrors>({})
  const [saving, setSaving] = useState(false)
  const [removing, setRemoving] = useState<Mortgage | null>(null)

  function open(target: Mortgage | 'refinance') {
    setErrors({})
    if (target === 'refinance') {
      setForm(EMPTY)
      setEditing('refinance')
      return
    }
    setForm({
      originalBalance: String(target.original_balance),
      interestRate:    String(+(target.interest_rate * 100).toFixed(6)),
      termMonths:      String(target.term_months),
      originationDate: target.origination_date ?? '',
      startDate:       target.start_date,
      closingCosts:    target.closing_costs != null ? String(target.closing_costs) : '',
    })
    setEditing(target.id)
  }

  /** After any change, rebuild the monthly payments from all the loans. */
  async function apply(rows: Mortgage[]) {
    const next = loanHistory(rows)!
    onChange(next)
    await generateMortgageTransactions(supabase, next.property_id, next, rentalFrom)
    router.refresh()
  }

  async function save() {
    if (blockIfDemo()) return
    const index = editing === 'refinance' ? loans.length : loans.findIndex((l) => l.id === editing)
    // The first loan is checked only for what it needs to work out payments.
    if (index > 0) {
      const found = validateRefinance(form, loans[index - 1])
      setErrors(found)
      if (Object.keys(found).length) return
    } else if (!(parseFloat(form.originalBalance) > 0) || !form.startDate) {
      setErrors({ save: 'Enter the loan amount and the first payment date.' })
      return
    }

    const next = loans[index + 1]
    if (next && form.startDate > (next.origination_date ?? next.start_date)) {
      setErrors({ save: 'The first payment should be before this loan was refinanced.' })
      return
    }

    setSaving(true)
    const terms = {
      original_balance: parseFloat(form.originalBalance) || 0,
      interest_rate:    (parseFloat(form.interestRate) || 0) / 100,
      term_months:      parseInt(form.termMonths) || 360,
      origination_date: form.originationDate || null,
      start_date:       form.startDate,
      ...(index > 0 ? { closing_costs: parseFloat(form.closingCosts) || null } : {}),
    }
    const query = editing === 'refinance'
      ? supabase.from('mortgages').insert({ ...terms, property_id: history.property_id })
      : supabase.from('mortgages').update(terms).eq('id', editing!)
    const { data, error } = await query.select().single()
    if (error || !data) {
      setErrors({ save: 'We couldn’t save this loan. Please try again.' })
    } else {
      const saved = data as Mortgage
      setEditing(null)
      await apply([...loans.filter((l) => l.id !== saved.id), saved])
    }
    setSaving(false)
  }

  async function remove() {
    if (blockIfDemo()) { setRemoving(null); return }
    if (!removing) return
    setSaving(true)
    const { error } = await supabase.from('mortgages').delete().eq('id', removing.id)
    if (!error) await apply(loans.filter((l) => l.id !== removing.id))
    setRemoving(null)
    setSaving(false)
  }

  const computedPI = form.originalBalance && form.interestRate
    ? computeMonthlyPI(parseFloat(form.originalBalance) || 0, (parseFloat(form.interestRate) || 0) / 100, parseInt(form.termMonths) || 360)
    : null

  const field = (key: keyof RefinanceInput, label: string, props: React.ComponentProps<typeof Input> = {}) => (
    <div className="space-y-1.5">
      <Label className="text-xs text-[var(--text-secondary)]">{label}</Label>
      <Input {...props} value={form[key]} onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.value }))} />
      {errors[key] && <p className="text-xs text-destructive">{errors[key]}</p>}
    </div>
  )

  function editor(isRefinance: boolean) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {field('originalBalance', isRefinance ? 'New loan amount' : 'Original Balance', { type: 'number' })}
          {field('interestRate', 'Interest Rate (%)', { type: 'number', step: '0.001' })}
          <div className="space-y-1.5">
            <Label className="text-xs text-[var(--text-secondary)]">Loan Term</Label>
            <Select value={form.termMonths} onValueChange={(v) => setForm((f) => ({ ...f, termMonths: v ?? '360' }))}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {LOAN_TERM_OPTIONS.map((o) => (
                  <SelectItem key={o.months} value={String(o.months)}>{o.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {field('originationDate', isRefinance ? 'Closing date' : 'Origination Date', { type: 'date' })}
          {field('startDate', 'First Payment Date', { type: 'date' })}
          {isRefinance && field('closingCosts', 'Refinance closing costs', { type: 'number', placeholder: 'Optional' })}
        </div>
        {isRefinance && (
          <p className="text-xs text-[var(--text-muted)]">
            Closing costs are the lender, title and other fees, whether you paid them at closing or added them to the
            loan. Leave out prepaid interest and escrow deposits.
          </p>
        )}
        {computedPI !== null && isFinite(computedPI) && (
          <div className="rounded-lg border border-[var(--border)] p-3 bg-[var(--bg-elevated)]">
            <div className="flex justify-between text-sm">
              <span className="text-[var(--text-secondary)]">Computed P&I</span>
              <span className="font-semibold text-[var(--accent)]">{formatUSD(computedPI)}/mo</span>
            </div>
          </div>
        )}
        <p className="text-xs text-[var(--text-muted)]">Saving will recompute the amortization schedule.</p>
        {errors.save && <p className="text-xs text-destructive">{errors.save}</p>}
        <div className="flex gap-2">
          <Button onClick={save} disabled={saving}>{saving ? 'Saving…' : 'Save Changes'}</Button>
          <Button variant="outline" onClick={() => setEditing(null)} disabled={saving}>Cancel</Button>
        </div>
      </div>
    )
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-sm md:text-base text-[var(--text-primary)]">Loan Details</CardTitle>
      </CardHeader>
      <CardContent className="space-y-5">
        {[...loans].reverse().map((loan, fromEnd) => {
          const index = loans.length - 1 - fromEnd
          const replacedBy = loans[index + 1]
          return (
            <div key={loan.id} className="space-y-3 border-b border-[var(--border-subtle)] pb-5 last:border-b-0 last:pb-0">
              <div className="flex items-center justify-between gap-3">
                <p className="text-sm font-medium text-[var(--text-primary)]">
                  {loans.length === 1 ? 'Your loan' : replacedBy ? `Earlier loan, refinanced ${closedOn(replacedBy)}` : 'Current loan'}
                </p>
                {editing !== loan.id && (
                  <div className="flex gap-2">
                    <Button variant="outline" size="sm" onClick={() => open(loan)}>
                      <Pencil className="h-3.5 w-3.5 mr-1" /> Edit
                    </Button>
                    {index > 0 && !replacedBy && (
                      <Button variant="outline" size="sm" onClick={() => setRemoving(loan)}>Remove</Button>
                    )}
                  </div>
                )}
              </div>
              {editing === loan.id ? editor(index > 0) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  <Info label={index > 0 ? 'Loan Amount' : 'Original Balance'} value={formatUSD(loan.original_balance)} />
                  <Info label="Interest Rate" value={formatPercent(loan.interest_rate * 100)} />
                  <Info label="Term" value={`${loan.term_months / 12} years`} />
                  <Info label={index > 0 ? 'Closing Date' : 'Origination Date'} value={loan.origination_date ?? '—'} />
                  <Info label="First Payment Date" value={loan.start_date} />
                  <Info label="Monthly P&I" value={`${formatUSD(computeMonthlyPI(loan.original_balance, loan.interest_rate, loan.term_months))}/mo`} />
                  {index > 0 && <Info label="Closing Costs" value={loan.closing_costs ? formatUSD(Number(loan.closing_costs)) : '—'} />}
                </div>
              )}
            </div>
          )
        })}

        {editing === 'refinance' ? (
          <div className="space-y-3">
            <p className="text-sm font-medium text-[var(--text-primary)]">Refinance</p>
            {editor(true)}
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-[var(--text-secondary)]">
              Refinanced? Add the new loan here. If your loan only moved to a new mortgage company, nothing changes
              here: just enter both 1098s for that year.
            </p>
            <Button variant="outline" size="sm" onClick={() => open('refinance')}>Add a refinance</Button>
          </div>
        )}
      </CardContent>

      <Dialog open={!!removing} onOpenChange={(o) => { if (!o) setRemoving(null) }}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Remove this refinance?</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-[var(--text-secondary)]">
            The loan from {removing ? closedOn(removing) : ''} is deleted and your monthly payments go back to the loan
            before it. Your 1098s are kept.
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRemoving(null)}>Cancel</Button>
            <Button variant="destructive" onClick={remove} disabled={saving}>{saving ? 'Removing…' : 'Remove'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  )
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-[11px] text-[var(--text-muted)] uppercase tracking-[0.06em]">{label}</p>
      <p className="text-sm font-medium mt-0.5 text-[var(--text-primary)]">{value}</p>
    </div>
  )
}
