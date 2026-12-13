// Federal long-term capital gains: top of the 0% bracket (taxable income).
// Source: IRS inflation adjustments as published each fall.
const ZERO_RATE_TOP: Record<number, { MFJ: number; single: number }> = {
  2024: { MFJ: 94050, single: 47025 },
  2025: { MFJ: 96700, single: 48350 },
  2026: { MFJ: 98900, single: 49450 },
}

export type FilingStatus = 'MFJ' | 'single'

/** 0% bracket ceiling for a tax year; years past the table use the latest known year. */
export function zeroRateCeiling(year: number, status: FilingStatus): number {
  const years = Object.keys(ZERO_RATE_TOP).map(Number).sort((a, b) => a - b)
  const y = years.filter((k) => k <= year).pop() ?? years[0]
  return ZERO_RATE_TOP[y][status]
}

/**
 * How much of the ordinary capital gain falls in the 0% bracket.
 * Ordinary income fills the brackets first, then unrecaptured §1250 gain
 * (depreciation recapture), then the rest of the gain.
 */
export function gainAtZeroRate(
  year: number,
  status: FilingStatus,
  taxableIncome: number,
  recapturedGain: number,
  remainingGain: number,
): number {
  const room = Math.max(0, zeroRateCeiling(year, status) - taxableIncome - recapturedGain)
  return Math.min(remainingGain, room)
}

// ── Federal brackets for a sale (taxable income) ─────────────────────────────
// Source: IRS Rev. Proc. 2025-32 (tax year 2026). Years past the table use the
// latest known year; update each fall.

type Brackets = { upTo: number; rate: number }[]

const ORDINARY: Record<number, { MFJ: Brackets; single: Brackets }> = {
  2026: {
    single: [
      { upTo: 12400, rate: 0.10 }, { upTo: 50400, rate: 0.12 }, { upTo: 105700, rate: 0.22 },
      { upTo: 201775, rate: 0.24 }, { upTo: 256225, rate: 0.32 }, { upTo: 640600, rate: 0.35 },
      { upTo: Infinity, rate: 0.37 },
    ],
    MFJ: [
      { upTo: 24800, rate: 0.10 }, { upTo: 100800, rate: 0.12 }, { upTo: 211400, rate: 0.22 },
      { upTo: 403550, rate: 0.24 }, { upTo: 512450, rate: 0.32 }, { upTo: 768700, rate: 0.35 },
      { upTo: Infinity, rate: 0.37 },
    ],
  },
}

// Top of the 15% long-term capital gains bracket (20% above it).
const FIFTEEN_RATE_TOP: Record<number, { MFJ: number; single: number }> = {
  2026: { MFJ: 613700, single: 545500 },
}

const STANDARD_DEDUCTION: Record<number, { MFJ: number; single: number }> = {
  2026: { MFJ: 32200, single: 16100 },
}

// Net investment income tax: 3.8% above these MAGI thresholds (not indexed).
export const NIIT_RATE = 0.038
export const NIIT_THRESHOLD = { MFJ: 250000, single: 200000 } as const

// Unrecaptured §1250 gain (depreciation taken) is taxed at ordinary rates, capped at 25%.
export const UNRECAPTURED_1250_CAP = 0.25

function forYear<T>(table: Record<number, T>, year: number): T {
  const years = Object.keys(table).map(Number).sort((a, b) => a - b)
  const y = years.filter((k) => k <= year).pop() ?? years[0]
  return table[y]
}

export function ordinaryBrackets(year: number, status: FilingStatus): Brackets {
  return forYear(ORDINARY, year)[status]
}
export function fifteenRateCeiling(year: number, status: FilingStatus): number {
  return forYear(FIFTEEN_RATE_TOP, year)[status]
}
export function standardDeduction(year: number, status: FilingStatus): number {
  return forYear(STANDARD_DEDUCTION, year)[status]
}

/** Tax on income between `from` and `to` (taxable income), each bracket's rate capped at `cap`. */
export function bracketTax(brackets: Brackets, from: number, to: number, cap = Infinity): number {
  let tax = 0, lower = 0
  for (const b of brackets) {
    const lo = Math.max(from, lower), hi = Math.min(to, b.upTo)
    if (hi > lo) tax += (hi - lo) * Math.min(b.rate, cap)
    lower = b.upTo
    if (lower >= to) break
  }
  return tax
}

/** The ordinary bracket rate at a given taxable income. */
export function marginalRate(year: number, status: FilingStatus, taxableIncome: number): number {
  for (const b of ordinaryBrackets(year, status)) if (taxableIncome < b.upTo) return b.rate
  return 0.37
}
