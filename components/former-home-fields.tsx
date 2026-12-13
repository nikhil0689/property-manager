'use client'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import type { FieldErrors } from '@/lib/onboarding'

export interface FormerHomeValue {
  formerHome: boolean
  rentalStartDate: string
  valueAtConversion: string
}

// "This was my home": for owners renting out a home they lived in first. Used at
// setup and in Settings.
export function FormerHomeFields({ value, onChange, errors = {} }: {
  value: FormerHomeValue
  onChange: (patch: Partial<FormerHomeValue>) => void
  errors?: FieldErrors
}) {
  return (
    <div className="space-y-3">
      <div className="space-y-2">
        <Label>Did you live here before renting it out?</Label>
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" variant={!value.formerHome ? 'default' : 'outline'} onClick={() => onChange({ formerHome: false })}>
            Bought it as a rental
          </Button>
          <Button type="button" size="sm" variant={value.formerHome ? 'default' : 'outline'} onClick={() => onChange({ formerHome: true })}>
            This was my home
          </Button>
        </div>
      </div>
      {value.formerHome && (
        <div className="rounded-lg border border-[var(--border)] bg-[var(--bg-elevated)] p-3 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="rentalStartDate">Date it became a rental<span className="text-destructive ml-0.5">*</span></Label>
              <Input
                id="rentalStartDate" type="date" value={value.rentalStartDate}
                onChange={(e) => onChange({ rentalStartDate: e.target.value })}
                aria-invalid={!!errors.rentalStartDate}
              />
              {errors.rentalStartDate && <p className="text-xs text-destructive">{errors.rentalStartDate}</p>}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="valueAtConversion">Its value on that date</Label>
              <Input
                id="valueAtConversion" type="number" min="0" inputMode="decimal" placeholder="Optional"
                value={value.valueAtConversion}
                onChange={(e) => onChange({ valueAtConversion: e.target.value })}
                aria-invalid={!!errors.valueAtConversion}
              />
              {errors.valueAtConversion && <p className="text-xs text-destructive">{errors.valueAtConversion}</p>}
            </div>
          </div>
          <p className="text-xs text-[var(--text-muted)] leading-relaxed">
            Rent, expenses and returns count from this date. Depreciation starts here too, from this value or what
            you paid (with improvements), whichever is lower. An appraisal or a sale-price estimate from around then
            works; leave it blank to use what you paid. Sell Now also checks the home-sale tax exclusion for you.
          </p>
        </div>
      )}
    </div>
  )
}
