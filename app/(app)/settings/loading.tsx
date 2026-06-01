import { Skeleton } from '@/components/ui/skeleton'

function FieldSkeleton({ labelWidth = 'w-24' }: { labelWidth?: string }) {
  return (
    <div className="space-y-1.5">
      <Skeleton className={`h-3 ${labelWidth} rounded`} />
      <Skeleton className="h-10 w-full rounded-lg" />
    </div>
  )
}


export default function SettingsLoading() {
  return (
    <div className="px-4 pt-4 pb-6 md:px-6 md:pt-6 lg:px-10 lg:pt-8 max-w-[680px] space-y-5">

      {/* Page title */}
      <Skeleton className="h-7 w-24 rounded" />

      {/* Property details card */}
      <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] p-5 md:p-6 space-y-5">
        <div className="flex items-center justify-between pb-4 border-b border-[var(--border-subtle)]">
          <Skeleton className="h-5 w-36 rounded" />
          <Skeleton className="h-8 w-16 rounded-lg" />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <FieldSkeleton labelWidth="w-28" />
          <FieldSkeleton labelWidth="w-20" />
          <FieldSkeleton labelWidth="w-24" />
          <FieldSkeleton labelWidth="w-24" />
          <FieldSkeleton labelWidth="w-28" />
          <FieldSkeleton labelWidth="w-24" />
        </div>
      </div>

      {/* Loan details card */}
      <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] p-5 md:p-6 space-y-5">
        <div className="flex items-center justify-between pb-4 border-b border-[var(--border-subtle)]">
          <Skeleton className="h-5 w-28 rounded" />
          <Skeleton className="h-8 w-16 rounded-lg" />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <FieldSkeleton labelWidth="w-32" />
          <FieldSkeleton labelWidth="w-28" />
          <FieldSkeleton labelWidth="w-28" />
          <FieldSkeleton labelWidth="w-28" />
          <FieldSkeleton labelWidth="w-20" />
        </div>
      </div>

      {/* Danger zone */}
      <div className="rounded-xl border border-[var(--negative)]/20 bg-[var(--negative-soft)] p-5 md:p-6">
        <Skeleton className="h-5 w-24 mb-3 rounded" />
        <Skeleton className="h-4 w-64 mb-4 rounded" />
        <Skeleton className="h-9 w-36 rounded-lg" />
      </div>

    </div>
  )
}
