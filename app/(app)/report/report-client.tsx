'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { IconDownload, IconPrinter } from '@tabler/icons-react'
import { Button } from '@/components/ui/button'
import { createClient } from '@/lib/supabase/client'
import { formatUSD } from '@/lib/format'
import { cn } from '@/lib/utils'
import { reportToCsv, type PropertyReport } from '@/lib/report'
import type { Property } from '@/lib/types'
import { useViewOnly } from '@/components/view-only'

const BALANCE_SOURCE_LABEL: Record<PropertyReport['snapshot']['balanceSource'], string> = {
  statement: 'from your latest statement',
  '1098': 'from your latest 1098',
  schedule: 'calculated from the loan terms',
}

function signed(n: number) {
  return n < 0 ? `−${formatUSD(Math.abs(n))}` : formatUSD(n)
}

export function ReportClient({ property, report }: { property: Property; report: PropertyReport }) {
  const { snapshot: s, totals: t, years } = report
  const asOf = new Date(report.asOf + 'T12:00:00').toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })

  function downloadCsv() {
    const blob = new Blob([reportToCsv(report)], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${property.name.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}-report-${report.asOf}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="max-w-5xl mx-auto px-4 md:px-6 py-6 space-y-6 print:px-0 print:py-0">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl md:text-2xl font-semibold text-[var(--text-primary)]">{property.name}: performance so far</h1>
          <p className="text-sm text-[var(--text-secondary)] mt-1">
            As of {asOf} · owned {s.yearsOwned.toFixed(1)} years · every figure is cash you received or spent, before income tax
          </p>
        </div>
        <div className="flex gap-2 print:hidden">
          <Button variant="outline" onClick={downloadCsv}><IconDownload size={16} className="mr-1.5" />CSV</Button>
          <Button onClick={() => window.print()}><IconPrinter size={16} className="mr-1.5" />Print or save PDF</Button>
        </div>
      </div>

      {/* Totals */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Stat label="Money in" value={formatUSD(t.income)} sub="Rent and other income, escrow refunds left out" />
        <Stat label="Money out" value={formatUSD(t.cashIn)} sub="Every dollar spent, including down payment and principal" />
        <Stat label="Net cash flow" value={signed(t.netCash)} tone={t.netCash >= 0 ? 'pos' : 'neg'} sub={t.refinanceCash !== 0 ? 'Money in minus money out, plus refinance cash' : 'Money in minus money out'} />
      </section>

      <EquitySection property={property} report={report} />

      {/* Money in and out */}
      <section className="rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] p-5">
        <h2 className="text-sm font-semibold text-[var(--text-primary)] mb-3">
          {report.rentalStart ? `Money in and out since it became a rental (${report.rentalStart})` : 'Money in and out since purchase'}
        </h2>
        <div className="space-y-1.5 text-sm">
          <Row label="Rent and other income" value={formatUSD(t.income)} />
          <Row
            label={report.rentalStart
              ? 'Put in before renting (down payment, closing costs, principal and improvements)'
              : 'Down payment and closing costs'}
            value={`−${formatUSD(t.initialCash)}`}
          />
          <Row label="Operating expenses (tax, insurance, HOA, repairs…)" value={`−${formatUSD(t.operatingExpenses)}`} />
          <Row label="Mortgage interest" value={`−${formatUSD(t.interest)}`} />
          <Row label="Principal paid (regular and extra)" value={`−${formatUSD(t.principal)}`} />
          <Row label="Capital improvements" value={`−${formatUSD(t.capitalImprovements)}`} />
          {t.refinanceCash !== 0 && (
            <Row label="Refinance cash, after closing costs" value={signed(t.refinanceCash)} />
          )}
          <Row label="Net cash flow" value={signed(t.netCash)} strong tone={t.netCash >= 0 ? 'pos' : 'neg'} />
        </div>
        <p className="text-xs text-[var(--text-muted)] mt-3">
          Principal paid down so far: {formatUSD(s.principalPaid)}. Loan balance today: {formatUSD(s.loanBalance)}, {BALANCE_SOURCE_LABEL[s.balanceSource]}.
          Escrow refunds aren&apos;t counted as income, because the escrow payments themselves are recorded as tax and insurance.
          Depreciation claimed or claimable so far: {formatUSD(t.depreciation)} (a tax deduction, not cash).
        </p>
      </section>

      {/* Year by year */}
      <section className="rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] p-5 overflow-x-auto">
        <h2 className="text-sm font-semibold text-[var(--text-primary)] mb-3">Year by year</h2>
        <table className="w-full text-xs md:text-sm tabular-nums">
          <thead>
            <tr className="text-left text-[var(--text-muted)] border-b border-[var(--border)]">
              <th className="py-2 pr-3 font-medium">Year</th>
              <th className="py-2 pr-3 font-medium text-right">Income</th>
              <th className="py-2 pr-3 font-medium text-right">Expenses</th>
              <th className="py-2 pr-3 font-medium text-right">Interest</th>
              <th className="py-2 pr-3 font-medium text-right">Cash flow after interest</th>
              <th className="py-2 pr-3 font-medium text-right">Principal</th>
              <th className="py-2 pr-3 font-medium text-right">Improvements</th>
              <th className="py-2 pr-3 font-medium text-right">Loan balance</th>
              <th className="py-2 font-medium text-right">Cash-on-cash</th>
            </tr>
          </thead>
          <tbody>
            {years.map((r) => (
              <tr key={r.year} className="border-b border-[var(--border-subtle)]">
                <td className="py-2 pr-3 text-[var(--text-primary)]">{r.year}{r.partial ? ' (to date)' : ''}</td>
                <td className="py-2 pr-3 text-right">{formatUSD(r.rentalIncome + r.otherIncome)}</td>
                <td className="py-2 pr-3 text-right">{formatUSD(r.operatingExpenses)}</td>
                <td className="py-2 pr-3 text-right">
                  {formatUSD(r.interest)}{r.interestSource === '1098' ? <span className="text-[var(--positive)]"> ✓</span> : null}
                </td>
                <td className={cn('py-2 pr-3 text-right', r.cashFlowAfterInterest >= 0 ? 'text-[var(--positive)]' : 'text-[var(--negative)]')}>
                  {signed(r.cashFlowAfterInterest)}
                </td>
                <td className="py-2 pr-3 text-right">{formatUSD(r.principal)}</td>
                <td className="py-2 pr-3 text-right">{formatUSD(r.capitalImprovements)}</td>
                <td className="py-2 pr-3 text-right">{formatUSD(r.endingBalance)}</td>
                <td className="py-2 text-right">{r.cashOnCash === null ? '—' : `${r.cashOnCash.toFixed(1)}%`}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="text-xs text-[var(--text-muted)] mt-3">
          ✓ interest from your 1098; other years are calculated from the loan. Principal is what you paid off that year,
          regular and extra together. Cash-on-cash is cash flow after interest divided by the down payment, closing costs and
          improvements put in so far.
        </p>
        {years.filter((r) => r.refinanceCash !== 0).map((r) => (
          <p key={r.year} className="text-xs text-[var(--text-muted)] mt-1">
            Refinanced in {r.year}: {r.refinanceCash > 0 ? `${formatUSD(r.refinanceCash)} cash to you` : `${formatUSD(-r.refinanceCash)} paid`} after
            closing costs. A new loan balance isn&apos;t counted as principal paid.
          </p>
        ))}
      </section>
    </div>
  )
}

function Stat({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: 'pos' | 'neg' }) {
  return (
    <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] p-4">
      <p className="text-[11px] uppercase tracking-wide text-[var(--text-muted)]">{label}</p>
      <p className={cn('text-lg md:text-xl font-semibold tabular-nums mt-1',
        tone === 'pos' ? 'text-[var(--positive)]' : tone === 'neg' ? 'text-[var(--negative)]' : 'text-[var(--text-primary)]')}>
        {value}
      </p>
      {sub && <p className="text-[11px] text-[var(--text-secondary)] mt-1 leading-snug">{sub}</p>}
    </div>
  )
}

function Row({ label, value, strong, tone }: { label: string; value: string; strong?: boolean; tone?: 'pos' | 'neg' }) {
  return (
    <div className={cn('flex justify-between gap-4', strong && 'pt-1.5 border-t border-[var(--border-subtle)] font-semibold')}>
      <span className="text-[var(--text-secondary)]">{label}</span>
      <span className={cn('tabular-nums',
        tone === 'pos' ? 'text-[var(--positive)]' : tone === 'neg' ? 'text-[var(--negative)]' : 'text-[var(--text-primary)]')}>
        {value}
      </span>
    </div>
  )
}

const VALUE_SOURCES = ['My estimate', 'Zillow', 'Redfin', 'Appraisal', 'Other']

function formatDate(d: string) {
  return new Date(d.slice(0, 10) + 'T12:00:00').toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })
}

function ageInMonths(d: string, asOf: string) {
  const a = new Date(d.slice(0, 10) + 'T12:00:00')
  const b = new Date(asOf + 'T12:00:00')
  return (b.getFullYear() - a.getFullYear()) * 12 + (b.getMonth() - a.getMonth())
}

function ageLabel(months: number) {
  if (months <= 0) return 'this month'
  if (months < 12) return `${months} month${months === 1 ? '' : 's'} ago`
  const y = Math.floor(months / 12)
  return `about ${y} year${y === 1 ? '' : 's'} ago`
}

// Equity today, with no selling costs or tax: those stay on Sell Now.
function EquitySection({ property, report }: { property: Property; report: PropertyReport }) {
  const { blockIfDemo } = useViewOnly()
  const router = useRouter()
  const e = report.equity
  const est = e.estimate
  const [editing, setEditing] = useState(false)
  const [valueInput, setValueInput] = useState(est ? String(Math.round(est.value)) : '')
  const [source, setSource] = useState(est?.source && VALUE_SOURCES.includes(est.source) ? est.source : 'My estimate')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function save(value: number | null) {

    if (blockIfDemo()) return
    setSaving(true)
    setError(null)
    const { error: err } = await createClient()
      .from('properties')
      .update({
        current_value:        value,
        current_value_source: value ? source : null,
        current_value_date:   value ? new Date().toLocaleDateString('en-CA') : null, // YYYY-MM-DD, local
      })
      .eq('id', property.id)
    setSaving(false)
    if (err) {
      setError('Could not save the estimate. Try again.')
      return
    }
    setEditing(false)
    router.refresh()
  }

  function onSave() {
    const v = parseFloat(valueInput.replace(/[^0-9.]/g, ''))
    if (!v || v <= 0) {
      setError('Enter a value above zero.')
      return
    }
    save(v)
  }

  const age = est?.date ? ageInMonths(est.date, report.asOf) : null

  return (
    <section className="rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] p-5 break-inside-avoid">
      <h2 className="text-sm font-semibold text-[var(--text-primary)]">Equity built so far</h2>
      <p className="text-xs text-[var(--text-muted)] mt-1 mb-3">
        Home value minus the {formatUSD(e.loanBalance)} you owe today, {BALANCE_SOURCE_LABEL[report.snapshot.balanceSource]}.
        No selling costs or tax here; Sell Now has those.
      </p>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Stat
          label="At purchase price"
          value={signed(e.atPurchasePrice)}
          sub={`${formatUSD(e.purchasePrice)} purchase price${
            Math.abs(e.atPurchasePrice - (Number(property.down_payment) + report.snapshot.principalPaid)) < 1
              ? ', so this is your down payment plus principal paid' : ''}`}
        />
        <Stat
          label="At your estimate"
          value={e.atEstimate === null ? '—' : signed(e.atEstimate)}
          tone={e.atEstimate !== null && e.atEstimate > e.atPurchasePrice ? 'pos' : undefined}
          sub={est
            ? `${formatUSD(est.value)}${est.source ? `, ${est.source}` : ''}${est.date ? `, entered ${formatDate(est.date)}` : ''}`
            : 'No estimate entered yet'}
        />
        <Stat
          label="Appreciation"
          value={e.appreciation === null ? '—' : signed(e.appreciation)}
          tone={e.appreciation === null ? undefined : e.appreciation >= 0 ? 'pos' : 'neg'}
          sub={e.appreciationPct === null ? 'Your estimate minus the purchase price' : `${e.appreciationPct >= 0 ? '+' : '−'}${Math.abs(e.appreciationPct).toFixed(1)}% on the purchase price`}
        />
      </div>

      {age !== null && age >= 6 && (
        <p className="text-xs text-[var(--text-secondary)] mt-3">
          Your estimate is from {ageLabel(age)}, so it may be out of date.
        </p>
      )}

      <div className="mt-4 print:hidden">
        {!editing ? (
          <button
            onClick={() => setEditing(true)}
            className="text-xs text-[var(--accent)] hover:opacity-80 transition-opacity"
          >
            {est ? 'Update your estimate →' : 'Add your estimate of what the home would sell for →'}
          </button>
        ) : (
          <div className="flex flex-wrap items-end gap-2">
            <div>
              <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">Estimated selling price today</label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)] text-[13px]">$</span>
                <input
                  type="text"
                  inputMode="numeric"
                  value={valueInput}
                  onChange={(ev) => setValueInput(ev.target.value)}
                  onKeyDown={(ev) => { if (ev.key === 'Enter') onSave() }}
                  placeholder={String(Math.round(e.purchasePrice))}
                  autoFocus
                  className="w-40 bg-[var(--bg-input)] border border-[var(--border)] rounded-lg pl-7 pr-3 py-2 text-[13px] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                />
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">Source</label>
              <select
                value={source}
                onChange={(ev) => setSource(ev.target.value)}
                className="bg-[var(--bg-input)] border border-[var(--border)] rounded-lg px-3 py-2 text-[13px] text-[var(--text-primary)]"
              >
                {VALUE_SOURCES.map((v) => <option key={v} value={v}>{v}</option>)}
              </select>
            </div>
            <Button onClick={onSave} disabled={saving || !valueInput}>{saving ? 'Saving…' : 'Save'}</Button>
            <Button variant="outline" onClick={() => { setEditing(false); setError(null) }} disabled={saving}>Cancel</Button>
            {est && (
              <Button variant="ghost" onClick={() => save(null)} disabled={saving}>Remove estimate</Button>
            )}
            <p className="basis-full text-[11px] text-[var(--text-muted)]">
              Saved with today&apos;s date. It&apos;s the same value the dashboard shows as your home&apos;s current value.
            </p>
          </div>
        )}
        {error && <p className="text-xs text-[var(--negative)] mt-2">{error}</p>}
      </div>
    </section>
  )
}
