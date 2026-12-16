import { useMemo, useState } from 'react'
import * as Popover from '@radix-ui/react-popover'
import { motion } from 'framer-motion'
import {
  ArrowDown,
  ArrowUp,
  CalendarDays,
  ChevronsUpDown,
  Download,
  Printer,
  SearchX,
} from 'lucide-react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  LabelList,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { toast } from 'sonner'
import { useStore } from '@/store/useStore'
import {
  BARRIER_BY_ID,
  DOW_LABELS,
  MIN_PER_DAY,
  UNIT_BY_ID,
  avgPhases,
  beforeNoonShare,
  dayIndex,
  dayToISO,
  fmtDate,
  fmtTime,
  heatmap,
  inRange,
  isoToDay,
  leftByHour,
  pareto,
  phases,
  slowest,
  turnoverByUnit,
  type CycleRecord,
} from '@/sim'
import { BARRIER_COLOR, PHASE_COLORS, PHASE_LABELS } from '@/lib/meta'
import { Button, Card, EmptyState, PageHeader, Segmented, Tip } from '@/components/ui/primitives'
import { ChartTooltip } from '@/components/ui/visuals'
import { cn, downloadText, fmtDur } from '@/lib/utils'

type Preset = '24h' | '7d' | '14d' | 'all' | 'custom'
const axis = { fontSize: 11, fill: 'hsl(var(--mute))' }

function heatColor(v: number, lo: number, hi: number): string {
  const t = hi === lo ? 0 : Math.max(0, Math.min(1, (v - lo) / (hi - lo)))
  // teal -> amber -> red
  const a = t < 0.5 ? [20, 184, 166] : [245, 158, 11]
  const b = t < 0.5 ? [245, 158, 11] : [239, 68, 68]
  const k = t < 0.5 ? t * 2 : (t - 0.5) * 2
  const c = a.map((x, i) => Math.round(x + (b[i] - x) * k))
  return `rgba(${c[0]},${c[1]},${c[2]},${0.28 + t * 0.6})`
}

type SortKey = 'bed' | 'unit' | 'left' | 'waitClean' | 'clean' | 'waitAssign' | 'turnover'

function exportCsv(cycles: CycleRecord[], label: string): void {
  const head = [
    'bed',
    'unit',
    'order',
    'left',
    'clean_start',
    'clean_done',
    'assigned',
    'arrived',
    'wait_clean_min',
    'clean_min',
    'wait_assign_min',
    'turnover_min',
    'order_to_left_min',
    'barriers',
  ]
  const rows = cycles.map((c) => {
    const p = phases(c)
    const ts = (t: number) => `${fmtDate(t)} ${fmtTime(t)}`
    return [
      c.bedLabel,
      UNIT_BY_ID[c.unit].name,
      ts(c.orderAt),
      ts(c.leftAt),
      ts(c.cleanStartAt),
      ts(c.cleanDoneAt),
      ts(c.assignedAt),
      ts(c.arrivedAt),
      p.waitClean,
      p.clean,
      p.waitAssign,
      p.turnover,
      p.orderToLeft,
      c.barriers.map((b) => `${b.id}:${b.minutes}`).join('|'),
    ].join(',')
  })
  downloadText(`bedflow-turnover-${label}.csv`, [head.join(','), ...rows].join('\n'))
  toast.success(`Exported ${cycles.length} bed cycles to CSV`)
}

export function Analytics() {
  const sim = useStore((s) => s.sim)
  const [preset, setPreset] = useState<Preset>('7d')
  const [custom, setCustom] = useState<{ from: number; to: number } | null>(null)
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: 'turnover', dir: -1 })
  const today = sim ? dayIndex(sim.now) : 0
  const firstDay = sim && sim.cycles.length ? dayIndex(sim.cycles[0].arrivedAt) : 0

  const range = useMemo(() => {
    if (!sim) return { from: 0, to: 0 }
    const now = sim.now
    if (preset === '24h') return { from: now - MIN_PER_DAY, to: now + 1 }
    if (preset === '7d') return { from: (today - 6) * MIN_PER_DAY, to: now + 1 }
    if (preset === '14d') return { from: (today - 13) * MIN_PER_DAY, to: now + 1 }
    if (preset === 'custom' && custom)
      return { from: custom.from * MIN_PER_DAY, to: (custom.to + 1) * MIN_PER_DAY }
    return { from: 0, to: now + 1 }
  }, [sim, preset, custom, today])

  const cycleCount = sim?.cycles.length ?? 0
  const data = useMemo(() => {
    if (!sim) return null
    const cycles = inRange(sim.cycles, range.from, range.to)
    const byUnit = turnoverByUnit(cycles)
    const hours = leftByHour(cycles)
    return {
      cycles,
      byUnit: byUnit.map((u) => ({ ...u, name: UNIT_BY_ID[u.unit].short })),
      avg: avgPhases(cycles),
      heat: heatmap(cycles),
      pareto: pareto(cycles),
      hours,
      beforeNoon: beforeNoonShare(cycles.map((c) => c.leftAt)),
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sim?.seed, cycleCount, range.from, range.to])

  const rows = useMemo(() => {
    if (!data) return []
    const val = (c: CycleRecord): number | string => {
      const p = phases(c)
      switch (sort.key) {
        case 'bed':
          return c.bedLabel
        case 'unit':
          return UNIT_BY_ID[c.unit].name
        case 'left':
          return c.leftAt
        case 'waitClean':
          return p.waitClean
        case 'clean':
          return p.clean
        case 'waitAssign':
          return p.waitAssign
        default:
          return p.turnover
      }
    }
    const pool = sort.key === 'turnover' ? slowest(data.cycles, 400) : data.cycles
    return [...pool]
      .sort((a, b) => {
        const x = val(a)
        const y = val(b)
        return (typeof x === 'string' ? x.localeCompare(y as string) : x - (y as number)) * sort.dir
      })
      .slice(0, 12)
  }, [data, sort])

  if (!sim || !data) return null
  const d = data
  const empty = d.cycles.length === 0
  const heatVals = d.heat.filter((c) => c.n > 0).map((c) => c.avg)
  const lo = heatVals.length ? Math.min(...heatVals) : 0
  const hi = heatVals.length ? Math.max(...heatVals) : 1
  const rangeLabel = `${fmtDate(range.from)} – ${fmtDate(Math.min(range.to - 1, sim.now))}`
  const th = (key: SortKey, label: string, right = false) => (
    <th
      scope="col"
      className={cn('whitespace-nowrap px-3 py-2 font-medium', right && 'text-right')}
      aria-sort={sort.key === key ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none'}
    >
      <button
        className={cn(
          'inline-flex items-center gap-1 uppercase tracking-wider hover:text-fg',
          right && 'flex-row-reverse',
        )}
        onClick={() =>
          setSort((s) => (s.key === key ? { key, dir: (s.dir * -1) as 1 | -1 } : { key, dir: -1 }))
        }
      >
        {label}
        {sort.key === key ? (
          sort.dir === 1 ? (
            <ArrowUp className="h-3 w-3" />
          ) : (
            <ArrowDown className="h-3 w-3" />
          )
        ) : (
          <ChevronsUpDown className="h-3 w-3 opacity-40" />
        )}
      </button>
    </th>
  )

  const stat = (label: string, value: string, sub?: string) => (
    <Card className="px-5 py-4">
      <p className="label">{label}</p>
      <p className="num mt-1 text-2xl font-semibold">{value}</p>
      {sub && <p className="text-[11px] text-mute">{sub}</p>}
    </Card>
  )

  return (
    <div>
      <PageHeader
        title="Turnover Analytics"
        subtitle={`${rangeLabel} · ${d.cycles.length} completed bed cycles`}
        actions={
          <>
            <Segmented<Preset>
              label="Date range"
              value={preset}
              onChange={setPreset}
              options={[
                { value: '24h', label: '24 h' },
                { value: '7d', label: '7 d' },
                { value: '14d', label: '14 d' },
                { value: 'all', label: 'All' },
              ]}
            />
            <Popover.Root>
              <Popover.Trigger asChild>
                <Button variant={preset === 'custom' ? 'primary' : 'outline'}>
                  <CalendarDays className="h-4 w-4" aria-hidden />
                  Custom
                </Button>
              </Popover.Trigger>
              <Popover.Portal>
                <Popover.Content
                  align="end"
                  sideOffset={8}
                  className="glass surface z-50 w-[270px] space-y-3 p-4 shadow-lift"
                >
                  <p className="label">Custom range</p>
                  {(['from', 'to'] as const).map((k) => (
                    <label
                      key={k}
                      className="flex items-center justify-between gap-3 text-xs text-mute"
                    >
                      <span className="capitalize">{k}</span>
                      <input
                        type="date"
                        className="h-9 rounded-xl border bg-card px-2 text-[13px] text-fg"
                        min={dayToISO(firstDay)}
                        max={dayToISO(today)}
                        value={dayToISO(custom?.[k] ?? (k === 'from' ? today - 6 : today))}
                        onChange={(e) => {
                          const v = isoToDay(e.target.value)
                          if (Number.isNaN(v)) return
                          const cur = custom ?? { from: today - 6, to: today }
                          const nx = { ...cur, [k]: v }
                          if (nx.from > nx.to) {
                            if (k === 'from') nx.to = v
                            else nx.from = v
                          }
                          setCustom(nx)
                          setPreset('custom')
                        }}
                      />
                    </label>
                  ))}
                  <p className="text-[11px] text-mute">
                    Simulated history covers {fmtDate(firstDay * MIN_PER_DAY)} to today.
                  </p>
                </Popover.Content>
              </Popover.Portal>
            </Popover.Root>
            <Button onClick={() => exportCsv(d.cycles, preset)} data-no-print>
              <Download className="h-4 w-4" aria-hidden />
              CSV
            </Button>
            <Button onClick={() => window.print()} data-no-print>
              <Printer className="h-4 w-4" aria-hidden />
              PDF
            </Button>
          </>
        }
      />

      {empty ? (
        <Card>
          <EmptyState
            icon={SearchX}
            title="No bed cycles in this range"
            hint="Pick a wider date range. Cycles appear once a next patient has arrived."
          />
        </Card>
      ) : (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.25 }}
          className="space-y-6"
        >
          <div className="grid grid-cols-2 gap-6 lg:grid-cols-4">
            {stat('Avg turnover', fmtDur(d.avg.turnover), 'patient left → next arrived')}
            {stat('Avg order → left', fmtDur(d.avg.orderToLeft), 'discharge order to departure')}
            {stat('Before noon', `${Math.round(d.beforeNoon)}%`, 'target 40%')}
            {stat(
              'Slowest cycle',
              fmtDur(Math.max(...d.cycles.map((c) => c.arrivedAt - c.leftAt))),
              'in range',
            )}
          </div>

          <div className="grid gap-6 xl:grid-cols-12">
            <Card className="p-5 xl:col-span-7">
              <h2 className="text-base font-semibold">Turnover by phase and unit</h2>
              <p className="mb-3 text-xs text-mute">
                Average minutes from patient-left to next-patient-arrived.
              </p>
              <div
                className="h-[320px]"
                role="img"
                aria-label="Stacked bar chart of average turnover minutes by phase for each unit"
              >
                <ResponsiveContainer>
                  <BarChart data={d.byUnit} margin={{ top: 22, right: 8, left: -12, bottom: 0 }}>
                    <CartesianGrid vertical={false} stroke="var(--grid)" />
                    <XAxis dataKey="name" tick={axis} axisLine={false} tickLine={false} />
                    <YAxis tick={axis} axisLine={false} tickLine={false} unit="m" />
                    <Tooltip
                      cursor={{ fill: 'hsl(var(--mute) / 0.08)' }}
                      content={<ChartTooltip />}
                    />
                    <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12 }} />
                    <Bar
                      dataKey="waitClean"
                      name={PHASE_LABELS.waitClean}
                      stackId="a"
                      fill={PHASE_COLORS.waitClean}
                      animationDuration={280}
                    />
                    <Bar
                      dataKey="clean"
                      name={PHASE_LABELS.clean}
                      stackId="a"
                      fill={PHASE_COLORS.clean}
                      animationDuration={280}
                    />
                    <Bar
                      dataKey="waitAssign"
                      name={PHASE_LABELS.waitAssign}
                      stackId="a"
                      fill={PHASE_COLORS.waitAssign}
                      animationDuration={280}
                    />
                    <Bar
                      dataKey="transit"
                      name={PHASE_LABELS.transit}
                      stackId="a"
                      fill={PHASE_COLORS.transit}
                      radius={[6, 6, 0, 0]}
                      animationDuration={280}
                    >
                      <LabelList
                        dataKey="turnover"
                        position="top"
                        formatter={(v: number) => Math.round(v)}
                        style={{
                          fontSize: 11,
                          fill: 'hsl(var(--fg))',
                          fontFamily: 'JetBrains Mono Variable',
                        }}
                      />
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>

            <Card className="p-5 xl:col-span-5">
              <h2 className="text-base font-semibold">Departures by hour</h2>
              <p className="mb-3 text-xs text-mute">
                {Math.round(d.beforeNoon)}% of patients leave before noon. Dashed line marks the
                11:00 target.
              </p>
              <div
                className="h-[320px]"
                role="img"
                aria-label="Bar chart of patient departures by hour of day"
              >
                <ResponsiveContainer>
                  <BarChart data={d.hours} margin={{ top: 16, right: 8, left: -22, bottom: 0 }}>
                    <CartesianGrid vertical={false} stroke="var(--grid)" />
                    <XAxis
                      dataKey="hour"
                      tick={axis}
                      axisLine={false}
                      tickLine={false}
                      interval={2}
                      tickFormatter={(h: number) => `${String(h).padStart(2, '0')}`}
                    />
                    <YAxis tick={axis} axisLine={false} tickLine={false} allowDecimals={false} />
                    <Tooltip
                      cursor={{ fill: 'hsl(var(--mute) / 0.08)' }}
                      content={<ChartTooltip unit="patients" />}
                      labelFormatter={(h) => `${String(h).padStart(2, '0')}:00`}
                    />
                    <ReferenceLine
                      x={11}
                      stroke="#14B8A6"
                      strokeDasharray="4 4"
                      label={{
                        value: 'Target 11:00',
                        position: 'top',
                        fontSize: 11,
                        fill: '#14B8A6',
                      }}
                    />
                    <Bar
                      dataKey="count"
                      name="Departures"
                      radius={[6, 6, 0, 0]}
                      animationDuration={280}
                    >
                      {d.hours.map((h) => (
                        <Cell
                          key={h.hour}
                          fill={h.hour < 12 ? '#14B8A6' : '#3B82F6'}
                          fillOpacity={h.hour < 12 ? 0.95 : 0.55}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>
          </div>

          <Card className="p-5">
            <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold">Turnover heatmap</h2>
                <p className="text-xs text-mute">
                  Average turnover (min) by the hour the patient left and day of week. Darker,
                  redder cells are slower.
                </p>
              </div>
              <div className="flex items-center gap-2 text-[11px] text-mute">
                <span className="num">{Math.round(lo)}m</span>
                <span
                  className="h-2 w-28 rounded-full"
                  style={{
                    background: `linear-gradient(90deg, ${heatColor(lo, lo, hi)}, ${heatColor((lo + hi) / 2, lo, hi)}, ${heatColor(hi, lo, hi)})`,
                  }}
                />
                <span className="num">{Math.round(hi)}m</span>
                <span className="ml-2 flex items-center gap-1">
                  <span
                    className="h-3 w-3 rounded-sm border"
                    style={{
                      backgroundImage:
                        'repeating-linear-gradient(135deg, hsl(var(--mute)/.35) 0 1.5px, transparent 1.5px 4px)',
                    }}
                  />
                  no data
                </span>
              </div>
            </div>
            <div className="overflow-x-auto scroll-thin">
              <div className="min-w-[720px]" role="table" aria-label="Turnover heatmap">
                <div className="mb-1 ml-10 grid grid-cols-[repeat(24,minmax(0,1fr))] gap-1 text-[10px] text-mute">
                  {Array.from({ length: 24 }, (_, h) => (
                    <span key={h} className="num text-center">
                      {h % 3 === 0 ? String(h).padStart(2, '0') : ''}
                    </span>
                  ))}
                </div>
                {DOW_LABELS.map((dl, dow) => (
                  <div key={dl} className="mb-1 flex items-center gap-2" role="row">
                    <span className="w-8 text-[11px] text-mute">{dl}</span>
                    <div className="grid flex-1 grid-cols-[repeat(24,minmax(0,1fr))] gap-1">
                      {d.heat
                        .filter((c) => c.dow === dow)
                        .map((c) => (
                          <Tip
                            key={c.hour}
                            content={
                              c.n ? (
                                <span>
                                  <b>
                                    {dl} {String(c.hour).padStart(2, '0')}:00
                                  </b>
                                  <br />
                                  Avg turnover {fmtDur(c.avg)}
                                  <br />
                                  {c.n} bed cycle{c.n > 1 ? 's' : ''}
                                </span>
                              ) : (
                                <span>
                                  {dl} {String(c.hour).padStart(2, '0')}:00 · no data
                                </span>
                              )
                            }
                          >
                            <div
                              role="cell"
                              tabIndex={0}
                              aria-label={
                                c.n
                                  ? `${dl} ${c.hour}:00 average ${Math.round(c.avg)} minutes`
                                  : `${dl} ${c.hour}:00 no data`
                              }
                              className="num grid h-9 place-items-center rounded-md text-[9px] font-medium transition-transform hover:scale-110"
                              style={
                                c.n
                                  ? { background: heatColor(c.avg, lo, hi) }
                                  : {
                                      backgroundImage:
                                        'repeating-linear-gradient(135deg, hsl(var(--mute)/.2) 0 1.5px, transparent 1.5px 4px)',
                                    }
                              }
                            >
                              {c.n ? Math.round(c.avg) : ''}
                            </div>
                          </Tip>
                        ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </Card>

          <div className="grid gap-6 xl:grid-cols-12">
            <Card className="p-5 xl:col-span-5">
              <h2 className="text-base font-semibold">Delay bottlenecks (Pareto)</h2>
              <p className="mb-3 text-xs text-mute">
                Total barrier wait time by cause, with cumulative share. The top two or three causes
                drive most delay.
              </p>
              <div
                className="h-[320px]"
                role="img"
                aria-label="Pareto chart of discharge delay hours by barrier"
              >
                <ResponsiveContainer>
                  <ComposedChart
                    data={d.pareto.map((p) => ({ ...p, hours: Math.round(p.minutes / 6) / 10 }))}
                    margin={{ top: 8, right: 0, left: -16, bottom: 0 }}
                  >
                    <CartesianGrid vertical={false} stroke="var(--grid)" />
                    <XAxis
                      dataKey="label"
                      tick={{ ...axis, fontSize: 10 }}
                      axisLine={false}
                      tickLine={false}
                      interval={0}
                      angle={-35}
                      textAnchor="end"
                      height={54}
                    />
                    <YAxis yAxisId="l" tick={axis} axisLine={false} tickLine={false} unit="h" />
                    <YAxis
                      yAxisId="r"
                      orientation="right"
                      domain={[0, 100]}
                      tick={axis}
                      axisLine={false}
                      tickLine={false}
                      unit="%"
                    />
                    <Tooltip
                      cursor={{ fill: 'hsl(var(--mute) / 0.08)' }}
                      content={<ChartTooltip unit="" />}
                    />
                    <ReferenceLine
                      yAxisId="r"
                      y={80}
                      stroke="hsl(var(--mute))"
                      strokeDasharray="3 5"
                    />
                    <Bar
                      yAxisId="l"
                      dataKey="hours"
                      name="Delay hours"
                      radius={[6, 6, 0, 0]}
                      animationDuration={280}
                    >
                      {d.pareto.map((p) => (
                        <Cell key={p.id} fill={BARRIER_COLOR[p.id]} />
                      ))}
                    </Bar>
                    <Line
                      yAxisId="r"
                      dataKey="cumulativePct"
                      name="Cumulative %"
                      stroke="hsl(var(--fg))"
                      strokeWidth={2}
                      dot={{ r: 3 }}
                      animationDuration={280}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
              <ul className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-[11px] text-mute">
                {d.pareto.slice(0, 4).map((p) => (
                  <li key={p.id} className="flex justify-between">
                    <span className="truncate">{BARRIER_BY_ID[p.id].label}</span>
                    <span className="num ml-2 text-fg">{Math.round(p.avg)}m avg</span>
                  </li>
                ))}
              </ul>
            </Card>

            <Card className="overflow-hidden p-0 xl:col-span-7">
              <div className="p-5 pb-3">
                <h2 className="text-base font-semibold">Slowest bed cycles</h2>
                <p className="text-xs text-mute">
                  Click a column to sort. Showing 12 of the slowest in range.
                </p>
              </div>
              <div className="overflow-x-auto scroll-thin">
                <table className="w-full min-w-[640px] text-[13px]">
                  <thead className="border-y bg-mute/[0.04] text-[10px] text-mute">
                    <tr>
                      {th('bed', 'Bed')}
                      {th('unit', 'Unit')}
                      {th('left', 'Left')}
                      {th('waitClean', 'Wait clean', true)}
                      {th('clean', 'Clean', true)}
                      {th('waitAssign', 'Wait assign', true)}
                      {th('turnover', 'Turnover', true)}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((c) => {
                      const p = phases(c)
                      const worst = Math.max(p.waitClean, p.clean, p.waitAssign)
                      const cell = (v: number) => (
                        <td
                          className={cn(
                            'num whitespace-nowrap px-3 py-2 text-right',
                            v === worst && 'font-semibold text-warn',
                          )}
                        >
                          {Math.round(v)}m
                        </td>
                      )
                      return (
                        <tr key={c.id} className="border-b last:border-0 hover:bg-mute/[0.04]">
                          <td className="whitespace-nowrap px-3 py-2 font-medium">{c.bedLabel}</td>
                          <td className="whitespace-nowrap px-3 py-2 text-mute">
                            {UNIT_BY_ID[c.unit].name}
                          </td>
                          <td className="num whitespace-nowrap px-3 py-2 text-mute">
                            {fmtDate(c.leftAt)} {fmtTime(c.leftAt)}
                          </td>
                          {cell(p.waitClean)}
                          {cell(p.clean)}
                          {cell(p.waitAssign)}
                          <td className="num whitespace-nowrap px-3 py-2 text-right font-semibold">
                            {fmtDur(p.turnover)}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </Card>
          </div>
        </motion.div>
      )}
    </div>
  )
}
