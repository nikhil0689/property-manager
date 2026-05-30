'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { generateMortgageTransactions } from '@/lib/mortgage-auto-gen'
import { Card, CardContent, CardHeader, CardTitle, CardFooter } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Separator } from '@/components/ui/separator'
import { formatUSD } from '@/lib/format'

interface FormData {
  name: string
  address: string
  purchasePrice: string
  purchaseDate: string
  downPaymentMode: 'amount' | 'percent'
  downPaymentAmount: string
  downPaymentPct: string
  closingCosts: string
  originalBalance: string
  interestRate: string
  originationDate: string
  loanStartMonth: string
  loanStartYear: string
  termMonths: string
}

const STEPS = ['Property Details', 'Loan Terms', 'Review & Confirm']

function computeMonthlyPI(balance: number, annualRate: number, termMonths: number): number {
  const r = annualRate / 12
  if (r === 0) return balance / termMonths
  return (balance * r) / (1 - Math.pow(1 + r, -termMonths))
}

function monthName(m: number) {
  return new Date(2000, m - 1).toLocaleString('en-US', { month: 'long' })
}

export function OnboardingWizard({ userId }: { userId: string }) {
  const [step, setStep] = useState(1)
  const [form, setForm] = useState<FormData>({
    name: '', address: '', purchasePrice: '', purchaseDate: '',
    downPaymentMode: 'amount', downPaymentAmount: '', downPaymentPct: '',
    closingCosts: '',
    originalBalance: '', interestRate: '',
    originationDate: '',
    loanStartMonth: '1', loanStartYear: String(new Date().getFullYear()), termMonths: '360',
  })
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const router = useRouter()
  const supabase = createClient()

  function set(field: keyof FormData, value: string) {
    setForm((f) => ({ ...f, [field]: value }))
  }

  const purchasePriceNum = parseFloat(form.purchasePrice) || 0
  const downPaymentNum   = form.downPaymentMode === 'amount'
    ? parseFloat(form.downPaymentAmount) || 0
    : purchasePriceNum * (parseFloat(form.downPaymentPct) || 0) / 100
  const closingCostsNum  = parseFloat(form.closingCosts) || 0
  const totalCashToClose = downPaymentNum + closingCostsNum

  const computedPI = form.originalBalance && form.interestRate && form.termMonths
    ? computeMonthlyPI(
        parseFloat(form.originalBalance) || 0,
        (parseFloat(form.interestRate) || 0) / 100,
        parseInt(form.termMonths),
      )
    : null

  async function handleFinish() {
    setError(null)
    setLoading(true)
    try {
      const { data: property, error: propErr } = await supabase
        .from('properties')
        .insert({
          owner_uid:      userId,
          name:           form.name,
          address:        form.address || null,
          purchase_price: purchasePriceNum,
          purchase_date:  form.purchaseDate,
          down_payment:   downPaymentNum,
          closing_costs:  closingCostsNum,
        })
        .select()
        .single()

      if (propErr || !property) throw propErr ?? new Error('Failed to create property')

      const { error: mortErr } = await supabase.from('mortgages').insert({
        property_id:      property.id,
        original_balance: parseFloat(form.originalBalance),
        interest_rate:    (parseFloat(form.interestRate) || 0) / 100,
        term_months:      parseInt(form.termMonths),
        origination_date: form.originationDate || null,
        start_date:       `${form.loanStartYear}-${form.loanStartMonth.padStart(2, '0')}-01`,
      })

      if (mortErr) throw mortErr

      // Auto-generate mortgage P&I transactions up to today
      const newMortgage = {
        id:               '',  // not needed for generation
        property_id:      property.id,
        original_balance: parseFloat(form.originalBalance),
        interest_rate:    (parseFloat(form.interestRate) || 0) / 100,
        term_months:      parseInt(form.termMonths),
        origination_date: form.originationDate || null,
        start_date:       `${form.loanStartYear}-${form.loanStartMonth.padStart(2, '0')}-01`,
      }
      await generateMortgageTransactions(supabase, property.id, newMortgage)

      router.push('/dashboard')
      router.refresh()
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Something went wrong')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="w-full max-w-[480px]">
      {/* Progress bar */}
      <div className="mb-6">
        <div className="flex justify-between text-xs text-[var(--text-muted)] mb-2">
          <span>Step {step} of {STEPS.length}</span>
          <span>{STEPS[step - 1]}</span>
        </div>
        <div className="h-[3px] bg-[var(--bg-elevated)] rounded-full overflow-hidden">
          <div
            className="h-full bg-[var(--accent)] rounded-full transition-all duration-200"
            style={{ width: `${(step / STEPS.length) * 100}%` }}
          />
        </div>
      </div>

      <Card className="rounded-2xl">
        <CardHeader className="px-10 pt-10 pb-0 border-b-0">
          <p className="text-[12px] text-[var(--text-muted)] mb-1">Step {step} of {STEPS.length}</p>
          <CardTitle className="text-[20px] font-semibold text-[var(--text-primary)]">{STEPS[step - 1]}</CardTitle>
        </CardHeader>

        <CardContent className="px-10 pt-6 pb-0 space-y-4">

          {/* Step 1: Property Details */}
          {step === 1 && (
            <>
              <Field label="Property nickname" id="name" required>
                <Input id="name" value={form.name} onChange={(e) => set('name', e.target.value)} placeholder="e.g. 123 Maple St" />
              </Field>
              <Field label="Address" id="address">
                <Input id="address" value={form.address} onChange={(e) => set('address', e.target.value)} placeholder="Optional" />
              </Field>
              <Field label="Purchase price" id="purchasePrice" required>
                <Input id="purchasePrice" type="number" value={form.purchasePrice} onChange={(e) => set('purchasePrice', e.target.value)} placeholder="350000" />
              </Field>
              <Field label="Purchase date" id="purchaseDate" required>
                <Input id="purchaseDate" type="date" value={form.purchaseDate} onChange={(e) => set('purchaseDate', e.target.value)} />
              </Field>

              <div className="space-y-2">
                <Label>Down payment</Label>
                <div className="flex gap-2">
                  <Button type="button" size="sm" variant={form.downPaymentMode === 'amount' ? 'default' : 'outline'} onClick={() => set('downPaymentMode', 'amount')}>$ Amount</Button>
                  <Button type="button" size="sm" variant={form.downPaymentMode === 'percent' ? 'default' : 'outline'} onClick={() => set('downPaymentMode', 'percent')}>% Percent</Button>
                </div>
                {form.downPaymentMode === 'amount' ? (
                  <Input type="number" value={form.downPaymentAmount} onChange={(e) => set('downPaymentAmount', e.target.value)} placeholder="17500" />
                ) : (
                  <div className="flex items-center gap-2">
                    <Input type="number" value={form.downPaymentPct} onChange={(e) => set('downPaymentPct', e.target.value)} placeholder="5" disabled={purchasePriceNum === 0} />
                    <span className="text-sm text-muted-foreground shrink-0">% of purchase price</span>
                  </div>
                )}
                {form.downPaymentMode === 'percent' && downPaymentNum > 0 && (
                  <p className="text-sm text-muted-foreground">Down payment: <strong>{formatUSD(downPaymentNum)}</strong></p>
                )}
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label htmlFor="closingCosts">Closing costs</Label>
                  <button type="button" className="text-xs text-[var(--text-muted)] underline underline-offset-2 hover:text-[var(--text-primary)] transition-colors" onClick={() => set('closingCosts', '')}>Skip for now</button>
                </div>
                <Input id="closingCosts" type="number" value={form.closingCosts} onChange={(e) => set('closingCosts', e.target.value)} placeholder="0" />
                <p className="text-xs text-muted-foreground">Found on your Closing Disclosure. You can add this later.</p>
              </div>

              {(downPaymentNum > 0 || closingCostsNum > 0) && (
                <div className="rounded-lg border border-[var(--border)] p-3 bg-[var(--bg-elevated)] space-y-1">
                  <div className="flex justify-between text-sm"><span className="text-[var(--text-secondary)]">Down payment</span><span className="text-[var(--text-primary)]">{formatUSD(downPaymentNum)}</span></div>
                  <div className="flex justify-between text-sm"><span className="text-[var(--text-secondary)]">Closing costs</span><span className="text-[var(--text-primary)]">{formatUSD(closingCostsNum)}</span></div>
                  <div className="flex justify-between text-sm font-semibold pt-1 border-t border-[var(--border-subtle)]"><span className="text-[var(--text-primary)]">Total cash to close</span><span className="text-[var(--accent)]">{formatUSD(totalCashToClose)}</span></div>
                </div>
              )}
            </>
          )}

          {/* Step 2: Loan Terms */}
          {step === 2 && (
            <>
              <Field label="Original loan amount" id="originalBalance" required>
                <Input id="originalBalance" type="number" value={form.originalBalance} onChange={(e) => set('originalBalance', e.target.value)} placeholder="280000" />
              </Field>
              <Field label="Annual interest rate (%)" id="interestRate" required>
                <Input id="interestRate" type="number" step="0.001" value={form.interestRate} onChange={(e) => set('interestRate', e.target.value)} placeholder="6.5" />
              </Field>
              <Field label="Origination date (actual closing date)" id="originationDate" required>
                <Input id="originationDate" type="date" value={form.originationDate} onChange={(e) => set('originationDate', e.target.value)} />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="First payment month" id="loanStartMonth" required>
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
                <Field label="First payment year" id="loanStartYear" required>
                  <Input id="loanStartYear" type="number" value={form.loanStartYear} onChange={(e) => set('loanStartYear', e.target.value)} placeholder="2022" />
                </Field>
              </div>
              <Field label="Loan term" id="termMonths" required>
                <Select value={form.termMonths} onValueChange={(v) => set('termMonths', v ?? '360')}>
                  <SelectTrigger id="termMonths"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="360">30 years</SelectItem>
                    <SelectItem value="180">15 years</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
              {computedPI !== null && isFinite(computedPI) && computedPI > 0 && (
                <div className="rounded-lg border border-[var(--border)] p-3 bg-[var(--bg-elevated)]">
                  <div className="flex justify-between text-sm">
                    <span className="text-[var(--text-secondary)]">Estimated P&I payment</span>
                    <span className="font-semibold text-[var(--accent)]">{formatUSD(computedPI)}/mo</span>
                  </div>
                </div>
              )}
            </>
          )}

          {/* Step 3: Review & Confirm */}
          {step === 3 && (
            <div className="space-y-4">
              <p className="text-sm text-[var(--text-secondary)]">Review your details. You can update any of these later from Settings.</p>
              <div>
                <div className="flex items-center justify-between mb-2">
                  <p className="text-xs font-semibold uppercase tracking-[0.08em] text-[var(--text-secondary)]">Property</p>
                  <button type="button" onClick={() => setStep(1)} className="text-xs text-[var(--accent)] hover:underline">Edit</button>
                </div>
                <div className="grid grid-cols-2 gap-x-4 gap-y-2">
                  <ReviewItem label="Nickname" value={form.name || '—'} />
                  <ReviewItem label="Address" value={form.address || '—'} />
                  <ReviewItem label="Purchase Price" value={purchasePriceNum ? formatUSD(purchasePriceNum) : '—'} />
                  <ReviewItem label="Purchase Date" value={form.purchaseDate || '—'} />
                  <ReviewItem label="Down Payment" value={downPaymentNum ? formatUSD(downPaymentNum) : '—'} />
                  <ReviewItem label="Closing Costs" value={closingCostsNum ? formatUSD(closingCostsNum) : 'Not entered'} />
                </div>
              </div>
              <Separator />
              <div>
                <div className="flex items-center justify-between mb-2">
                  <p className="text-xs font-semibold uppercase tracking-[0.08em] text-[var(--text-secondary)]">Loan</p>
                  <button type="button" onClick={() => setStep(2)} className="text-xs text-[var(--accent)] hover:underline">Edit</button>
                </div>
                <div className="grid grid-cols-2 gap-x-4 gap-y-2">
                  <ReviewItem label="Original Balance" value={form.originalBalance ? formatUSD(parseFloat(form.originalBalance)) : '—'} />
                  <ReviewItem label="Interest Rate" value={form.interestRate ? `${form.interestRate}%` : '—'} />
                  <ReviewItem label="Term" value={form.termMonths === '360' ? '30 years' : '15 years'} />
                  <ReviewItem label="Origination Date" value={form.originationDate || 'Not entered'} />
                  <ReviewItem label="First Payment" value={`${monthName(parseInt(form.loanStartMonth))} ${form.loanStartYear}`} />
                  {computedPI !== null && isFinite(computedPI) && (
                    <ReviewItem label="Monthly P&I" value={`${formatUSD(computedPI)}/mo`} />
                  )}
                </div>
              </div>
            </div>
          )}

          {error && <p className="text-sm text-destructive">{error}</p>}
        </CardContent>

        <CardFooter className="flex justify-between px-10 pb-10 pt-6 bg-transparent border-t-0">
          {step > 1 ? (
            <Button variant="outline" onClick={() => setStep((s) => s - 1)}>Back</Button>
          ) : <div />}
          {step < STEPS.length ? (
            <Button onClick={() => setStep((s) => s + 1)}>Continue</Button>
          ) : (
            <Button onClick={handleFinish} disabled={loading}>
              {loading ? 'Saving…' : 'Confirm and go to dashboard'}
            </Button>
          )}
        </CardFooter>
      </Card>
    </div>
  )
}

function Field({ label, id, required, children }: { label: string; id: string; required?: boolean; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}{required && <span className="text-destructive ml-0.5">*</span>}</Label>
      {children}
    </div>
  )
}

function ReviewItem({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-[11px] text-[var(--text-muted)] uppercase tracking-[0.06em]">{label}</p>
      <p className="text-sm font-medium mt-0.5 text-[var(--text-primary)]">{value}</p>
    </div>
  )
}
