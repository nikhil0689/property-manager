'use client'

import { useRef, useState, Suspense } from 'react'
import Link from 'next/link'
import { usePathname, useSearchParams, useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import {
  IconLayoutDashboard, IconArrowsExchange, IconSettings, IconCalculator, IconReportAnalytics,
  IconLogout, IconMenu2, IconX, IconBuildingEstate, IconChevronDown, IconFlask,
} from '@tabler/icons-react'
import { cn } from '@/lib/utils'
import { ViewOnlyProvider, useViewOnly } from '@/components/view-only'
import type { Property } from '@/lib/types'

const NAV_ITEMS = [
  { href: '/dashboard',    label: 'Dashboard',    icon: IconLayoutDashboard, dynamic: false },
  { href: '/transactions', label: 'Transactions', icon: IconArrowsExchange,  dynamic: false },
  { href: '/report',       label: 'Report',       icon: IconReportAnalytics, dynamic: false },
  { href: '/sell',         label: 'Sell Now',     icon: IconCalculator,      dynamic: true  },
  { href: '/settings',     label: 'Settings',     icon: IconSettings,        dynamic: false },
] as const

interface ShellProps {
  properties: Property[]
  isDemo?: boolean
  children: React.ReactNode
}

interface SidebarProps {
  properties: Property[]
  currentProperty: Property | undefined
  pathname: string
  propertyLink: (href: string) => string
  onNavigateToProperty: (id: string) => void
  onSignOut: () => void
  onClose?: () => void
  isDemo?: boolean
}

// ── Sidebar content — defined outside to avoid "component in render" lint error
function SidebarContent({
  properties, currentProperty, pathname, propertyLink,
  onNavigateToProperty, onSignOut, onClose, isDemo,
}: SidebarProps) {
  return (
    <div className="flex flex-col h-full">
      {/* App header */}
      <div className="flex items-center justify-between px-4 py-5 border-b border-[var(--border)] shrink-0">
        <div className="flex items-center gap-2.5">
          <div className="w-7 h-7 rounded-lg bg-[var(--accent-soft)] flex items-center justify-center shrink-0">
            <IconBuildingEstate size={15} style={{ color: 'var(--accent)' }} />
          </div>
          <span className="text-[15px] font-semibold text-[var(--text-primary)]">Property Tracker</span>
        </div>
        {onClose && (
          <button
            onClick={onClose}
            className="p-1 rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition-colors duration-150 shrink-0"
          >
            <IconX size={18} />
          </button>
        )}
      </div>

      {/* Property selector */}
      {properties.length > 0 && (
        <div className="px-3 py-3 border-b border-[var(--border)] shrink-0">
          <div className="relative">
            <select
              value={currentProperty?.id ?? ''}
              onChange={(e) => onNavigateToProperty(e.target.value)}
              className="w-full appearance-none bg-[var(--bg-elevated)] border border-[var(--border)] rounded-lg px-3 py-[9px] pr-8 text-[13px] text-[var(--text-primary)] cursor-pointer focus:outline-none focus:border-[var(--accent)] transition-colors"
            >
              {properties.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
              <option value="__add__">+ Add property</option>
            </select>
            <IconChevronDown
              size={13}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] pointer-events-none"
            />
          </div>
        </div>
      )}

      {/* Nav items */}
      <nav className="flex-1 px-2 pt-2 space-y-0.5 overflow-y-auto">
        {NAV_ITEMS.map(({ href, label, icon: Icon, dynamic }) => {
          const active = pathname.startsWith(href)
          const linkHref = dynamic && currentProperty
            ? `/sell/${currentProperty.id}?propertyId=${currentProperty.id}`
            : propertyLink(href)
          return (
            <Link
              key={href}
              href={linkHref}
              onClick={() => onClose?.()}
              className={cn(
                'flex items-center gap-[10px] px-3 py-[9px] rounded-lg text-[14px] transition-all duration-150',
                active
                  ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-medium border border-[var(--accent-border)]'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
              )}
            >
              <Icon size={18} className="shrink-0" />
              {label}
            </Link>
          )
        })}
      </nav>

      {/* Sign out */}
      <div className="px-2 py-3 border-t border-[var(--border)] shrink-0">
        <button
          onClick={onSignOut}
          className="flex items-center gap-[10px] px-3 py-2 rounded-lg text-[13px] text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-secondary)] w-full transition-all duration-150"
        >
          <IconLogout size={16} className="shrink-0" />
          {isDemo ? 'Exit demo' : 'Sign out'}
        </button>
      </div>
    </div>
  )
}

// ── Demo banner: tells visitors this is a view-only sample and how to leave ──
// Leaving posts to /demo/exit, which clears the demo cookie.
function DemoBanner() {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-4 py-2 bg-[var(--accent-soft)] border-b border-[var(--accent-border)] text-[12px] sm:text-[13px] shrink-0 print:hidden">
      <span className="flex items-center gap-1.5 font-semibold text-[var(--accent)]">
        <IconFlask size={15} className="shrink-0" /> Demo
      </span>
      <span className="text-[var(--text-secondary)] min-w-0 flex-1 basis-[220px]">
        A made-up owner with three rentals. Look around as much as you like: it&rsquo;s view only, so nothing you try is saved.
      </span>
      <span className="flex items-center gap-2 ml-auto">
        <form method="post" action="/demo/exit?next=signup" className="contents">
          <button
            type="submit"
            className="rounded-md bg-[var(--accent)] px-2.5 py-1 font-semibold text-[#0F0E0D] hover:brightness-110 transition-all duration-150"
          >
            Create your account
          </button>
        </form>
        <form method="post" action="/demo/exit" className="contents">
          <button
            type="submit"
            className="rounded-md border border-[var(--accent-border)] px-2.5 py-1 text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition-colors duration-150"
          >
            Exit demo
          </button>
        </form>
      </span>
    </div>
  )
}

// ── Inner shell (uses useSearchParams) ───────────────────────────────────────
function AppShellInner({ properties, isDemo = false, children }: ShellProps) {
  const pathname     = usePathname()
  const searchParams = useSearchParams()
  const router       = useRouter()
  const supabase     = createClient()
  const { blockIfDemo } = useViewOnly()

  const [drawerOpen, setDrawerOpen] = useState(false)

  const propertyId      = searchParams.get('propertyId')
  const currentProperty = (propertyId ? properties.find((p) => p.id === propertyId) : null) ?? properties[0]

  const exitDemoForm = useRef<HTMLFormElement>(null)

  async function handleSignOut() {
    // Demo visitors aren't signed in; leaving clears the demo cookie instead.
    if (isDemo) { exitDemoForm.current?.submit(); return }
    await supabase.auth.signOut()
    router.push('/login')
    router.refresh()
  }

  function navigateToProperty(id: string) {
    if (id === '__add__') {
      if (isDemo) { blockIfDemo(); return }
      router.push('/onboarding')
      return
    }
    const current = searchParams.get('propertyId')
    if (id === current) return
    // Navigate to the current page section (e.g. /dashboard) with new property
    const pathParts = pathname.split('/').filter(Boolean)
    // Sell Now keeps the property in the path, so swap it instead of carrying the old one over.
    const section = pathParts[0] === 'sell'
      ? `/sell/${id}`
      : pathParts[1] ? `/${pathParts[0]}/${pathParts[1]}` : `/${pathParts[0] ?? 'dashboard'}`
    router.push(`${section}?propertyId=${id}`)
    setDrawerOpen(false)
  }

  const propertyLink = (href: string) =>
    currentProperty ? `${href}?propertyId=${currentProperty.id}` : href

  const sidebarProps: SidebarProps = {
    properties,
    currentProperty,
    pathname,
    propertyLink,
    onNavigateToProperty: navigateToProperty,
    onSignOut: handleSignOut,
    isDemo,
  }

  return (
    <div className="flex h-screen overflow-hidden bg-[var(--bg-base)] print:h-auto print:overflow-visible print:block">

      {/* ── Desktop sidebar (lg+) ─────────────────────────────────────── */}
      <aside className="hidden lg:flex print:hidden flex-col w-[220px] shrink-0 bg-[var(--bg-surface)] border-r border-[var(--border)] h-screen">
        <SidebarContent {...sidebarProps} />
      </aside>

      {/* ── Content column ────────────────────────────────────────────── */}
      <div className="flex flex-col flex-1 min-w-0 overflow-hidden print:overflow-visible">
        {isDemo && <DemoBanner />}
        {isDemo && <form ref={exitDemoForm} method="post" action="/demo/exit" hidden />}

        {/* Top bar (hidden on lg+). Each page shows its own title, so the bar holds the brand and the property picker. */}
        <header className="lg:hidden relative flex items-center justify-between gap-3 px-4 h-14 bg-[var(--bg-surface)]/95 backdrop-blur border-b border-[var(--border)] shrink-0 z-30">
          {/* Left: hamburger (tablet md+) or icon+name (mobile) */}
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              onClick={() => setDrawerOpen(true)}
              className="hidden md:flex items-center justify-center w-8 h-8 rounded-lg text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition-colors duration-150"
              aria-label="Open menu"
            >
              <IconMenu2 size={22} />
            </button>
            {/* Brand */}
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-6 h-6 rounded-md bg-[var(--accent-soft)] flex items-center justify-center shrink-0">
                <IconBuildingEstate size={13} style={{ color: 'var(--accent)' }} />
              </div>
              <span className="text-[14px] font-semibold text-[var(--text-primary)] truncate">Property Tracker</span>
            </div>
          </div>

          {/* Right: compact property selector */}
          {properties.length > 0 && (
            <div className="relative shrink-0">
              <select
                value={currentProperty?.id ?? ''}
                onChange={(e) => navigateToProperty(e.target.value)}
                className="appearance-none bg-[var(--bg-elevated)] border border-[var(--border)] rounded-lg pl-2.5 py-1.5 pr-6 text-[12px] text-[var(--text-primary)] cursor-pointer focus:outline-none focus:border-[var(--accent)] transition-colors max-w-[170px]"
              >
                {properties.map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
                <option value="__add__">+ Add property</option>
              </select>
              <IconChevronDown
                size={11}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--text-muted)] pointer-events-none"
              />
            </div>
          )}
        </header>

        {/* Main content — bottom padding for mobile nav */}
        <main className="flex-1 overflow-y-auto overflow-x-hidden pb-[72px] md:pb-0 print:overflow-visible">
          {children}
        </main>

        {/* ── Bottom tab nav (mobile only, < md) ─────────────────────── */}
        <nav
          className="md:hidden fixed bottom-0 left-0 right-0 z-40 flex bg-[var(--bg-surface)] border-t border-[var(--border)]"
          style={{ height: 'calc(60px + env(safe-area-inset-bottom, 0px))', paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
        >
          {NAV_ITEMS.map(({ href, label, icon: Icon, dynamic }) => {
            const active = pathname.startsWith(href)
            const linkHref = dynamic && currentProperty
              ? `/sell/${currentProperty.id}?propertyId=${currentProperty.id}`
              : propertyLink(href)
            return (
              <Link
                key={href}
                href={linkHref}
                className={cn(
                  'flex flex-col items-center justify-center gap-1 flex-1 transition-colors duration-150',
                  active ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]'
                )}
              >
                <Icon size={22} />
                <span className="text-[10px] font-[500]">{label}</span>
              </Link>
            )
          })}
        </nav>

      </div>

      {/* ── Tablet hamburger drawer (md to lg-1) ─────────────────────── */}
      {drawerOpen && (
        <>
          <div
            className="fixed inset-0 bg-black/50 z-40"
            onClick={() => setDrawerOpen(false)}
          />
          <aside
            className="fixed left-0 top-0 h-full w-[260px] bg-[var(--bg-surface)] border-r border-[var(--border)] z-50 shadow-2xl overflow-y-auto"
            style={{ animation: 'slideInLeft 250ms ease forwards' }}
          >
            <SidebarContent {...sidebarProps} onClose={() => setDrawerOpen(false)} />
          </aside>
        </>
      )}

    </div>
  )
}

// ── Public export wrapped in Suspense ────────────────────────────────────────
export function AppShell({ properties, isDemo, children }: ShellProps) {
  return (
    <Suspense fallback={
      <div className="flex h-screen overflow-hidden bg-[var(--bg-base)]">
        <aside className="hidden lg:block w-[220px] shrink-0 bg-[var(--bg-surface)] border-r border-[var(--border)]" />
        <div className="flex-1 overflow-auto">{children}</div>
      </div>
    }>
      <ViewOnlyProvider isDemo={isDemo === true}>
        <AppShellInner properties={properties} isDemo={isDemo}>{children}</AppShellInner>
      </ViewOnlyProvider>
    </Suspense>
  )
}
