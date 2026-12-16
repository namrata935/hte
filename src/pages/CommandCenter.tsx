import { useMemo } from 'react'
import { motion } from 'framer-motion'
import { Activity, AlertTriangle, Info, OctagonAlert } from 'lucide-react'
import { useStore } from '@/store/useStore'
import {
  BARRIER_BY_ID,
  BARRIERS,
  TARGETS,
  computeKpis,
  dischargedToday,
  fmtTime,
  type BarrierId,
  type SimState,
} from '@/sim'
import { AlertStrip } from '@/components/AlertStrip'
import { BedBoard } from '@/components/BedBoard'
import { KpiCard, type Status } from '@/components/KpiCard'
import { Card, EmptyState } from '@/components/ui/primitives'
import { BARRIER_COLOR, BARRIER_ICON } from '@/lib/meta'

const stagger = { hidden: {}, show: { transition: { staggerChildren: 0.05 } } }
const rise = {
  hidden: { opacity: 0, y: 8 },
  show: { opacity: 1, y: 0, transition: { duration: 0.24 } },
}

const lowGood = (v: number, t: number): Status => (v <= t ? 'good' : v <= t * 1.25 ? 'warn' : 'bad')
const highGood = (v: number, t: number): Status => (v >= t ? 'good' : v >= t * 0.8 ? 'warn' : 'bad')

function Kpis({ sim }: { sim: SimState }) {
  const k = useMemo(() => computeKpis(sim), [sim])
  const today = dischargedToday(sim)
  const ready = sim.beds.filter((b) => b.state === 'ready').length
  const utilStatus: Status =
    k.utilization > 95 ? 'bad' : k.utilization > TARGETS.utilization ? 'warn' : 'good'
  const occStatus: Status =
    k.occupancy <= TARGETS.occupancyMax ? 'good' : k.occupancy <= 96 ? 'warn' : 'bad'
  const bStatus: Status = k.boarding <= TARGETS.boarding ? 'good' : k.boarding <= 8 ? 'warn' : 'bad'
  const rStatus: Status = ready >= 3 ? 'good' : ready >= 1 ? 'warn' : 'bad'
  const cards = [
    {
      label: 'Avg bed turnover',
      hint: 'Patient left → next patient arrived, last 24 h',
      value: k.turnover,
      unit: 'min',
      delta: k.delta.turnover,
      upIsGood: false,
      series: k.series.turnover,
      status: lowGood(k.turnover, TARGETS.turnover),
      progress: Math.min(1, TARGETS.turnover / Math.max(1, k.turnover)),
      targetText: `Target ≤ ${TARGETS.turnover} min`,
    },
    {
      label: 'Order → departure',
      hint: 'Discharge order written → patient leaves the bed',
      value: k.orderToLeft,
      unit: 'min',
      delta: k.delta.orderToLeft,
      upIsGood: false,
      series: k.series.orderToLeft,
      status: lowGood(k.orderToLeft, TARGETS.orderToLeft),
      progress: Math.min(1, TARGETS.orderToLeft / Math.max(1, k.orderToLeft)),
      targetText: `Target ≤ ${TARGETS.orderToLeft} min`,
    },
    {
      label: 'Discharged before noon',
      hint: 'Share of patients leaving before 12:00 (rolling 3 days)',
      value: k.beforeNoon,
      unit: '%',
      delta: k.delta.beforeNoon,
      upIsGood: true,
      series: k.series.beforeNoon,
      status: highGood(k.beforeNoon, TARGETS.beforeNoon),
      progress: Math.min(1, k.beforeNoon / TARGETS.beforeNoon),
      targetText: `Target ≥ ${TARGETS.beforeNoon}%`,
      sub: `${today.beforeNoon}/${today.total} today`,
    },
    {
      label: 'ED boarding',
      hint: 'Admitted ED patients waiting for an inpatient bed',
      value: k.boarding,
      unit: 'pts',
      delta: k.delta.boarding,
      upIsGood: false,
      series: k.series.boarding,
      status: bStatus,
      progress: Math.min(1, TARGETS.boarding / Math.max(1, k.boarding)),
      targetText: `Target ≤ ${TARGETS.boarding}`,
      sub: k.boarding ? `avg wait ${Math.round(k.boardingAvgWait)} min` : 'no waits',
    },
    {
      label: 'Occupancy',
      hint: 'Beds with a patient ÷ staffed beds',
      value: k.occupancy,
      decimals: 1,
      unit: '%',
      delta: k.delta.occupancy,
      upIsGood: false,
      series: k.series.occupancy,
      status: occStatus,
      progress: Math.min(1, TARGETS.occupancyMax / Math.max(1, k.occupancy)),
      targetText: `Target ≤ ${TARGETS.occupancyMax}%`,
    },
    {
      label: 'Predicted discharges today',
      hint: 'Completed + in-flight + expected from current census',
      value: k.predicted,
      unit: '',
      delta: k.delta.predicted,
      upIsGood: true,
      series: k.series.predicted,
      status: highGood(k.predicted, TARGETS.predicted),
      progress: Math.min(1, k.predicted / TARGETS.predicted),
      targetText: `Goal ${TARGETS.predicted}`,
      sub: `${today.total} done`,
    },
    {
      label: 'EVS crew utilization',
      hint: 'Cleaners on a task ÷ cleaners on shift',
      value: k.utilization,
      unit: '%',
      delta: k.delta.utilization,
      upIsGood: null,
      series: k.series.utilization,
      status: utilStatus,
      progress: Math.min(1, k.utilization / TARGETS.utilization),
      targetText: `Healthy ≤ ${TARGETS.utilization}%`,
      sub: `${sim.tasks.filter((t) => t.status === 'queued').length} queued`,
    },
    {
      label: 'Clean beds ready',
      hint: 'Beds clean and available right now',
      value: ready,
      unit: 'beds',
      delta: 0,
      upIsGood: true,
      series: k.series.boarding.map((_, i, a) =>
        i === a.length - 1 ? ready : Math.max(0, 6 - k.series.boarding[i] * 0.4),
      ),
      status: rStatus,
      progress: Math.min(1, ready / 3),
      targetText: 'Buffer ≥ 3 beds',
    },
  ]
  return (
    <motion.div
      variants={stagger}
      initial="hidden"
      animate="show"
      className="grid grid-cols-1 gap-6 sm:grid-cols-2 xl:grid-cols-4"
      data-tour="kpis"
    >
      {cards.map((c) => (
        <motion.div key={c.label} variants={rise}>
          <KpiCard {...c} />
        </motion.div>
      ))}
    </motion.div>
  )
}

function Activity_({ sim }: { sim: SimState }) {
  const sev = {
    critical: [OctagonAlert, '#EF4444'],
    warning: [AlertTriangle, '#F59E0B'],
    info: [Info, '#3B82F6'],
  } as const
  return (
    <Card className="p-5">
      <h2 className="mb-3 flex items-center gap-2 text-base font-semibold">
        <Activity className="h-4 w-4 text-brand-teal" aria-hidden />
        Live activity
      </h2>
      {sim.events.length === 0 ? (
        <EmptyState
          icon={Activity}
          title="Quiet so far"
          hint="Surges, expedites and alerts will stream in here."
        />
      ) : (
        <ul className="space-y-1">
          {sim.events.slice(0, 7).map((e) => {
            const [Icon, c] = sev[e.severity]
            return (
              <li
                key={e.id}
                className="flex items-start gap-2.5 rounded-lg px-1 py-1.5 text-[13px]"
              >
                <Icon className="mt-0.5 h-4 w-4 shrink-0" style={{ color: c }} aria-hidden />
                <span className="flex-1">{e.text}</span>
                <span className="num text-[11px] text-mute">{fmtTime(e.t)}</span>
              </li>
            )
          })}
        </ul>
      )}
    </Card>
  )
}

function ActiveBarriers({ sim }: { sim: SimState }) {
  const counts = useMemo(() => {
    const m = new Map<BarrierId, number>()
    for (const c of sim.cases)
      if (c.stage === 'pending')
        for (const b of c.barriers) if (!b.cleared) m.set(b.id, (m.get(b.id) ?? 0) + 1)
    return BARRIERS.map((b) => ({ ...b, n: m.get(b.id) ?? 0 })).sort((a, b) => b.n - a.n)
  }, [sim.cases])
  const max = Math.max(1, ...counts.map((c) => c.n))
  return (
    <Card className="p-5">
      <h2 className="mb-3 text-base font-semibold">What's holding discharges right now</h2>
      <ul className="space-y-2.5">
        {counts.map((c) => {
          const Icon = BARRIER_ICON[c.id]
          return (
            <li key={c.id} className="flex items-center gap-3 text-[13px]">
              <Icon
                className="h-4 w-4 shrink-0"
                style={{ color: BARRIER_COLOR[c.id] }}
                aria-hidden
              />
              <span className="w-40 shrink-0 truncate">{BARRIER_BY_ID[c.id].label}</span>
              <div className="h-2 flex-1 overflow-hidden rounded-full bg-mute/10">
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{ width: `${(c.n / max) * 100}%`, background: BARRIER_COLOR[c.id] }}
                />
              </div>
              <span className="num w-5 text-right font-medium">{c.n}</span>
            </li>
          )
        })}
      </ul>
    </Card>
  )
}

export function CommandCenter() {
  const sim = useStore((s) => s.sim)
  if (!sim) return null
  return (
    <div className="space-y-6">
      <AlertStrip sim={sim} />
      <Kpis sim={sim} />
      <BedBoard sim={sim} />
      <div className="grid gap-6 lg:grid-cols-2">
        <Activity_ sim={sim} />
        <ActiveBarriers sim={sim} />
      </div>
    </div>
  )
}
