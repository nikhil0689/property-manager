import { describe, it, expect } from 'vitest'
import { saleTax } from './sale-tax'
import { bracketTax, ordinaryBrackets } from './tax'

const base = { year: 2026, status: 'MFJ' as const, suspendedLosses: 0, stateRatePct: 0 }

describe('sale tax', () => {
  it('falls back to 25% / 15% when no income is entered', () => {
    const t = saleTax({ ...base, taxableIncome: 0, gain: 100000, depreciation: 60000, stateRatePct: 9.3 })
    expect(t.incomeEntered).toBe(false)
    expect(t.recaptureTax).toBeCloseTo(15000, 6)
    expect(t.capitalGainsTax).toBeCloseTo(6000, 6)
    expect(t.niit).toBe(0)
    expect(t.stateTax).toBeCloseTo(9300, 6)
  })

  it('taxes depreciation at the owner\'s bracket, capped at 25%', () => {
    // MFJ $150k taxable: 22% bracket up to $211,400, then 24%
    const t = saleTax({ ...base, taxableIncome: 150000, gain: 76000, depreciation: 123000 })
    expect(t.recaptured).toBe(76000)
    expect(t.remaining).toBe(0)
    expect(t.recaptureTax).toBeCloseTo(61400 * 0.22 + 14600 * 0.24, 6)
    // $400k income: 24% then 32% capped at 25%
    const hi = saleTax({ ...base, taxableIncome: 400000, gain: 50000, depreciation: 123000 })
    expect(hi.recaptureTax).toBeCloseTo(3550 * 0.24 + 46450 * 0.25, 6)
  })

  it('stacks the capital gain on top: 0%, 15%, 20%', () => {
    const low = saleTax({ ...base, taxableIncome: 50000, gain: 80000, depreciation: 20000 })
    // ordinary 50k + 20k recapture = 70k; 0% room to 98,900 → 28,900 at 0%
    expect(low.gainAt0).toBeCloseTo(28900, 6)
    expect(low.gainAt15).toBeCloseTo(31100, 6)
    const high = saleTax({ ...base, taxableIncome: 600000, gain: 100000, depreciation: 0 })
    expect(high.gainAt15).toBeCloseTo(13700, 6)
    expect(high.gainAt20).toBeCloseTo(86300, 6)
  })

  it('adds the 3.8% tax above $250k married', () => {
    // MAGI ≈ 230,000 + 32,200 = 262,200 before; after = 312,200 → 3.8% on min(50k, 62,200)
    const t = saleTax({ ...base, taxableIncome: 230000, gain: 50000, depreciation: 50000 })
    expect(t.niit).toBeCloseTo(0.038 * 50000, 6)
    const under = saleTax({ ...base, taxableIncome: 100000, gain: 50000, depreciation: 50000 })
    expect(under.niit).toBe(0)
  })

  it('lets released rental losses lower the tax', () => {
    const without = saleTax({ ...base, taxableIncome: 150000, gain: 76000, depreciation: 123000, stateRatePct: 9.3 })
    const withLosses = saleTax({ ...base, taxableIncome: 150000, gain: 76000, depreciation: 123000, stateRatePct: 9.3, suspendedLosses: 29000 })
    expect(withLosses.lossSavings).toBeCloseTo(bracketTax(ordinaryBrackets(2026, 'MFJ'), 121000, 150000), 6)
    expect(withLosses.lossSavings).toBeCloseTo(29000 * 0.22, 6)
    expect(withLosses.stateTax).toBeCloseTo((76000 - 29000) * 0.093, 6)
    expect(without.totalTax - withLosses.totalTax).toBeGreaterThan(9000)
  })

  it('owes nothing on a loss and never goes below zero', () => {
    expect(saleTax({ ...base, taxableIncome: 150000, gain: -5000, depreciation: 60000 }).totalTax).toBe(0)
    expect(saleTax({ ...base, taxableIncome: 150000, gain: 1000, depreciation: 60000, suspendedLosses: 50000 }).totalTax).toBe(0)
  })

  it('uses the owner\'s own rates when given', () => {
    const t = saleTax({ ...base, taxableIncome: 150000, gain: 100000, depreciation: 60000, custom: { recapturePct: 22, cgPct: 15 } })
    expect(t.recaptureTax).toBeCloseTo(13200, 6)
    expect(t.capitalGainsTax).toBeCloseTo(6000, 6)
    expect(t.niit).toBe(0)
  })
})
