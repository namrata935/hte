import { useState } from 'react'
import * as Popover from '@radix-ui/react-popover'
import {
  AlertTriangle,
  Bell,
  Info,
  Moon,
  Pause,
  Play,
  Search,
  Sun,
  Tv,
  Zap,
  OctagonAlert,
} from 'lucide-react'
import { useShallow } from 'zustand/react/shallow'
import { useStore, type Speed } from '@/store/useStore'
import { cn } from '@/lib/utils'
import { fmtDate, fmtTime } from '@/sim'
import { Button, Chip, Segmented, Tip } from '@/components/ui/primitives'
import { Logo } from './Sidebar'

const SEV = {
  critical: { icon: OctagonAlert, color: '#EF4444' },
  warning: { icon: AlertTriangle, color: '#F59E0B' },
  info: { icon: Info, color: '#3B82F6' },
} as const

export function Topbar() {
  const s = useStore(
    useShallow((st) => ({
      sim: st.sim,
      running: st.running,
      speed: st.speed,
      theme: st.theme,
      readUntil: st.readUntil,
      togglePlay: st.togglePlay,
      setSpeed: st.setSpeed,
      toggleTheme: st.toggleTheme,
      setPalette: st.setPalette,
      surge: st.surge,
      setWall: st.setWall,
      markRead: st.markRead,
    })),
  )
  const [bellOpen, setBellOpen] = useState(false)
  const unread = s.sim ? s.sim.events.filter((e) => e.t > s.readUntil).length : 0
  const surgeOn = !!s.sim && s.sim.now < s.sim.surgeUntil

  return (
    <header
      className="glass sticky top-0 z-30 flex h-16 items-center gap-3 border-b px-4 md:px-6"
      data-tour="topbar"
    >
      <div className="flex items-center gap-2 lg:hidden">
        <Logo size={30} />
      </div>

      <button
        onClick={() => s.setPalette(true)}
        className="group hidden h-9 w-full max-w-[300px] items-center gap-2 rounded-xl border bg-card/60 px-3 text-[13px] text-mute transition-colors hover:bg-card lg:flex"
        aria-label="Search units and beds (Command K)"
      >
        <Search className="h-4 w-4" aria-hidden />
        <span className="flex-1 text-left">Search units, beds…</span>
        <kbd className="num rounded-md border bg-mute/10 px-1.5 py-0.5 text-[10px]">⌘K</kbd>
      </button>
      <Button
        variant="ghost"
        size="icon"
        className="lg:hidden"
        onClick={() => s.setPalette(true)}
        aria-label="Search"
      >
        <Search className="h-4 w-4" />
      </Button>

      <div className="hidden min-w-0 flex-col leading-tight 2xl:flex">
        <span className="truncate text-[13px] font-semibold">St. Aurelia Medical Center</span>
        <span className="text-[11px] text-mute">Bed Management · 120 staffed beds</span>
      </div>
      <Chip color="#8B5CF6" className="hidden whitespace-nowrap sm:inline-flex">
        Demo data
      </Chip>

      <div className="ml-auto flex items-center gap-2 md:gap-3">
        <div className="hidden items-center gap-2 sm:flex" aria-live="off">
          <span
            className={cn(
              'flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold tracking-wide',
              s.running ? 'text-ok' : 'text-warn',
            )}
            style={{ borderColor: 'currentColor' }}
          >
            <span
              className={cn(
                'live-dot h-1.5 w-1.5 rounded-full bg-current',
                !s.running && 'after:hidden',
              )}
            />
            {s.running ? 'LIVE' : 'PAUSED'}
          </span>
          <div className="num whitespace-nowrap text-right leading-tight">
            <div className="text-sm font-medium">{s.sim ? fmtTime(s.sim.now) : '--:--'}</div>
            <div className="font-sans text-[10px] text-mute">{s.sim ? fmtDate(s.sim.now) : ''}</div>
          </div>
        </div>

        <div className="flex items-center gap-1.5" data-tour="sim">
          <Tip content={s.running ? 'Pause simulation (Space)' : 'Resume simulation (Space)'}>
            <Button
              variant="outline"
              size="icon"
              onClick={s.togglePlay}
              aria-label={s.running ? 'Pause' : 'Play'}
            >
              {s.running ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
            </Button>
          </Tip>
          <Segmented<Speed>
            label="Simulation speed"
            value={s.speed}
            onChange={s.setSpeed}
            options={[
              { value: 1, label: '1×', title: '1 simulated minute per second' },
              { value: 10, label: '10×', title: '10 simulated minutes per second' },
              { value: 60, label: '60×', title: '1 simulated hour per second' },
            ]}
          />
        </div>

        <Tip content="Fires 10 ED arrivals and raises demand for 4 hours">
          <Button
            variant="danger"
            onClick={s.surge}
            data-tour="surge"
            className={cn(surgeOn && 'animate-pulse')}
          >
            <Zap className="h-4 w-4" aria-hidden />
            <span className="hidden xl:inline">
              {surgeOn ? 'Surge active' : 'Trigger ED surge'}
            </span>
          </Button>
        </Tip>

        <Popover.Root
          open={bellOpen}
          onOpenChange={(o) => {
            setBellOpen(o)
            if (o) s.markRead()
          }}
        >
          <Popover.Trigger asChild>
            <Button
              variant="ghost"
              size="icon"
              className="relative"
              aria-label={`Notifications, ${unread} unread`}
            >
              <Bell className="h-[18px] w-[18px]" />
              {unread > 0 && (
                <span className="num absolute -right-0.5 -top-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-crit px-1 text-[10px] font-semibold text-white">
                  {Math.min(unread, 9)}
                </span>
              )}
            </Button>
          </Popover.Trigger>
          <Popover.Portal>
            <Popover.Content
              align="end"
              sideOffset={8}
              className="glass surface z-50 w-[340px] p-2 shadow-lift"
            >
              <div className="label px-2 py-1.5">Notifications</div>
              <div className="scroll-thin max-h-[360px] overflow-y-auto">
                {(s.sim?.events.length ?? 0) === 0 && (
                  <p className="px-3 py-6 text-center text-xs text-mute">
                    All quiet. Events appear here as the simulation runs.
                  </p>
                )}
                {s.sim?.events.map((e) => {
                  const m = SEV[e.severity]
                  return (
                    <div key={e.id} className="flex gap-2.5 rounded-xl px-2 py-2 hover:bg-mute/5">
                      <m.icon
                        className="mt-0.5 h-4 w-4 shrink-0"
                        style={{ color: m.color }}
                        aria-hidden
                      />
                      <div className="min-w-0">
                        <p className="text-[13px] leading-snug">{e.text}</p>
                        <p className="num text-[10px] text-mute">{fmtTime(e.t)}</p>
                      </div>
                    </div>
                  )
                })}
              </div>
            </Popover.Content>
          </Popover.Portal>
        </Popover.Root>

        <Tip content="Wall display (W)">
          <Button
            variant="ghost"
            size="icon"
            onClick={() => s.setWall(true)}
            aria-label="Wall display"
          >
            <Tv className="h-[18px] w-[18px]" />
          </Button>
        </Tip>
        <Tip content="Toggle theme (T)">
          <Button variant="ghost" size="icon" onClick={s.toggleTheme} aria-label="Toggle dark mode">
            {s.theme === 'dark' ? (
              <Sun className="h-[18px] w-[18px]" />
            ) : (
              <Moon className="h-[18px] w-[18px]" />
            )}
          </Button>
        </Tip>
      </div>
    </header>
  )
}
