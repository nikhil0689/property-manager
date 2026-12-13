export function formatUSD(value: number): string {
  return value.toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 0, maximumFractionDigits: 0 })
}

export function formatUSDCents(value: number): string {
  return value.toLocaleString('en-US', { style: 'currency', currency: 'USD' })
}

export function formatPercent(value: number, decimals = 2): string {
  return `${value.toFixed(decimals)}%`
}

export const MONTHS = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
]

export function currentYear(): number {
  return new Date().getFullYear()
}

export function monthName(month: number): string {
  return new Date(2000, month - 1).toLocaleString('en-US', { month: 'long' })
}

export function formatDateShort(dateStr: string): string {
  return new Date(dateStr + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

/** "+$2,650" / "−$2,140" (real minus sign), for amounts whose direction matters. Zero has no sign. */
export function formatSignedUSD(value: number): string {
  const abs = formatUSD(Math.abs(value))
  if (Math.round(value) === 0) return abs
  return value > 0 ? `+${abs}` : `−${abs}`
}

/** Short axis labels: $800, $1.2K, $12K, $1.4M. */
export function formatUSDCompact(value: number): string {
  const abs = Math.abs(value)
  const sign = value < 0 ? '−' : ''
  const trim = (s: string) => (s.endsWith('.0') ? s.slice(0, -2) : s)
  if (abs >= 1_000_000) return `${sign}$${trim((abs / 1_000_000).toFixed(1))}M`
  if (abs >= 10_000) return `${sign}$${Math.round(abs / 1000)}K`
  if (abs >= 1_000) return `${sign}$${trim((abs / 1000).toFixed(1))}K`
  return `${sign}$${Math.round(abs)}`
}

/** "2026-11" or "2026-11-01" → "Nov 2026". Anything else comes back unchanged. */
export function formatMonthYear(value: string): string {
  const m = /^(\d{4})-(\d{2})/.exec(value)
  if (!m) return value
  const month = parseInt(m[2])
  return month >= 1 && month <= 12 ? `${MONTHS[month - 1]} ${m[1]}` : value
}
