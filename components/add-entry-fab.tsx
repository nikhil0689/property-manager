'use client'

import { useEffect, useState } from 'react'
import { IconPlus } from '@tabler/icons-react'
import { cn } from '@/lib/utils'

/**
 * The floating + button for quick add (dashboard and transactions).
 * It steps aside while the page scrolls down, so it never sits on top of an
 * amount, and comes back as soon as the page scrolls up or stops near the end.
 * Pages that show it leave room at the bottom (pb-32) for the last row.
 */
export function AddEntryFab({ onClick }: { onClick: () => void }) {
  const [hidden, setHidden] = useState(false)

  useEffect(() => {
    // The app shell scrolls <main>, not the window
    const el = document.querySelector('main')
    if (!el) return
    let last = el.scrollTop
    function onScroll() {
      const y = el!.scrollTop
      const nearEnd = el!.scrollHeight - el!.clientHeight - y < 80
      if (Math.abs(y - last) < 6) return
      setHidden(y > last && y > 120 && !nearEnd)
      last = y
    }
    el.addEventListener('scroll', onScroll, { passive: true })
    return () => el.removeEventListener('scroll', onScroll)
  }, [])

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label="Add entry"
      title="Add entry"
      className={cn(
        'group fixed z-40 flex items-center justify-center rounded-full print:hidden',
        'bg-[var(--accent)] text-[#0F0E0D] shadow-[0_10px_30px_-6px_rgba(232,168,48,0.55),inset_0_1px_0_rgba(255,255,255,0.35)]',
        'transition-all duration-300 ease-out hover:brightness-110 active:scale-[0.97]',
        'focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[var(--accent)]/30',
        'bottom-[calc(76px+env(safe-area-inset-bottom,0px))] right-4 h-14 w-14',
        'md:bottom-8 md:right-8',
        hidden && 'pointer-events-none translate-y-24 opacity-0 focus-visible:translate-y-0 focus-visible:opacity-100',
      )}
    >
      <IconPlus size={24} stroke={2.25} className="transition-transform duration-200 group-hover:rotate-90" />
    </button>
  )
}
