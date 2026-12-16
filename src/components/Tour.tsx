import { useEffect, useLayoutEffect, useState } from 'react'
import { motion } from 'framer-motion'
import { Button } from '@/components/ui/primitives'
import { useStore } from '@/store/useStore'

interface Step {
  sel: string
  title: string
  body: string
  place: 'top' | 'bottom' | 'right'
}
const STEPS: Step[] = [
  {
    sel: '[data-tour="kpis"]',
    title: 'Live KPIs',
    body: 'Turnover, boarding, occupancy and more, each with a 24 h sparkline, trend vs yesterday and a target bar. Icons and colours both show status.',
    place: 'bottom',
  },
  {
    sel: '[data-tour="board"]',
    title: 'The bed board',
    body: 'Every one of the 120 beds, colour-coded by lifecycle state. Hover for patient initials, stay length and barriers; click a bed for its full timeline.',
    place: 'top',
  },
  {
    sel: '[data-tour="sim"]',
    title: 'Drive the simulation',
    body: 'Pause, or run at 1×, 10× or 60× (1× = one simulated minute per second). Everything is seeded and deterministic.',
    place: 'bottom',
  },
  {
    sel: '[data-tour="surge"]',
    title: 'Stress-test it',
    body: 'Trigger an ED surge to flood the hospital with boarders. Watch alerts fire, KPIs shift and the recommendations change.',
    place: 'bottom',
  },
  {
    sel: '[data-tour="nav"]',
    title: 'Five workspaces',
    body: 'Pipeline (drag-and-drop discharges), Analytics, Forecast & What-If, and the EVS cleaning queue. Press ⌘K to jump anywhere.',
    place: 'right',
  },
]

export function Tour() {
  const step = useStore((s) => s.tourStep)
  const setTour = useStore((s) => s.setTour)
  const route = useStore((s) => s.route)
  const [rect, setRect] = useState<DOMRect | null>(null)
  const cur = step !== null ? STEPS[step] : null

  useLayoutEffect(() => {
    if (!cur) return
    const measure = () => {
      const el = document.querySelector(cur.sel)
      const r = el?.getBoundingClientRect()
      setRect(r && r.width > 0 ? r : null)
    }
    const el = document.querySelector(cur.sel)
    if (el && cur.place !== 'right')
      el.scrollIntoView({
        block: cur.sel.includes('board') ? 'start' : 'center',
        behavior: 'instant' as ScrollBehavior,
      })
    measure()
    const t = setTimeout(measure, 150)
    window.addEventListener('resize', measure)
    window.addEventListener('scroll', measure, true)
    return () => {
      clearTimeout(t)
      window.removeEventListener('resize', measure)
      window.removeEventListener('scroll', measure, true)
    }
  }, [cur, route])

  useEffect(() => {
    if (step === null) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setTour(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [step, setTour])

  if (step === null || !cur || route !== 'command') return null
  const pad = 8
  const W = 340
  const vw = window.innerWidth
  const vh = window.innerHeight
  let left = vw / 2 - W / 2
  let top = vh / 2 - 90
  if (rect) {
    if (cur.place === 'right') {
      left = rect.right + 16
      top = rect.top + 40
    } else {
      left = Math.min(Math.max(12, rect.left + rect.width / 2 - W / 2), vw - W - 12)
      const below = rect.bottom + 16
      top =
        cur.place === 'bottom' && below + 200 < vh
          ? below
          : Math.max(12, Math.min(rect.top - 200, vh - 220))
      if (cur.place === 'top')
        top = rect.top > 240 ? rect.top - 210 : Math.min(vh - 220, rect.top + 24)
    }
  }
  const last = step === STEPS.length - 1
  return (
    <div className="fixed inset-0 z-[70]" role="dialog" aria-label="Guided tour">
      <div className="absolute inset-0" onClick={() => setTour(null)} />
      {rect && (
        <motion.div
          className="pointer-events-none absolute rounded-2xl ring-2 ring-brand-teal"
          animate={{
            top: rect.top - pad,
            left: rect.left - pad,
            width: rect.width + pad * 2,
            height: Math.min(rect.height, vh * 0.7) + pad * 2,
          }}
          transition={{ duration: 0.24, ease: 'easeOut' }}
          style={{ boxShadow: '0 0 0 9999px rgba(2,6,23,0.55)' }}
        />
      )}
      {!rect && <div className="absolute inset-0 bg-slate-950/55" />}
      <motion.div
        key={step}
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.2 }}
        className="glass surface absolute p-5 shadow-2xl"
        style={{ left, top, width: W }}
      >
        <div className="mb-1 flex items-center justify-between">
          <span className="label">
            Step {step + 1} of {STEPS.length}
          </span>
          <div className="flex gap-1">
            {STEPS.map((_, i) => (
              <span
                key={i}
                className={`h-1.5 w-4 rounded-full ${i <= step ? 'brand-grad' : 'bg-mute/25'}`}
              />
            ))}
          </div>
        </div>
        <h3 className="text-[15px] font-semibold">{cur.title}</h3>
        <p className="mt-1 text-[13px] leading-relaxed text-mute">{cur.body}</p>
        <div className="mt-4 flex items-center justify-between">
          <Button variant="ghost" size="sm" onClick={() => setTour(null)}>
            Skip tour
          </Button>
          <div className="flex gap-2">
            {step > 0 && (
              <Button size="sm" onClick={() => setTour(step - 1)}>
                Back
              </Button>
            )}
            <Button
              size="sm"
              variant="primary"
              autoFocus
              onClick={() => setTour(last ? null : step + 1)}
            >
              {last ? 'Start exploring' : 'Next'}
            </Button>
          </div>
        </div>
      </motion.div>
    </div>
  )
}
