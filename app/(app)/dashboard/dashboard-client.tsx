'use client'

import { useRouter } from 'next/navigation'
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer,
  LineChart, Line, CartesianGrid, Legend,
} from 'recharts'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { computeEquity, computeCashFlow } from '@/lib/equity'
import { formatUSD, MONTHS } from '@/lib/format'
import { generateAmortizationSchedule, getComputedBalanceAtYearEnd } from '@/lib/amortization'
import type {
  Property, Mortgage, LoanBalanceSnapshot,
  IncomeEntry, ExpenseEntry, PropertyValuation,
} from '@/lib/types'
import { EXPENSE_CATEGORIES } from '@/lib/types'

interface Props {
  property: Property
  mortgage: Mortgage | null
  snapshots: LoanBalanceSnapshot[]
  incomeEntries: IncomeEntry[]
  expenseEntries: ExpenseEntry[]
  valuations: PropertyValuation[]
  allExtraPrincipal: ExpenseEntry[]
  year: number
  years: number[]
}

export function DashboardClient({
  property, mortgage, snapshots, incomeEntries, expenseEntries,
  valuations, allExtraPrincipal, year, years,
}: Props) {
  const router = useRouter()

  const equity = mortgage
    ? computeEquity(property, mortgage, snapshots, valuations, allExtraPrincipal, year)
    : null

  const prevEquity = mortgage
    ? computeEquity(property, mortgage, snapshots, valuations, allExtraPrincipal, year - 1)
    : null

  const grossIncome = incomeEntries.reduce((s, e) => s + e.amount, 0)
  const { totalExpenses, netCashFlow } = computeCashFlow(grossIncome, expenseEntries)

  // Monthly income grid
  const incomeByMonth: Record<number, number> = {}
  for (const e of incomeEntries) incomeByMonth[e.month] = (incomeByMonth[e.month] ?? 0) + e.amount

  // Expense breakdown
  const expenseByCategory: Record<string, number> = {}
  for (const e of expenseEntries) {
    if (e.category !== 'extra_principal') {
      expenseByCategory[e.category] = (expenseByCategory[e.category] ?? 0) + e.amount
    }
  }

  // Equity growth chart data
  const schedule = mortgage ? generateAmortizationSchedule(mortgage) : null
  const purchaseYear = new Date(property.purchase_date).getFullYear()
  const equityChartData = years
    .filter((y) => y <= year)
    .map((y) => {
      const valuation = valuations.find((v) => v.year === y)
      const propValue = valuation?.estimated_value ?? property.purchase_price
      const snapshot = snapshots.find((s) => s.year === y)
      let loanBalance: number
      if (snapshot) {
        loanBalance = snapshot.end_balance
      } else if (schedule) {
        loanBalance = getComputedBalanceAtYearEnd(schedule, y) ?? mortgage!.original_balance
      } else {
        loanBalance = 0
      }
      return { year: y, equity: propValue - loanBalance, propertyValue: propValue, loanBalance }
    })

  const yoyChange = equity && prevEquity ? equity.total - prevEquity.total : null

  return (
    <div className="p-6 space-y-6">
      {/* Header + year selector */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">{property.name}</h1>
          {property.address && <p className="text-sm text-muted-foreground">{property.address}</p>}
        </div>
        <div className="flex gap-1">
          {years.map((y) => (
            <button
              key={y}
              onClick={() => router.push(`/dashboard?year=${y}`)}
              className={`px-3 py-1 rounded-md text-sm font-medium transition-colors ${
                y === year ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-accent'
              }`}
            >
              {y}
            </button>
          ))}
        </div>
      </div>

      {/* Top metric cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <MetricCard
          title="Total Equity"
          value={equity ? formatUSD(equity.total) : '—'}
          sub={yoyChange !== null ? (
            <span className={yoyChange >= 0 ? 'text-green-600' : 'text-red-500'}>
              {yoyChange >= 0 ? '+' : ''}{formatUSD(yoyChange)} YoY
            </span>
          ) : undefined}
        />
        <MetricCard title="Rental Income YTD" value={formatUSD(grossIncome)} />
        <MetricCard title="Total Expenses YTD" value={formatUSD(totalExpenses)} />
        <MetricCard
          title="Net Cash Flow YTD"
          value={formatUSD(netCashFlow)}
          sub={
            <span className={netCashFlow >= 0 ? 'text-green-600' : 'text-red-500'}>
              {netCashFlow >= 0 ? 'Positive' : 'Negative'}
            </span>
          }
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Equity breakdown */}
        {equity && (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Equity Breakdown</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="space-y-2">
                <EquityBar label="Property Value" value={equity.currentPropertyValue} total={equity.currentPropertyValue} color="bg-blue-500" />
                <EquityBar label="Loan Balance" value={equity.currentLoanBalance} total={equity.currentPropertyValue} color="bg-slate-300 dark:bg-slate-600" />
              </div>
              <div className="border-t border-border pt-3 space-y-1.5 text-sm">
                <EquityRow label="Down Payment" value={equity.downPayment} />
                <EquityRow label="Principal Paid" value={equity.principalPaydown} />
                <EquityRow label="Appreciation" value={equity.appreciation} />
                <div className="border-t border-border pt-1.5">
                  <EquityRow label="Total Equity" value={equity.total} bold />
                </div>
              </div>
              {equity.balanceSource === 'computed' && (
                <Badge variant="outline" className="text-xs">Balance estimated from schedule</Badge>
              )}
            </CardContent>
          </Card>
        )}

        {/* Expense breakdown */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Expenses by Category — {year}</CardTitle>
          </CardHeader>
          <CardContent>
            {Object.keys(expenseByCategory).length === 0 ? (
              <p className="text-sm text-muted-foreground">No expenses recorded for {year}</p>
            ) : (
              <div className="space-y-2">
                {EXPENSE_CATEGORIES
                  .filter((c) => c.value !== 'extra_principal' && expenseByCategory[c.value])
                  .map((c) => (
                    <div key={c.value} className="flex justify-between text-sm">
                      <span className="text-muted-foreground">{c.label}</span>
                      <span className="font-medium">{formatUSD(expenseByCategory[c.value])}</span>
                    </div>
                  ))
                }
                <div className="border-t border-border pt-2 flex justify-between text-sm font-semibold">
                  <span>Total</span>
                  <span>{formatUSD(totalExpenses)}</span>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Monthly income grid */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Monthly Income — {year}</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-6 md:grid-cols-12 gap-2">
            {MONTHS.map((m, i) => {
              const monthNum = i + 1
              const amount = incomeByMonth[monthNum]
              return (
                <div
                  key={m}
                  className={`rounded-md p-2 text-center text-xs ${
                    amount ? 'bg-green-100 dark:bg-green-900/30 text-green-800 dark:text-green-400' : 'bg-muted text-muted-foreground'
                  }`}
                >
                  <div className="font-medium">{m}</div>
                  {amount ? <div>{formatUSD(amount)}</div> : <div className="opacity-50">—</div>}
                </div>
              )
            })}
          </div>
        </CardContent>
      </Card>

      {/* Equity growth chart */}
      {equityChartData.length > 1 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Equity Growth</CardTitle>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={240}>
              <LineChart data={equityChartData} margin={{ top: 5, right: 20, bottom: 5, left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                <XAxis dataKey="year" tick={{ fontSize: 12 }} />
                <YAxis tickFormatter={(v) => `$${(v / 1000).toFixed(0)}k`} tick={{ fontSize: 12 }} />
                <Tooltip formatter={(v) => formatUSD(v as number)} />
                <Legend />
                <Line type="monotone" dataKey="equity" name="Equity" stroke="#16a34a" strokeWidth={2} dot={false} />
                <Line type="monotone" dataKey="propertyValue" name="Property Value" stroke="#3b82f6" strokeWidth={2} dot={false} />
                <Line type="monotone" dataKey="loanBalance" name="Loan Balance" stroke="#94a3b8" strokeWidth={2} dot={false} strokeDasharray="4 2" />
              </LineChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      )}
    </div>
  )
}

function MetricCard({ title, value, sub }: { title: string; value: string; sub?: React.ReactNode }) {
  return (
    <Card>
      <CardContent className="pt-5 pb-4">
        <p className="text-xs text-muted-foreground uppercase tracking-wide">{title}</p>
        <p className="text-2xl font-bold mt-1">{value}</p>
        {sub && <div className="text-xs mt-1">{sub}</div>}
      </CardContent>
    </Card>
  )
}

function EquityBar({ label, value, total, color }: { label: string; value: number; total: number; color: string }) {
  const pct = total > 0 ? Math.min(100, (value / total) * 100) : 0
  return (
    <div>
      <div className="flex justify-between text-xs mb-1">
        <span className="text-muted-foreground">{label}</span>
        <span className="font-medium">{formatUSD(value)}</span>
      </div>
      <div className="h-2 bg-muted rounded-full overflow-hidden">
        <div className={`h-full rounded-full ${color}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  )
}

function EquityRow({ label, value, bold }: { label: string; value: number; bold?: boolean }) {
  return (
    <div className={`flex justify-between ${bold ? 'font-semibold' : ''}`}>
      <span className={bold ? '' : 'text-muted-foreground'}>{label}</span>
      <span className={value >= 0 ? 'text-green-600' : 'text-red-500'}>{formatUSD(value)}</span>
    </div>
  )
}
