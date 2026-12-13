'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import { Pencil, AlertTriangle } from 'lucide-react'
import { formatUSD, formatPercent } from '@/lib/format'
import { generateMortgageTransactions } from '@/lib/mortgage-auto-gen'
import { LOAN_TERM_OPTIONS, validateFormerHome, type FieldErrors } from '@/lib/onboarding'
import { isFormerHome, rentalStartDate } from '@/lib/former-home'
import { FormerHomeFields } from '@/components/former-home-fields'
import { computeMonthlyPI } from '@/lib/amortization'
import type { Property, Mortgage } from '@/lib/types'
import { useViewOnly } from '@/components/view-only'
import { AccountCard } from './account-card'

interface Props {
  properties: Property[]
  property: Property
  mortgage: Mortgage | null
  email: string | null
}


export function SettingsClient({ properties, property: initialProperty, mortgage: initialMortgage, email }: Props) {
  const { blockIfDemo } = useViewOnly()
  const [property, setProperty] = useState(initialProperty)
  const [mortgage, setMortgage] = useState(initialMortgage)

  const [editingProp, setEditingProp] = useState(false)
  const [propForm, setPropForm] = useState({
    name:           property.name,
    address:        property.address ?? '',
    purchase_price: String(property.purchase_price),
    purchase_date:  property.purchase_date,
    down_payment:   String(property.down_payment),
    closing_costs:  String(property.closing_costs ?? 0),
    building_pct:   property.building_pct != null ? String(property.building_pct) : '',
    formerHome:        isFormerHome(property),
    rentalStartDate:   property.rental_start_date ?? '',
    valueAtConversion: property.value_at_conversion != null ? String(property.value_at_conversion) : '',
  })
  const [propSaving, setPropSaving] = useState(false)
  const [propErrors, setPropErrors] = useState<FieldErrors>({})

  const [editingMort, setEditingMort] = useState(false)
  const [mortForm, setMortForm] = useState({
    original_balance: String(mortgage?.original_balance ?? ''),
    interest_rate:    String(mortgage ? mortgage.interest_rate * 100 : ''),
    term_months:      String(mortgage?.term_months ?? '360'),
    origination_date: mortgage?.origination_date ?? '',
    start_date:       mortgage?.start_date ?? '',
  })
  const [mortSaving, setMortSaving] = useState(false)

  const [balanceForm, setBalanceForm] = useState({
    actual_balance:      mortgage?.actual_balance != null ? String(mortgage.actual_balance) : '',
    actual_balance_date: (mortgage?.actual_balance_date ?? '').slice(0, 7),
  })
  const [balanceSaving, setBalanceSaving] = useState(false)
  const [balanceError, setBalanceError] = useState<string | null>(null)

  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false)
  const [deleting, setDeleting] = useState(false)

  const router = useRouter()
  const supabase = createClient()

  async function savePropDetails() {

    if (blockIfDemo()) return
    const fhErrors = validateFormerHome({ ...propForm, purchaseDate: propForm.purchase_date })
    setPropErrors(fhErrors)
    if (Object.keys(fhErrors).length) return
    setPropSaving(true)
    // The rental-date fields go only when they're set or being cleared, so a
    // property that never used them saves fine before migration 017 runs.
    const hadFormer = isFormerHome(property)
    const formerFields = propForm.formerHome
      ? { rental_start_date: propForm.rentalStartDate, value_at_conversion: parseFloat(propForm.valueAtConversion) || null }
      : hadFormer ? { rental_start_date: null, value_at_conversion: null } : {}
    const { data, error: saveError } = await supabase
      .from('properties')
      .update({
        ...formerFields,
        name:           propForm.name,
        address:        propForm.address || null,
        purchase_price: parseFloat(propForm.purchase_price),
        purchase_date:  propForm.purchase_date,
        down_payment:   parseFloat(propForm.down_payment),
        closing_costs:  parseFloat(propForm.closing_costs) || 0,
        building_pct:   parseBuildingPct(propForm.building_pct),
      })
      .eq('id', property.id)
      .select()
      .single()
    if (saveError) setPropErrors({ save: 'We couldn’t save these changes. Please try again.' })
    if (data) {
      const saved = data as Property
      // The loan's monthly payments count from the rental date, so redo them if it changed.
      const startChanged = (isFormerHome(saved) ? rentalStartDate(saved) : null) !== (hadFormer ? rentalStartDate(property) : null)
      if (mortgage && startChanged) {
        await generateMortgageTransactions(supabase, property.id, mortgage, isFormerHome(saved) ? rentalStartDate(saved) : null)
      }
      setProperty(saved)
      setEditingProp(false)
      router.refresh()
    }
    setPropSaving(false)
  }

  async function saveMortgageTerms() {

    if (blockIfDemo()) return
    if (!mortgage) return
    setMortSaving(true)
    const balance = parseFloat(mortForm.original_balance) || 0
    const rate    = (parseFloat(mortForm.interest_rate) || 0) / 100
    const term    = parseInt(mortForm.term_months) || 360

    const { data } = await supabase
      .from('mortgages')
      .update({
        original_balance: balance,
        interest_rate:    rate,
        term_months:      term,
        origination_date: mortForm.origination_date || null,
        start_date:       mortForm.start_date,
      })
      .eq('id', mortgage.id)
      .select()
      .single()
    if (data) {
      setMortgage(data as Mortgage)
      setEditingMort(false)
      await generateMortgageTransactions(supabase, mortgage.property_id, data as Mortgage, isFormerHome(property) ? rentalStartDate(property) : null)
      router.refresh()
    }
    setMortSaving(false)
  }

  async function saveActualBalance(clear = false) {

    if (blockIfDemo()) return
    if (!mortgage) return
    setBalanceError(null)
    const amount = parseFloat(balanceForm.actual_balance.replace(/[^0-9.]/g, ''))
    if (!clear && (!(amount >= 0) || !balanceForm.actual_balance_date)) {
      setBalanceError('Enter the balance and the month of the statement.')
      return
    }
    setBalanceSaving(true)
    const { data, error } = await supabase
      .from('mortgages')
      .update({
        actual_balance:      clear ? null : amount,
        actual_balance_date: clear ? null : `${balanceForm.actual_balance_date}-01`,
      })
      .eq('id', mortgage.id)
      .select()
      .single()
    if (error || !data) {
      setBalanceError('Could not save. Try again.')
    } else {
      setMortgage(data as Mortgage)
      if (clear) setBalanceForm({ actual_balance: '', actual_balance_date: '' })
      router.refresh()
    }
    setBalanceSaving(false)
  }

  async function deleteProperty() {

    if (blockIfDemo()) { setDeleteDialogOpen(false); return }
    setDeleting(true)
    await supabase.from('properties').delete().eq('id', property.id)
    const remaining = properties.filter((p) => p.id !== property.id)
    if (remaining.length > 0) {
      router.push(`/dashboard?propertyId=${remaining[0].id}`)
    } else {
      router.push('/onboarding')
    }
    router.refresh()
  }

  const computedPI = mortForm.original_balance && mortForm.interest_rate && mortForm.term_months
    ? computeMonthlyPI(
        parseFloat(mortForm.original_balance) || 0,
        (parseFloat(mortForm.interest_rate) || 0) / 100,
        parseInt(mortForm.term_months) || 360,
      )
    : null

  const displayPI = mortgage
    ? computeMonthlyPI(mortgage.original_balance, mortgage.interest_rate, mortgage.term_months)
    : null

  return (
    <div className="px-4 pt-4 pb-6 md:px-6 md:pt-6 lg:px-10 lg:pt-8 space-y-6 md:space-y-8 max-w-3xl">
      <h1 className="text-[20px] md:text-2xl font-bold text-[var(--text-primary)]">Settings</h1>

      {/* Property Details */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle className="text-sm md:text-base text-[var(--text-primary)]">Property Details</CardTitle>
          <Button variant="outline" size="sm" onClick={() => setEditingProp(!editingProp)}>
            <Pencil className="h-3.5 w-3.5 mr-1" /> {editingProp ? 'Cancel' : 'Edit'}
          </Button>
        </CardHeader>
        <CardContent>
          {editingProp ? (
            <div className="space-y-4">
              <Field label="Nickname"><Input value={propForm.name} onChange={(e) => setPropForm((f) => ({ ...f, name: e.target.value }))} /></Field>
              <Field label="Address"><Input value={propForm.address} onChange={(e) => setPropForm((f) => ({ ...f, address: e.target.value }))} placeholder="Optional" /></Field>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Field label="Purchase Price"><Input type="number" value={propForm.purchase_price} onChange={(e) => setPropForm((f) => ({ ...f, purchase_price: e.target.value }))} /></Field>
                <Field label="Purchase Date"><Input type="date" value={propForm.purchase_date} onChange={(e) => setPropForm((f) => ({ ...f, purchase_date: e.target.value }))} /></Field>
                <Field label="Down Payment"><Input type="number" value={propForm.down_payment} onChange={(e) => setPropForm((f) => ({ ...f, down_payment: e.target.value }))} /></Field>
                <Field label="Closing Costs"><Input type="number" value={propForm.closing_costs} onChange={(e) => setPropForm((f) => ({ ...f, closing_costs: e.target.value }))} /></Field>
                <Field label="Building share of price (%)">
                  <Input type="number" step="0.1" min="1" max="100" value={propForm.building_pct} placeholder="80" onChange={(e) => setPropForm((f) => ({ ...f, building_pct: e.target.value }))} />
                </Field>
              </div>
              <p className="text-xs text-[var(--text-muted)]">
                Building share is used for depreciation, since land isn&apos;t depreciated. Your county tax bill lists land and
                improvement values: improvements ÷ (land + improvements). Leave blank to use 80%.
              </p>
              <FormerHomeFields
                value={propForm}
                errors={propErrors}
                onChange={(patch) => { setPropForm((f) => ({ ...f, ...patch })); setPropErrors({}) }}
              />
              {propErrors.save && <p className="text-xs text-destructive">{propErrors.save}</p>}
              <Button onClick={savePropDetails} disabled={propSaving}>{propSaving ? 'Saving…' : 'Save Changes'}</Button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <InfoItem label="Nickname" value={property.name} />
              <InfoItem label="Address" value={property.address ?? '—'} />
              <InfoItem label="Purchase Price" value={formatUSD(property.purchase_price)} />
              <InfoItem label="Purchase Date" value={property.purchase_date} />
              <InfoItem label="Down Payment" value={formatUSD(property.down_payment)} />
              <InfoItem label="Closing Costs" value={property.closing_costs ? formatUSD(property.closing_costs) : '—'} />
              <InfoItem label="Building Share" value={property.building_pct != null ? `${property.building_pct}%` : '80% (default)'} />
              <InfoItem label="Lived Here First" value={isFormerHome(property) ? `Yes, a rental since ${rentalStartDate(property)}` : 'No, bought as a rental'} />
              {isFormerHome(property) && (
                <InfoItem label="Value When It Became a Rental" value={property.value_at_conversion ? formatUSD(Number(property.value_at_conversion)) : 'Not entered (uses cost)'} />
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Loan Details */}
      {mortgage && (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle className="text-sm md:text-base text-[var(--text-primary)]">Loan Details</CardTitle>
            <Button variant="outline" size="sm" onClick={() => setEditingMort(!editingMort)}>
              <Pencil className="h-3.5 w-3.5 mr-1" /> {editingMort ? 'Cancel' : 'Edit'}
            </Button>
          </CardHeader>
          <CardContent>
            {editingMort ? (
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <Field label="Original Balance"><Input type="number" value={mortForm.original_balance} onChange={(e) => setMortForm((f) => ({ ...f, original_balance: e.target.value }))} /></Field>
                  <Field label="Interest Rate (%)"><Input type="number" step="0.001" value={mortForm.interest_rate} onChange={(e) => setMortForm((f) => ({ ...f, interest_rate: e.target.value }))} /></Field>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <Field label="Loan Term">
                    <Select value={mortForm.term_months} onValueChange={(v) => setMortForm((f) => ({ ...f, term_months: v ?? '360' }))}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {LOAN_TERM_OPTIONS.map((o) => (
                          <SelectItem key={o.months} value={String(o.months)}>{o.label}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </Field>
                  <Field label="Origination Date"><Input type="date" value={mortForm.origination_date} onChange={(e) => setMortForm((f) => ({ ...f, origination_date: e.target.value }))} /></Field>
                </div>
                <Field label="First Payment Date"><Input type="date" value={mortForm.start_date} onChange={(e) => setMortForm((f) => ({ ...f, start_date: e.target.value }))} /></Field>
                {computedPI !== null && isFinite(computedPI) && (
                  <div className="rounded-lg border border-[var(--border)] p-3 bg-[var(--bg-elevated)]">
                    <div className="flex justify-between text-sm">
                      <span className="text-[var(--text-secondary)]">Computed P&I</span>
                      <span className="font-semibold text-[var(--accent)]">{formatUSD(computedPI)}/mo</span>
                    </div>
                  </div>
                )}
                <p className="text-xs text-[var(--text-muted)]">Saving will recompute the amortization schedule.</p>
                <Button onClick={saveMortgageTerms} disabled={mortSaving}>{mortSaving ? 'Saving…' : 'Save Changes'}</Button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <InfoItem label="Original Balance" value={formatUSD(mortgage.original_balance)} />
                <InfoItem label="Interest Rate" value={formatPercent(mortgage.interest_rate * 100)} />
                <InfoItem label="Term" value={`${mortgage.term_months / 12} years`} />
                <InfoItem label="Origination Date" value={mortgage.origination_date ?? '—'} />
                <InfoItem label="First Payment Date" value={mortgage.start_date} />
                {displayPI !== null && isFinite(displayPI) && (
                  <InfoItem label="Monthly P&I" value={`${formatUSD(displayPI)}/mo`} />
                )}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Current loan balance */}
      {mortgage && (
        <Card>
          <CardHeader>
            <CardTitle className="text-sm md:text-base text-[var(--text-primary)]">Current Loan Balance</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-xs text-[var(--text-secondary)]">
              The app works out your balance from the loan terms and any extra principal you record. If you paid more
              than the required amount, or your lender rounds differently, enter the balance from your latest statement.
              Everything after that month is calculated from it.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field label="Balance on statement">
                <Input
                  type="text" inputMode="decimal" placeholder="e.g. 250,000.00"
                  value={balanceForm.actual_balance}
                  onChange={(e) => setBalanceForm((f) => ({ ...f, actual_balance: e.target.value }))}
                />
              </Field>
              <Field label="After the payment for (month)">
                <Input
                  type="month"
                  value={balanceForm.actual_balance_date}
                  onChange={(e) => setBalanceForm((f) => ({ ...f, actual_balance_date: e.target.value }))}
                />
              </Field>
            </div>
            {balanceError && <p className="text-xs text-[var(--negative)]">{balanceError}</p>}
            <div className="flex gap-2">
              <Button onClick={() => saveActualBalance(false)} disabled={balanceSaving}>{balanceSaving ? 'Saving…' : 'Save balance'}</Button>
              {mortgage.actual_balance != null && (
                <Button variant="outline" onClick={() => saveActualBalance(true)} disabled={balanceSaving}>Clear</Button>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Danger Zone */}
      <div className="rounded-xl border border-[var(--negative)]/30 bg-[var(--negative-soft)] p-6">
        <div className="flex items-center gap-2 mb-4">
          <AlertTriangle className="h-4 w-4 text-[var(--negative)]" />
          <h3 className="text-sm font-semibold text-[var(--negative)]">Danger Zone</h3>
        </div>
        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm font-medium text-[var(--text-primary)]">Delete this property</p>
            <p className="text-xs text-[var(--text-secondary)] mt-0.5">Permanently deletes the property and all associated loan data.</p>
          </div>
          <Button variant="destructive" size="sm" onClick={() => setDeleteDialogOpen(true)}>Delete</Button>
        </div>
      </div>

      <AccountCard email={email} />

      {/* Delete confirmation dialog */}
      <Dialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Delete property?</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-[var(--text-secondary)]">
            This will permanently delete <strong className="text-[var(--text-primary)]">{property.name}</strong> and all associated loan data. This cannot be undone.
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteDialogOpen(false)}>Cancel</Button>
            <Button variant="destructive" onClick={deleteProperty} disabled={deleting}>
              {deleting ? 'Deleting…' : 'Delete property'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

function parseBuildingPct(v: string): number | null {
  const n = parseFloat(v)
  return n > 0 && n <= 100 ? n : null
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label className="text-xs text-[var(--text-secondary)]">{label}</Label>
      {children}
    </div>
  )
}

function InfoItem({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-[11px] text-[var(--text-muted)] uppercase tracking-[0.06em]">{label}</p>
      <p className="text-sm font-medium mt-0.5 text-[var(--text-primary)]">{value}</p>
    </div>
  )
}
