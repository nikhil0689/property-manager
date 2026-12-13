import { Skeleton } from '@/components/ui/skeleton'

function RowSkeleton() {
  return (
    <div className="flex items-center gap-3 px-4 py-3">
      <Skeleton className="h-9 w-9 shrink-0 rounded-[10px]" />
      <div className="flex-1 space-y-1.5">
        <Skeleton className="h-3.5 w-36 rounded" />
        <Skeleton className="h-3 w-20 rounded" />
      </div>
      <Skeleton className="h-4 w-16 rounded" />
    </div>
  )
}

function MonthSkeleton({ rows }: { rows: number }) {
  return (
    <div className="overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--bg-surface)]">
      <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-4 py-3">
        <Skeleton className="h-4 w-28 rounded" />
        <Skeleton className="h-4 w-36 rounded" />
      </div>
      <div className="divide-y divide-[var(--border-subtle)]">
        {Array.from({ length: rows }).map((_, i) => <RowSkeleton key={i} />)}
      </div>
    </div>
  )
}

export default function TransactionsLoading() {
  return (
    <div className="mx-auto w-full max-w-[1080px] px-4 pt-5 pb-32 md:px-6 md:pt-7 lg:px-10 lg:pt-9 space-y-5" aria-busy="true" aria-label="Loading transactions">

      {/* Header */}
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-2">
          <Skeleton className="h-7 w-40 rounded-lg" />
          <Skeleton className="h-4 w-56 rounded" />
        </div>
        <Skeleton className="hidden md:block h-9 w-28 rounded-[10px]" />
      </div>

      {/* Toolbar */}
      <div className="flex flex-wrap gap-2">
        <Skeleton className="h-10 flex-1 min-w-[200px] rounded-[10px]" />
        <Skeleton className="h-10 w-56 rounded-[10px]" />
        <Skeleton className="hidden md:block h-10 w-32 rounded-[10px]" />
        <Skeleton className="hidden md:block h-10 w-40 rounded-[10px]" />
      </div>

      {/* Summary */}
      <div className="grid grid-cols-2 gap-3 rounded-2xl border border-[var(--border)] bg-[var(--bg-surface)] p-5 md:grid-cols-3">
        {[1, 2, 3].map((i) => (
          <div key={i} className="space-y-2">
            <Skeleton className="h-3 w-20 rounded" />
            <Skeleton className="h-6 w-28 rounded-lg" />
          </div>
        ))}
      </div>

      {/* Year */}
      <div className="flex items-center justify-between pt-2">
        <Skeleton className="h-6 w-16 rounded-lg" />
        <Skeleton className="h-4 w-40 rounded" />
      </div>
      <MonthSkeleton rows={4} />
      <MonthSkeleton rows={3} />
    </div>
  )
}
