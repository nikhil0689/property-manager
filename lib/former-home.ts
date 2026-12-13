import type { Property } from './types'
import type { FilingStatus } from './tax'

// A home the owner lived in before renting it out. The rental starts on
// `rental_start_date`; before that it was their home, so rent, expenses, cash
// flow, returns and depreciation all count from the rental date. A home bought
// as a rental has no rental date, and everything counts from the purchase.

type Dates = Pick<Property, 'purchase_date'> & Partial<Pick<Property, 'rental_start_date'>>

function day(d: string): string {
  return (d ?? '').split('T')[0]
}

function parse(d: string): Date {
  return new Date(day(d) + 'T12:00:00')
}

/** True when the owner lived there first and the rental began after the purchase. */
export function isFormerHome(p: Dates): boolean {
  const r = p.rental_start_date ? day(p.rental_start_date) : ''
  return !!r && r > day(p.purchase_date)
}

/** The day the rental began: the rental date for a former home, otherwise the purchase date. */
export function rentalStartDate(p: Dates): string {
  return isFormerHome(p) ? day(p.rental_start_date as string) : day(p.purchase_date)
}

export function rentalStartYear(p: Dates): number {
  return parse(rentalStartDate(p)).getFullYear()
}

/** Month the rental began (1–12). */
export function rentalStartMonth(p: Dates): number {
  return parse(rentalStartDate(p)).getMonth() + 1
}

// ── Home-sale exclusion (IRC §121) ───────────────────────────────────────────
// Up to $250,000 of gain ($500,000 married filing jointly) is tax-free when the
// owner owned the home and lived in it for at least 2 of the 5 years before the
// sale. Depreciation taken after May 6, 1997 is never excluded: that part of the
// gain is still taxed as recapture.
//
// Gain is cut back for "nonqualified use", meaning rental years before the owner
// moved in. Here the owner lived there first and then rented, and rental time
// after the last day lived there doesn't count as nonqualified use, so there's
// no cut-back.

export const EXCLUSION_CAP: Record<FilingStatus, number> = { single: 250000, MFJ: 500000 }
const DAY = 24 * 3600 * 1000
const TWO_YEARS_DAYS = 730

export interface HomeSaleExclusion {
  eligible: boolean
  cap: number             // the most gain that can be excluded (0 if not eligible)
  daysLivedInWindow: number
  lastDayToSell: string   // last day a sale still qualifies (yyyy-mm-dd)
}

/**
 * Whether a sale on `saleDate` qualifies, for a home lived in from the purchase
 * until the rental began.
 */
export function homeSaleExclusion(p: Dates, saleDate: Date, status: FilingStatus): HomeSaleExclusion {
  const none = { eligible: false, cap: 0, daysLivedInWindow: 0, lastDayToSell: '' }
  if (!isFormerHome(p)) return none
  const livedFrom = parse(p.purchase_date)
  const livedTo = parse(rentalStartDate(p))
  const windowStart = new Date(saleDate)
  windowStart.setFullYear(windowStart.getFullYear() - 5)

  const from = Math.max(livedFrom.getTime(), windowStart.getTime())
  const to = Math.min(livedTo.getTime(), saleDate.getTime())
  const daysLivedInWindow = Math.max(0, Math.round((to - from) / DAY))

  // The window keeps 2 years of living there until 5 years after the start of
  // the last 2 years lived there (or never, if they lived there under 2 years).
  const livedDays = Math.round((livedTo.getTime() - livedFrom.getTime()) / DAY)
  let lastDayToSell = ''
  if (livedDays >= TWO_YEARS_DAYS) {
    const last = new Date(livedTo.getTime() - TWO_YEARS_DAYS * DAY)
    last.setFullYear(last.getFullYear() + 5)
    lastDayToSell = last.toISOString().slice(0, 10)
  }

  const eligible = daysLivedInWindow >= TWO_YEARS_DAYS
  return { eligible, cap: eligible ? EXCLUSION_CAP[status] : 0, daysLivedInWindow, lastDayToSell }
}
