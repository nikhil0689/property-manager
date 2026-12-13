'use client'

import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { IconEye } from '@tabler/icons-react'

// In the demo, visitors can open every page and form, but nothing is saved.
// Call blockIfDemo() at the start of anything that would save or delete: it
// shows a short note and returns true for demo visitors. The database refuses
// demo writes anyway (migration 015); this just says so kindly.

interface ViewOnly {
  isDemo: boolean
  blockIfDemo: () => boolean
}

const ViewOnlyContext = createContext<ViewOnly>({ isDemo: false, blockIfDemo: () => false })

export function useViewOnly() {
  return useContext(ViewOnlyContext)
}

export function ViewOnlyProvider({ isDemo, children }: { isDemo: boolean; children: React.ReactNode }) {
  const [visible, setVisible] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current) }, [])

  const blockIfDemo = useCallback(() => {
    if (!isDemo) return false
    setVisible(true)
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => setVisible(false), 4000)
    return true
  }, [isDemo])

  return (
    <ViewOnlyContext.Provider value={{ isDemo, blockIfDemo }}>
      {children}
      {visible && (
        <div
          role="status"
          className="fixed left-1/2 -translate-x-1/2 bottom-[84px] md:bottom-6 z-[100] w-[calc(100%-32px)] max-w-[420px] flex items-start gap-2.5 rounded-xl border border-[var(--accent-border)] bg-[var(--bg-elevated)] px-4 py-3 text-[13px] text-[var(--text-primary)] shadow-2xl print:hidden"
        >
          <IconEye size={17} className="shrink-0 mt-px" style={{ color: 'var(--accent)' }} />
          <span>
            The demo is view only, so changes aren&rsquo;t saved. Create a free account to track your own rentals.
          </span>
        </div>
      )}
    </ViewOnlyContext.Provider>
  )
}
