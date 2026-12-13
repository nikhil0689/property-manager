// Pictures for the public home page, drawn from the made-up sample rental in
// lib/sample-property.ts. Plain SVG and HTML, so they render on the server with no JavaScript.

import { SAMPLE, SAMPLE_EQUITY, SAMPLE_PRINCIPAL_PAID } from '@/lib/sample-property'
import { formatUSD } from '@/lib/format'

function SampleTag() {
  return (
    <span className="rounded-full border border-[var(--border)] px-2 py-0.5 text-[10px] font-medium uppercase tracking-[0.08em] text-[var(--text-muted)]">
      Sample property
    </span>
  )
}

function Panel({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={`rounded-2xl border border-[var(--border)] bg-[var(--bg-surface)] p-5 sm:p-6 shadow-[0_20px_60px_-30px_rgba(0,0,0,0.8)] ${className}`}>
      {children}
    </div>
  )
}

/** Hero picture: keep the rental five more years, or sell now and invest. */
export function KeepVsSellVisual() {
  const k = SAMPLE.keepVsSell
  const max = Math.max(k.keepTotal, k.sellNowInvested)
  const rows = [
    { label: `Keep it, sell in ${k.year}`, sub: 'After-tax sale cash + rent you collect', value: k.keepTotal, color: 'var(--positive)' },
    { label: 'Sell now, invest the cash', sub: 'After-tax sale cash growing at 7% a year', value: k.sellNowInvested, color: 'var(--neutral)' },
  ]
  return (
    <Panel>
      <div className="flex items-center justify-between gap-3">
        <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--text-secondary)]">Keep or sell?</p>
        <SampleTag />
      </div>
      <p className="mt-3 text-[15px] text-[var(--text-secondary)]">Where you&rsquo;d stand at the end of {k.year}</p>
      <div className="mt-5 space-y-5">
        {rows.map((r) => (
          <div key={r.label}>
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-sm font-medium text-[var(--text-primary)]">{r.label}</span>
              <span className="text-sm font-semibold tabular-nums text-[var(--text-primary)]">{formatUSD(r.value)}</span>
            </div>
            <div className="mt-2 h-3 rounded-full bg-[var(--bg-elevated)] overflow-hidden">
              <div className="h-full rounded-full" style={{ width: `${(r.value / max) * 100}%`, background: r.color }} />
            </div>
            <p className="mt-1.5 text-[11px] text-[var(--text-muted)]">{r.sub}</p>
          </div>
        ))}
      </div>
      <div className="mt-6 rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] px-4 py-3">
        <p className="text-sm text-[var(--text-primary)]">
          Keeping comes out about <strong className="text-[var(--accent)]">{formatUSD(Math.round(k.advantage / 100) * 100)}</strong> ahead, after selling costs and taxes.
        </p>
      </div>
    </Panel>
  )
}

/** Three headline numbers, like the dashboard. */
export function SampleMetrics() {
  const items = [
    { title: 'Current equity', value: formatUSD(SAMPLE_EQUITY), sub: `Value ${formatUSD(SAMPLE.valueToday)} − loan balance`, featured: true },
    { title: 'Loan balance', value: formatUSD(SAMPLE.sellToday.loanPayoff), sub: `${formatUSD(SAMPLE_PRINCIPAL_PAID)} paid down since 2020` },
    { title: 'If you sold today', value: formatUSD(SAMPLE.sellToday.cash), sub: 'In your pocket after costs and taxes' },
  ]
  return (
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
      {items.map((m) => (
        <div
          key={m.title}
          className={`rounded-xl border p-4 sm:p-5 ${m.featured
            ? 'border-[var(--accent-border)] bg-gradient-to-br from-[var(--bg-surface)] to-[var(--accent-soft)]'
            : 'border-[var(--border)] bg-[var(--bg-surface)]'}`}
        >
          <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--text-secondary)]">{m.title}</p>
          <p className={`mt-2 mb-1 text-[26px] font-bold leading-none tracking-tight tabular-nums ${m.featured ? 'text-[var(--accent)]' : 'text-[var(--text-primary)]'}`}>{m.value}</p>
          <p className="text-[12px] text-[var(--text-secondary)]">{m.sub}</p>
        </div>
      ))}
    </div>
  )
}

/** Where the sale price goes: costs, loan payoff, taxes, and what's left. */
export function SaleBreakdownVisual() {
  const s = SAMPLE.sellToday
  const parts = [
    { label: 'Selling costs', value: s.sellingCosts, color: 'var(--text-muted)' },
    { label: 'Loan payoff', value: s.loanPayoff, color: 'var(--neutral)' },
    { label: 'Taxes', value: s.taxes, color: 'var(--negative)' },
    { label: 'In your pocket', value: s.cash, color: 'var(--positive)' },
  ]
  return (
    <Panel>
      <div className="flex items-center justify-between gap-3">
        <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--text-secondary)]">Sell now</p>
        <SampleTag />
      </div>
      <p className="mt-3 text-sm text-[var(--text-secondary)]">Sale price</p>
      <p className="text-[28px] font-bold leading-tight tabular-nums text-[var(--text-primary)]">{formatUSD(SAMPLE.valueToday)}</p>
      <div className="mt-4 flex h-4 w-full overflow-hidden rounded-full" role="img" aria-label="How the sale price splits into costs, loan payoff, taxes and cash">
        {parts.map((p) => (
          <div key={p.label} style={{ width: `${(p.value / SAMPLE.valueToday) * 100}%`, background: p.color }} />
        ))}
      </div>
      <dl className="mt-5 space-y-2.5">
        {parts.map((p) => (
          <div key={p.label} className="flex items-center justify-between gap-3 text-sm">
            <dt className="flex items-center gap-2 text-[var(--text-secondary)]">
              <span className="h-2.5 w-2.5 rounded-sm" style={{ background: p.color }} />
              {p.label}
            </dt>
            <dd className={`tabular-nums ${p.label === 'In your pocket' ? 'font-semibold text-[var(--positive)]' : 'text-[var(--text-primary)]'}`}>
              {p.label === 'In your pocket' ? '' : '−'}{formatUSD(p.value)}
            </dd>
          </div>
        ))}
      </dl>
      <p className="mt-4 text-[11px] leading-relaxed text-[var(--text-muted)]">
        Taxes include depreciation recapture, federal capital gains and a 5% state rate. You set your own income, filing status and state.
      </p>
    </Panel>
  )
}

/** Loan balance falling year by year. */
export function LoanPaydownVisual() {
  const data = SAMPLE.balanceByYear
  const W = 320, H = 150, padL = 8, padR = 8, padT = 16, padB = 26
  const start = SAMPLE.loan.amount
  const min = 240_000
  const x = (i: number) => padL + (i * (W - padL - padR)) / (data.length - 1)
  const y = (v: number) => padT + ((start - v) / (start - min)) * (H - padT - padB)
  const line = data.map((d, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(d.balance).toFixed(1)}`).join(' ')
  const area = `${line} L${x(data.length - 1).toFixed(1)},${H - padB} L${x(0).toFixed(1)},${H - padB} Z`
  const last = data[data.length - 1]
  return (
    <Panel>
      <div className="flex items-center justify-between gap-3">
        <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--text-secondary)]">Loan balance</p>
        <SampleTag />
      </div>
      <p className="mt-3 text-[28px] font-bold leading-tight tabular-nums text-[var(--text-primary)]">{formatUSD(last.balance)}</p>
      <p className="text-sm text-[var(--positive)]">{formatUSD(SAMPLE_PRINCIPAL_PAID)} paid down since {data[0].year}</p>
      <svg viewBox={`0 0 ${W} ${H}`} className="mt-4 w-full h-auto" role="img" aria-label="Loan balance falling from 2020 to 2026">
        <defs>
          <linearGradient id="paydown" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.35" />
            <stop offset="100%" stopColor="var(--accent)" stopOpacity="0" />
          </linearGradient>
        </defs>
        <line x1={padL} x2={W - padR} y1={H - padB} y2={H - padB} stroke="var(--border)" />
        <path d={area} fill="url(#paydown)" />
        <path d={line} fill="none" stroke="var(--accent)" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
        {data.map((d, i) => (
          <g key={d.year}>
            <circle cx={x(i)} cy={y(d.balance)} r="3" fill="var(--bg-surface)" stroke="var(--accent)" strokeWidth="2" />
            <text x={x(i)} y={H - 8} textAnchor="middle" fontSize="10" fill="var(--text-muted)">{`'${String(d.year).slice(2)}`}</text>
          </g>
        ))}
      </svg>
      <p className="mt-2 text-[11px] leading-relaxed text-[var(--text-muted)]">
        Follows your extra payments, and snaps to your 1098 or a statement when you enter one.
      </p>
    </Panel>
  )
}
