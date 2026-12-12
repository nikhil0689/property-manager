'use client'

import { IconDownload, IconPrinter } from '@tabler/icons-react'
import { Button } from '@/components/ui/button'
import { formatUSD } from '@/lib/format'
import { cn } from '@/lib/utils'
import { reportToCsv, DEFAULT_SALE_ASSUMPTIONS, type PropertyReport } from '@/lib/report'
import type { Property } from '@/lib/types'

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
            As of {asOf} · owned {s.yearsOwned.toFixed(1)} years · every figure is cash, before income tax
          </p>
        </div>
        <div className="flex gap-2 print:hidden">
          <Button variant="outline" onClick={downloadCsv}><IconDownload size={16} className="mr-1.5" />CSV</Button>
          <Button onClick={() => window.print()}><IconPrinter size={16} className="mr-1.5" />Print or save PDF</Button>
        </div>
      </div>

      {/* Where you stand */}
      <section className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Stat label="If you sold today" value={signed(s.netPositionIfSold)} tone={s.netPositionIfSold >= 0 ? 'pos' : 'neg'}
          sub="Everything you got back minus everything you put in" />
        <Stat label="Annualized return" value={s.annualizedReturn === null ? '—' : `${s.annualizedReturn.toFixed(1)}%`}
          tone={s.annualizedReturn === null ? undefined : s.annualizedReturn >= 0 ? 'pos' : 'neg'}
          sub={s.annualizedReturn === null ? 'Shown after one year of ownership' : 'Internal rate of return, sale today'} />
        <Stat label="Equity" value={formatUSD(s.equity)} sub={`Value ${formatUSD(s.value)} − loan ${formatUSD(s.loanBalance)}`} />
        <Stat label="Cash flow so far" value={signed(t.netCash)} tone={t.netCash >= 0 ? 'pos' : 'neg'}
          sub="Income minus every dollar spent, including down payment" />
      </section>

      {s.valueIsEstimate && (
        <p className="text-xs rounded-lg border border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)] px-4 py-2.5 print:hidden">
          No current home value is saved, so the report uses your purchase price. Set the value on the Dashboard for a truer picture.
        </p>
      )}

      {/* Snapshot */}
      <section className="rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] p-5">
        <h2 className="text-sm font-semibold text-[var(--text-primary)] mb-3">If you sold today</h2>
        <div className="space-y-1.5 text-sm">
          <Row label={`Home value${s.valueIsEstimate ? ' (purchase price)' : s.valueSource ? ` (${s.valueSource})` : ''}`} value={formatUSD(s.value)} />
          <Row label={`Selling costs (${DEFAULT_SALE_ASSUMPTIONS.sellingCostPct}% + ${formatUSD(DEFAULT_SALE_ASSUMPTIONS.sellingFixed)})`} value={`−${formatUSD(s.sellingCosts)}`} />
          <Row label={`Loan payoff (${BALANCE_SOURCE_LABEL[s.balanceSource]})`} value={`−${formatUSD(s.loanBalance)}`} />
          <Row label="Cash you'd receive" value={signed(s.netProceedsIfSold)} strong />
          <Row label="Plus cash flow so far" value={signed(t.netCash)} />
          <Row label="Net position" value={signed(s.netPositionIfSold)} strong tone={s.netPositionIfSold >= 0 ? 'pos' : 'neg'} />
        </div>
        <p className="text-xs text-[var(--text-muted)] mt-3">
          Before income tax. Principal you paid is counted once, as money in; the smaller payoff at sale returns it.
          Appreciation since purchase: {signed(s.appreciation)}. Principal paid down: {formatUSD(s.principalPaid)}.
        </p>
      </section>

      {/* Money in and out */}
      <section className="rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] p-5">
        <h2 className="text-sm font-semibold text-[var(--text-primary)] mb-3">Money in and out since purchase</h2>
        <div className="space-y-1.5 text-sm">
          <Row label="Rent and other income" value={formatUSD(t.income)} />
          <Row label="Down payment and closing costs" value={`−${formatUSD(t.initialCash)}`} />
          <Row label="Operating expenses (tax, insurance, HOA, repairs…)" value={`−${formatUSD(t.operatingExpenses)}`} />
          <Row label="Mortgage interest" value={`−${formatUSD(t.interest)}`} />
          <Row label="Principal paid (regular and extra)" value={`−${formatUSD(t.principal)}`} />
          <Row label="Capital improvements" value={`−${formatUSD(t.capitalImprovements)}`} />
          <Row label="Net cash flow" value={signed(t.netCash)} strong tone={t.netCash >= 0 ? 'pos' : 'neg'} />
        </div>
        <p className="text-xs text-[var(--text-muted)] mt-3">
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
          ✓ interest from your 1098; other years are calculated from the loan. Principal is the drop in loan balance that year,
          regular and extra together. Cash-on-cash is cash flow after interest divided by the down payment, closing costs and
          improvements put in so far.
        </p>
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
