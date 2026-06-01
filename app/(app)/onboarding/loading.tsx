import { Skeleton } from '@/components/ui/skeleton'

export default function OnboardingLoading() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-[var(--bg-base)] p-4">
      <div className="w-full max-w-[480px] bg-[var(--bg-surface)] border border-[var(--border)] rounded-2xl p-10">

        {/* Progress bar */}
        <div className="w-full h-[3px] bg-[var(--bg-elevated)] rounded-full mb-6 overflow-hidden">
          <div className="h-full w-1/3 bg-[var(--accent)] rounded-full" />
        </div>

        {/* Step label */}
        <Skeleton className="h-3 w-20 mb-3 rounded" />

        {/* Step title */}
        <Skeleton className="h-6 w-48 mb-8 rounded" />

        {/* Form fields */}
        <div className="space-y-5">
          <div className="space-y-1.5">
            <Skeleton className="h-3 w-32 rounded" />
            <Skeleton className="h-10 w-full rounded-lg" />
          </div>
          <div className="space-y-1.5">
            <Skeleton className="h-3 w-24 rounded" />
            <Skeleton className="h-10 w-full rounded-lg" />
          </div>
          <div className="space-y-1.5">
            <Skeleton className="h-3 w-28 rounded" />
            <Skeleton className="h-10 w-full rounded-lg" />
          </div>
          <div className="space-y-1.5">
            <Skeleton className="h-3 w-28 rounded" />
            <Skeleton className="h-10 w-full rounded-lg" />
          </div>
        </div>

        {/* Next button */}
        <Skeleton className="h-11 w-full rounded-lg mt-8" />
      </div>
    </div>
  )
}
