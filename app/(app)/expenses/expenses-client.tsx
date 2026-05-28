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
import { Badge } from '@/components/ui/badge'
import { Plus, Pencil, Trash2 } from 'lucide-react'
import { formatUSD, MONTHS } from '@/lib/format'
import { EXPENSE_CATEGORIES } from '@/lib/types'
import type { Property, ExpenseEntry, ExpenseCategory } from '@/lib/types'

interface Props {
  property: Property
  entries: ExpenseEntry[]
  year: number
  years: number[]
}

interface EntryForm {
  month: string
  category: ExpenseCategory
  amount: string
  notes: string
}

const DEFAULT_FORM: EntryForm = { month: '1', category: 'mortgage_pi', amount: '', notes: '' }

export function ExpensesClient({ property, entries: initialEntries, year, years }: Props) {
  const [entries, setEntries] = useState(initialEntries)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editing, setEditing] = useState<ExpenseEntry | null>(null)
  const [form, setForm] = useState<EntryForm>(DEFAULT_FORM)
  const [filterCategory, setFilterCategory] = useState<string>('all')
  const [, startTransition] = useTransition()
  const router = useRouter()
  const supabase = createClient()

  function openCreate() {
    setEditing(null)
    setForm(DEFAULT_FORM)
    setDialogOpen(true)
  }

  function openEdit(entry: ExpenseEntry) {
    setEditing(entry)
    setForm({ month: String(entry.month), category: entry.category, amount: String(entry.amount), notes: entry.notes ?? '' })
    setDialogOpen(true)
  }

  async function handleSave() {
    const payload = {
      property_id: property.id,
      year,
      month: parseInt(form.month),
      category: form.category,
      amount: parseFloat(form.amount),
      notes: form.notes || null,
    }

    if (editing) {
      const { data } = await supabase.from('expense_entries').update(payload).eq('id', editing.id).select().single()
      if (data) setEntries((es) => es.map((e) => (e.id === editing.id ? data as ExpenseEntry : e)))
    } else {
      const { data } = await supabase.from('expense_entries').insert(payload).select().single()
      if (data) setEntries((es) => [...es, data as ExpenseEntry].sort((a, b) => a.month - b.month))
    }
    setDialogOpen(false)
  }

  async function handleDelete(id: string) {
    await supabase.from('expense_entries').delete().eq('id', id)
    setEntries((es) => es.filter((e) => e.id !== id))
  }

  const filtered = filterCategory === 'all' ? entries : entries.filter((e) => e.category === filterCategory)

  const byCategory: Record<string, number> = {}
  for (const e of entries) {
    if (e.category !== 'extra_principal') {
      byCategory[e.category] = (byCategory[e.category] ?? 0) + e.amount
    }
  }
  const grandTotal = Object.values(byCategory).reduce((s, v) => s + v, 0)

  const categoryLabel = (cat: string) => EXPENSE_CATEGORIES.find((c) => c.value === cat)?.label ?? cat

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Expenses</h1>
        <div className="flex items-center gap-3">
          <div className="flex gap-1">
            {years.map((y) => (
              <button
                key={y}
                onClick={() => startTransition(() => router.push(`/expenses?year=${y}`))}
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

      {/* Category summary */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {EXPENSE_CATEGORIES
          .filter((c) => c.value !== 'extra_principal' && byCategory[c.value])
          .map((c) => (
            <Card key={c.value} className="cursor-pointer hover:border-primary/50 transition-colors" onClick={() => setFilterCategory(filterCategory === c.value ? 'all' : c.value)}>
              <CardContent className="pt-4 pb-3">
                <p className="text-xs text-muted-foreground leading-tight">{c.label}</p>
                <p className="font-semibold mt-0.5">{formatUSD(byCategory[c.value])}</p>
              </CardContent>
            </Card>
          ))
        }
      </div>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between pb-3">
          <CardTitle className="text-base">Expense Entries — {year}</CardTitle>
          <Select value={filterCategory} onValueChange={(v) => setFilterCategory(v ?? 'all')}>
            <SelectTrigger className="w-40 h-8 text-xs">
              <SelectValue placeholder="All categories" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All categories</SelectItem>
              {EXPENSE_CATEGORIES.map((c) => (
                <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </CardHeader>
        <CardContent>
          {filtered.length === 0 ? (
            <p className="text-sm text-muted-foreground py-4 text-center">No expense entries for {year}.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Month</TableHead>
                  <TableHead>Category</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                  <TableHead>Notes</TableHead>
                  <TableHead className="w-20" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((e) => (
                  <TableRow key={e.id}>
                    <TableCell>{MONTHS[e.month - 1]}</TableCell>
                    <TableCell>
                      <Badge variant="secondary" className="text-xs">{categoryLabel(e.category)}</Badge>
                    </TableCell>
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
                {filterCategory === 'all' && (
                  <TableRow className="font-semibold border-t-2">
                    <TableCell colSpan={2}>Total (excl. extra principal)</TableCell>
                    <TableCell className="text-right">{formatUSD(grandTotal)}</TableCell>
                    <TableCell colSpan={2} />
                  </TableRow>
                )}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>{editing ? 'Edit Expense' : 'Add Expense'}</DialogTitle>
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
              <Label>Category</Label>
              <Select value={form.category} onValueChange={(v) => setForm((f) => ({ ...f, category: v as ExpenseCategory }))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {EXPENSE_CATEGORIES.map((c) => (
                    <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>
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
                placeholder="250"
              />
            </div>
            <div className="space-y-1.5">
              <Label>Notes (optional)</Label>
              <Input
                value={form.notes}
                onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
                placeholder="HVAC repair"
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
