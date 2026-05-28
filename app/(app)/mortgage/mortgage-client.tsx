'use client'

import { useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Plus, CheckCircle2, AlertTriangle } from 'lucide-react'
import {
  generateAmortizationSchedule,
  getInterestPaidInYear,
  getComputedBalanceAtYearStart,
} from '@/lib/amortization'
import { formatUSD, formatPercent, currentYear } from '@/lib/format'
import type { Property, Mortgage, LoanBalanceSnapshot } from '@/lib/types'

interface Props {
  property: Property
  mortgage: Mortgage | null
  snapshots: LoanBalanceSnapshot[]
}

export function MortgageClient({ property, mortgage, snapshots: initialSnapshots }: Props) {
  const [snapshots, setSnapshots] = useState(initialSnapshots)
  const [snapshotYear, setSnapshotYear] = useState('')
  const [snapshotStart, setSnapshotStart] = useState('')
  const [snapshotEnd, setSnapshotEnd] = useState('')
  const [snapshotSource, setSnapshotSource] = useState('')
  const [verifyYear, setVerifyYear] = useState(String(currentYear() - 1))
  const [verifyInterest, setVerifyInterest] = useState('')
  const [verifyPrincipal, setVerifyPrincipal] = useState('')
  const [verifyStatus, setVerifyStatus] = useState<'idle' | 'verified' | 'mismatch'>('idle')
  const [amendDialogOpen, setAmendDialogOpen] = useState(false)
  const [displayYear, setDisplayYear] = useState(currentYear())
  const supabase = createClient()

  if (!mortgage) {
    return (
      <div className="p-6">
        <h1 className="text-2xl font-bold mb-4">Mortgage</h1>
        <p className="text-muted-foreground">No mortgage on record. Complete onboarding to add one.</p>
      </div>
    )
  }

  const schedule = generateAmortizationSchedule(mortgage)
  const scheduleByYear: Record<number, typeof schedule> = {}
  for (const entry of schedule) {
    if (!scheduleByYear[entry.year]) scheduleByYear[entry.year] = []
    scheduleByYear[entry.year].push(entry)
  }

  const snapshot = snapshots.find((s) => s.year === displayYear)
  const currentBalance = snapshot?.end_balance ??
    schedule.findLast((e) => e.year === displayYear)?.balance ??
    mortgage.original_balance

  const startYear = new Date(mortgage.start_date).getFullYear()
  const endYear = startYear + Math.ceil(mortgage.term_months / 12)
  const yearRange = Array.from({ length: endYear - startYear + 1 }, (_, i) => startYear + i)

  function verify1098() {
    const yr = parseInt(verifyYear)
    const yearEntries = schedule.filter((e) => e.year === yr)
    if (!yearEntries.length) { setVerifyStatus('mismatch'); return }

    const computedInterest = yearEntries.reduce((s, e) => s + e.interest, 0)
    const computedStartBal = getComputedBalanceAtYearStart(schedule, yr) ?? yearEntries[0].balance + yearEntries[0].principal

    const userInterest = parseFloat(verifyInterest)
    const userPrincipal = parseFloat(verifyPrincipal)

    const interestMatch = Math.abs(computedInterest - userInterest) <= 10
    const principalMatch = !userPrincipal || Math.abs(computedStartBal - userPrincipal) <= 10

    setVerifyStatus(interestMatch && principalMatch ? 'verified' : 'mismatch')
  }

  async function saveSnapshot() {
    const yr = parseInt(snapshotYear)
    if (!yr || !snapshotEnd) return

    const existing = snapshots.find((s) => s.year === yr)
    const payload = {
      property_id: property.id,
      year: yr,
      start_balance: parseFloat(snapshotStart) || 0,
      end_balance: parseFloat(snapshotEnd),
      source: snapshotSource || null,
    }

    if (existing) {
      const { data } = await supabase.from('loan_balance_snapshots').update(payload).eq('id', existing.id).select().single()
      if (data) setSnapshots((ss) => ss.map((s) => s.id === existing.id ? data as LoanBalanceSnapshot : s))
    } else {
      const { data } = await supabase.from('loan_balance_snapshots').insert(payload).select().single()
      if (data) setSnapshots((ss) => [...ss, data as LoanBalanceSnapshot].sort((a, b) => a.year - b.year))
    }

    setAmendDialogOpen(false)
    setSnapshotYear(''); setSnapshotStart(''); setSnapshotEnd(''); setSnapshotSource('')
  }

  return (
    <div className="p-6 space-y-6">
      <h1 className="text-2xl font-bold">Mortgage</h1>

      {/* Terms summary */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Loan Terms</CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-2 sm:grid-cols-3 gap-4 text-sm">
          <InfoItem label="Original Balance" value={formatUSD(mortgage.original_balance)} />
          <InfoItem label="Interest Rate" value={formatPercent(mortgage.interest_rate * 100)} />
          <InfoItem label="Term" value={`${mortgage.term_months / 12} years`} />
          <InfoItem label="Start Date" value={mortgage.start_date} />
          <InfoItem label="Monthly P+I" value={formatUSD(mortgage.monthly_pi_payment)} />
          <InfoItem label="Monthly Escrow" value={formatUSD(mortgage.monthly_escrow)} />
          <InfoItem label="Monthly Total" value={formatUSD(mortgage.monthly_total_payment)} />
        </CardContent>
      </Card>

      {/* Current balance */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle className="text-base">Loan Balance</CardTitle>
          <div className="flex items-center gap-2">
            <select
              value={displayYear}
              onChange={(e) => setDisplayYear(parseInt(e.target.value))}
              className="text-sm border border-border rounded-md px-2 py-1 bg-background"
            >
              {yearRange.map((y) => <option key={y} value={y}>{y}</option>)}
            </select>
            <Button size="sm" variant="outline" onClick={() => setAmendDialogOpen(true)}>
              <Plus className="h-3.5 w-3.5 mr-1" /> Add Snapshot
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          <div className="flex items-end gap-3">
            <p className="text-3xl font-bold">{formatUSD(currentBalance)}</p>
            <Badge variant={snapshot ? 'default' : 'secondary'} className="mb-1">
              {snapshot ? `Lender-reported (${snapshot.source ?? 'snapshot'})` : 'Computed from schedule'}
            </Badge>
          </div>
        </CardContent>
      </Card>

      <Tabs defaultValue="schedule">
        <TabsList>
          <TabsTrigger value="schedule">Amortization Schedule</TabsTrigger>
          <TabsTrigger value="snapshots">Balance Snapshots</TabsTrigger>
          <TabsTrigger value="verify">1098 Verification</TabsTrigger>
        </TabsList>

        <TabsContent value="schedule" className="mt-4">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-3">
              <CardTitle className="text-base">Amortization — {displayYear}</CardTitle>
            </CardHeader>
            <CardContent>
              {scheduleByYear[displayYear] ? (
                <>
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Month</TableHead>
                        <TableHead className="text-right">Payment</TableHead>
                        <TableHead className="text-right">Principal</TableHead>
                        <TableHead className="text-right">Interest</TableHead>
                        <TableHead className="text-right">Balance</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {scheduleByYear[displayYear].map((e) => (
                        <TableRow key={`${e.year}-${e.month}`}>
                          <TableCell className="text-muted-foreground">{e.month}/{e.year}</TableCell>
                          <TableCell className="text-right">{formatUSD(e.payment)}</TableCell>
                          <TableCell className="text-right text-green-600">{formatUSD(e.principal)}</TableCell>
                          <TableCell className="text-right text-amber-600">{formatUSD(e.interest)}</TableCell>
                          <TableCell className="text-right font-medium">{formatUSD(e.balance)}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                  <div className="mt-3 pt-3 border-t border-border text-sm text-muted-foreground">
                    Interest paid {displayYear}: <strong className="text-foreground">{formatUSD(getInterestPaidInYear(schedule, displayYear))}</strong>
                  </div>
                </>
              ) : (
                <p className="text-sm text-muted-foreground">No schedule data for {displayYear}.</p>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="snapshots" className="mt-4">
          <Card>
            <CardContent className="pt-6">
              {snapshots.length === 0 ? (
                <p className="text-sm text-muted-foreground">No lender-reported balance snapshots.</p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Year</TableHead>
                      <TableHead className="text-right">Start Balance</TableHead>
                      <TableHead className="text-right">End Balance</TableHead>
                      <TableHead>Source</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {snapshots.map((s) => (
                      <TableRow key={s.id}>
                        <TableCell>{s.year}</TableCell>
                        <TableCell className="text-right">{formatUSD(s.start_balance)}</TableCell>
                        <TableCell className="text-right">{formatUSD(s.end_balance)}</TableCell>
                        <TableCell className="text-muted-foreground">{s.source ?? '—'}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="verify" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Verify with 1098</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4 max-w-sm">
              <div className="space-y-1.5">
                <Label>Tax year</Label>
                <Input type="number" value={verifyYear} onChange={(e) => setVerifyYear(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label>Box 1 — Mortgage interest paid</Label>
                <Input type="number" value={verifyInterest} onChange={(e) => setVerifyInterest(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label>Box 2 — Outstanding principal (start of year)</Label>
                <Input type="number" value={verifyPrincipal} onChange={(e) => setVerifyPrincipal(e.target.value)} />
              </div>
              <Button onClick={verify1098} className="w-full">Verify Schedule</Button>
              {verifyStatus === 'verified' && (
                <div className="flex items-center gap-2 text-green-600 text-sm">
                  <CheckCircle2 className="h-4 w-4" /> Schedule verified ✓
                </div>
              )}
              {verifyStatus === 'mismatch' && (
                <div className="flex items-start gap-2 text-amber-700 dark:text-amber-400 text-sm bg-amber-50 dark:bg-amber-950/20 rounded-md p-3 border border-amber-200 dark:border-amber-800">
                  <AlertTriangle className="h-4 w-4 mt-0.5 flex-none" />
                  Values don&apos;t match within $10. Try adjusting the interest rate or start date.
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      <Dialog open={amendDialogOpen} onOpenChange={setAmendDialogOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Add Balance Snapshot</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label>Year</Label>
              <Input type="number" value={snapshotYear} onChange={(e) => setSnapshotYear(e.target.value)} placeholder="2024" />
            </div>
            <div className="space-y-1.5">
              <Label>Start balance (Jan 1)</Label>
              <Input type="number" value={snapshotStart} onChange={(e) => setSnapshotStart(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>End balance (Dec 31)</Label>
              <Input type="number" value={snapshotEnd} onChange={(e) => setSnapshotEnd(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>Source</Label>
              <Input value={snapshotSource} onChange={(e) => setSnapshotSource(e.target.value)} placeholder="1098 form" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAmendDialogOpen(false)}>Cancel</Button>
            <Button onClick={saveSnapshot}>Save</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

function InfoItem({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="font-medium mt-0.5">{value}</p>
    </div>
  )
}
