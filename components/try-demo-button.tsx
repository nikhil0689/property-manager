'use client'

import { useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { PlayCircle, Loader2 } from 'lucide-react'
import { buttonVariants } from '@/components/ui/button'
import { cn } from '@/lib/utils'

// Posts to /demo, which opens the shared, view-only sample account without
// signing in (see lib/demo.ts). A plain form, so it works before any JavaScript loads.
export function TryDemoButton({
  className, variant = 'outline', size = 'lg', label = 'Try the demo',
}: {
  className?: string
  variant?: 'default' | 'outline' | 'ghost'
  size?: 'default' | 'lg'
  label?: string
}) {
  const [pending, setPending] = useState(false)
  return (
    <form action="/demo" method="post" onSubmit={() => setPending(true)} className="contents">
      <button
        type="submit"
        disabled={pending}
        className={cn(buttonVariants({ variant, size }), className)}
      >
        {pending
          ? <><Loader2 className="mr-1 animate-spin" />Opening the demo…</>
          : <><PlayCircle className="mr-1" />{label}</>}
      </button>
    </form>
  )
}

/** Shown on the home page when the demo couldn't open. */
export function DemoUnavailableNotice() {
  const params = useSearchParams()
  if (params.get('demo') !== 'unavailable') return null
  return (
    <p role="alert" className="mt-4 max-w-xl rounded-lg border border-[var(--negative)]/30 bg-[var(--negative-soft)] px-4 py-3 text-[14px] text-[var(--negative)]">
      The demo couldn&rsquo;t open just now. Please try again in a minute.
    </p>
  )
}
