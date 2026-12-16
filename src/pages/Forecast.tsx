import { useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  CheckCircle2,
  Info,
  Lightbulb,
  OctagonAlert,
  RotateCcw,
} from 'lucide-react'
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { useStore } from '@/store/useStore'
import {
  NO_CHANGE,
  TARGETS,
  buildBaseline,
  buildForecast,
  projectScenario,
  recommend,
  type Recommendation,
  type Scenario,
} from '@/sim'
import { Button, Card, PageHeader, Slider } from '@/components/ui/primitives'
import { AnimatedNumber, ChartTooltip } from '@/components/ui/visuals'
import { cn } from '@/lib/utils'

const axis = { fontSize: 11, fill: 'hsl(var(--mute))' }
const REC = {
  critical: { Icon: OctagonAlert, c: '#EF4444' },
  warning: { Icon: AlertTriangle, c: '#F59E0B' },
  info: { Icon: Info, c: '#3B82F6' },
  ok: { Icon: CheckCircle2, c: '#22C55E' },
} as const

function Result({
  label,
  value,
  base,
  unit,
  decimals = 0,
  lowerIsBetter,
}: {
  label: string
  value: number
  base: number
  unit: string
  decimals?: number
  lowerIsBetter: boolean
}) {
  const diff = value - base
  const flat = Math.abs(diff) < 0.05 * (decimals + 1)
  const good = lowerIsBetter ? diff < 0 : diff > 0
  const color = flat ? 'hsl(var(--mute))' : good ? '#22C55E' : '#EF4444'
  return (
    <div className="rounded-2xl border bg-mute/[0.04] p-4">
      <p className="label">{label}</p>
      <div className="mt-1.5 flex items-end gap-1.5">
        <AnimatedNumber
          value={value}
          decimals={decimals}
          className="num text-[2rem] font-semibold leading-none"
        />
        <span className="num pb-0.5 text-xs text-mute">{unit}</span>
      </div>
      <p className="num mt-2 flex items-center gap-1 text-[11px]" style={{ color }}>
        {flat ? (
          '— no change'
        ) : (
          <>
            {diff < 0 ? (
              <ArrowDownRight className="h-3 w-3" aria-hidden />
            ) : (
              <ArrowUpRight className="h-3 w-3" aria-hidden />
            )}
            {Math.abs(diff).toFixed(decimals)} {unit} vs now
          </>
        )}
      </p>
    </div>
  )
}

function Lever({
  title,
  value,
  display,
  children,
}: {
  title: string
  value: string
  display: string
  children: React.ReactNode
}) {
  return (
    <div>
      <div className="mb-2 flex items-baseline justify-between">
        <span className="text-[13px] font-medium">{title}</span>
        <span className="num text-xs text-brand-teal">{display}</span>
      </div>
      {children}
      <p className="mt-1.5 text-[11px] text-mute">{value}</p>
    </div>
  )
}

function RecCard({ r }: { r: Recommendation }) {
  const m = REC[r.severity]
  return (
    <li
      className="flex gap-3 rounded-2xl border p-3.5"
      style={{ background: `color-mix(in srgb, ${m.c} 5%, transparent)` }}
    >
      <m.Icon className="mt-0.5 h-[18px] w-[18px] shrink-0" style={{ color: m.c }} aria-hidden />
      <div className="min-w-0">
        <p className="text-[13px] font-semibold">{r.title}</p>
        <p className="mt-0.5 text-xs text-mute">{r.detail}</p>
        {r.impact && (
          <p className="mt-1.5 text-xs font-medium" style={{ color: m.c }}>
            → {r.impact}
          </p>
        )}
      </div>
    </li>
  )
}

export function Forecast() {
  const sim = useStore((s) => s.sim)
  const [sc, setSc] = useState<Scenario>(NO_CHANGE)
  const bucket = sim ? Math.floor(sim.now / 5) : 0
  const model = useMemo(() => {
    if (!sim) return null
    const base = buildBaseline(sim)
    return {
      base,
      now: projectScenario(base, NO_CHANGE),
      recs: recommend(sim),
      baseFc: buildForecast(sim, NO_CHANGE),
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bucket, sim?.params.evsStaff, sim?.surgeUntil])
  const scFc = useMemo(
    () => (sim ? buildForecast(sim, sc) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [bucket, sc, sim?.params.evsStaff, sim?.surgeUntil],
  )
  if (!sim || !model) return null

  const proj = projectScenario(model.base, sc)
  const changed = sc.evsDelta !== 0 || sc.beforeNoonShift !== 0 || sc.transportCut !== 0
  const chart = scFc.map((p, i) => ({ ...p, baseFree: model.baseFc[i].freeBeds }))
  const lowest = Math.min(...scFc.map((p) => p.freeBeds))
  const staff = model.base.staff + sc.evsDelta
  const presets: { label: string; sc: Scenario }[] = [
    { label: 'Afternoon surge staffing', sc: { evsDelta: 2, beforeNoonShift: 0, transportCut: 0 } },
    { label: 'Early discharge push', sc: { evsDelta: 0, beforeNoonShift: 15, transportCut: 0 } },
    { label: 'Pre-booked transport', sc: { evsDelta: 0, beforeNoonShift: 0, transportCut: 20 } },
    { label: 'All three', sc: { evsDelta: 2, beforeNoonShift: 15, transportCut: 20 } },
  ]
  const peakBoard = Math.max(...scFc.map((p) => p.boarders))

  return (
    <div>
      <PageHeader
        title="Forecast & What-If"
        subtitle="24-hour outlook from the live census, plus a sandbox to test staffing and process changes. Sliders never change the live simulation."
        actions={
          changed ? (
            <Button onClick={() => setSc(NO_CHANGE)}>
              <RotateCcw className="h-4 w-4" aria-hidden />
              Reset scenario
            </Button>
          ) : undefined
        }
      />
      <div className="grid gap-6 xl:grid-cols-12">
        <Card className="p-5 xl:col-span-8">
          <div className="mb-1 flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold">Next 24 hours</h2>
              <p className="text-xs text-mute">
                Expected discharges and admissions per hour, with projected free beds.
              </p>
            </div>
            <div className="flex gap-4 text-right">
              <div>
                <p className="label">Lowest free beds</p>
                <p
                  className={cn(
                    'num text-lg font-semibold',
                    lowest < 0 ? 'text-crit' : lowest < 3 ? 'text-warn' : 'text-ok',
                  )}
                >
                  {Math.round(lowest) || 0}
                </p>
              </div>
              <div>
                <p className="label">Peak boarders</p>
                <p
                  className={cn(
                    'num text-lg font-semibold',
                    peakBoard > TARGETS.boarding ? 'text-warn' : 'text-ok',
                  )}
                >
                  {peakBoard}
                </p>
              </div>
            </div>
          </div>
          <div
            className="h-[360px]"
            role="img"
            aria-label="Forecast of hourly discharges, admissions and projected free beds for the next 24 hours"
          >
            <ResponsiveContainer>
              <ComposedChart data={chart} margin={{ top: 12, right: 4, left: -18, bottom: 0 }}>
                <defs>
                  <linearGradient id="gDis" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stopColor="#14B8A6" stopOpacity={0.35} />
                    <stop offset="1" stopColor="#14B8A6" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="gAdm" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stopColor="#3B82F6" stopOpacity={0.3} />
                    <stop offset="1" stopColor="#3B82F6" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid vertical={false} stroke="var(--grid)" />
                <XAxis dataKey="label" tick={axis} axisLine={false} tickLine={false} interval={2} />
                <YAxis yAxisId="l" tick={axis} axisLine={false} tickLine={false} />
                <YAxis
                  yAxisId="r"
                  orientation="right"
                  tick={axis}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip content={<ChartTooltip unit="" />} />
                <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12 }} />
                <ReferenceLine
                  yAxisId="r"
                  y={0}
                  stroke="#EF4444"
                  strokeDasharray="4 4"
                  label={{
                    value: 'Boarding below 0',
                    position: 'insideBottomRight',
                    fontSize: 10,
                    fill: '#EF4444',
                  }}
                />
                <Area
                  yAxisId="l"
                  type="monotone"
                  dataKey="discharges"
                  name="Expected discharges"
                  stroke="#14B8A6"
                  strokeWidth={2}
                  fill="url(#gDis)"
                  animationDuration={280}
                />
                <Area
                  yAxisId="l"
                  type="monotone"
                  dataKey="admissions"
                  name="Expected admissions"
                  stroke="#3B82F6"
                  strokeWidth={2}
                  fill="url(#gAdm)"
                  animationDuration={280}
                />
                {changed && (
                  <Line
                    yAxisId="r"
                    type="monotone"
                    dataKey="baseFree"
                    name="Free beds (current plan)"
                    stroke="hsl(var(--mute))"
                    strokeDasharray="4 4"
                    strokeWidth={1.5}
                    dot={false}
                    animationDuration={0}
                  />
                )}
                <Line
                  yAxisId="r"
                  type="monotone"
                  dataKey="freeBeds"
                  name={changed ? 'Free beds (scenario)' : 'Projected free beds'}
                  stroke="#8B5CF6"
                  strokeWidth={2.5}
                  dot={false}
                  animationDuration={280}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="p-5 xl:col-span-4">
          <h2 className="text-base font-semibold">What-if levers</h2>
          <p className="mb-5 text-xs text-mute">Drag to test a change. Results update instantly.</p>
          <div className="space-y-6">
            <Lever
              title="EVS staff on shift"
              display={`${staff} cleaners (${sc.evsDelta >= 0 ? '+' : ''}${sc.evsDelta})`}
              value={`Currently ${model.base.staff} on the day shift.`}
            >
              <Slider
                label="Change in cleaners"
                value={sc.evsDelta}
                min={-3}
                max={6}
                onChange={(v) => setSc({ ...sc, evsDelta: v })}
              />
            </Lever>
            <Lever
              title="Discharged before noon"
              display={`${Math.round(proj.beforeNoon)}% (+${sc.beforeNoonShift} pts)`}
              value={`Currently ${Math.round(model.base.beforeNoon)}%. Target ${TARGETS.beforeNoon}%.`}
            >
              <Slider
                label="Percentage points before noon"
                value={sc.beforeNoonShift}
                min={0}
                max={30}
                onChange={(v) => setSc({ ...sc, beforeNoonShift: v })}
              />
            </Lever>
            <Lever
              title="Reduce transport delay"
              display={`−${sc.transportCut} min`}
              value={`Pickup averages ~${Math.round(model.base.transportMin)} min after clearance.`}
            >
              <Slider
                label="Minutes of transport delay removed"
                value={sc.transportCut}
                min={0}
                max={30}
                onChange={(v) => setSc({ ...sc, transportCut: v })}
              />
            </Lever>
          </div>
          <div className="mt-6 border-t pt-4">
            <p className="label mb-2">Quick scenarios</p>
            <div className="flex flex-wrap gap-2">
              {presets.map((p) => (
                <Button key={p.label} size="sm" onClick={() => setSc(p.sc)}>
                  {p.label}
                </Button>
              ))}
            </div>
          </div>
        </Card>
      </div>

      <motion.div layout className="mt-6 grid gap-6 xl:grid-cols-12">
        <Card className="p-5 xl:col-span-7">
          <h2 className="mb-4 text-base font-semibold">Projected impact</h2>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <Result
              label="Avg turnover"
              value={proj.turnover}
              base={model.now.turnover}
              unit="min"
              lowerIsBetter
            />
            <Result
              label="Order → departure"
              value={proj.orderToLeft}
              base={model.now.orderToLeft}
              unit="min"
              lowerIsBetter
            />
            <Result
              label="ED boarding"
              value={proj.boarding}
              base={model.now.boarding}
              unit="pts"
              decimals={1}
              lowerIsBetter
            />
            <Result
              label="Occupancy"
              value={proj.occupancy}
              base={model.now.occupancy}
              unit="%"
              decimals={1}
              lowerIsBetter={false}
            />
          </div>
          <div className="mt-5">
            <p className="label mb-2">Turnover breakdown (min)</p>
            <div
              className="flex h-3 overflow-hidden rounded-full bg-mute/10"
              role="img"
              aria-label="Projected turnover phase breakdown"
            >
              {(
                [
                  ['waitClean', '#F59E0B'],
                  ['clean', '#14B8A6'],
                  ['waitAssign', '#3B82F6'],
                  ['transit', '#94A3B8'],
                ] as const
              ).map(([k, c]) => (
                <div
                  key={k}
                  className="h-full transition-all duration-300"
                  style={{ width: `${(proj.phases[k] / proj.turnover) * 100}%`, background: c }}
                  title={`${k}: ${Math.round(proj.phases[k])} min`}
                />
              ))}
            </div>
            <p className="num mt-2 flex flex-wrap gap-x-4 text-[11px] text-mute">
              <span style={{ color: '#F59E0B' }}>
                ■ wait clean {Math.round(proj.phases.waitClean)}
              </span>
              <span style={{ color: '#14B8A6' }}>■ clean {Math.round(proj.phases.clean)}</span>
              <span style={{ color: '#3B82F6' }}>
                ■ wait assign {Math.round(proj.phases.waitAssign)}
              </span>
              <span>■ transit {Math.round(proj.phases.transit)}</span>
            </p>
          </div>
          <p className="mt-5 rounded-xl bg-mute/[0.06] p-3 text-[11px] leading-relaxed text-mute">
            Model: cleaner wait follows queueing load at the peak hour (ρ = tasks/h × clean time ÷
            cleaners). Earlier discharges and faster pickups shorten the wait for assignment, which
            cuts boarding and refills beds sooner.
          </p>
        </Card>
        <Card className="p-5 xl:col-span-5">
          <h2 className="mb-3 flex items-center gap-2 text-base font-semibold">
            <Lightbulb className="h-4 w-4 text-warn" aria-hidden />
            Recommendations
          </h2>
          <ul className="space-y-3">
            {model.recs.map((r) => (
              <RecCard key={r.id} r={r} />
            ))}
          </ul>
        </Card>
      </motion.div>
    </div>
  )
}
