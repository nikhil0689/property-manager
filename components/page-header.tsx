import { cn } from '@/lib/utils'

/** Title row shared by the signed-in pages: title, a quiet line under it, and actions on the right. */
export function PageHeader({
  title, subtitle, actions, className,
}: {
  title: React.ReactNode
  subtitle?: React.ReactNode
  actions?: React.ReactNode
  className?: string
}) {
  return (
    <div className={cn('flex flex-wrap items-end justify-between gap-x-6 gap-y-3', className)}>
      <div className="min-w-0">
        <h1 className="truncate text-[22px] font-bold leading-tight tracking-[-0.02em] text-[var(--text-primary)] md:text-[28px]">
          {title}
        </h1>
        {subtitle && <div className="mt-1 text-[13px] text-[var(--text-secondary)] md:text-[14px]">{subtitle}</div>}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
    </div>
  )
}
