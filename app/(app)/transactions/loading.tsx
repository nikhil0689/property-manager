import { Skeleton } from '@/components/ui/skeleton'

function TransactionRowSkeleton() {
  return (
    <div className="flex items-center gap-3 px-4 py-3 border-b border-[var(--border-subtle)]">
      <Skeleton className="h-8 w-8 rounded-lg shrink-0" />
      <div className="flex-1 space-y-1.5">
        <Skeleton className="h-3.5 w-32 rounded" />
        <Skeleton className="h-3 w-20 rounded" />
      </div>
      <Skeleton className="h-4 w-16 rounded" />
    </div>
  )
}

function MonthGroupSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div>
      <div className="px-4 py-2 border-b border-[var(--border-subtle)]">
        <Skeleton className="h-3 w-24 rounded" />
      </div>
      {Array.from({ length: rows }).map((_, i) => (
        <TransactionRowSkeleton key={i} />
      ))}
    </div>
  )
}

export default function TransactionsLoading() {
  return (
    <div className="px-4 pt-4 pb-6 md:px-6 md:pt-6 lg:px-10 lg:pt-8 max-w-[900px] space-y-4">

      {/* Header */}
      <div className="flex items-center justify-between gap-4">
        <Skeleton className="h-7 w-32 rounded" />
        <Skeleton className="h-8 w-28 rounded-lg" />
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-2">
        <Skeleton className="h-9 w-28 rounded-lg" />
        <Skeleton className="h-9 w-32 rounded-lg" />
        <Skeleton className="h-9 w-28 rounded-lg" />
        <Skeleton className="h-9 w-32 rounded-lg" />
      </div>

      {/* Year group */}
      <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--border)]">
          <Skeleton className="h-5 w-12 rounded" />
          <Skeleton className="h-4 w-24 rounded" />
        </div>
        <MonthGroupSkeleton rows={3} />
        <MonthGroupSkeleton rows={2} />
        <MonthGroupSkeleton rows={4} />
      </div>

      {/* Second year group */}
      <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--border)]">
          <Skeleton className="h-5 w-12 rounded" />
          <Skeleton className="h-4 w-24 rounded" />
        </div>
        <MonthGroupSkeleton rows={2} />
        <MonthGroupSkeleton rows={3} />
      </div>

    </div>
  )
}
