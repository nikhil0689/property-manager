import { Skeleton } from '@/components/ui/skeleton'

function PnLRowSkeleton({ wide }: { wide?: boolean }) {
  return (
    <div className="flex justify-between items-center py-2.5 border-b border-[var(--border-subtle)]">
      <Skeleton className={`h-3.5 ${wide ? 'w-40' : 'w-28'} rounded`} />
      <Skeleton className="h-3.5 w-20 rounded" />
    </div>
  )
}

export default function YearSummaryLoading() {
  return (
    <div className="px-4 pt-4 pb-6 md:px-6 md:pt-6 lg:px-10 lg:pt-8 max-w-[800px] space-y-5">

      {/* Back link + title */}
      <div className="flex items-center gap-3">
        <Skeleton className="h-4 w-28 rounded" />
      </div>
      <div className="flex items-center justify-between">
        <Skeleton className="h-7 w-40 rounded" />
        <Skeleton className="h-6 w-20 rounded-full" />
      </div>

      {/* 1098 section */}
      <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] p-5 md:p-6">
        <div className="flex items-center justify-between mb-4">
          <Skeleton className="h-5 w-32 rounded" />
          <Skeleton className="h-8 w-28 rounded-lg" />
        </div>
        <div className="flex gap-6">
          <div className="space-y-1.5">
            <Skeleton className="h-3 w-20 rounded" />
            <Skeleton className="h-5 w-24 rounded" />
          </div>
          <div className="space-y-1.5">
            <Skeleton className="h-3 w-20 rounded" />
            <Skeleton className="h-5 w-24 rounded" />
          </div>
        </div>
      </div>

      {/* Year P&L */}
      <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] p-5 md:p-6 space-y-4">

        {/* Income section */}
        <div>
          <Skeleton className="h-3 w-16 mb-3 rounded" />
          <PnLRowSkeleton />
          <PnLRowSkeleton />
        </div>

        {/* Operating expenses section */}
        <div>
          <Skeleton className="h-3 w-36 mb-3 rounded" />
          {Array.from({ length: 8 }).map((_, i) => (
            <PnLRowSkeleton key={i} />
          ))}
          <div className="flex justify-between items-center py-2.5 border-b border-[var(--border)]">
            <Skeleton className="h-4 w-28 rounded" />
            <Skeleton className="h-4 w-20 rounded" />
          </div>
        </div>

        {/* Totals */}
        <div className="space-y-0 pt-1">
          <div className="flex justify-between items-center py-2.5 border-b border-[var(--border-subtle)]">
            <Skeleton className="h-4 w-32 rounded" />
            <Skeleton className="h-4 w-20 rounded" />
          </div>
          <div className="flex justify-between items-center py-2.5">
            <Skeleton className="h-4 w-28 rounded" />
            <Skeleton className="h-4 w-20 rounded" />
          </div>
        </div>
      </div>

    </div>
  )
}
