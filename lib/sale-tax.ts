import {
  type FilingStatus, ordinaryBrackets, bracketTax, zeroRateCeiling, fifteenRateCeiling,
  standardDeduction, NIIT_RATE, NIIT_THRESHOLD, UNRECAPTURED_1250_CAP,
} from './tax'

// Tax on selling a rental, as the extra tax the sale adds to the owner's year.
//
// Gain = sale price − selling costs − adjusted basis (basis less depreciation).
// The part of the gain up to the depreciation taken is unrecaptured §1250 gain,
// taxed at the owner's ordinary rates but never above 25%. The rest is a long-term
// capital gain at 0/15/20%, stacked on top of ordinary income and the §1250 gain.
// Net investment income tax adds 3.8% when income is over $200k ($250k married).
// Rental losses that couldn't be deducted in past years (passive losses on Form
// 8582) are all released when the home is sold, and lower the tax.
// States tax the whole gain as ordinary income; one rate is used.
//
// Without an income figure the federal part falls back to 25% / 15% and no 3.8%.
//
// A former home can qualify for the home-sale exclusion (see lib/former-home.ts):
// up to `exclusion` of the capital gain above the depreciation is tax-free, for
// federal tax, the 3.8% and state tax. The depreciation part is still taxed.

export interface SaleTaxInput {
  year: number
  status: FilingStatus
  taxableIncome: number        // taxable income without the sale; 0 = not entered
  gain: number                 // taxable gain on the sale
  depreciation: number         // depreciation taken (allowed or allowable)
  suspendedLosses: number      // past rental losses released at sale
  stateRatePct: number         // applied to the gain less released losses
  custom?: { recapturePct: number; cgPct: number } | null   // the owner's own flat rates
  exclusion?: number           // home-sale exclusion available (0 = none)
}

export interface SaleTax {
  gain: number
  incomeEntered: boolean
  lossesUsed: number           // released losses counted
  recaptured: number           // §1250 portion of the gain
  excluded: number             // gain left out by the home-sale exclusion
  remaining: number            // capital gain above the depreciation
  recaptureTax: number
  recaptureRatePct: number     // effective rate on the §1250 portion
  gainAt0: number
  gainAt15: number
  gainAt20: number
  capitalGainsTax: number
  lossSavings: number          // federal tax saved on other income by released losses
  niit: number
  federalTax: number
  stateTax: number
  totalTax: number
}

const ZERO: SaleTax = {
  gain: 0, incomeEntered: false, lossesUsed: 0, recaptured: 0, excluded: 0, remaining: 0, recaptureTax: 0,
  recaptureRatePct: 0, gainAt0: 0, gainAt15: 0, gainAt20: 0, capitalGainsTax: 0, lossSavings: 0,
  niit: 0, federalTax: 0, stateTax: 0, totalTax: 0,
}

export function saleTax(input: SaleTaxInput): SaleTax {
  const gain = Math.max(0, input.gain)
  const losses = Math.max(0, input.suspendedLosses || 0)
  const income = Math.max(0, input.taxableIncome || 0)
  const incomeEntered = income > 0 && !input.custom
  if (gain <= 0) return { ...ZERO, gain: input.gain, incomeEntered }

  const recapturedGross = Math.min(Math.max(0, input.depreciation), gain)
  const excluded = Math.min(Math.max(0, input.exclusion ?? 0), gain - recapturedGross)
  const remainingGross = gain - recapturedGross - excluded
  const taxedGain = gain - excluded

  let recaptured: number, remaining: number, recaptureTax: number, capitalGainsTax: number
  let gainAt0 = 0, gainAt15 = 0, gainAt20 = 0, lossSavings = 0, niit = 0
  let lossesUsed: number

  if (incomeEntered) {
    // Released losses come off ordinary income first; any left over comes off the gain.
    const ordinaryAfter = Math.max(0, income - losses)
    const leftover = Math.max(0, losses - income)
    const brackets = ordinaryBrackets(input.year, input.status)
    lossSavings = bracketTax(brackets, ordinaryAfter, income)
    recaptured = Math.max(0, recapturedGross - leftover)
    remaining = Math.max(0, remainingGross - Math.max(0, leftover - recapturedGross))
    lossesUsed = Math.min(losses, income + taxedGain)

    recaptureTax = bracketTax(brackets, ordinaryAfter, ordinaryAfter + recaptured, UNRECAPTURED_1250_CAP)

    const start = ordinaryAfter + recaptured
    const zeroTop = zeroRateCeiling(input.year, input.status)
    const fifteenTop = fifteenRateCeiling(input.year, input.status)
    gainAt0 = Math.max(0, Math.min(start + remaining, zeroTop) - start)
    gainAt20 = Math.max(0, start + remaining - Math.max(start, fifteenTop))
    gainAt15 = remaining - gainAt0 - gainAt20
    capitalGainsTax = gainAt15 * 0.15 + gainAt20 * 0.20

    // MAGI is roughly taxable income plus the standard deduction.
    const magiBefore = income + standardDeduction(input.year, input.status)
    const magiAfter = magiBefore - losses + taxedGain
    const nii = Math.max(0, taxedGain - losses)
    niit = NIIT_RATE * Math.max(0, Math.min(nii, magiAfter - NIIT_THRESHOLD[input.status]))
  } else {
    // No income entered, or the owner's own rates: released losses come off the gain.
    lossesUsed = Math.min(losses, taxedGain)
    recaptured = Math.max(0, recapturedGross - losses)
    remaining = Math.max(0, remainingGross - Math.max(0, losses - recapturedGross))
    const rRate = input.custom ? input.custom.recapturePct / 100 : UNRECAPTURED_1250_CAP
    const cRate = input.custom ? input.custom.cgPct / 100 : 0.15
    recaptureTax = recaptured * rRate
    capitalGainsTax = remaining * cRate
    gainAt15 = remaining
  }

  const federalTax = Math.max(0, recaptureTax + capitalGainsTax + niit - lossSavings)
  const stateTax = Math.max(0, (taxedGain - losses) * Math.max(0, input.stateRatePct) / 100)

  return {
    gain, incomeEntered, lossesUsed, recaptured, excluded, remaining,
    recaptureTax, recaptureRatePct: recaptured > 0 ? (recaptureTax / recaptured) * 100 : 0,
    gainAt0, gainAt15, gainAt20, capitalGainsTax, lossSavings, niit,
    federalTax, stateTax, totalTax: federalTax + stateTax,
  }
}
