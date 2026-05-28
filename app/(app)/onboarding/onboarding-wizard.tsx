'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { Card, CardContent, CardHeader, CardTitle, CardDescription, CardFooter } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Badge } from '@/components/ui/badge'
import { generateAmortizationSchedule } from '@/lib/amortization'
import { formatUSD } from '@/lib/format'
import type { Mortgage } from '@/lib/types'

interface FormData {
  // Step 1
  name: string
  purchasePrice: string
  purchaseDate: string
  downPayment: string
  // Step 2
  originalBalance: string
  interestRate: string
  loanStartMonth: string
  loanStartYear: string
  termMonths: string
  // Step 3
  monthlyTotalPayment: string
  monthlyEscrow: string
  // Step 4 (optional)
  form1098Interest: string
  form1098Principal: string
  form1098Pmi: string
  form1098Year: string
}

const STEPS = ['Property Details', 'Loan Terms', 'Monthly Payment', 'Verify with 1098']

export function OnboardingWizard({ userId }: { userId: string }) {
  const [step, setStep] = useState(1)
  const [form, setForm] = useState<FormData>({
    name: '', purchasePrice: '', purchaseDate: '', downPayment: '',
    originalBalance: '', interestRate: '', loanStartMonth: '1', loanStartYear: String(new Date().getFullYear()), termMonths: '360',
    monthlyTotalPayment: '', monthlyEscrow: '',
    form1098Interest: '', form1098Principal: '', form1098Pmi: '', form1098Year: String(new Date().getFullYear() - 1),
  })
  const [verifyStatus, setVerifyStatus] = useState<'idle' | 'verified' | 'mismatch'>('idle')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const router = useRouter()
  const supabase = createClient()

  function set(field: keyof FormData, value: string) {
    setForm((f) => ({ ...f, [field]: value }))
  }

  const monthlyPI = form.monthlyTotalPayment && form.monthlyEscrow
    ? parseFloat(form.monthlyTotalPayment) - parseFloat(form.monthlyEscrow)
    : null

  function buildMortgageForSchedule(): Mortgage {
    return {
      id: '__preview__',
      property_id: '',
      original_balance: parseFloat(form.originalBalance),
      interest_rate: parseFloat(form.interestRate) / 100,
      term_months: parseInt(form.termMonths),
      start_date: `${form.loanStartYear}-${form.loanStartMonth.padStart(2, '0')}-01`,
      monthly_pi_payment: monthlyPI ?? 0,
      monthly_escrow: parseFloat(form.monthlyEscrow) || 0,
      monthly_total_payment: parseFloat(form.monthlyTotalPayment) || 0,
    }
  }

  function verify1098() {
    const targetYear = parseInt(form.form1098Year)
    const schedule = generateAmortizationSchedule(buildMortgageForSchedule())
    const yearEntries = schedule.filter((e) => e.year === targetYear)
    if (yearEntries.length === 0) { setVerifyStatus('mismatch'); return }

    const computedInterest = yearEntries.reduce((s, e) => s + e.interest, 0)
    const computedStartBalance = yearEntries[0].balance + yearEntries[0].principal - yearEntries[0].interest

    const userInterest = parseFloat(form.form1098Interest)
    const userPrincipal = parseFloat(form.form1098Principal)

    const interestMatch = Math.abs(computedInterest - userInterest) <= 10
    const principalMatch = !userPrincipal || Math.abs(computedStartBalance - userPrincipal) <= 10

    setVerifyStatus(interestMatch && principalMatch ? 'verified' : 'mismatch')
  }

  async function handleFinish() {
    setError(null)
    setLoading(true)
    try {
      const { data: property, error: propErr } = await supabase
        .from('properties')
        .insert({
          owner_uid: userId,
          name: form.name,
          purchase_price: parseFloat(form.purchasePrice),
          purchase_date: form.purchaseDate,
          down_payment: parseFloat(form.downPayment),
        })
        .select()
        .single()

      if (propErr || !property) throw propErr ?? new Error('Failed to create property')

      const { error: mortErr } = await supabase.from('mortgages').insert({
        property_id: property.id,
        original_balance: parseFloat(form.originalBalance),
        interest_rate: parseFloat(form.interestRate) / 100,
        term_months: parseInt(form.termMonths),
        start_date: `${form.loanStartYear}-${form.loanStartMonth.padStart(2, '0')}-01`,
        monthly_pi_payment: monthlyPI ?? 0,
        monthly_escrow: parseFloat(form.monthlyEscrow) || 0,
        monthly_total_payment: parseFloat(form.monthlyTotalPayment) || 0,
      })

      if (mortErr) throw mortErr
      router.push('/dashboard')
      router.refresh()
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Something went wrong')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="w-full max-w-lg space-y-6">
      {/* Progress indicator */}
      <div className="space-y-2">
        <div className="flex justify-between text-xs text-muted-foreground">
          <span>Step {step} of {STEPS.length}</span>
          <span>{STEPS[step - 1]}</span>
        </div>
        <div className="flex gap-1">
          {STEPS.map((_, i) => (
            <div
              key={i}
              className={`h-1.5 flex-1 rounded-full transition-colors ${i < step ? 'bg-primary' : 'bg-muted'}`}
            />
          ))}
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{STEPS[step - 1]}</CardTitle>
          {step === 4 && (
            <CardDescription>
              Enter values from your 1098 form to verify the computed schedule. You can skip this.
            </CardDescription>
          )}
        </CardHeader>

        <CardContent className="space-y-4">
          {step === 1 && (
            <>
              <Field label="Property nickname" id="name">
                <Input id="name" value={form.name} onChange={(e) => set('name', e.target.value)} placeholder="e.g. 123 Maple St" />
              </Field>
              <Field label="Purchase price" id="purchasePrice">
                <Input id="purchasePrice" type="number" value={form.purchasePrice} onChange={(e) => set('purchasePrice', e.target.value)} placeholder="350000" />
              </Field>
              <Field label="Purchase date" id="purchaseDate">
                <Input id="purchaseDate" type="date" value={form.purchaseDate} onChange={(e) => set('purchaseDate', e.target.value)} />
              </Field>
              <Field label="Down payment" id="downPayment">
                <Input id="downPayment" type="number" value={form.downPayment} onChange={(e) => set('downPayment', e.target.value)} placeholder="70000" />
              </Field>
            </>
          )}

          {step === 2 && (
            <>
              <Field label="Original loan amount" id="originalBalance">
                <Input id="originalBalance" type="number" value={form.originalBalance} onChange={(e) => set('originalBalance', e.target.value)} placeholder="280000" />
              </Field>
              <Field label="Annual interest rate (%)" id="interestRate">
                <Input id="interestRate" type="number" step="0.001" value={form.interestRate} onChange={(e) => set('interestRate', e.target.value)} placeholder="6.5" />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Loan start month" id="loanStartMonth">
                  <Select value={form.loanStartMonth} onValueChange={(v) => set('loanStartMonth', v ?? '1')}>
                    <SelectTrigger id="loanStartMonth"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {Array.from({ length: 12 }, (_, i) => (
                        <SelectItem key={i + 1} value={String(i + 1)}>
                          {new Date(2000, i).toLocaleString('en-US', { month: 'long' })}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
                <Field label="Loan start year" id="loanStartYear">
                  <Input id="loanStartYear" type="number" value={form.loanStartYear} onChange={(e) => set('loanStartYear', e.target.value)} placeholder="2022" />
                </Field>
              </div>
              <Field label="Loan term" id="termMonths">
                <Select value={form.termMonths} onValueChange={(v) => set('termMonths', v ?? '360')}>
                  <SelectTrigger id="termMonths"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="360">30 years</SelectItem>
                    <SelectItem value="180">15 years</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
            </>
          )}

          {step === 3 && (
            <>
              <Field label="Total monthly payment (bank debit)" id="monthlyTotalPayment">
                <Input id="monthlyTotalPayment" type="number" value={form.monthlyTotalPayment} onChange={(e) => set('monthlyTotalPayment', e.target.value)} placeholder="2100" />
              </Field>
              <Field label="Monthly escrow (taxes + insurance)" id="monthlyEscrow">
                <Input id="monthlyEscrow" type="number" value={form.monthlyEscrow} onChange={(e) => set('monthlyEscrow', e.target.value)} placeholder="300" />
              </Field>
              {monthlyPI !== null && !isNaN(monthlyPI) && (
                <div className="rounded-md border border-border p-3 bg-muted/40">
                  <p className="text-sm text-muted-foreground">Computed P+I payment</p>
                  <p className="text-xl font-semibold">{formatUSD(monthlyPI)}/mo</p>
                </div>
              )}
            </>
          )}

          {step === 4 && (
            <>
              <Field label="Tax year" id="form1098Year">
                <Input id="form1098Year" type="number" value={form.form1098Year} onChange={(e) => set('form1098Year', e.target.value)} />
              </Field>
              <Field label="Box 1 — Mortgage interest paid" id="form1098Interest">
                <Input id="form1098Interest" type="number" value={form.form1098Interest} onChange={(e) => set('form1098Interest', e.target.value)} placeholder="18240" />
              </Field>
              <Field label="Box 2 — Outstanding principal (start of year)" id="form1098Principal">
                <Input id="form1098Principal" type="number" value={form.form1098Principal} onChange={(e) => set('form1098Principal', e.target.value)} placeholder="276500" />
              </Field>
              <Field label="Box 5 — PMI (optional)" id="form1098Pmi">
                <Input id="form1098Pmi" type="number" value={form.form1098Pmi} onChange={(e) => set('form1098Pmi', e.target.value)} placeholder="0" />
              </Field>
              <Button type="button" variant="outline" onClick={verify1098} className="w-full">
                Verify Schedule
              </Button>
              {verifyStatus === 'verified' && (
                <Badge className="bg-green-600 text-white w-full justify-center py-1.5">
                  Schedule verified ✓
                </Badge>
              )}
              {verifyStatus === 'mismatch' && (
                <div className="rounded-md border border-amber-400 bg-amber-50 dark:bg-amber-950/20 p-3 text-sm text-amber-800 dark:text-amber-400">
                  Values don&apos;t match within $10. Try adjusting the interest rate or start date in the previous step.
                </div>
              )}
            </>
          )}

          {error && <p className="text-sm text-destructive">{error}</p>}
        </CardContent>

        <CardFooter className="flex justify-between">
          {step > 1 ? (
            <Button variant="outline" onClick={() => setStep((s) => s - 1)}>Back</Button>
          ) : (
            <div />
          )}
          {step < 4 ? (
            <Button onClick={() => setStep((s) => s + 1)}>Continue</Button>
          ) : (
            <div className="flex gap-2">
              <Button variant="ghost" onClick={handleFinish} disabled={loading}>Skip & Finish</Button>
              <Button onClick={handleFinish} disabled={loading}>
                {loading ? 'Saving…' : 'Finish Setup'}
              </Button>
            </div>
          )}
        </CardFooter>
      </Card>
    </div>
  )
}

function Field({ label, id, children }: { label: string; id: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
    </div>
  )
}
