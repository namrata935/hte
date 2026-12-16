import { useMemo } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { AlertTriangle, CheckCircle2, Info, OctagonAlert } from 'lucide-react'
import { deriveAlerts, type SimState } from '@/sim'
import { cn } from '@/lib/utils'

const SEV = {
  critical: { Icon: OctagonAlert, c: '#EF4444', label: 'Critical' },
  warning: { Icon: AlertTriangle, c: '#F59E0B', label: 'Warning' },
  info: { Icon: Info, c: '#3B82F6', label: 'Info' },
} as const

export function AlertStrip({ sim }: { sim: SimState }) {
  const alerts = useMemo(() => deriveAlerts(sim), [sim])
  if (alerts.length === 0)
    return (
      <div role="status" className="surface flex items-center gap-2.5 px-4 py-3 text-[13px]">
        <CheckCircle2 className="h-4 w-4 text-ok" aria-hidden />
        <span className="font-medium">All clear</span>
        <span className="text-mute">No active alerts. Flow is within thresholds.</span>
      </div>
    )
  return (
    <div
      className="flex gap-3 overflow-x-auto pb-1 scroll-thin"
      role="region"
      aria-label="Active alerts"
      aria-live="polite"
    >
      <AnimatePresence initial={false}>
        {alerts.slice(0, 6).map((a) => {
          const m = SEV[a.severity]
          return (
            <motion.div
              key={a.id}
              layout
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96 }}
              transition={{ duration: 0.2 }}
              className={cn(
                'surface flex min-w-[260px] shrink-0 items-center gap-3 px-4 py-3',
                a.severity === 'critical' && 'animate-pulse-soft',
              )}
              style={{
                borderColor: `${m.c}55`,
                background: `color-mix(in srgb, ${m.c} 7%, hsl(var(--card)))`,
              }}
            >
              <m.Icon
                className="h-[18px] w-[18px] shrink-0"
                style={{ color: m.c }}
                aria-label={m.label}
              />
              <div className="min-w-0 leading-tight">
                <p className="truncate text-[13px] font-semibold">{a.title}</p>
                <p className="truncate text-[11px] text-mute">{a.detail}</p>
              </div>
            </motion.div>
          )
        })}
      </AnimatePresence>
    </div>
  )
}
