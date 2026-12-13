import type { Property, Transaction } from './types'
import { isFormerHome, rentalStartDate } from './former-home'

// Residential rental property: straight line over 27.5 years, mid-month convention.
// Land is never depreciated, so only the building's share of the cost counts.

export const RESIDENTIAL_LIFE_YEARS = 27.5
export const DEFAULT_BUILDING_PCT = 80

export interface DepreciableAsset {
  basis: number
  startYear: number
  startMonth: number   // month placed in service, 1–12
}

function parseDate(d: string): Date {
  return new Date(d.split('T')[0] + 'T12:00:00')
}

export function buildingPct(property: Pick<Property, 'building_pct'>): number {
  const pct = Number(property.building_pct)
  return pct > 0 && pct <= 100 ? pct : DEFAULT_BUILDING_PCT
}

/**
 * The home itself (building share of purchase price plus closing costs, which
 * are added to the cost basis) and each capital improvement, depreciated from
 * the month it was made.
 *
 * A former home starts on the rental date instead, from the lower of its cost
 * then (price, closing costs and improvements made while living there) and its
 * market value that day, building share only. Improvements made after it became
 * a rental are depreciated from their own month as usual.
 */
export function depreciableAssets(
  property: Pick<Property, 'purchase_price' | 'closing_costs' | 'purchase_date' | 'building_pct'>
    & Partial<Pick<Property, 'rental_start_date' | 'value_at_conversion'>>,
  capitalImprovements: Pick<Transaction, 'amount' | 'year' | 'month'>[] = [],
): DepreciableAsset[] {
  const pct = buildingPct(property) / 100
  const cost = Number(property.purchase_price) + Number(property.closing_costs ?? 0)
  const improvements = capitalImprovements
    .map((t) => ({ amount: Number(t.amount), year: t.year, month: t.month ?? 7 }))
    .filter((t) => t.amount > 0)

  if (isFormerHome(property)) {
    const rd = parseDate(rentalStartDate(property))
    const ry = rd.getFullYear(), rm = rd.getMonth() + 1
    const before = (t: { year: number; month: number }) => t.year < ry || (t.year === ry && t.month < rm)
    const costThen = cost + improvements.filter(before).reduce((s, t) => s + t.amount, 0)
    const value = Number(property.value_at_conversion)
    const basisThen = value > 0 ? Math.min(costThen, value) : costThen
    return [
      { basis: basisThen * pct, startYear: ry, startMonth: rm },
      ...improvements.filter((t) => !before(t)).map((t) => ({ basis: t.amount, startYear: t.year, startMonth: t.month })),
    ]
  }

  const pd = parseDate(property.purchase_date)
  return [
    { basis: cost * pct, startYear: pd.getFullYear(), startMonth: pd.getMonth() + 1 },
    ...improvements.map((t) => ({ basis: t.amount, startYear: t.year, startMonth: t.month })),
  ]
}

/** Depreciation for one asset in one calendar year. */
function assetYear(asset: DepreciableAsset, year: number, throughMonth = 12): number {
  const annual = asset.basis / RESIDENTIAL_LIFE_YEARS
  if (year < asset.startYear) return 0
  let months: number
  if (year === asset.startYear) {
    // Mid-month: the first month counts as half.
    months = Math.max(0, throughMonth - asset.startMonth + 0.5)
  } else {
    months = throughMonth
  }
  // Don't depreciate past the full basis.
  const before = accumulatedForAsset(asset, year - 1)
  return Math.max(0, Math.min(annual * (months / 12), asset.basis - before))
}

function accumulatedForAsset(asset: DepreciableAsset, throughYear: number): number {
  let total = 0
  const annual = asset.basis / RESIDENTIAL_LIFE_YEARS
  for (let y = asset.startYear; y <= throughYear; y++) {
    const months = y === asset.startYear ? 12.5 - asset.startMonth : 12
    total = Math.min(asset.basis, total + annual * (months / 12))
  }
  return total
}

export function depreciationForYear(assets: DepreciableAsset[], year: number, throughMonth = 12): number {
  return assets.reduce((s, a) => s + assetYear(a, year, throughMonth), 0)
}

/** Accumulated depreciation through the end of `year` (or through `throughMonth` of that year). */
export function accumulatedDepreciation(assets: DepreciableAsset[], year: number, throughMonth = 12): number {
  return assets.reduce((s, a) => {
    if (year < a.startYear) return s
    const prior = accumulatedForAsset(a, year - 1)
    return s + Math.min(a.basis, prior + assetYear(a, year, throughMonth))
  }, 0)
}

export function totalDepreciableBasis(assets: DepreciableAsset[]): number {
  return assets.reduce((s, a) => s + a.basis, 0)
}
