import { Skeleton } from '@/components/ui/skeleton'

function InputGroupSkeleton({ fields = 3 }: { fields?: number }) {
  return (
    <div className="space-y-3">
      {Array.from({ length: fields }).map((_, i) => (
        <div key={i} className="space-y-1.5">
          <Skeleton className="h-3 w-28 rounded" />
          <Skeleton className="h-10 w-full rounded-lg" />
        </div>
      ))}
    </div>
  )
}

function ResultRowSkeleton({ bold }: { bold?: boolean }) {
  return (
    <div className="flex justify-between items-center py-2.5 border-b border-[var(--border-subtle)]">
      <Skeleton className={`h-${bold ? '4' : '3.5'} w-36 rounded`} />
      <Skeleton className={`h-${bold ? '4' : '3.5'} w-24 rounded`} />
    </div>
  )
}

export default function SellLoading() {
  return (
    <div className="px-4 pt-4 pb-6 md:px-6 md:pt-6 lg:px-10 lg:pt-8 max-w-[1200px] space-y-5">

      {/* Back + title */}
      <div className="flex items-center gap-3">
        <Skeleton className="h-4 w-24 rounded" />
      </div>
      <div className="flex items-center justify-between">
        <div className="space-y-1.5">
          <Skeleton className="h-7 w-44 rounded" />
          <Skeleton className="h-4 w-56 rounded" />
        </div>
        <Skeleton className="h-9 w-28 rounded-lg" />
      </div>

      {/* Two-column layout */}
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_380px] gap-5 items-start">

        {/* Left — inputs */}
        <div className="space-y-4">

          {/* Sale price hero input */}
          <div className="rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] p-5">
            <Skeleton className="h-3 w-20 mb-2 rounded" />
            <Skeleton className="h-12 w-full rounded-lg" />
          </div>

          {/* Selling costs */}
          <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] p-5 space-y-4">
            <Skeleton className="h-5 w-28 rounded" />
            <InputGroupSkeleton fields={4} />
          </div>

          {/* Concessions */}
          <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] p-5 space-y-4">
            <Skeleton className="h-5 w-24 rounded" />
            <InputGroupSkeleton fields={2} />
          </div>

          {/* Prep & staging */}
          <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] p-5 space-y-4">
            <Skeleton className="h-5 w-28 rounded" />
            <InputGroupSkeleton fields={4} />
          </div>

        </div>

        {/* Right — results panel */}
        <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] p-5 space-y-4 lg:sticky lg:top-6">
          <Skeleton className="h-5 w-28 rounded" />

          <div>
            <ResultRowSkeleton />
            <ResultRowSkeleton />
            <ResultRowSkeleton />
            <div className="py-2" />
            <ResultRowSkeleton bold />
            <ResultRowSkeleton />
            <ResultRowSkeleton bold />
          </div>

          <div className="pt-2 border-t border-[var(--border-subtle)] space-y-0">
            <ResultRowSkeleton bold />
            <ResultRowSkeleton />
            <ResultRowSkeleton bold />
            <ResultRowSkeleton />
            <ResultRowSkeleton />
          </div>

          {/* Break-even */}
          <div className="rounded-lg bg-[var(--bg-elevated)] p-4 space-y-2.5">
            <Skeleton className="h-3 w-24 rounded mb-1" />
            {[1,2,3].map((i) => (
              <div key={i} className="flex justify-between">
                <Skeleton className="h-3 w-32 rounded" />
                <Skeleton className="h-3 w-20 rounded" />
              </div>
            ))}
          </div>

          {/* Tax toggle */}
          <Skeleton className="h-10 w-full rounded-lg" />
        </div>
      </div>

    </div>
  )
}
