import { describe, it, expect } from 'vitest'
import { safeNextPath } from './safe-redirect'

describe('safeNextPath', () => {
  it('keeps paths on this site', () => {
    expect(safeNextPath('/reset-password')).toBe('/reset-password')
    expect(safeNextPath('/dashboard?propertyId=abc#top')).toBe('/dashboard?propertyId=abc#top')
  })

  it('falls back when missing', () => {
    expect(safeNextPath(null)).toBe('/dashboard')
    expect(safeNextPath('')).toBe('/dashboard')
    expect(safeNextPath(undefined, '/onboarding')).toBe('/onboarding')
  })

  it('refuses anything that leaves the site', () => {
    for (const bad of [
      '@evil.com',
      '.evil.com',
      'evil.com',
      'https://evil.com',
      '//evil.com',
      '/\\evil.com',
      '/\t/evil.com',
      '/\n/evil.com',
      'javascript:alert(1)',
    ]) {
      expect(safeNextPath(bad), bad).toBe('/dashboard')
    }
  })
})
