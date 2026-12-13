import { describe, it, expect } from 'vitest'
import { STATE_TAX, guessStateFromAddress, defaultStateRate, stateInfo, stateRateHint } from './state-tax'

describe('state tax table', () => {
  it('lists all 50 states and DC once', () => {
    expect(STATE_TAX).toHaveLength(51)
    expect(new Set(STATE_TAX.map((s) => s.code)).size).toBe(51)
  })

  it('gives no-tax states a zero rate', () => {
    for (const code of ['AK', 'FL', 'NV', 'NH', 'SD', 'TN', 'TX', 'WA', 'WY']) {
      expect(defaultStateRate(code)).toBe(0)
    }
  })

  it('uses the flat rate or the top graduated rate', () => {
    expect(defaultStateRate('IL')).toBe(4.95)
    expect(defaultStateRate('CA')).toBe(13.3)
    expect(defaultStateRate('MO')).toBe(0)
    expect(defaultStateRate(null)).toBe(0)
    expect(defaultStateRate('ZZ')).toBe(0)
  })

  it('explains each kind of state', () => {
    expect(stateRateHint(stateInfo('TX')!)).toMatch(/no state income tax/)
    expect(stateRateHint(stateInfo('PA')!)).toMatch(/flat 3.07%/)
    expect(stateRateHint(stateInfo('OR')!)).toMatch(/4.75% to 9.9%/)
  })
})

describe('guessing the state from an address', () => {
  it('reads a two-letter code before the ZIP', () => {
    expect(guessStateFromAddress('12 Main St, Springfield, IL 62701')).toBe('IL')
    expect(guessStateFromAddress('5 Elm Rd, Austin TX 78701-1234')).toBe('TX')
  })

  it('reads a trailing code or a state name', () => {
    expect(guessStateFromAddress('9 Oak Ave, Portland, OR')).toBe('OR')
    expect(guessStateFromAddress('Charleston, West Virginia')).toBe('WV')
    expect(guessStateFromAddress('Richmond, Virginia, USA')).toBe('VA')
  })

  it('returns null when it cannot tell', () => {
    expect(guessStateFromAddress(null)).toBeNull()
    expect(guessStateFromAddress('My rental')).toBeNull()
    expect(guessStateFromAddress('10 Downing St, London SW1A 2AA')).toBeNull()
  })
})
