import { ImageResponse } from 'next/og'
import { SAMPLE } from '@/lib/sample-property'

// The picture shown when someone shares the home page link.

export const alt = 'Property Tracker: keep your rental or sell it? Know the after-tax answer.'
export const size = { width: 1200, height: 630 }
export const contentType = 'image/png'

const usd = (n: number) => n.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 })

export default function Image() {
  const k = SAMPLE.keepVsSell
  const max = Math.max(k.keepTotal, k.sellNowInvested)
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', background: '#0F0E0D', color: '#F5F0E8', padding: 64, fontFamily: 'sans-serif' }}>
        <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', width: 600 }}>
          <div style={{ display: 'flex', fontSize: 30, fontWeight: 700, color: '#E8A830' }}>Property Tracker</div>
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <div style={{ fontSize: 60, fontWeight: 700, lineHeight: 1.1 }}>Keep your rental or sell it?</div>
            <div style={{ fontSize: 60, fontWeight: 700, lineHeight: 1.1, color: '#E8A830' }}>Know the after-tax answer.</div>
          </div>
          <div style={{ display: 'flex', fontSize: 26, color: '#A09880' }}>Free for rental owners</div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', marginLeft: 48, flex: 1, background: '#1A1916', border: '2px solid #2E2B27', borderRadius: 28, padding: 40 }}>
          <div style={{ display: 'flex', fontSize: 22, color: '#A09880' }}>{`Sample rental, end of ${k.year}`}</div>
          {[
            { label: 'Keep it', value: k.keepTotal, color: '#4CAF7D' },
            { label: 'Sell now', value: k.sellNowInvested, color: '#8B9BB4' },
          ].map((r) => (
            <div key={r.label} style={{ display: 'flex', flexDirection: 'column', marginTop: 28 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 28 }}>
                <span>{r.label}</span><span>{usd(r.value)}</span>
              </div>
              <div style={{ display: 'flex', height: 18, background: '#242220', borderRadius: 9, marginTop: 10 }}>
                <div style={{ width: `${(r.value / max) * 100}%`, background: r.color, borderRadius: 9 }} />
              </div>
            </div>
          ))}
          <div style={{ display: 'flex', marginTop: 32, fontSize: 24, color: '#E8A830' }}>{`Keeping comes out ${usd(Math.round(k.advantage / 100) * 100)} ahead`}</div>
        </div>
      </div>
    ),
    size,
  )
}
