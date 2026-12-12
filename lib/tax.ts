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
