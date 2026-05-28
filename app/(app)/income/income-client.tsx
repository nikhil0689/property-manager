'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Plus, Pencil, Trash2 } from 'lucide-react'
import { formatUSD, MONTHS } from '@/lib/format'
import type { Property, IncomeEntry } from '@/lib/types'

interface Props {
  property: Property
  entries: IncomeEntry[]
  year: number
  years: number[]
}

interface EntryForm {
  month: string
  amount: string
  notes: string
}

export function IncomeClient({ property, entries: initialEntries, year, years }: Props) {
  const [entries, setEntries] = useState(initialEntries)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editing, setEditing] = useState<IncomeEntry | null>(null)
  const [form, setForm] = useState<EntryForm>({ month: '1', amount: '', notes: '' })
  const [, startTransition] = useTransition()
  const router = useRouter()
  const supabase = createClient()

  function openCreate() {
    setEditing(null)
    setForm({ month: '1', amount: '', notes: '' })
    setDialogOpen(true)
  }

  function openEdit(entry: IncomeEntry) {
    setEditing(entry)
    setForm({ month: String(entry.month), amount: String(entry.amount), notes: entry.notes ?? '' })
    setDialogOpen(true)
  }

  async function handleSave() {
    const payload = {
      property_id: property.id,
      year,
      month: parseInt(form.month),
      amount: parseFloat(form.amount),
      notes: form.notes || null,
    }

    if (editing) {
      const { data } = await supabase.from('income_entries').update(payload).eq('id', editing.id).select().single()
      if (data) setEntries((es) => es.map((e) => (e.id === editing.id ? data as IncomeEntry : e)))
    } else {
      const { data } = await supabase.from('income_entries').insert(payload).select().single()
      if (data) setEntries((es) => [...es, data as IncomeEntry].sort((a, b) => a.month - b.month))
    }
    setDialogOpen(false)
  }

  async function handleDelete(id: string) {
    await supabase.from('income_entries').delete().eq('id', id)
    setEntries((es) => es.filter((e) => e.id !== id))
  }

  const total = entries.reduce((s, e) => s + e.amount, 0)

  const monthlyTotals: Record<number, number> = {}
  for (const e of entries) monthlyTotals[e.month] = (monthlyTotals[e.month] ?? 0) + e.amount

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Income</h1>
        <div className="flex items-center gap-3">
          <div className="flex gap-1">
            {years.map((y) => (
              <button
                key={y}
                onClick={() => startTransition(() => router.push(`/income?year=${y}`))}
                className={`px-3 py-1 rounded-md text-sm font-medium transition-colors ${
                  y === year ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-accent'
                }`}
              >
                {y}
              </button>
            ))}
          </div>
          <Button size="sm" onClick={openCreate}>
            <Plus className="h-4 w-4 mr-1" /> Add Entry
          </Button>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Income Entries — {year}</CardTitle>
        </CardHeader>
        <CardContent>
          {entries.length === 0 ? (
            <p className="text-sm text-muted-foreground py-4 text-center">No income entries for {year}.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Month</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                  <TableHead>Notes</TableHead>
                  <TableHead className="w-20" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {entries.map((e) => (
                  <TableRow key={e.id}>
                    <TableCell>{MONTHS[e.month - 1]}</TableCell>
                    <TableCell className="text-right font-medium">{formatUSD(e.amount)}</TableCell>
                    <TableCell className="text-muted-foreground text-sm">{e.notes ?? '—'}</TableCell>
                    <TableCell>
                      <div className="flex gap-1 justify-end">
                        <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => openEdit(e)}>
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive hover:text-destructive" onClick={() => handleDelete(e.id)}>
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
                <TableRow className="font-semibold border-t-2">
                  <TableCell>Total</TableCell>
                  <TableCell className="text-right">{formatUSD(total)}</TableCell>
                  <TableCell colSpan={2} />
                </TableRow>
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>{editing ? 'Edit Income Entry' : 'Add Income Entry'}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label>Month</Label>
              <Select value={form.month} onValueChange={(v) => setForm((f) => ({ ...f, month: v ?? '1' }))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {MONTHS.map((m, i) => (
                    <SelectItem key={i + 1} value={String(i + 1)}>{m}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Amount</Label>
              <Input
                type="number"
                value={form.amount}
                onChange={(e) => setForm((f) => ({ ...f, amount: e.target.value }))}
                placeholder="1500"
              />
            </div>
            <div className="space-y-1.5">
              <Label>Notes (optional)</Label>
              <Input
                value={form.notes}
                onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
                placeholder="Rent payment"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)}>Cancel</Button>
            <Button onClick={handleSave}>Save</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
