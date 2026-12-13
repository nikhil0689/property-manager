import { describe, expect, it } from 'vitest'
import { formatMonthYear, formatSignedUSD, formatUSDCompact } from './format'

describe('formatSignedUSD', () => {
  it('marks money in with a plus and money out with a minus sign', () => {
    expect(formatSignedUSD(2650)).toBe('+$2,650')
    expect(formatSignedUSD(-2140)).toBe('−$2,140')
  })
  it('leaves zero unsigned', () => {
    expect(formatSignedUSD(0)).toBe('$0')
    expect(formatSignedUSD(0.2)).toBe('$0')
  })
})

describe('formatUSDCompact', () => {
  it('shortens axis labels', () => {
    expect(formatUSDCompact(0)).toBe('$0')
    expect(formatUSDCompact(800)).toBe('$800')
    expect(formatUSDCompact(1000)).toBe('$1K')
    expect(formatUSDCompact(1250)).toBe('$1.3K')
    expect(formatUSDCompact(12_400)).toBe('$12K')
    expect(formatUSDCompact(1_400_000)).toBe('$1.4M')
    expect(formatUSDCompact(-2500)).toBe('−$2.5K')
  })
})

describe('formatMonthYear', () => {
  it('reads year-month and full dates', () => {
    expect(formatMonthYear('2026-11')).toBe('Nov 2026')
    expect(formatMonthYear('2026-01-01')).toBe('Jan 2026')
  })
  it('returns anything else unchanged', () => {
    expect(formatMonthYear('')).toBe('')
    expect(formatMonthYear('2026-13')).toBe('2026-13')
  })
})
