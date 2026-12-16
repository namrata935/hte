import { motion } from 'framer-motion'
import {
  BarChart3,
  ChevronsLeft,
  ChevronsRight,
  KanbanSquare,
  LayoutDashboard,
  SprayCan,
  TrendingUp,
  type LucideIcon,
} from 'lucide-react'
import { useShallow } from 'zustand/react/shallow'
import { useStore, type Route } from '@/store/useStore'
import { cn } from '@/lib/utils'
import { fmtTime } from '@/sim'
import { Tip } from '@/components/ui/primitives'

export const NAV: { route: Route; label: string; icon: LucideIcon; key: string }[] = [
  { route: 'command', label: 'Command Center', icon: LayoutDashboard, key: '1' },
  { route: 'pipeline', label: 'Discharge Pipeline', icon: KanbanSquare, key: '2' },
  { route: 'analytics', label: 'Turnover Analytics', icon: BarChart3, key: '3' },
  { route: 'forecast', label: 'Forecast & What-If', icon: TrendingUp, key: '4' },
  { route: 'evs', label: 'EVS Queue', icon: SprayCan, key: '5' },
]

export function Logo({ size = 36 }: { size?: number }) {
  return (
    <div
      className="brand-grad grid place-items-center rounded-xl text-white shadow-[0_6px_18px_-6px_rgba(20,184,166,0.7)]"
      style={{ width: size, height: size }}
    >
      <svg
        viewBox="0 0 24 24"
        width={size * 0.58}
        height={size * 0.58}
        fill="none"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden
      >
        <path d="M3 17h18M5 17v-4a2 2 0 0 1 2-2h3a3 3 0 0 1 3 3v3" />
        <circle cx="8.5" cy="13.5" r="1" fill="currentColor" />
        <path d="M18 3v6M15 6h6" />
      </svg>
    </div>
  )
}

function badgeFor(route: Route, pending: number, queued: number): number {
  return route === 'pipeline' ? pending : route === 'evs' ? queued : 0
}

export function Sidebar() {
  const { route, go, collapsed, toggle, sim } = useStore(
    useShallow((s) => ({
      route: s.route,
      go: s.go,
      collapsed: s.sidebarCollapsed,
      toggle: s.toggleSidebar,
      sim: s.sim,
    })),
  )
  const pending = sim?.cases.filter((c) => c.stage === 'pending').length ?? 0
  const queued = sim?.tasks.filter((t) => t.status === 'queued').length ?? 0

  return (
    <>
      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-40 hidden flex-col border-r bg-card/80 backdrop-blur transition-[width] duration-200 lg:flex',
          collapsed ? 'w-[76px]' : 'w-[248px]',
        )}
        aria-label="Primary"
      >
        <div
          className={cn('flex h-16 items-center gap-3 px-5', collapsed && 'justify-center px-0')}
        >
          <Logo />
          {!collapsed && (
            <div className="leading-tight">
              <div className="text-[15px] font-semibold tracking-tight">BedFlow</div>
              <div className="text-[11px] text-mute">Command Center</div>
            </div>
          )}
        </div>
        <nav className="flex-1 space-y-1 px-3 py-4" data-tour="nav">
          {NAV.map((n) => {
            const active = route === n.route
            const count = badgeFor(n.route, pending, queued)
            const btn = (
              <button
                key={n.route}
                onClick={() => go(n.route)}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'group relative flex h-10 w-full items-center gap-3 rounded-xl px-3 text-[13px] font-medium transition-colors',
                  collapsed && 'justify-center px-0',
                  active ? 'text-white' : 'text-mute hover:bg-mute/10 hover:text-fg',
                )}
              >
                {active && (
                  <motion.span
                    layoutId="nav-active"
                    className="brand-grad absolute inset-0 rounded-xl shadow-[0_6px_16px_-6px_rgba(20,184,166,0.7)]"
                    transition={{ type: 'spring', stiffness: 500, damping: 40 }}
                  />
                )}
                <n.icon className="relative h-[18px] w-[18px] shrink-0" aria-hidden />
                {!collapsed && <span className="relative flex-1 text-left">{n.label}</span>}
                {count > 0 && !collapsed && (
                  <span
                    className={cn(
                      'num relative rounded-full px-1.5 text-[11px]',
                      active ? 'bg-white/25' : 'bg-mute/15',
                    )}
                  >
                    {count}
                  </span>
                )}
                {count > 0 && collapsed && (
                  <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-warn" />
                )}
              </button>
            )
            return collapsed ? (
              <Tip key={n.route} side="right" content={n.label}>
                {btn}
              </Tip>
            ) : (
              btn
            )
          })}
        </nav>
        <div className="space-y-3 p-3">
          <button
            onClick={toggle}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="flex h-9 w-full items-center justify-center gap-2 rounded-xl text-xs text-mute hover:bg-mute/10"
          >
            {collapsed ? (
              <ChevronsRight className="h-4 w-4" />
            ) : (
              <>
                <ChevronsLeft className="h-4 w-4" /> Collapse
              </>
            )}
          </button>
          <div
            className={cn('surface flex items-center gap-3 p-3', collapsed && 'justify-center p-2')}
          >
            <div className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-gradient-to-br from-slate-300 to-slate-400 text-xs font-semibold text-slate-800 dark:from-slate-600 dark:to-slate-700 dark:text-slate-100">
              MR
            </div>
            {!collapsed && (
              <div className="min-w-0 leading-tight">
                <div className="truncate text-[13px] font-medium">Maya R., Charge RN</div>
                <div className="text-[11px] text-mute">
                  {sim &&
                    (Math.floor((sim.now % 1440) / 60) >= 7 &&
                    Math.floor((sim.now % 1440) / 60) < 19
                      ? 'Day shift'
                      : 'Night shift')}{' '}
                  · {sim ? fmtTime(sim.now) : '--:--'}
                </div>
              </div>
            )}
          </div>
        </div>
      </aside>

      <nav
        className="glass fixed inset-x-0 bottom-0 z-40 flex border-t px-1 pb-[env(safe-area-inset-bottom)] lg:hidden"
        aria-label="Primary"
      >
        {NAV.map((n) => {
          const active = route === n.route
          return (
            <button
              key={n.route}
              onClick={() => go(n.route)}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'flex flex-1 flex-col items-center gap-0.5 py-2 text-[10px] font-medium',
                active ? 'text-brand-teal' : 'text-mute',
              )}
            >
              <n.icon className="h-5 w-5" aria-hidden />
              {n.label.split(' ')[0]}
            </button>
          )
        })}
      </nav>
    </>
  )
}
