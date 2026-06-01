import { Skeleton } from '@/components/ui/skeleton'

function MetricCardSkeleton({ featured }: { featured?: boolean }) {
  return (
    <div className={`rounded-xl border p-4 md:p-6 ${featured ? 'border-[var(--accent-border)] bg-gradient-to-br from-[var(--bg-surface)] to-[var(--accent-soft)]' : 'bg-[var(--bg-surface)] border-[var(--border)]'}`}>
      <Skeleton className="h-3 w-24 mb-3" />
      <Skeleton className="h-8 w-36 mb-2" />
      <Skeleton className="h-3 w-32" />
    </div>
  )
}

export default function DashboardLoading() {
  return (
    <div className="px-4 pt-4 pb-6 md:px-6 md:pt-6 lg:px-10 lg:pt-8 space-y-5 lg:space-y-6 max-w-[1200px]">

      {/* Top bar */}
      <div className="flex items-start justify-between gap-4">
        <Skeleton className="hidden lg:block h-9 w-56 rounded-lg" />
        <div className="flex items-center gap-3">
          <Skeleton className="h-7 w-20 rounded-lg" />
          <Skeleton className="h-4 w-14 rounded" />
        </div>
      </div>

      {/* Year tabs */}
      <div className="space-y-2">
        <div className="bg-[var(--bg-elevated)] rounded-[10px] p-1 inline-flex gap-0.5">
          {[1, 2, 3, 4, 5].map((i) => (
            <Skeleton key={i} className="h-7 w-14 rounded-[7px]" />
          ))}
        </div>
        <div className="flex items-center justify-between pl-1">
          <Skeleton className="h-4 w-28 rounded" />
          <Skeleton className="h-4 w-32 rounded" />
        </div>
      </div>

      {/* Metric cards — desktop 3×2 */}
      <div className="hidden lg:grid grid-cols-3 gap-4">
        <MetricCardSkeleton featured />
        <MetricCardSkeleton />
        <MetricCardSkeleton />
        <MetricCardSkeleton />
        <MetricCardSkeleton />
        <MetricCardSkeleton />
      </div>

      {/* Metric cards — tablet 2×3 */}
      <div className="hidden md:grid lg:hidden grid-cols-2 gap-4">
        {[1,2,3,4,5,6].map((i) => <MetricCardSkeleton key={i} featured={i===1} />)}
      </div>

      {/* Metric cards — mobile */}
      <div className="grid grid-cols-1 gap-3 md:hidden">
        <MetricCardSkeleton featured />
        <div className="grid grid-cols-2 gap-3">
          <MetricCardSkeleton /><MetricCardSkeleton />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <MetricCardSkeleton /><MetricCardSkeleton />
        </div>
        <MetricCardSkeleton />
      </div>

      {/* Income vs expense bar */}
      <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] p-5 space-y-3">
        <div className="flex items-center gap-3">
          <Skeleton className="w-24 h-4 rounded" />
          <Skeleton className="flex-1 h-6 rounded" />
          <Skeleton className="w-20 h-4 rounded" />
        </div>
        <div className="flex items-center gap-3">
          <Skeleton className="w-24 h-4 rounded" />
          <Skeleton className="flex-1 h-6 rounded" />
          <Skeleton className="w-20 h-4 rounded" />
        </div>
      </div>

      {/* Monthly income grid */}
      <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] p-5 md:p-6">
        <Skeleton className="h-5 w-44 mb-5 rounded" />
        <div className="grid grid-cols-4 md:grid-cols-6 lg:grid-cols-12 gap-1.5">
          {Array.from({ length: 12 }).map((_, i) => (
            <Skeleton key={i} className="h-[52px] rounded-lg" />
          ))}
        </div>
        <Skeleton className="h-3 w-36 mt-3 rounded" />
      </div>

      {/* Equity breakdown */}
      <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] p-5 md:p-6">
        <Skeleton className="h-5 w-36 mb-5 rounded" />
        <div className="space-y-0">
          {[1,2,3,4,5,6].map((i) => (
            <div key={i} className="flex justify-between py-[10px] border-b border-[var(--border-subtle)]">
              <Skeleton className="h-4 w-28 rounded" />
              <Skeleton className="h-4 w-20 rounded" />
            </div>
          ))}
        </div>
      </div>

    </div>
  )
}
