'use client'

import { useRouter } from 'next/navigation'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Separator } from '@/components/ui/separator'
import { Badge } from '@/components/ui/badge'
import { computeEquity, computeCashFlow } from '@/lib/equity'
import { formatUSD, formatPercent } from '@/lib/format'
import { EXPENSE_CATEGORIES } from '@/lib/types'
import type {
  Property, Mortgage, LoanBalanceSnapshot,
  IncomeEntry, ExpenseEntry, PropertyValuation,
} from '@/lib/types'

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

export function ReportClient({
  property, mortgage, snapshots, incomeEntries, expenseEntries,
  valuations, allExtraPrincipal, year, years,
}: Props) {
  const router = useRouter()

  const equity = mortgage
    ? computeEquity(property, mortgage, snapshots, valuations, allExtraPrincipal, year)
    : null

  const grossIncome = incomeEntries.reduce((s, e) => s + e.amount, 0)
  const { totalExpenses, netCashFlow } = computeCashFlow(grossIncome, expenseEntries)

  const extraPrincipalYear = expenseEntries
    .filter((e) => e.category === 'extra_principal')
    .reduce((s, e) => s + e.amount, 0)

  const byCategory: Record<string, number> = {}
  for (const e of expenseEntries) {
    byCategory[e.category] = (byCategory[e.category] ?? 0) + e.amount
  }

  const cashOnCash = property.down_payment > 0 ? (netCashFlow / property.down_payment) * 100 : 0
  const totalReturn = equity
    ? ((netCashFlow + equity.appreciation + equity.principalPaydown) / property.down_payment) * 100
    : null

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">{year} Annual Report</h1>
          <p className="text-sm text-muted-foreground">{property.name}</p>
        </div>
        <div className="flex gap-1">
          {years.map((y) => (
            <button
              key={y}
              onClick={() => router.push(`/reports/${y}`)}
              className={`px-3 py-1 rounded-md text-sm font-medium transition-colors ${
                y === year ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-accent'
              }`}
            >
              {y}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* P&L */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Profit & Loss</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex justify-between text-sm">
              <span className="font-medium text-green-600">Gross Rental Income</span>
              <span className="font-medium text-green-600">{formatUSD(grossIncome)}</span>
            </div>
            <Separator />
            <div className="space-y-1.5">
              {EXPENSE_CATEGORIES
                .filter((c) => c.value !== 'extra_principal' && byCategory[c.value])
                .map((c) => (
                  <div key={c.value} className="flex justify-between text-sm">
                    <span className="text-muted-foreground">{c.label}</span>
                    <span className="text-red-500">({formatUSD(byCategory[c.value])})</span>
                  </div>
                ))
              }
            </div>
            <Separator />
            <div className="flex justify-between text-sm font-semibold">
              <span>Total Expenses</span>
              <span className="text-red-500">({formatUSD(totalExpenses)})</span>
            </div>
            <Separator />
            <div className="flex justify-between font-bold">
              <span>Net Cash Flow</span>
              <span className={netCashFlow >= 0 ? 'text-green-600' : 'text-red-500'}>
                {netCashFlow >= 0 ? '+' : ''}{formatUSD(netCashFlow)}
              </span>
            </div>
            {extraPrincipalYear > 0 && (
              <p className="text-xs text-muted-foreground">
                Extra principal {formatUSD(extraPrincipalYear)} excluded from expenses (equity-building)
              </p>
            )}
          </CardContent>
        </Card>

        {/* Equity snapshot */}
        {equity && (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Equity at Year End</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">Property Value</span>
                <span>{formatUSD(equity.currentPropertyValue)}</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">Loan Balance</span>
                <span className="text-red-500">({formatUSD(equity.currentLoanBalance)})</span>
              </div>
              <Separator />
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">Down Payment</span>
                <span>{formatUSD(equity.downPayment)}</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">Principal Paydown</span>
                <span className="text-green-600">{formatUSD(equity.principalPaydown)}</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">Appreciation</span>
                <span className={equity.appreciation >= 0 ? 'text-green-600' : 'text-red-500'}>
                  {equity.appreciation >= 0 ? '+' : ''}{formatUSD(equity.appreciation)}
                </span>
              </div>
              <Separator />
              <div className="flex justify-between font-bold">
                <span>Total Equity</span>
                <span className="text-green-600">{formatUSD(equity.total)}</span>
              </div>
              {equity.balanceSource === 'computed' && (
                <Badge variant="outline" className="text-xs">Balance estimated from schedule</Badge>
              )}
            </CardContent>
          </Card>
        )}
      </div>

      {/* ROI metrics */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">ROI Metrics</CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-2 sm:grid-cols-4 gap-6">
          <RoiItem
            label="Cash-on-Cash Return"
            value={formatPercent(cashOnCash)}
            positive={cashOnCash >= 0}
          />
          {totalReturn !== null && (
            <RoiItem
              label="Total Return (w/ appreciation)"
              value={formatPercent(totalReturn)}
              positive={totalReturn >= 0}
            />
          )}
          <RoiItem
            label="Down Payment"
            value={formatUSD(property.down_payment)}
          />
          <RoiItem
            label="Net Cash Flow"
            value={formatUSD(netCashFlow)}
            positive={netCashFlow >= 0}
          />
        </CardContent>
      </Card>
    </div>
  )
}

function RoiItem({ label, value, positive }: { label: string; value: string; positive?: boolean }) {
  return (
    <div>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={`text-xl font-bold mt-1 ${
        positive === undefined ? '' : positive ? 'text-green-600' : 'text-red-500'
      }`}>
        {value}
      </p>
    </div>
  )
}
