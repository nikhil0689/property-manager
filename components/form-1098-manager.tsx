'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { CheckCircle2 } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Form1098Dialog } from '@/components/form-1098-dialog'
import { refinances } from '@/lib/amortization'
import { periodLabel } from '@/lib/form-1098'
import type { LoanHistory } from '@/lib/loans'
import { formatUSD } from '@/lib/format'
import type { Transaction, YearlyMortgageSummary } from '@/lib/types'

interface Props {
  propertyId: string
  mortgage: LoanHistory
  summaries: YearlyMortgageSummary[]   // every 1098 on the property
  years: number[]                      // years that can have one, newest first
  initialYear: number
  onClose: () => void
}

/** A year's 1098s in one place: see them, edit one or add another. */
export function Form1098Manager({ propertyId, mortgage, summaries, years, initialYear, onClose }: Props) {
  const router = useRouter()
  const [year, setYear] = useState(initialYear)
  const [open, setOpen] = useState<{ id: string | null; transactions: Transaction[] } | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const forms = summaries
    .filter((s) => s.year === year)
    .sort((a, b) => (a.period_start_month ?? 1) - (b.period_start_month ?? 1))
  const refinanced = refinances(mortgage).some((r) => Math.floor(r.month / 12) === year)

  // The form checks its year's entries for doubles, and the list on the page
  // may hold only one year, so they are read here.
  async function openForm(id: string | null) {
    setError(null)
    setLoading(true)
    const { data, error: readError } = await createClient()
      .from('transactions')
      .select('*')
      .eq('property_id', propertyId)
      .eq('year', year)
    setLoading(false)
    if (readError) {
      setError('We couldn’t load this year’s entries. Please try again.')
      return
    }
    setOpen({ id, transactions: (data ?? []) as Transaction[] })
  }

  if (open) {
    return (
      <Form1098Dialog
        key={open.id ?? 'new'}
        open
        propertyId={propertyId}
        year={year}
        mortgage={mortgage}
        forms={forms}
        existingSummary={forms.find((f) => f.id === open.id) ?? null}
        yearTransactions={open.transactions}
        onClose={() => setOpen(null)}
        onSuccess={() => router.refresh()}
      />
    )
  }

  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose() }}>
      <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Your 1098s</DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <div className="space-y-1.5">
            <Label htmlFor="f1098-year" className="text-sm">Tax year</Label>
            <select
              id="f1098-year"
              value={year}
              onChange={(e) => { setYear(Number(e.target.value)); setError(null) }}
              className="w-full bg-[var(--bg-input)] border border-[var(--border)] rounded-lg px-3 py-2 text-sm text-[var(--text-primary)]"
            >
              {years.map((y) => <option key={y} value={y}>{y}</option>)}
            </select>
          </div>

          {forms.length === 0 ? (
            <p className="text-sm text-[var(--text-secondary)]">No 1098 entered for {year} yet.</p>
          ) : (
            <ul className="divide-y divide-[var(--border-subtle)]">
              {forms.map((f) => (
                <li key={f.id} className="flex items-center justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <p className="flex items-center gap-1.5 text-sm font-medium text-[var(--text-primary)]">
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--positive)]" />
                      <span className="truncate">{f.lender || '1098'}</span>
                    </p>
                    <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                      {periodLabel(f.period_start_month ?? 1, f.period_end_month ?? 12)} · Interest {formatUSD(f.interest_paid)} · Principal {formatUSD(f.principal_paid)}
                    </p>
                  </div>
                  <Button size="sm" variant="outline" disabled={loading} onClick={() => openForm(f.id)}>Edit</Button>
                </li>
              ))}
            </ul>
          )}

          <p className="text-xs text-[var(--text-muted)] leading-relaxed">
            {refinanced
              ? 'You refinanced this year, so enter one from each lender. Add the new loan in Settings first if it isn’t there.'
              : 'Got two for one year, from a new mortgage company or a refinance? Add each one. For a refinance, add the new loan in Settings first.'}
          </p>
          {error && <p className="text-sm text-destructive">{error}</p>}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Close</Button>
          <Button onClick={() => openForm(null)} disabled={loading}>
            {forms.length ? 'Add another 1098' : 'Add 1098'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
