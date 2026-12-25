'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import { Pencil, AlertTriangle } from 'lucide-react'
import { formatUSD } from '@/lib/format'
import { generateMortgageTransactions } from '@/lib/mortgage-auto-gen'
import { validateFormerHome, type FieldErrors } from '@/lib/onboarding'
import { isFormerHome, rentalStartDate } from '@/lib/former-home'
import { FormerHomeFields } from '@/components/former-home-fields'
import { loanHistory, loansOf, currentLoan, type LoanHistory } from '@/lib/loans'
import { LoanDetails } from './loan-details'
import type { Property, Mortgage } from '@/lib/types'
import { useViewOnly } from '@/components/view-only'
import { AccountCard } from './account-card'

interface Props {
  properties: Property[]
  property: Property
  mortgage: LoanHistory | null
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

  // A statement shows the loan you're paying now.
  const activeLoan = mortgage ? currentLoan(mortgage) : null

  const [balanceForm, setBalanceForm] = useState(() => ({
    actual_balance:      activeLoan?.actual_balance != null ? String(activeLoan.actual_balance) : '',
    actual_balance_date: (activeLoan?.actual_balance_date ?? '').slice(0, 7),
  }))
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

  function changeLoans(next: LoanHistory) {
    setMortgage(next)
    const loan = currentLoan(next)
    setBalanceForm({
      actual_balance:      loan.actual_balance != null ? String(loan.actual_balance) : '',
      actual_balance_date: (loan.actual_balance_date ?? '').slice(0, 7),
    })
  }

  async function saveActualBalance(clear = false) {

    if (blockIfDemo()) return
    if (!mortgage || !activeLoan) return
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
      .eq('id', activeLoan.id)
      .select()
      .single()
    if (error || !data) {
      setBalanceError('Could not save. Try again.')
    } else {
      setMortgage(loanHistory(loansOf(mortgage).map((l) => (l.id === activeLoan.id ? (data as Mortgage) : l))))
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
        <LoanDetails
          history={mortgage}
          rentalFrom={isFormerHome(property) ? rentalStartDate(property) : null}
          onChange={changeLoans}
        />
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
              {activeLoan?.actual_balance != null && (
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
