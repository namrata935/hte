import {
  BARRIER_BY_ID,
  MIN_PER_DAY,
  TOTAL_BEDS,
  UNITS,
  HOURLY_ORDER_PROFILE,
  TARGETS,
} from './constants'
import { dayIndex, dowOf, hourOf, minuteOfDay } from './clock'
import type {
  Alert,
  BarrierId,
  Bed,
  CycleRecord,
  DischargeCase,
  HistoryPoint,
  SimState,
  UnitId,
} from './types'

// ---------------------------------------------------------------- cycle maths

export interface Phases {
  waitClean: number
  clean: number
  waitAssign: number
  transit: number
  turnover: number
  orderToLeft: number
}

export function phases(c: CycleRecord): Phases {
  return {
    waitClean: c.cleanStartAt - c.leftAt,
    clean: c.cleanDoneAt - c.cleanStartAt,
    waitAssign: c.assignedAt - c.cleanDoneAt,
    transit: c.arrivedAt - c.assignedAt,
    turnover: c.arrivedAt - c.leftAt,
    orderToLeft: c.leftAt - c.orderAt,
  }
}

export function mean(xs: number[]): number {
  return xs.length === 0 ? 0 : xs.reduce((a, b) => a + b, 0) / xs.length
}

export function inRange(cycles: CycleRecord[], from: number, to: number): CycleRecord[] {
  return cycles.filter((c) => c.arrivedAt >= from && c.arrivedAt < to)
}

export function avgPhases(cycles: CycleRecord[]): Phases {
  const ps = cycles.map(phases)
  return {
    waitClean: mean(ps.map((p) => p.waitClean)),
    clean: mean(ps.map((p) => p.clean)),
    waitAssign: mean(ps.map((p) => p.waitAssign)),
    transit: mean(ps.map((p) => p.transit)),
    turnover: mean(ps.map((p) => p.turnover)),
    orderToLeft: mean(ps.map((p) => p.orderToLeft)),
  }
}

export interface UnitPhases extends Phases {
  unit: UnitId
  name: string
  n: number
}

export function turnoverByUnit(cycles: CycleRecord[]): UnitPhases[] {
  return UNITS.map((u) => {
    const cs = cycles.filter((c) => c.unit === u.id)
    return { ...avgPhases(cs), unit: u.id, name: u.name, n: cs.length }
  })
}

export interface HeatCell {
  dow: number
  hour: number
  avg: number
  n: number
}

/** Average turnover by day of week (0=Mon) and hour the patient left. */
export function heatmap(cycles: CycleRecord[]): HeatCell[] {
  const sums = new Map<number, { s: number; n: number }>()
  for (const c of cycles) {
    const k = dowOf(c.leftAt) * 24 + hourOf(c.leftAt)
    const e = sums.get(k) ?? { s: 0, n: 0 }
    e.s += c.arrivedAt - c.leftAt
    e.n += 1
    sums.set(k, e)
  }
  const out: HeatCell[] = []
  for (let d = 0; d < 7; d++)
    for (let h = 0; h < 24; h++) {
      const e = sums.get(d * 24 + h)
      out.push({ dow: d, hour: h, avg: e ? e.s / e.n : 0, n: e?.n ?? 0 })
    }
  return out
}

export interface ParetoRow {
  id: BarrierId
  label: string
  minutes: number
  count: number
  avg: number
  cumulativePct: number
}

/** Total barrier wait minutes per barrier, sorted descending with cumulative %. */
export function pareto(cycles: CycleRecord[]): ParetoRow[] {
  const acc = new Map<BarrierId, { m: number; n: number }>()
  for (const c of cycles)
    for (const b of c.barriers) {
      const e = acc.get(b.id) ?? { m: 0, n: 0 }
      e.m += b.minutes
      e.n += 1
      acc.set(b.id, e)
    }
  const rows = [...acc.entries()]
    .map(([id, e]) => ({
      id,
      label: BARRIER_BY_ID[id].short,
      minutes: e.m,
      count: e.n,
      avg: e.m / e.n,
    }))
    .sort((a, b) => b.minutes - a.minutes)
  const total = rows.reduce((a, r) => a + r.minutes, 0) || 1
  let run = 0
  return rows.map((r) => {
    run += r.minutes
    return { ...r, cumulativePct: (run / total) * 100 }
  })
}

export function slowest(cycles: CycleRecord[], n: number): CycleRecord[] {
  return [...cycles].sort((a, b) => b.arrivedAt - b.leftAt - (a.arrivedAt - a.leftAt)).slice(0, n)
}

/** Discharges per hour of day (patient-left hour) and their share before noon. */
export function leftByHour(cycles: CycleRecord[]): { hour: number; count: number }[] {
  const out = Array.from({ length: 24 }, (_, hour) => ({ hour, count: 0 }))
  for (const c of cycles) out[hourOf(c.leftAt)].count += 1
  return out
}

export function beforeNoonShare(leftTimes: number[]): number {
  if (leftTimes.length === 0) return 0
  return (leftTimes.filter((t) => minuteOfDay(t) < 12 * 60).length / leftTimes.length) * 100
}

// --------------------------------------------------------------- live metrics

const PRESENT = new Set(['occupied', 'discharge_ordered', 'awaiting_pickup'])

export function occupancy(beds: Bed[]): number {
  const staffed = beds.filter((b) => b.state !== 'blocked').length || TOTAL_BEDS
  return (beds.filter((b) => PRESENT.has(b.state)).length / staffed) * 100
}

export function boarders(s: SimState): { count: number; avgWait: number; maxWait: number } {
  const w = s.requests
    .filter((r) => r.source === 'ED' && r.unit !== 'edh')
    .map((r) => s.now - r.createdAt)
  return { count: w.length, avgWait: mean(w), maxWait: w.length ? Math.max(...w) : 0 }
}

export function cleanerUtilization(s: SimState): number {
  const active = onShift(s)
  const busy = s.cleaners.filter((c) => c.taskId).length
  return Math.min(100, (busy / Math.max(1, active)) * 100)
}

export function onShift(s: SimState): number {
  const h = hourOf(s.now)
  return h >= 7 && h < 23 ? s.params.evsStaff : Math.max(1, Math.floor(s.params.evsStaff / 2))
}

/** Departure timestamps (deduplicated) for discharges within `windowMin` of now. */
export function dischargeTimes(s: SimState, windowMin: number): number[] {
  const seen = new Set<string>()
  const out: number[] = []
  for (const c of s.cases)
    if (c.stage === 'left' && c.leftAt !== undefined && c.leftAt > s.now - windowMin) {
      seen.add(`${c.bedId}@${c.leftAt}`)
      out.push(c.leftAt)
    }
  for (let i = s.cycles.length - 1; i >= 0; i--) {
    const c = s.cycles[i]
    if (c.arrivedAt < s.now - windowMin - 24 * 60) break
    if (c.leftAt > s.now - windowMin && !seen.has(`${c.bedId}@${c.leftAt}`)) out.push(c.leftAt)
  }
  return out
}

export function dischargedToday(s: SimState): { total: number; beforeNoon: number } {
  const today = dayIndex(s.now)
  const ts = dischargeTimes(s, MIN_PER_DAY).filter((t) => dayIndex(t) === today)
  return { total: ts.length, beforeNoon: ts.filter((t) => minuteOfDay(t) < 12 * 60).length }
}

function erf(x: number): number {
  const t = 1 / (1 + 0.3275911 * Math.abs(x))
  const y =
    1 -
    ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) *
      t *
      Math.exp(-x * x)
  return x >= 0 ? y : -y
}

/** P(lognormal(median, sigma) <= minutes) */
export function lagCdf(minutes: number, median = 200, sigma = 0.6): number {
  if (minutes <= 0) return 0
  return 0.5 * (1 + erf(Math.log(minutes / median) / sigma / Math.SQRT2))
}

export function expectedLeaveAt(c: DischargeCase, now: number, transportFactor = 1): number {
  if (c.stage === 'left') return c.leftAt ?? now
  if (c.stage === 'transport') return c.pickupAt ?? now
  if (c.stage === 'ready') return (c.arrangeAt ?? now) + 25 * transportFactor
  const clear = Math.max(now, ...c.barriers.filter((b) => !b.cleared).map((b) => b.clearsAt))
  return clear + 12 * transportFactor + 25 * transportFactor
}

export function occupiedByUnit(beds: Bed[]): Record<UnitId, number> {
  const out = {} as Record<UnitId, number>
  for (const u of UNITS) out[u.id] = 0
  for (const b of beds) if (b.state === 'occupied') out[b.unit] += 1
  return out
}

export function predictedDischargesToday(s: SimState): number {
  const today = dayIndex(s.now)
  const endOfDay = (today + 1) * MIN_PER_DAY
  const done = dischargedToday(s).total
  let inflight = 0
  for (const c of s.cases) {
    if (c.stage === 'left') continue
    const eta = expectedLeaveAt(c, s.now, s.params.transportFactor)
    inflight += eta <= endOfDay ? 1 : lagCdf(endOfDay - c.orderedAt) * 0.9
  }
  // future orders from currently occupied beds
  const occ = occupiedByUnit(s.beds)
  let future = 0
  const nowHour = hourOf(s.now)
  for (const u of UNITS) {
    const ordersPerDay = occ[u.id] * u.orderRate * 0.85
    for (let h = nowHour + 1; h < 24; h++) {
      const orderTime = h * 60 + 30
      const minsLeft = MIN_PER_DAY - orderTime
      future += ordersPerDay * HOURLY_ORDER_PROFILE[h] * lagCdf(minsLeft, 150, 0.6)
    }
    // remainder of the current hour
    future +=
      ordersPerDay *
      HOURLY_ORDER_PROFILE[nowHour] *
      (1 - (minuteOfDay(s.now) % 60) / 60) *
      lagCdf(MIN_PER_DAY - minuteOfDay(s.now) - 15, 150, 0.6)
  }
  return Math.round(done + inflight + future)
}

export function historyPoint(s: SimState): HistoryPoint {
  const recent = inRange(s.cycles, s.now - MIN_PER_DAY, s.now + 1)
  const base = recent.length >= 4 ? recent : inRange(s.cycles, s.now - 3 * MIN_PER_DAY, s.now + 1)
  const ph = avgPhases(base)
  return {
    t: s.now,
    turnover: ph.turnover,
    orderToLeft: ph.orderToLeft,
    beforeNoon: beforeNoonShare(dischargeTimes(s, 3 * MIN_PER_DAY)),
    boarding: boarders(s).count,
    occupancy: occupancy(s.beds),
    predicted: predictedDischargesToday(s),
    utilization: cleanerUtilization(s),
  }
}

export interface Kpis extends HistoryPoint {
  boardingAvgWait: number
  boardingMaxWait: number
  delta: Record<
    | 'turnover'
    | 'orderToLeft'
    | 'beforeNoon'
    | 'boarding'
    | 'occupancy'
    | 'predicted'
    | 'utilization',
    number
  >
  series: Record<
    | 'turnover'
    | 'orderToLeft'
    | 'beforeNoon'
    | 'boarding'
    | 'occupancy'
    | 'predicted'
    | 'utilization',
    number[]
  >
}

export function computeKpis(s: SimState): Kpis {
  const cur = historyPoint(s)
  const b = boarders(s)
  const hist = s.history.slice(-48)
  const dayAgo = s.history.length >= 48 ? s.history[s.history.length - 48] : (s.history[0] ?? cur)
  const keys = [
    'turnover',
    'orderToLeft',
    'beforeNoon',
    'boarding',
    'occupancy',
    'predicted',
    'utilization',
  ] as const
  const delta = {} as Kpis['delta']
  const series = {} as Kpis['series']
  for (const k of keys) {
    const prev = dayAgo[k]
    delta[k] = prev === 0 ? 0 : ((cur[k] - prev) / prev) * 100
    series[k] = [...hist.map((h) => h[k]), cur[k]]
  }
  return { ...cur, boardingAvgWait: b.avgWait, boardingMaxWait: b.maxWait, delta, series }
}

// ------------------------------------------------------------ bed-level views

export type Delay = 'none' | 'warn' | 'crit'

export function bedDelay(bed: Bed, now: number): Delay {
  const m = now - bed.since
  switch (bed.state) {
    case 'needs_cleaning':
      return m > 75 ? 'crit' : m > 45 ? 'warn' : 'none'
    case 'cleaning':
      return m > 90 ? 'crit' : m > 60 ? 'warn' : 'none'
    case 'discharge_ordered':
      return m > 360 ? 'crit' : m > 240 ? 'warn' : 'none'
    case 'awaiting_pickup':
      return m > 90 ? 'crit' : m > 60 ? 'warn' : 'none'
    case 'ready':
      return m > 120 ? 'warn' : 'none'
    default:
      return 'none'
  }
}

export function casePriority(s: SimState, c: DischargeCase): number {
  let pressure = 0
  let maxWait = 0
  for (const r of s.requests)
    if (r.unit === c.unit) {
      pressure += 1
      maxWait = Math.max(maxWait, s.now - r.createdAt)
    }
  const age = s.now - c.orderedAt
  const score =
    15 +
    Math.min(32, pressure * 6) +
    Math.min(20, maxWait * 0.06) +
    Math.min(24, age / 9) +
    (c.expedited ? 6 : 0) +
    (hourOf(s.now) < 12 ? 5 : 0)
  return Math.round(Math.max(0, Math.min(100, score)))
}

export function unitSummary(s: SimState): Record<
  UnitId,
  {
    total: number
    occupied: number
    present: number
    ready: number
    dirty: number
    delayed: number
  }
> {
  const out = {} as ReturnType<typeof unitSummary>
  for (const u of UNITS)
    out[u.id] = { total: u.beds, occupied: 0, present: 0, ready: 0, dirty: 0, delayed: 0 }
  for (const b of s.beds) {
    const e = out[b.unit]
    if (PRESENT.has(b.state)) e.present += 1
    if (b.state === 'occupied') e.occupied += 1
    if (b.state === 'ready') e.ready += 1
    if (b.state === 'needs_cleaning' || b.state === 'cleaning') e.dirty += 1
    if (bedDelay(b, s.now) !== 'none') e.delayed += 1
  }
  return out
}

// --------------------------------------------------------------------- alerts

export function deriveAlerts(s: SimState): Alert[] {
  const out: Alert[] = []
  const bd = boarders(s)
  if (s.now < s.surgeUntil)
    out.push({
      id: 'surge',
      severity: 'critical',
      title: 'ED surge in progress',
      detail: `Arrivals elevated until ${Math.round(((s.surgeUntil - s.now) / 60) * 10) / 10}h from now`,
    })
  if (bd.count >= 9)
    out.push({
      id: 'boarding',
      severity: 'critical',
      title: `ED boarding at ${bd.count} patients`,
      detail: `Longest wait ${Math.round(bd.maxWait)} min`,
    })
  else if (bd.count >= 5)
    out.push({
      id: 'boarding',
      severity: 'warning',
      title: `ED boarding at ${bd.count} patients`,
      detail: `Longest wait ${Math.round(bd.maxWait)} min`,
    })
  for (const u of UNITS) {
    const dirty = s.beds.filter(
      (b) => b.unit === u.id && b.state === 'needs_cleaning' && s.now - b.since > 45,
    ).length
    if (dirty >= 2)
      out.push({
        id: `dirty-${u.id}`,
        severity: dirty >= 4 ? 'critical' : 'warning',
        title: `${u.name}: ${dirty} beds dirty > 45 min`,
        detail: 'Cleaning queue backing up',
        unit: u.id,
      })
  }
  const stuck = s.cases.filter((c) => c.stage === 'pending' && s.now - c.orderedAt > 240).length
  if (stuck >= 2)
    out.push({
      id: 'stuck',
      severity: 'warning',
      title: `${stuck} discharges pending > 4 h`,
      detail: 'Escalate barrier owners in the Pipeline',
    })
  const util = cleanerUtilization(s)
  if (util >= TARGETS.utilization + 10 && s.tasks.some((t) => t.status === 'queued'))
    out.push({
      id: 'util',
      severity: 'warning',
      title: `EVS utilization at ${Math.round(util)}%`,
      detail: 'No idle cleaners, queue is growing',
    })
  const occ = occupancy(s.beds)
  if (occ >= 97)
    out.push({
      id: 'occ',
      severity: 'critical',
      title: `Occupancy at ${occ.toFixed(0)}%`,
      detail: 'Hospital near full capacity',
    })
  else if (occ >= 94)
    out.push({
      id: 'occ',
      severity: 'warning',
      title: `Occupancy at ${occ.toFixed(0)}%`,
      detail: 'Limited surge capacity',
    })
  const order = { critical: 0, warning: 1, info: 2 }
  return out.sort((a, b) => order[a.severity] - order[b.severity])
}
