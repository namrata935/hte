import { Suspense, lazy, useEffect } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { Toaster } from 'sonner'
import { TriangleAlert } from 'lucide-react'
import { useShallow } from 'zustand/react/shallow'
import { useStore, TICK_MS, ROUTES } from '@/store/useStore'
import { TooltipProvider, Button, EmptyState } from '@/components/ui/primitives'
import { Sidebar } from '@/components/layout/Sidebar'
import { Topbar } from '@/components/layout/Topbar'
import { PageSkeleton } from '@/components/Skeletons'
import { BedDrawer } from '@/components/BedDrawer'
import { CommandPalette } from '@/components/CommandPalette'
import { Shortcuts } from '@/components/Shortcuts'
import { Tour } from '@/components/Tour'
import { ChatDock } from '@/components/ChatDock'
import { ErrorBoundary } from '@/components/ErrorBoundary'
import { WallBar } from '@/components/WallBar'
import { CommandCenter } from '@/pages/CommandCenter'
import { Pipeline } from '@/pages/Pipeline'
import { Evs } from '@/pages/Evs'

const Analytics = lazy(() => import('@/pages/Analytics').then((m) => ({ default: m.Analytics })))
const Forecast = lazy(() => import('@/pages/Forecast').then((m) => ({ default: m.Forecast })))
import { cn } from '@/lib/utils'

function Page() {
  const route = useStore((s) => s.route)
  if (route === 'command') return <CommandCenter />
  if (route === 'pipeline') return <Pipeline />
  if (route === 'analytics') return <Analytics />
  if (route === 'forecast') return <Forecast />
  if (route === 'evs') return <Evs />
  return null
}

export function App() {
  const { init, error, sim, route, theme, collapsed, advance, running, wall } = useStore(
    useShallow((s) => ({
      init: s.init,
      error: s.error,
      sim: s.sim,
      route: s.route,
      theme: s.theme,
      collapsed: s.sidebarCollapsed,
      advance: s.advance,
      running: s.running,
      wall: s.wall,
    })),
  )
  const reduce = useReducedMotion()

  useEffect(() => {
    init()
  }, [init])
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [route])
  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark')
  }, [theme])
  useEffect(() => {
    if (!sim || !running) return
    const id = window.setInterval(advance, TICK_MS)
    return () => window.clearInterval(id)
  }, [!!sim, running, advance]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const el = document.documentElement
    el.classList.toggle('wall', wall)
    if (wall) {
      el.requestFullscreen?.().catch(() => undefined)
      const onFs = () => {
        if (!document.fullscreenElement) useStore.getState().setWall(false)
      }
      document.addEventListener('fullscreenchange', onFs)
      return () => document.removeEventListener('fullscreenchange', onFs)
    }
    if (document.fullscreenElement) void document.exitFullscreen()
  }, [wall])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const st = useStore.getState()
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        st.setPalette(!st.paletteOpen)
        return
      }
      const tag = (e.target as HTMLElement | null)?.tagName
      if (
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        (e.target as HTMLElement | null)?.isContentEditable
      )
        return
      if (e.metaKey || e.ctrlKey || e.altKey) return
      if (e.key === 'Escape' && st.wall) {
        st.setWall(false)
        return
      }
      if (st.paletteOpen || st.tourStep !== null) return
      if (e.key === ' ' && tag !== 'BUTTON' && tag !== 'A') {
        e.preventDefault()
        st.togglePlay()
      } else if (e.key === '?') st.setShortcuts(!st.shortcutsOpen)
      else if (/^[1-5]$/.test(e.key)) st.go(ROUTES[Number(e.key) - 1])
      else if (e.key === 't') st.toggleTheme()
      else if (e.key === 'w') st.setWall(!st.wall)
      else if (e.key === '[' || e.key === ']') {
        const speeds = [1, 10, 60] as const
        const i = speeds.indexOf(st.speed)
        st.setSpeed(speeds[Math.max(0, Math.min(2, i + (e.key === ']' ? 1 : -1)))])
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  useEffect(() => {
    const onHash = () => {
      const h = window.location.hash.replace('#/', '')
      if ((ROUTES as string[]).includes(h)) useStore.setState({ route: h as typeof route })
    }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  return (
    <TooltipProvider delayDuration={150}>
      <div className="min-h-screen">
        {!wall && <Sidebar />}
        <div
          className={cn(
            'transition-[padding] duration-200',
            !wall && (collapsed ? 'lg:pl-[76px]' : 'lg:pl-[248px]'),
          )}
        >
          {wall ? <WallBar /> : <Topbar />}
          <main className="mx-auto w-full max-w-[1600px] px-4 pb-24 pt-6 md:px-6 lg:pb-10">
            {error ? (
              <div className="surface mx-auto mt-20 max-w-md p-6 text-center">
                <EmptyState
                  icon={TriangleAlert}
                  title="The simulation could not start"
                  hint={error}
                />
                <Button variant="primary" onClick={() => location.reload()}>
                  Reload
                </Button>
              </div>
            ) : !sim ? (
              <PageSkeleton />
            ) : (
              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={route}
                  initial={reduce ? false : { opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={reduce ? undefined : { opacity: 0, y: -4 }}
                  transition={{ duration: 0.2 }}
                >
                  <ErrorBoundary>
                    <Suspense fallback={<PageSkeleton />}>
                      <Page />
                    </Suspense>
                  </ErrorBoundary>
                </motion.div>
              </AnimatePresence>
            )}
          </main>
        </div>
        <BedDrawer />
        <CommandPalette />
        <Shortcuts />
        {sim && !wall && <Tour />}
        {sim && !wall && <ChatDock />}
        <Toaster
          position="top-center"
          offset={76}
          theme={theme}
          closeButton
          richColors={false}
          toastOptions={{ className: '!rounded-xl' }}
        />
      </div>
    </TooltipProvider>
  )
}
