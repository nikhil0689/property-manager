import { describe, it, expect } from 'vitest'
import { depreciableAssets, depreciationForYear, accumulatedDepreciation, totalDepreciableBasis, buildingPct } from './depreciation'

const home = { purchase_price: 300000, closing_costs: 0, purchase_date: '2020-01-10', building_pct: null }

describe('depreciation', () => {
  it('defaults to 80% building and uses the entered share otherwise', () => {
    expect(buildingPct(home)).toBe(80)
    expect(buildingPct({ building_pct: 82.5 })).toBe(82.5)
  })

  it('uses the mid-month convention in the first year', () => {
    const a = depreciableAssets(home)   // basis 240,000 → 8,727.27 a year
    const annual = 240000 / 27.5
    expect(depreciationForYear(a, 2020)).toBeCloseTo(annual * 11.5 / 12, 4)
    expect(depreciationForYear(a, 2021)).toBeCloseTo(annual, 4)
  })

  it('adds closing costs to the basis', () => {
    const a = depreciableAssets({ ...home, closing_costs: 10000 })
    expect(totalDepreciableBasis(a)).toBeCloseTo(310000 * 0.8, 6)
  })

  it('stops at the full basis after 27.5 years', () => {
    const a = depreciableAssets(home)
    // In service Jan 2020: 11.5 months in 2020, 26 full years, the last 6.5 months in 2047
    expect(accumulatedDepreciation(a, 2046)).toBeLessThan(240000)
    expect(depreciationForYear(a, 2047)).toBeCloseTo(240000 / 27.5 * 6.5 / 12, 4)
    expect(accumulatedDepreciation(a, 2047)).toBeCloseTo(240000, 4)
    expect(depreciationForYear(a, 2048)).toBe(0)
  })

  it('depreciates improvements from the month they were made', () => {
    const a = depreciableAssets(home, [{ amount: 27500, year: 2022, month: 7 }])
    expect(depreciationForYear(a, 2022) - depreciationForYear(depreciableAssets(home), 2022)).toBeCloseTo(1000 * 5.5 / 12, 4)
  })

  it('accumulates consistently with the yearly amounts', () => {
    const a = depreciableAssets(home)
    let sum = 0
    for (let y = 2020; y <= 2026; y++) sum += depreciationForYear(a, y)
    expect(accumulatedDepreciation(a, 2026)).toBeCloseTo(sum, 6)
  })
})
