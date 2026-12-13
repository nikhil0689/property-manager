'use client'

import { useState, useEffect, useMemo } from 'react'
import { createClient } from '@/lib/supabase/client'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { INCOME_CATEGORIES, EXPENSE_CATEGORIES_USER, type Transaction, type TransactionType, type TransactionCategory, type EntryStyle } from '@/lib/types'
import { currentYear } from '@/lib/format'
import { useViewOnly } from '@/components/view-only'

export interface QuickAddConfig {
  type?: TransactionType
  category?: TransactionCategory
  year?: number
  month?: number
}

interface Props {
  open: boolean
  propertyId: string
  initialConfig?: QuickAddConfig
  editTransaction?: Transaction
  onClose: () => void
  onSuccess: () => void
  // Shown as a Delete button while editing (the transactions page asks to confirm first)
  onDelete?: () => void
}

function todayStr(): string {
  return new Date().toISOString().split('T')[0]
}

function monthFirstStr(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, '0')}-01`
}

export function QuickAddDialog({ open, propertyId, initialConfig, editTransaction, onClose, onSuccess, onDelete }: Props) {
  const { blockIfDemo } = useViewOnly()
  const supabase = createClient()
  const isEditing = !!editTransaction

  const [type, setType]               = useState<TransactionType>(initialConfig?.type ?? 'income')
  const [category, setCategory]       = useState<TransactionCategory>(initialConfig?.category ?? 'rental_income')
  const [amount, setAmount]           = useState('')
  const [entryStyle, setEntryStyle]   = useState<EntryStyle>('dated')
  const [date, setDate]               = useState(
    initialConfig?.month && initialConfig?.year
      ? monthFirstStr(initialConfig.year, initialConfig.month)
      : todayStr()
  )
  const [year, setYear]               = useState(String(initialConfig?.year ?? currentYear()))
  const [notes, setNotes]             = useState('')
  const [saving, setSaving]           = useState(false)
  const [error, setError]             = useState<string | null>(null)

  // Effective year based on current entry style
  const effectiveYear = useMemo(() => {
    if (entryStyle === 'dated' && date) {
      return new Date(date + 'T12:00:00').getFullYear()
    }
    return parseInt(year) || currentYear()
  }, [entryStyle, date, year])

  const isCurrentYear = effectiveYear === currentYear()
  const isPastYear    = effectiveYear < currentYear()

  // When editing, show all categories for the type. When adding, filter by year.
  const baseExpenseCategories = isEditing
    ? EXPENSE_CATEGORIES_USER
    : isPastYear
      ? EXPENSE_CATEGORIES_USER.filter((c) => c.value !== 'extra_principal')
      : EXPENSE_CATEGORIES_USER

  const categories = type === 'income' ? INCOME_CATEGORIES : baseExpenseCategories

  // Reset category if it's no longer in the available list (new entry only)
  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    if (isEditing) return
    const available = (type === 'income' ? INCOME_CATEGORIES : baseExpenseCategories).map((c) => c.value)
    if (!available.includes(category)) {
      setCategory(available[0] as TransactionCategory)
    }
  }, [isPastYear, type]) // eslint-disable-line react-hooks/exhaustive-deps
  /* eslint-enable react-hooks/set-state-in-effect */

  // Reset state when dialog opens
  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    if (open) {
      if (editTransaction) {
        setType(editTransaction.type)
        setCategory(editTransaction.category)
        setAmount(String(editTransaction.amount))
        setEntryStyle(editTransaction.entry_style)
        setDate(editTransaction.date ?? todayStr())
        setYear(String(editTransaction.year))
        setNotes(editTransaction.notes ?? '')
      } else {
        setType(initialConfig?.type ?? 'income')
        setCategory(initialConfig?.category ?? 'rental_income')
        setAmount('')
        setEntryStyle('dated')
        setDate(
          initialConfig?.month && initialConfig?.year
            ? monthFirstStr(initialConfig.year, initialConfig.month)
            : todayStr()
        )
        setYear(String(initialConfig?.year ?? currentYear()))
        setNotes('')
      }
      setError(null)
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])
  /* eslint-enable react-hooks/set-state-in-effect */

  function handleTypeChange(t: TransactionType) {
    if (isEditing) return
    setType(t)
    if (t === 'income') {
      setCategory('rental_income')
    } else {
      const firstCat = (isPastYear
        ? EXPENSE_CATEGORIES_USER.filter((c) => c.value !== 'extra_principal')
        : EXPENSE_CATEGORIES_USER)[0]
      setCategory(firstCat.value)
    }
  }

  async function handleSave() {

    if (blockIfDemo()) return
    setError(null)
    const amt = parseFloat(amount)
    if (!amt || amt <= 0) { setError('Enter a valid amount.'); return }

    setSaving(true)
    try {
      let entryDate: string | null = null
      let entryMonth: number | null = null
      let entryYear: number

      if (entryStyle === 'dated') {
        entryDate = date
        const d = new Date(date + 'T12:00:00')
        entryYear = d.getFullYear()
        entryMonth = d.getMonth() + 1
      } else {
        entryYear = parseInt(year)
      }

      if (isEditing && editTransaction) {
        const { error: err } = await supabase.from('transactions').update({
          category,
          amount: amt,
          entry_style: entryStyle,
          date:        entryDate,
          year:        entryYear,
          month:       entryMonth,
          notes:       notes || null,
        }).eq('id', editTransaction.id)
        if (err) throw err
      } else {
        const { error: err } = await supabase.from('transactions').insert({
          property_id: propertyId,
          type,
          category,
          amount: amt,
          entry_style: entryStyle,
          date:        entryDate,
          year:        entryYear,
          month:       entryMonth,
          notes:       notes || null,
          auto_generated: false,
        })
        if (err) throw err
      }

      onSuccess()
      onClose()
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to save')
    } finally {
      setSaving(false)
    }
  }

  const thisYear = currentYear()
  const yearOptions = Array.from({ length: thisYear - 2015 + 1 }, (_, i) => thisYear - i)

  const showExtraPrincipalHint =
    !isEditing && type === 'expense' && category === 'extra_principal' && isCurrentYear

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose() }}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>{isEditing ? 'Edit Entry' : 'Add Entry'}</DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          {/* Type toggle — disabled when editing */}
          <div className="flex gap-2">
            <Button
              type="button" size="sm"
              variant={type === 'income' ? 'default' : 'outline'}
              onClick={() => handleTypeChange('income')}
              disabled={isEditing}
              className="flex-1"
            >
              Income
            </Button>
            <Button
              type="button" size="sm"
              variant={type === 'expense' ? 'default' : 'outline'}
              onClick={() => handleTypeChange('expense')}
              disabled={isEditing}
              className="flex-1"
            >
              Expense
            </Button>
          </div>

          {/* Category */}
          <div className="space-y-1.5">
            <Label className="text-xs text-[var(--text-secondary)]">Category</Label>
            <Select items={categories} value={category} onValueChange={(v) => setCategory(v as TransactionCategory)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent className="min-w-[220px]">
                {categories.map((c) => (
                  <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Amount */}
          <div className="space-y-1.5">
            <Label htmlFor="qa-amount" className="text-xs text-[var(--text-secondary)]">Amount ($)</Label>
            <Input
              id="qa-amount"
              type="number"
              step="0.01"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="0.00"
              autoFocus
            />
          </div>

          {/* Entry style toggle */}
          <div className="flex gap-2">
            <Button
              type="button" size="sm"
              variant={entryStyle === 'dated' ? 'default' : 'outline'}
              onClick={() => setEntryStyle('dated')}
              className="flex-1 text-xs"
            >
              Exact date
            </Button>
            <Button
              type="button" size="sm"
              variant={entryStyle === 'annual_lump' ? 'default' : 'outline'}
              onClick={() => setEntryStyle('annual_lump')}
              className="flex-1 text-xs"
            >
              Full year total
            </Button>
          </div>

          {/* Date or year */}
          {entryStyle === 'dated' ? (
            <div className="space-y-1.5">
              <Label htmlFor="qa-date" className="text-xs text-[var(--text-secondary)]">Date</Label>
              <Input
                id="qa-date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </div>
          ) : (
            <div className="space-y-1.5">
              <Label className="text-xs text-[var(--text-secondary)]">Year</Label>
              <Select value={year} onValueChange={(v) => setYear(v ?? '')}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {yearOptions.map((y) => (
                    <SelectItem key={y} value={String(y)}>{y}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          {/* Extra principal helper — current year only, new entries only */}
          {showExtraPrincipalHint && (
            <p className="text-xs text-[var(--text-secondary)] bg-[var(--bg-elevated)] border border-[var(--border)] rounded-lg px-3 py-2 leading-relaxed">
              Tracking extra payments mid-year. This will be verified automatically when you enter your {effectiveYear} 1098 in January {effectiveYear + 1}.
            </p>
          )}

          {/* Notes */}
          <div className="space-y-1.5">
            <Label htmlFor="qa-notes" className="text-xs text-[var(--text-secondary)]">Notes <span className="text-[var(--text-muted)]">(optional)</span></Label>
            <Input
              id="qa-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. April water bill"
            />
          </div>

          {error && <p className="text-sm text-destructive">{error}</p>}
        </div>

        <DialogFooter>
          {isEditing && onDelete && (
            <Button variant="destructive" onClick={onDelete} className="sm:mr-auto">Delete</Button>
          )}
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={handleSave} disabled={saving}>
            {saving ? 'Saving…' : isEditing ? 'Save changes' : 'Save'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
