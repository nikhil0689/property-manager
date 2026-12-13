'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { generateMortgageTransactions } from '@/lib/mortgage-auto-gen'
import { computeMonthlyPI } from '@/lib/amortization'
import {
  validatePropertyStep, validateLoanStep, downPaymentFor, LOAN_TERM_OPTIONS,
  type FieldErrors,
} from '@/lib/onboarding'
import { Card, CardContent, CardHeader, CardTitle, CardFooter } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Separator } from '@/components/ui/separator'
import { FormerHomeFields } from '@/components/former-home-fields'
import { formatUSD } from '@/lib/format'
import type { Mortgage } from '@/lib/types'

interface FormData {
  name: string
  address: string
  purchasePrice: string
  purchaseDate: string
  hasLoan: boolean
  downPaymentMode: 'amount' | 'percent'
  downPaymentAmount: string
  downPaymentPct: string
  closingCosts: string
  formerHome: boolean
  rentalStartDate: string
  valueAtConversion: string
  originalBalance: string
  interestRate: string
  originationDate: string
  loanStartMonth: string
  loanStartYear: string
  termMonths: string
}

type StepId = 'property' | 'loan' | 'review'

const STEP_TITLES: Record<StepId, string> = {
  property: 'Property Details',
  loan:     'Loan Terms',
  review:   'Review & Confirm',
}

function monthName(m: number) {
  return new Date(2000, m - 1).toLocaleString('en-US', { month: 'long' })
}

function termLabel(months: string) {
  return LOAN_TERM_OPTIONS.find((o) => String(o.months) === months)?.label ?? `${Number(months) / 12} years`
}

export function OnboardingWizard({ userId }: { userId: string }) {
  const [stepIdx, setStepIdx] = useState(0)
  const [form, setForm] = useState<FormData>({
    name: '', address: '', purchasePrice: '', purchaseDate: '',
    hasLoan: true,
    downPaymentMode: 'amount', downPaymentAmount: '', downPaymentPct: '',
    closingCosts: '',
    formerHome: false, rentalStartDate: '', valueAtConversion: '',
    originalBalance: '', interestRate: '',
    originationDate: '',
    loanStartMonth: '1', loanStartYear: String(new Date().getFullYear()), termMonths: '360',
  })
  const [errors, setErrors] = useState<FieldErrors>({})
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const router = useRouter()
  const supabase = createClient()

  const steps: StepId[] = form.hasLoan ? ['property', 'loan', 'review'] : ['property', 'review']
  const step = steps[Math.min(stepIdx, steps.length - 1)]

  function set<K extends keyof FormData>(field: K, value: FormData[K]) {
    setForm((f) => ({ ...f, [field]: value }))
    if (errors[field as string] || (field.startsWith('downPayment') && errors.downPayment)) {
      setErrors((e) => {
        const next = { ...e }
        delete next[field as string]
        if (field.startsWith('downPayment')) delete next.downPayment
        return next
      })
    }
  }

  function goTo(id: StepId) {
    setErrors({})
    setStepIdx(steps.indexOf(id))
  }

  function errorsFor(id: StepId): FieldErrors {
    if (id === 'property') return validatePropertyStep(form)
    if (id === 'loan' && form.hasLoan) return validateLoanStep(form)
    return {}
  }

  function handleContinue() {
    const e = errorsFor(step)
    setErrors(e)
    if (Object.keys(e).length === 0) setStepIdx((i) => i + 1)
  }

  const purchasePriceNum = parseFloat(form.purchasePrice) || 0
  const downPaymentNum   = downPaymentFor(form, purchasePriceNum)
  const closingCostsNum  = parseFloat(form.closingCosts) || 0
  const totalCashToClose = downPaymentNum + closingCostsNum

  const computedPI = form.hasLoan && form.originalBalance && form.interestRate && form.termMonths
    ? computeMonthlyPI(
        parseFloat(form.originalBalance) || 0,
        (parseFloat(form.interestRate) || 0) / 100,
        parseInt(form.termMonths),
      )
    : null

  async function handleFinish() {
    // Check every step again, so nothing half-filled reaches the database.
    for (const id of steps) {
      const e = errorsFor(id)
      if (Object.keys(e).length > 0) {
        setErrors(e)
        setStepIdx(steps.indexOf(id))
        return
      }
    }

    setError(null)
    setLoading(true)
    let propertyId: string | null = null
    try {
      const { data: property, error: propErr } = await supabase
        .from('properties')
        .insert({
          owner_uid:      userId,
          name:           form.name.trim(),
          address:        form.address.trim() || null,
          purchase_price: purchasePriceNum,
          purchase_date:  form.purchaseDate,
          down_payment:   downPaymentNum,
          closing_costs:  closingCostsNum,
          // Sent only for a former home, so setup keeps working before migration 017 runs.
          ...(form.formerHome ? {
            rental_start_date:   form.rentalStartDate,
            value_at_conversion: parseFloat(form.valueAtConversion) || null,
          } : {}),
        })
        .select()
        .single()

      if (propErr || !property) throw propErr ?? new Error('Failed to create property')
      propertyId = property.id

      if (form.hasLoan) {
        const loan = {
          property_id:      property.id,
          original_balance: parseFloat(form.originalBalance),
          interest_rate:    (parseFloat(form.interestRate) || 0) / 100,
          term_months:      parseInt(form.termMonths),
          origination_date: form.originationDate || null,
          start_date:       `${form.loanStartYear}-${form.loanStartMonth.padStart(2, '0')}-01`,
        }
        const { data: mortgage, error: mortErr } = await supabase
          .from('mortgages')
          .insert(loan)
          .select()
          .single()

        if (mortErr || !mortgage) throw mortErr ?? new Error('Failed to save loan')

        // Monthly P&I entries up to today. If this fails, the dashboard fills them in on load.
        await generateMortgageTransactions(supabase, property.id, mortgage as Mortgage, form.formerHome ? form.rentalStartDate : null)
      }

      router.push(`/dashboard?propertyId=${property.id}`)
      router.refresh()
      // Leave the button disabled while the dashboard loads, so a second click can't add a copy.
    } catch (err: unknown) {
      // Don't leave a property without its loan behind; retrying would add a duplicate.
      if (propertyId) {
        await supabase.from('properties').delete().eq('id', propertyId)
      }
      console.error('Onboarding save failed', err)
      setError('We couldn’t save your property. Nothing was saved, so you can try again.')
      setLoading(false)
    }
  }

  const progress = ((stepIdx + 1) / steps.length) * 100

  return (
    <div className="w-full max-w-[480px]">
      {/* Progress bar */}
      <div className="mb-6">
        <div className="flex justify-between text-xs text-[var(--text-muted)] mb-2">
          <span>Step {stepIdx + 1} of {steps.length}</span>
          <span>{STEP_TITLES[step]}</span>
        </div>
        <div className="h-[3px] bg-[var(--bg-elevated)] rounded-full overflow-hidden">
          <div
            className="h-full bg-[var(--accent)] rounded-full transition-all duration-200"
            style={{ width: `${progress}%` }}
          />
        </div>
      </div>

      <Card className="rounded-2xl">
        <CardHeader className="px-6 sm:px-10 pt-8 sm:pt-10 pb-0 border-b-0">
          <p className="text-[12px] text-[var(--text-muted)] mb-1">Step {stepIdx + 1} of {steps.length}</p>
          <CardTitle className="text-[20px] font-semibold text-[var(--text-primary)]">{STEP_TITLES[step]}</CardTitle>
        </CardHeader>

        <CardContent className="px-6 sm:px-10 pt-6 pb-0 space-y-4">

          {/* Step: Property Details */}
          {step === 'property' && (
            <>
              <Field label="Property nickname" id="name" required error={errors.name}>
                <Input id="name" value={form.name} onChange={(e) => set('name', e.target.value)} placeholder="e.g. 123 Maple St" aria-invalid={!!errors.name} />
              </Field>
              <Field label="Address" id="address">
                <Input id="address" value={form.address} onChange={(e) => set('address', e.target.value)} placeholder="Optional" />
              </Field>
              <Field label="Purchase price" id="purchasePrice" required error={errors.purchasePrice}>
                <Input id="purchasePrice" type="number" min="0" inputMode="decimal" value={form.purchasePrice} onChange={(e) => set('purchasePrice', e.target.value)} placeholder="350000" aria-invalid={!!errors.purchasePrice} />
              </Field>
              <Field label="Purchase date" id="purchaseDate" required error={errors.purchaseDate}>
                <Input id="purchaseDate" type="date" value={form.purchaseDate} onChange={(e) => set('purchaseDate', e.target.value)} aria-invalid={!!errors.purchaseDate} />
              </Field>

              <div className="space-y-2">
                <Label>How did you pay for it?</Label>
                <div className="flex gap-2">
                  <Button type="button" size="sm" variant={form.hasLoan ? 'default' : 'outline'} onClick={() => set('hasLoan', true)}>With a mortgage</Button>
                  <Button type="button" size="sm" variant={!form.hasLoan ? 'default' : 'outline'} onClick={() => set('hasLoan', false)}>Paid cash</Button>
                </div>
              </div>

              {form.hasLoan ? (
                <div className="space-y-2">
                  <Label>Down payment<span className="text-destructive ml-0.5">*</span></Label>
                  <div className="flex gap-2">
                    <Button type="button" size="sm" variant={form.downPaymentMode === 'amount' ? 'default' : 'outline'} onClick={() => set('downPaymentMode', 'amount')}>$ Amount</Button>
                    <Button type="button" size="sm" variant={form.downPaymentMode === 'percent' ? 'default' : 'outline'} onClick={() => set('downPaymentMode', 'percent')}>% Percent</Button>
                  </div>
                  {form.downPaymentMode === 'amount' ? (
                    <Input type="number" min="0" inputMode="decimal" value={form.downPaymentAmount} onChange={(e) => set('downPaymentAmount', e.target.value)} placeholder="17500" aria-invalid={!!errors.downPayment} />
                  ) : (
                    <div className="flex items-center gap-2">
                      <Input type="number" min="0" max="99" inputMode="decimal" value={form.downPaymentPct} onChange={(e) => set('downPaymentPct', e.target.value)} placeholder="5" disabled={purchasePriceNum === 0} aria-invalid={!!errors.downPayment} />
                      <span className="text-sm text-muted-foreground shrink-0">% of purchase price</span>
                    </div>
                  )}
                  {form.downPaymentMode === 'percent' && downPaymentNum > 0 && (
                    <p className="text-sm text-muted-foreground">Down payment: <strong>{formatUSD(downPaymentNum)}</strong></p>
                  )}
                  {errors.downPayment && <FieldError message={errors.downPayment} />}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">
                  You paid the full {purchasePriceNum > 0 ? formatUSD(purchasePriceNum) : 'price'} yourself, so there&rsquo;s no loan to track.
                </p>
              )}

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label htmlFor="closingCosts">Closing costs</Label>
                  <button type="button" className="text-xs text-[var(--text-muted)] underline underline-offset-2 hover:text-[var(--text-primary)] transition-colors" onClick={() => set('closingCosts', '')}>Skip for now</button>
                </div>
                <Input id="closingCosts" type="number" min="0" inputMode="decimal" value={form.closingCosts} onChange={(e) => set('closingCosts', e.target.value)} placeholder="0" aria-invalid={!!errors.closingCosts} />
                {errors.closingCosts
                  ? <FieldError message={errors.closingCosts} />
                  : <p className="text-xs text-muted-foreground">Found on your Closing Disclosure. You can add this later.</p>}
              </div>

              <FormerHomeFields
                value={form}
                errors={errors}
                onChange={(patch) => {
                  setForm((f) => ({ ...f, ...patch }))
                  setErrors((e) => { const n = { ...e }; delete n.rentalStartDate; delete n.valueAtConversion; return n })
                }}
              />

              {(downPaymentNum > 0 || closingCostsNum > 0) && (
                <div className="rounded-lg border border-[var(--border)] p-3 bg-[var(--bg-elevated)] space-y-1">
                  <div className="flex justify-between text-sm"><span className="text-[var(--text-secondary)]">{form.hasLoan ? 'Down payment' : 'Purchase price'}</span><span className="text-[var(--text-primary)]">{formatUSD(downPaymentNum)}</span></div>
                  <div className="flex justify-between text-sm"><span className="text-[var(--text-secondary)]">Closing costs</span><span className="text-[var(--text-primary)]">{formatUSD(closingCostsNum)}</span></div>
                  <div className="flex justify-between text-sm font-semibold pt-1 border-t border-[var(--border-subtle)]"><span className="text-[var(--text-primary)]">Total cash to close</span><span className="text-[var(--accent)]">{formatUSD(totalCashToClose)}</span></div>
                </div>
              )}
            </>
          )}

          {/* Step: Loan Terms */}
          {step === 'loan' && (
            <>
              <Field label="Original loan amount" id="originalBalance" required error={errors.originalBalance}>
                <Input id="originalBalance" type="number" min="0" inputMode="decimal" value={form.originalBalance} onChange={(e) => set('originalBalance', e.target.value)} placeholder="280000" aria-invalid={!!errors.originalBalance} />
              </Field>
              <Field label="Annual interest rate (%)" id="interestRate" required error={errors.interestRate}>
                <Input id="interestRate" type="number" min="0" step="0.001" inputMode="decimal" value={form.interestRate} onChange={(e) => set('interestRate', e.target.value)} placeholder="6.5" aria-invalid={!!errors.interestRate} />
              </Field>
              <Field label="Origination date (actual closing date)" id="originationDate" required error={errors.originationDate}>
                <Input id="originationDate" type="date" value={form.originationDate} onChange={(e) => set('originationDate', e.target.value)} aria-invalid={!!errors.originationDate} />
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
                  <Input id="loanStartYear" type="number" inputMode="numeric" value={form.loanStartYear} onChange={(e) => set('loanStartYear', e.target.value)} placeholder="2022" aria-invalid={!!errors.loanStartYear} />
                </Field>
              </div>
              {errors.loanStartYear && <FieldError message={errors.loanStartYear} />}
              <Field label="Loan term" id="termMonths" required error={errors.termMonths}>
                <Select value={form.termMonths} onValueChange={(v) => set('termMonths', v ?? '360')}>
                  <SelectTrigger id="termMonths"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {LOAN_TERM_OPTIONS.map((o) => (
                      <SelectItem key={o.months} value={String(o.months)}>{o.label}</SelectItem>
                    ))}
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

          {/* Step: Review & Confirm */}
          {step === 'review' && (
            <div className="space-y-4">
              <p className="text-sm text-[var(--text-secondary)]">Review your details. You can update any of these later from Settings.</p>
              <div>
                <div className="flex items-center justify-between mb-2">
                  <p className="text-xs font-semibold uppercase tracking-[0.08em] text-[var(--text-secondary)]">Property</p>
                  <button type="button" onClick={() => goTo('property')} className="text-xs text-[var(--accent)] hover:underline">Edit</button>
                </div>
                <div className="grid grid-cols-2 gap-x-4 gap-y-2">
                  <ReviewItem label="Nickname" value={form.name || '—'} />
                  <ReviewItem label="Address" value={form.address || '—'} />
                  <ReviewItem label="Purchase Price" value={purchasePriceNum ? formatUSD(purchasePriceNum) : '—'} />
                  <ReviewItem label="Purchase Date" value={form.purchaseDate || '—'} />
                  {form.hasLoan
                    ? <ReviewItem label="Down Payment" value={formatUSD(downPaymentNum)} />
                    : <ReviewItem label="Paid" value="Cash, no loan" />}
                  <ReviewItem label="Closing Costs" value={closingCostsNum ? formatUSD(closingCostsNum) : 'Not entered'} />
                  {form.formerHome && <ReviewItem label="Became a Rental" value={form.rentalStartDate || '—'} />}
                  {form.formerHome && <ReviewItem label="Value Then" value={form.valueAtConversion ? formatUSD(parseFloat(form.valueAtConversion)) : 'Not entered'} />}
                </div>
              </div>
              {form.hasLoan && (
                <>
                  <Separator />
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <p className="text-xs font-semibold uppercase tracking-[0.08em] text-[var(--text-secondary)]">Loan</p>
                      <button type="button" onClick={() => goTo('loan')} className="text-xs text-[var(--accent)] hover:underline">Edit</button>
                    </div>
                    <div className="grid grid-cols-2 gap-x-4 gap-y-2">
                      <ReviewItem label="Original Balance" value={form.originalBalance ? formatUSD(parseFloat(form.originalBalance)) : '—'} />
                      <ReviewItem label="Interest Rate" value={form.interestRate ? `${form.interestRate}%` : '—'} />
                      <ReviewItem label="Term" value={termLabel(form.termMonths)} />
                      <ReviewItem label="Origination Date" value={form.originationDate || 'Not entered'} />
                      <ReviewItem label="First Payment" value={`${monthName(parseInt(form.loanStartMonth))} ${form.loanStartYear}`} />
                      {computedPI !== null && isFinite(computedPI) && (
                        <ReviewItem label="Monthly P&I" value={`${formatUSD(computedPI)}/mo`} />
                      )}
                    </div>
                  </div>
                </>
              )}
            </div>
          )}

          {error && <p className="text-sm text-destructive">{error}</p>}
        </CardContent>

        <CardFooter className="flex justify-between px-6 sm:px-10 pb-8 sm:pb-10 pt-6 bg-transparent border-t-0">
          {stepIdx > 0 ? (
            <Button variant="outline" onClick={() => { setErrors({}); setStepIdx((i) => i - 1) }} disabled={loading}>Back</Button>
          ) : <div />}
          {step !== 'review' ? (
            <Button onClick={handleContinue}>Continue</Button>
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

function FieldError({ message }: { message: string }) {
  return <p className="text-xs text-destructive">{message}</p>
}

function Field({ label, id, required, error, children }: { label: string; id: string; required?: boolean; error?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}{required && <span className="text-destructive ml-0.5">*</span>}</Label>
      {children}
      {error && <FieldError message={error} />}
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
