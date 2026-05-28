'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import { Badge } from '@/components/ui/badge'
import { Plus, Pencil } from 'lucide-react'
import { formatUSD } from '@/lib/format'
import type { Property, PropertyValuation, EscrowBalanceSnapshot } from '@/lib/types'

interface Props {
  property: Property
  valuations: PropertyValuation[]
  escrowSnapshots: EscrowBalanceSnapshot[]
  years: number[]
}

export function SettingsClient({ property: initialProperty, valuations: initialValuations, escrowSnapshots: initialEscrow, years }: Props) {
  const [property, setProperty] = useState(initialProperty)
  const [valuations, setValuations] = useState(initialValuations)
  const [escrow, setEscrow] = useState(initialEscrow)

  // Property editing
  const [editingProp, setEditingProp] = useState(false)
  const [propForm, setPropForm] = useState({
    name: property.name,
    address: property.address ?? '',
    purchase_price: String(property.purchase_price),
    purchase_date: property.purchase_date,
    down_payment: String(property.down_payment),
  })
  const [propSaving, setPropSaving] = useState(false)

  // Valuation dialog
  const [valDialogOpen, setValDialogOpen] = useState(false)
  const [valForm, setValForm] = useState({ year: '', estimated_value: '', source: '' })
  const [editingVal, setEditingVal] = useState<PropertyValuation | null>(null)

  // Escrow dialog
  const [escrowDialogOpen, setEscrowDialogOpen] = useState(false)
  const [escrowForm, setEscrowForm] = useState({ year: '', closing_balance: '' })
  const [editingEscrow, setEditingEscrow] = useState<EscrowBalanceSnapshot | null>(null)

  const router = useRouter()
  const supabase = createClient()

  async function savePropDetails() {
    setPropSaving(true)
    const { data } = await supabase
      .from('properties')
      .update({
        name: propForm.name,
        address: propForm.address || null,
        purchase_price: parseFloat(propForm.purchase_price),
        purchase_date: propForm.purchase_date,
        down_payment: parseFloat(propForm.down_payment),
      })
      .eq('id', property.id)
      .select()
      .single()
    if (data) {
      setProperty(data as Property)
      setEditingProp(false)
      router.refresh()
    }
    setPropSaving(false)
  }

  function openAddVal() {
    setEditingVal(null)
    setValForm({ year: '', estimated_value: '', source: '' })
    setValDialogOpen(true)
  }

  function openEditVal(v: PropertyValuation) {
    setEditingVal(v)
    setValForm({ year: String(v.year), estimated_value: String(v.estimated_value), source: v.source ?? '' })
    setValDialogOpen(true)
  }

  async function saveValuation() {
    const payload = {
      property_id: property.id,
      year: parseInt(valForm.year),
      estimated_value: parseFloat(valForm.estimated_value),
      source: valForm.source || null,
    }
    if (editingVal) {
      const { data } = await supabase.from('property_valuations').update(payload).eq('id', editingVal.id).select().single()
      if (data) setValuations((vs) => vs.map((v) => v.id === editingVal.id ? data as PropertyValuation : v))
    } else {
      const { data } = await supabase.from('property_valuations').insert(payload).select().single()
      if (data) setValuations((vs) => [...vs, data as PropertyValuation].sort((a, b) => a.year - b.year))
    }
    setValDialogOpen(false)
  }

  function openAddEscrow() {
    setEditingEscrow(null)
    setEscrowForm({ year: '', closing_balance: '' })
    setEscrowDialogOpen(true)
  }

  function openEditEscrow(e: EscrowBalanceSnapshot) {
    setEditingEscrow(e)
    setEscrowForm({ year: String(e.year), closing_balance: String(e.closing_balance) })
    setEscrowDialogOpen(true)
  }

  async function saveEscrow() {
    const payload = {
      property_id: property.id,
      year: parseInt(escrowForm.year),
      closing_balance: parseFloat(escrowForm.closing_balance),
    }
    if (editingEscrow) {
      const { data } = await supabase.from('escrow_balance_snapshots').update(payload).eq('id', editingEscrow.id).select().single()
      if (data) setEscrow((es) => es.map((e) => e.id === editingEscrow.id ? data as EscrowBalanceSnapshot : e))
    } else {
      const { data } = await supabase.from('escrow_balance_snapshots').insert(payload).select().single()
      if (data) setEscrow((es) => [...es, data as EscrowBalanceSnapshot].sort((a, b) => a.year - b.year))
    }
    setEscrowDialogOpen(false)
  }

  return (
    <div className="p-6 space-y-8 max-w-3xl">
      <h1 className="text-2xl font-bold">Settings</h1>

      {/* Property details */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle className="text-base">Property Details</CardTitle>
          <Button variant="outline" size="sm" onClick={() => setEditingProp(!editingProp)}>
            <Pencil className="h-3.5 w-3.5 mr-1" /> {editingProp ? 'Cancel' : 'Edit'}
          </Button>
        </CardHeader>
        <CardContent>
          {editingProp ? (
            <div className="space-y-4">
              <Field label="Nickname">
                <Input value={propForm.name} onChange={(e) => setPropForm((f) => ({ ...f, name: e.target.value }))} />
              </Field>
              <Field label="Address">
                <Input value={propForm.address} onChange={(e) => setPropForm((f) => ({ ...f, address: e.target.value }))} />
              </Field>
              <div className="grid grid-cols-2 gap-4">
                <Field label="Purchase Price">
                  <Input type="number" value={propForm.purchase_price} onChange={(e) => setPropForm((f) => ({ ...f, purchase_price: e.target.value }))} />
                </Field>
                <Field label="Down Payment">
                  <Input type="number" value={propForm.down_payment} onChange={(e) => setPropForm((f) => ({ ...f, down_payment: e.target.value }))} />
                </Field>
              </div>
              <Field label="Purchase Date">
                <Input type="date" value={propForm.purchase_date} onChange={(e) => setPropForm((f) => ({ ...f, purchase_date: e.target.value }))} />
              </Field>
              <Button onClick={savePropDetails} disabled={propSaving}>
                {propSaving ? 'Saving…' : 'Save Changes'}
              </Button>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-4 text-sm">
              <InfoItem label="Nickname" value={property.name} />
              <InfoItem label="Address" value={property.address ?? '—'} />
              <InfoItem label="Purchase Price" value={formatUSD(property.purchase_price)} />
              <InfoItem label="Down Payment" value={formatUSD(property.down_payment)} />
              <InfoItem label="Purchase Date" value={property.purchase_date} />
            </div>
          )}
        </CardContent>
      </Card>

      {/* Property valuations */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle className="text-base">Annual Property Valuations</CardTitle>
          <Button variant="outline" size="sm" onClick={openAddVal}>
            <Plus className="h-3.5 w-3.5 mr-1" /> Add Valuation
          </Button>
        </CardHeader>
        <CardContent>
          {valuations.length === 0 ? (
            <p className="text-sm text-muted-foreground">No valuations recorded. Add one per year for accurate equity tracking.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Year</TableHead>
                  <TableHead className="text-right">Estimated Value</TableHead>
                  <TableHead>Source</TableHead>
                  <TableHead className="w-12" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {valuations.map((v) => (
                  <TableRow key={v.id}>
                    <TableCell>{v.year}</TableCell>
                    <TableCell className="text-right font-medium">{formatUSD(v.estimated_value)}</TableCell>
                    <TableCell className="text-muted-foreground text-sm">{v.source ?? '—'}</TableCell>
                    <TableCell>
                      <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => openEditVal(v)}>
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {/* Escrow balances (informational only) */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle className="text-base flex items-center gap-2">
            Escrow Balance Log
            <Badge variant="secondary" className="text-xs">Informational only</Badge>
          </CardTitle>
          <Button variant="outline" size="sm" onClick={openAddEscrow}>
            <Plus className="h-3.5 w-3.5 mr-1" /> Add
          </Button>
        </CardHeader>
        <CardContent>
          <p className="text-xs text-muted-foreground mb-3">
            Escrow balance is NOT included in any equity calculation. Displayed for reference only.
          </p>
          {escrow.length === 0 ? (
            <p className="text-sm text-muted-foreground">No escrow balance snapshots.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Year</TableHead>
                  <TableHead className="text-right">Closing Balance</TableHead>
                  <TableHead className="w-12" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {escrow.map((e) => (
                  <TableRow key={e.id}>
                    <TableCell>{e.year}</TableCell>
                    <TableCell className="text-right">{formatUSD(e.closing_balance)}</TableCell>
                    <TableCell>
                      <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => openEditEscrow(e)}>
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {/* Valuation dialog */}
      <Dialog open={valDialogOpen} onOpenChange={setValDialogOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>{editingVal ? 'Edit Valuation' : 'Add Valuation'}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <Field label="Year">
              <Input type="number" value={valForm.year} onChange={(e) => setValForm((f) => ({ ...f, year: e.target.value }))} placeholder={String(new Date().getFullYear())} />
            </Field>
            <Field label="Estimated Value">
              <Input type="number" value={valForm.estimated_value} onChange={(e) => setValForm((f) => ({ ...f, estimated_value: e.target.value }))} />
            </Field>
            <Field label="Source">
              <Input value={valForm.source} onChange={(e) => setValForm((f) => ({ ...f, source: e.target.value }))} placeholder="Zillow, Appraisal, etc." />
            </Field>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setValDialogOpen(false)}>Cancel</Button>
            <Button onClick={saveValuation}>Save</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Escrow dialog */}
      <Dialog open={escrowDialogOpen} onOpenChange={setEscrowDialogOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>{editingEscrow ? 'Edit Escrow Balance' : 'Add Escrow Balance'}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <Field label="Year">
              <Input type="number" value={escrowForm.year} onChange={(e) => setEscrowForm((f) => ({ ...f, year: e.target.value }))} />
            </Field>
            <Field label="Closing Balance">
              <Input type="number" value={escrowForm.closing_balance} onChange={(e) => setEscrowForm((f) => ({ ...f, closing_balance: e.target.value }))} />
            </Field>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEscrowDialogOpen(false)}>Cancel</Button>
            <Button onClick={saveEscrow}>Save</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label>{label}</Label>
      {children}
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
