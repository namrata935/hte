import { create } from 'zustand'
import { toast } from 'sonner'
import {
  assignCleaner,
  createSim,
  deriveAlerts,
  expediteCase,
  finishCleaning,
  moveCase,
  setParams,
  startCleaning,
  tick,
  triggerSurge,
  type ActionResult,
  type CaseStage,
  type SimParams,
  type SimState,
} from '@/sim'

export type Route = 'command' | 'pipeline' | 'analytics' | 'forecast' | 'evs'
export const ROUTES: Route[] = ['command', 'pipeline', 'analytics', 'forecast', 'evs']
export type Speed = 1 | 10 | 60
export type Theme = 'light' | 'dark'

const TICK_MS = 250

function routeFromHash(): Route {
  const h = window.location.hash.replace('#/', '')
  return (ROUTES as string[]).includes(h) ? (h as Route) : 'command'
}
function initialTheme(): Theme {
  try {
    const t = localStorage.getItem('bedflow.theme')
    if (t === 'dark' || t === 'light') return t
  } catch {
    /* ignore */
  }
  return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

interface Store {
  sim: SimState | null
  error: string | null
  running: boolean
  speed: Speed
  theme: Theme
  route: Route
  sidebarCollapsed: boolean
  wall: boolean
  selectedBedId: string | null
  paletteOpen: boolean
  shortcutsOpen: boolean
  tourStep: number | null
  readUntil: number
  seenCritical: string[]
  init: () => void
  advance: () => void
  togglePlay: () => void
  setSpeed: (s: Speed) => void
  toggleTheme: () => void
  go: (r: Route) => void
  toggleSidebar: () => void
  setWall: (on: boolean) => void
  selectBed: (id: string | null) => void
  setPalette: (open: boolean) => void
  setShortcuts: (open: boolean) => void
  setTour: (step: number | null) => void
  markRead: () => void
  surge: () => void
  expedite: (id: string) => void
  move: (id: string, stage: CaseStage) => void
  assign: (taskId: string, cleanerId: string) => void
  start: (taskId: string) => void
  finish: (taskId: string) => void
  setSimParams: (p: Partial<SimParams>) => void
}

function report(r: ActionResult, title?: string): void {
  if (r.ok) toast.success(title ?? r.message, title ? { description: r.message } : undefined)
  else toast.error(r.message)
}

export const useStore = create<Store>((set, get) => {
  const apply = (r: ActionResult, title?: string): void => {
    report(r, title)
    if (r.ok) set({ sim: r.state })
  }
  return {
    sim: null,
    error: null,
    running: true,
    speed: 10,
    theme: initialTheme(),
    route: routeFromHash(),
    sidebarCollapsed: false,
    wall: false,
    selectedBedId: null,
    paletteOpen: false,
    shortcutsOpen: false,
    tourStep: null,
    readUntil: 0,
    seenCritical: [],

    init: () => {
      if (get().sim) return
      const started = performance.now()
      setTimeout(() => {
        try {
          const sim = createSim()
          const wait = Math.max(0, 700 - (performance.now() - started))
          setTimeout(() => {
            set({
              sim,
              readUntil: sim.now,
              seenCritical: deriveAlerts(sim)
                .filter((a) => a.severity === 'critical')
                .map((a) => a.id),
            })
            try {
              if (!localStorage.getItem('bedflow.tour') && !/[?&]notour/.test(location.search))
                set({ tourStep: 0 })
            } catch {
              /* ignore */
            }
          }, wait)
        } catch (e) {
          set({ error: e instanceof Error ? e.message : 'Simulation failed to start' })
        }
      }, 30)
    },

    advance: () => {
      const { sim, speed, seenCritical } = get()
      if (!sim) return
      const next = tick(sim, speed * (TICK_MS / 1000))
      const criticals = deriveAlerts(next).filter((a) => a.severity === 'critical')
      const fresh = criticals.filter((a) => !seenCritical.includes(a.id))
      for (const a of fresh) toast.error(a.title, { description: a.detail })
      set({ sim: next, seenCritical: criticals.map((a) => a.id) })
    },

    togglePlay: () => set((s) => ({ running: !s.running })),
    setSpeed: (speed) => set({ speed }),
    toggleTheme: () =>
      set((s) => {
        const theme: Theme = s.theme === 'dark' ? 'light' : 'dark'
        try {
          localStorage.setItem('bedflow.theme', theme)
        } catch {
          /* ignore */
        }
        return { theme }
      }),
    go: (route) => {
      if (window.location.hash !== `#/${route}`) window.location.hash = `#/${route}`
      set({ route })
    },
    toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
    setWall: (wall) => set({ wall, route: wall ? 'command' : get().route }),
    selectBed: (selectedBedId) => set({ selectedBedId }),
    setPalette: (paletteOpen) => set({ paletteOpen }),
    setShortcuts: (shortcutsOpen) => set({ shortcutsOpen }),
    setTour: (tourStep) => {
      if (tourStep === null) {
        try {
          localStorage.setItem('bedflow.tour', 'done')
        } catch {
          /* ignore */
        }
      }
      set({ tourStep })
    },
    markRead: () => set((s) => ({ readUntil: s.sim?.now ?? 0 })),

    surge: () => {
      const { sim } = get()
      if (!sim) return
      const r = triggerSurge(sim)
      set({ sim: r.state })
      toast.error('ED surge triggered', { description: 'Ten ED patients are now boarding' })
    },
    expedite: (id) => {
      const { sim } = get()
      if (sim) apply(expediteCase(sim, id), 'Expedited')
    },
    move: (id, stage) => {
      const { sim } = get()
      if (sim) apply(moveCase(sim, id, stage))
    },
    assign: (taskId, cleanerId) => {
      const { sim } = get()
      if (sim) apply(assignCleaner(sim, taskId, cleanerId))
    },
    start: (taskId) => {
      const { sim } = get()
      if (sim) apply(startCleaning(sim, taskId))
    },
    finish: (taskId) => {
      const { sim } = get()
      if (sim) apply(finishCleaning(sim, taskId))
    },
    setSimParams: (p) => {
      const { sim } = get()
      if (sim) set({ sim: setParams(sim, p) })
    },
  }
})

export { TICK_MS }
