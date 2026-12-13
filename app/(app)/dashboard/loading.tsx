import { Skeleton } from '@/components/ui/skeleton'

const card = 'rounded-2xl border border-[var(--border)] bg-[var(--bg-surface)] p-5 md:p-6'

export default function DashboardLoading() {
  return (
    <div className="mx-auto w-full max-w-[1180px] px-4 pt-5 pb-32 md:px-6 md:pt-7 lg:px-10 lg:pt-9 space-y-6 lg:space-y-7" aria-busy="true" aria-label="Loading dashboard">

      {/* Header */}
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-2">
          <Skeleton className="h-7 w-52 rounded-lg" />
          <Skeleton className="h-4 w-40 rounded" />
        </div>
        <div className="flex gap-2">
          <Skeleton className="hidden sm:block h-9 w-28 rounded-[10px]" />
          <Skeleton className="h-9 w-28 rounded-[10px]" />
        </div>
      </div>

      {/* Hero */}
      <div className="grid gap-4 lg:grid-cols-[1.45fr_1fr]">
        <div className="rounded-2xl border border-[var(--accent-border)] bg-gradient-to-br from-[var(--bg-surface)] via-[var(--bg-surface)] to-[var(--accent-soft)] p-5 md:p-7">
          <Skeleton className="h-3 w-28 rounded" />
          <Skeleton className="mt-4 h-11 w-56 rounded-lg" />
          <Skeleton className="mt-3 h-3.5 w-40 rounded" />
          <Skeleton className="mt-7 h-2.5 w-full rounded-full" />
          <div className="mt-6 grid grid-cols-3 gap-3 border-t border-[var(--border)]/70 pt-5">
            {[1, 2, 3].map((i) => (
              <div key={i} className="space-y-2">
                <Skeleton className="h-3 w-16 rounded" />
                <Skeleton className="h-5 w-20 rounded" />
              </div>
            ))}
          </div>
        </div>
        <div className={card}>
          <Skeleton className="h-3 w-28 rounded" />
          {[1, 2, 3].map((i) => (
            <div key={i} className="flex items-center justify-between border-b border-[var(--border-subtle)] py-5 last:border-b-0">
              <Skeleton className="h-4 w-32 rounded" />
              <Skeleton className="h-7 w-28 rounded-lg" />
            </div>
          ))}
        </div>
      </div>

      {/* Year tabs */}
      <div className="inline-flex gap-0.5 rounded-[12px] bg-[var(--bg-elevated)] p-1">
        {[1, 2, 3, 4, 5].map((i) => (
          <Skeleton key={i} className="h-7 w-14 rounded-[9px]" />
        ))}
      </div>

      {/* Chart + rent log */}
      <div className="grid gap-4 xl:grid-cols-[1.6fr_1fr]">
        <div className={card}>
          <Skeleton className="h-5 w-48 rounded" />
          <Skeleton className="mt-2 h-3 w-56 rounded" />
          <div className="mt-6 flex h-[180px] items-end gap-3 pl-10">
            {[60, 72, 55, 80, 64, 70, 58, 76, 62, 68, 74, 66].map((h, i) => (
              <div key={i} className="flex-1" style={{ height: `${h}%` }}>
                <Skeleton className="h-full rounded-b-none rounded-t-[4px]" />
              </div>
            ))}
          </div>
        </div>
        <div className={card}>
          <Skeleton className="h-5 w-24 rounded" />
          <div className="mt-5 grid grid-cols-4 gap-1.5">
            {Array.from({ length: 12 }).map((_, i) => (
              <Skeleton key={i} className="h-[50px] rounded-[10px]" />
            ))}
          </div>
        </div>
      </div>

      {/* Equity breakdown + value */}
      <div className="grid gap-4 lg:grid-cols-2">
        {[1, 2].map((c) => (
          <div key={c} className={card}>
            <Skeleton className="mb-5 h-5 w-36 rounded" />
            {[1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="flex justify-between border-b border-[var(--border-subtle)] py-[11px]">
                <Skeleton className="h-4 w-28 rounded" />
                <Skeleton className="h-4 w-20 rounded" />
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  )
}
