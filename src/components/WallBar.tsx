import { useEffect, useRef, useState } from 'react'
import { Pause, Play, X } from 'lucide-react'
import { useStore, type Route } from '@/store/useStore'
import { fmtDate, fmtTime } from '@/sim'
import { Button, Chip } from '@/components/ui/primitives'
import { Logo } from '@/components/layout/Sidebar'

export const WALL_CYCLE: Route[] = ['command', 'pipeline', 'analytics']
export const WALL_SECONDS = 20
const TITLES: Partial<Record<Route, string>> = {
  command: 'Command Center',
  pipeline: 'Discharge Pipeline',
  analytics: 'Turnover Analytics',
}

export function WallBar() {
  const route = useStore((s) => s.route)
  const go = useStore((s) => s.go)
  const setWall = useStore((s) => s.setWall)
  const sim = useStore((s) => s.sim)
  const [pct, setPct] = useState(0)
  const [hold, setHold] = useState(false)
  const start = useRef<{ route: Route; t0: number } | null>(null)
  useEffect(() => {
    if (hold) return
    const id = window.setInterval(() => {
      const now = performance.now()
      const cur = useStore.getState().route
      if (!start.current || start.current.route !== cur) start.current = { route: cur, t0: now }
      const p = ((now - start.current.t0) / (WALL_SECONDS * 1000)) * 100
      if (p >= 100) {
        const i = WALL_CYCLE.indexOf(cur)
        go(WALL_CYCLE[(i + 1) % WALL_CYCLE.length])
      } else setPct(p)
    }, 100)
    return () => window.clearInterval(id)
  }, [hold, go])

  return (
    <header className="glass sticky top-0 z-30 border-b" data-no-print>
      <div className="flex h-14 items-center gap-4 px-6">
        <Logo size={30} />
        <div className="leading-tight">
          <div className="text-sm font-semibold">St. Aurelia Medical Center</div>
          <div className="text-[11px] text-mute">{TITLES[route] ?? 'BedFlow'}</div>
        </div>
        <Chip color="#8B5CF6">Demo data</Chip>
        <div className="ml-auto flex items-center gap-4">
          <span className="flex items-center gap-1.5 text-[11px] font-semibold text-ok">
            <span className="live-dot h-1.5 w-1.5 rounded-full bg-current" />
            LIVE
          </span>
          <div className="num text-right leading-tight">
            <div className="text-lg font-semibold">{sim ? fmtTime(sim.now) : ''}</div>
            <div className="font-sans text-[10px] text-mute">{sim ? fmtDate(sim.now) : ''}</div>
          </div>
          <Button
            variant="ghost"
            size="icon"
            onClick={() => setHold((h) => !h)}
            aria-label={hold ? 'Resume auto-cycle' : 'Hold this screen'}
          >
            {hold ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
          </Button>
          <Button variant="outline" onClick={() => setWall(false)}>
            <X className="h-4 w-4" aria-hidden />
            Exit
          </Button>
        </div>
      </div>
      <div className="h-0.5 bg-mute/10">
        <div
          className="brand-grad h-full"
          style={{ width: `${hold ? 100 : pct}%`, transition: 'width 0.1s linear' }}
        />
      </div>
    </header>
  )
}
