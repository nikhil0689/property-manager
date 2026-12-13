// State income tax on a home sale gain.
//
// Most states tax a capital gain as ordinary income, at the owner's regular
// rate, on the whole gain (no separate recapture rate). The rate a seller pays
// depends on their income plus the gain, so this table only gives a starting
// point: the flat rate where there is one, or the top rate where rates are
// graduated. The owner can always type their own rate.
//
// Rates: Tax Foundation, "State Individual Income Tax Rates and Brackets, 2026".
// City and county income taxes (for example New York City) are not included.

export interface StateTaxInfo {
  code: string
  name: string
  kind: 'none' | 'flat' | 'graduated'
  low?: number        // lowest graduated rate, percent
  rate: number        // flat rate, or top graduated rate, percent (0 for none)
  note?: string
}

export const STATE_TAX: StateTaxInfo[] = [
  { code: 'AL', name: 'Alabama', kind: 'graduated', low: 2, rate: 5 },
  { code: 'AK', name: 'Alaska', kind: 'none', rate: 0 },
  { code: 'AZ', name: 'Arizona', kind: 'flat', rate: 2.5 },
  { code: 'AR', name: 'Arkansas', kind: 'graduated', low: 2, rate: 3.9 },
  { code: 'CA', name: 'California', kind: 'graduated', low: 1, rate: 13.3, note: 'California rates run 1% to 13.3%, and 13.3% applies only above $1 million of income. This starts at the top rate, so lower it to your own bracket.' },
  { code: 'CO', name: 'Colorado', kind: 'flat', rate: 4.4 },
  { code: 'CT', name: 'Connecticut', kind: 'graduated', low: 2, rate: 6.99 },
  { code: 'DE', name: 'Delaware', kind: 'graduated', low: 2.2, rate: 6.6 },
  { code: 'DC', name: 'District of Columbia', kind: 'graduated', low: 4, rate: 10.75 },
  { code: 'FL', name: 'Florida', kind: 'none', rate: 0 },
  { code: 'GA', name: 'Georgia', kind: 'flat', rate: 5.19 },
  { code: 'HI', name: 'Hawaii', kind: 'graduated', low: 1.4, rate: 11 },
  { code: 'ID', name: 'Idaho', kind: 'flat', rate: 5.3 },
  { code: 'IL', name: 'Illinois', kind: 'flat', rate: 4.95 },
  { code: 'IN', name: 'Indiana', kind: 'flat', rate: 2.95, note: 'Most Indiana counties add their own income tax.' },
  { code: 'IA', name: 'Iowa', kind: 'flat', rate: 3.8 },
  { code: 'KS', name: 'Kansas', kind: 'graduated', low: 5.2, rate: 5.58 },
  { code: 'KY', name: 'Kentucky', kind: 'flat', rate: 3.5 },
  { code: 'LA', name: 'Louisiana', kind: 'flat', rate: 3 },
  { code: 'ME', name: 'Maine', kind: 'graduated', low: 5.8, rate: 7.15 },
  { code: 'MD', name: 'Maryland', kind: 'graduated', low: 2, rate: 6.5, note: 'Maryland adds 2% on capital gains when income is above $350,000, plus county income tax.' },
  { code: 'MA', name: 'Massachusetts', kind: 'graduated', low: 5, rate: 9, note: 'Long-term gains are taxed at 5%; the extra 4% applies only above about $1 million of income.' },
  { code: 'MI', name: 'Michigan', kind: 'flat', rate: 4.25 },
  { code: 'MN', name: 'Minnesota', kind: 'graduated', low: 5.35, rate: 9.85 },
  { code: 'MS', name: 'Mississippi', kind: 'flat', rate: 4 },
  { code: 'MO', name: 'Missouri', kind: 'graduated', low: 2, rate: 0, note: 'Missouri no longer taxes capital gains, so a home sale gain owes no Missouri income tax.' },
  { code: 'MT', name: 'Montana', kind: 'graduated', low: 4.7, rate: 5.65 },
  { code: 'NE', name: 'Nebraska', kind: 'graduated', low: 2.46, rate: 4.55 },
  { code: 'NV', name: 'Nevada', kind: 'none', rate: 0 },
  { code: 'NH', name: 'New Hampshire', kind: 'none', rate: 0 },
  { code: 'NJ', name: 'New Jersey', kind: 'graduated', low: 1.4, rate: 10.75 },
  { code: 'NM', name: 'New Mexico', kind: 'graduated', low: 1.5, rate: 5.9 },
  { code: 'NY', name: 'New York', kind: 'graduated', low: 3.9, rate: 10.9, note: 'New York City and Yonkers add their own income tax.' },
  { code: 'NC', name: 'North Carolina', kind: 'flat', rate: 3.99 },
  { code: 'ND', name: 'North Dakota', kind: 'graduated', low: 1.95, rate: 2.5 },
  { code: 'OH', name: 'Ohio', kind: 'flat', rate: 2.75 },
  { code: 'OK', name: 'Oklahoma', kind: 'graduated', low: 2.5, rate: 4.5 },
  { code: 'OR', name: 'Oregon', kind: 'graduated', low: 4.75, rate: 9.9 },
  { code: 'PA', name: 'Pennsylvania', kind: 'flat', rate: 3.07 },
  { code: 'RI', name: 'Rhode Island', kind: 'graduated', low: 3.75, rate: 5.99 },
  { code: 'SC', name: 'South Carolina', kind: 'graduated', low: 0, rate: 6 },
  { code: 'SD', name: 'South Dakota', kind: 'none', rate: 0 },
  { code: 'TN', name: 'Tennessee', kind: 'none', rate: 0 },
  { code: 'TX', name: 'Texas', kind: 'none', rate: 0 },
  { code: 'UT', name: 'Utah', kind: 'flat', rate: 4.5 },
  { code: 'VT', name: 'Vermont', kind: 'graduated', low: 3.35, rate: 8.75 },
  { code: 'VA', name: 'Virginia', kind: 'graduated', low: 2, rate: 5.75 },
  { code: 'WA', name: 'Washington', kind: 'none', rate: 0, note: "Washington's capital gains tax does not apply to real estate." },
  { code: 'WV', name: 'West Virginia', kind: 'graduated', low: 2.22, rate: 4.82 },
  { code: 'WI', name: 'Wisconsin', kind: 'graduated', low: 3.5, rate: 7.65 },
  { code: 'WY', name: 'Wyoming', kind: 'none', rate: 0 },
]

const BY_CODE = new Map(STATE_TAX.map((s) => [s.code, s]))

export function stateInfo(code: string | null | undefined): StateTaxInfo | null {
  return code ? BY_CODE.get(code.toUpperCase()) ?? null : null
}

// Starting rate for a state, in percent.
export function defaultStateRate(code: string | null | undefined): number {
  return stateInfo(code)?.rate ?? 0
}

// One line that says how the state taxes the gain, for the rate picker.
export function stateRateHint(info: StateTaxInfo): string {
  if (info.note) return info.note
  if (info.kind === 'none') return `${info.name} has no state income tax.`
  if (info.kind === 'flat') return `${info.name} taxes the gain at a flat ${info.rate}%.`
  return `${info.name} rates run ${info.low}% to ${info.rate}%. This starts at the top rate; lower it if your income plus the gain stays in a lower bracket.`
}

// Best guess at the state from a free-text US address, e.g.
// "12 Main St, Springfield, IL 62701" or "Austin, Texas". Returns null when unsure.
export function guessStateFromAddress(address: string | null | undefined): string | null {
  if (!address) return null
  const text = address.trim()
  // Two-letter code followed by a ZIP, or at the very end after a comma/space.
  const codeMatch =
    text.match(/(?:^|[\s,])([A-Za-z]{2})\s+\d{5}(?:-\d{4})?\b/) ??
    text.match(/,\s*([A-Za-z]{2})\s*(?:,?\s*(?:USA|US|United States))?\s*$/i)
  if (codeMatch) {
    const code = codeMatch[1].toUpperCase()
    if (BY_CODE.has(code)) return code
  }
  // Full state name; prefer the longest match so "West Virginia" beats "Virginia".
  const lower = text.toLowerCase()
  let best: StateTaxInfo | null = null
  for (const s of STATE_TAX) {
    const re = new RegExp(`\\b${s.name.toLowerCase().replace(/ /g, '\\s+')}\\b`)
    if (re.test(lower) && (!best || s.name.length > best.name.length)) best = s
  }
  return best?.code ?? null
}
