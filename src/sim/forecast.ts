import {
  BARRIER_BY_ID,
  HOURLY_ADMIT_PROFILE,
  HOURLY_ORDER_PROFILE,
  MIN_PER_DAY,
  TARGETS,
  TOTAL_BEDS,
  UNITS,
  requestsPerDay,
} from './constants'
import { hourOf } from './clock'
import {
  avgPhases,
  beforeNoonShare,
  boarders,
  dischargeTimes,
  expectedLeaveAt,
  inRange,
  lagCdf,
  leftByHour,
  occupancy,
  occupiedByUnit,
  pareto,
  unitSummary,
  type Phases,
} from './metrics'
import type { SimState } from './types'

export interface Baseline {
  staff: number
  /** cleaning tasks created per hour at the busiest hour of day */
  peakTasksPerHour: number
  walkMin: number
  phases: Phases
  beforeNoon: number
  boarding: number
  occupancy: number
  dischargesPerDay: number
  transportMin: number
  beds: number
}

export interface Scenario {
  /** extra (or fewer) cleaners on shift */
  evsDelta: number
  /** percentage points added to the before-noon share */
  beforeNoonShift: number
  /** minutes removed from transport / pickup delay */
  transportCut: number
}

export const NO_CHANGE: Scenario = { evsDelta: 0, beforeNoonShift: 0, transportCut: 0 }

export interface Projection {
  phases: Phases
  turnover: number
  orderToLeft: number
  boarding: number
  occupancy: number
  utilization: number
  beforeNoon: number
}

export function buildBaseline(s: SimState): Baseline {
  const week = inRange(s.cycles, s.now - 7 * MIN_PER_DAY, s.now + 1)
  const ph = avgPhases(week.length ? week : s.cycles.slice(-100))
  const days = Math.max(1, week.length ? 7 : 1)
  const perHour = leftByHour(week).map((h) => h.count / days)
  const peak = Math.max(1, ...perHour)
  const bd = boarders(s)
  return {
    staff: s.params.evsStaff,
    peakTasksPerHour: Math.max(peak * 1.15, 1),
    walkMin: 5,
    phases: ph,
    beforeNoon: beforeNoonShare(dischargeTimes(s, 3 * MIN_PER_DAY)),
    boarding: bd.count,
    occupancy: occupancy(s.beds),
    dischargesPerDay: Math.max(week.length / days, 10),
    transportMin: 40 * s.params.transportFactor,
    beds: TOTAL_BEDS,
  }
}

const rho = (b: Baseline, staff: number, cleanMin: number): number =>
  Math.min(0.97, (b.peakTasksPerHour * (cleanMin + b.walkMin)) / 60 / Math.max(1, staff))
const queueFactor = (r: number): number => Math.max(0.05, (r * r) / (1 - r))

/** Closed-form what-if model. Monotonic: more staff, earlier discharges and faster transport never make things worse. */
export function projectScenario(b: Baseline, sc: Scenario): Projection {
  const staff = Math.max(1, b.staff + sc.evsDelta)
  const r0 = rho(b, b.staff, b.phases.clean)
  const r1 = rho(b, staff, b.phases.clean)
  const ratio = Math.min(6, queueFactor(r1) / queueFactor(r0))
  const waitClean = Math.min(180, Math.max(2, b.phases.waitClean * ratio))
  const earlyMinutes = sc.transportCut * 0.9 + sc.beforeNoonShift * 1.4
  const waitAssign = Math.max(0, b.phases.waitAssign * (1 - Math.min(0.5, earlyMinutes / 120)))
  const phases: Phases = {
    waitClean,
    clean: b.phases.clean,
    waitAssign,
    transit: b.phases.transit,
    turnover: waitClean + b.phases.clean + waitAssign + b.phases.transit,
    orderToLeft: Math.max(
      20,
      b.phases.orderToLeft - sc.transportCut * 0.85 - sc.beforeNoonShift * 0.6,
    ),
  }
  const t0 = b.phases.turnover || 1
  const boarding = Math.max(
    0,
    b.boarding * Math.pow(phases.turnover / t0, 1.6) -
      sc.beforeNoonShift * 0.07 -
      sc.transportCut * 0.04,
  )
  const occ = Math.min(
    99,
    Math.max(
      40,
      b.occupancy +
        ((t0 - phases.turnover) * b.dischargesPerDay * 100) / (b.beds * MIN_PER_DAY) +
        (b.boarding - boarding) * (100 / b.beds) * 0.5,
    ),
  )
  return {
    phases,
    turnover: phases.turnover,
    orderToLeft: phases.orderToLeft,
    boarding,
    occupancy: occ,
    utilization: Math.min(100, r1 * 100),
    beforeNoon: Math.min(95, b.beforeNoon + sc.beforeNoonShift),
  }
}

// -------------------------------------------------------------------- forecast

export interface ForecastPoint {
  k: number
  t: number
  hour: number
  label: string
  discharges: number
  admissions: number
  freeBeds: number
  boarders: number
}

/** Probability mass that a discharge ordered in hour k departs in hour k + d. */
function lagMass(d: number, median: number): number {
  const lo = Math.max(0, d * 60 - 30)
  const hi = (d + 1) * 60 - 30
  return Math.max(0, lagCdf(hi, median, 0.55) - (d === 0 ? 0 : lagCdf(lo, median, 0.55)))
}

export function buildForecast(s: SimState, sc: Scenario = NO_CHANGE): ForecastPoint[] {
  const base = buildBaseline(s)
  const proj = projectScenario(base, sc)
  const medianLag = Math.max(40, proj.orderToLeft * 0.9)
  const N = 24
  const orders = new Array<number>(N).fill(0)
  const departures = new Array<number>(N).fill(0)
  const admissions = new Array<number>(N).fill(0)

  // shift part of the afternoon order mass into the morning for the before-noon lever
  const shiftFrac = Math.min(0.5, sc.beforeNoonShift / 100)
  const profile = HOURLY_ORDER_PROFILE.map((w, h) =>
    h >= 12 && h <= 17
      ? w * (1 - shiftFrac)
      : h >= 8 && h <= 11
        ? w + (shiftFrac * 0.45 * 2) / 4
        : w,
  )

  const occ = occupiedByUnit(s.beds)
  const surgeHours = Math.max(0, (s.surgeUntil - s.now) / 60)
  for (let k = 0; k < N; k++) {
    const h = hourOf(s.now + k * 60)
    let o = 0
    let a = 0
    for (const u of UNITS) {
      o += occ[u.id] * u.orderRate * 0.85 * profile[h]
      let adm = requestsPerDay(u) * HOURLY_ADMIT_PROFILE[h]
      if (k < surgeHours && u.id !== 'edh' && u.id !== 'mat') adm *= 2.6
      a += adm
    }
    orders[k] = o
    admissions[k] = a
  }
  // in-flight discharges
  for (const c of s.cases) {
    if (c.stage === 'left') continue
    const eta = expectedLeaveAt(c, s.now, s.params.transportFactor) - sc.transportCut * 0.5
    const k = Math.min(N - 1, Math.max(0, Math.floor((eta - s.now) / 60)))
    if ((eta - s.now) / 60 < N) departures[k] += 1
  }
  // future orders convolved with the order->departure lag
  for (let k = 0; k < N; k++)
    for (let d = 0; k + d < N; d++) departures[k + d] += orders[k] * lagMass(d, medianLag)

  // beds that will be released after the patient leaves + cleaning
  const cleanShift = (proj.phases.waitClean + proj.phases.clean) / 60
  const releases = new Array<number>(N + 6).fill(0)
  for (let k = 0; k < N; k++) {
    const pos = k + cleanShift
    const lo = Math.floor(pos)
    const f = pos - lo
    releases[lo] += departures[k] * (1 - f)
    releases[lo + 1] += departures[k] * f
  }
  // beds already dirty / being cleaned
  for (const b of s.beds) {
    if (b.state === 'patient_left' || b.state === 'needs_cleaning' || b.state === 'cleaning') {
      const rem = Math.max(
        10,
        proj.phases.clean + (b.state === 'cleaning' ? -(s.now - b.since) : proj.phases.waitClean),
      )
      releases[Math.min(N, Math.floor(rem / 60))] += 1
    }
  }
  const free0 = s.beds.filter((b) => b.state === 'ready').length - s.requests.length
  const out: ForecastPoint[] = []
  let cumRel = 0
  let cumAdm = 0
  for (let k = 0; k < N; k++) {
    cumRel += releases[k]
    cumAdm += admissions[k]
    const free = free0 + cumRel - cumAdm
    out.push({
      k,
      t: s.now + k * 60,
      hour: hourOf(s.now + k * 60),
      label: `${String(hourOf(s.now + k * 60)).padStart(2, '0')}:00`,
      discharges: Math.round(departures[k] * 10) / 10,
      admissions: Math.round(admissions[k] * 10) / 10,
      freeBeds: Math.round(free * 10) / 10,
      boarders: Math.max(0, Math.round(-free)),
    })
  }
  return out
}

// ------------------------------------------------------------ recommendations

export interface Recommendation {
  id: string
  severity: 'critical' | 'warning' | 'info' | 'ok'
  title: string
  detail: string
  impact?: string
}

const round = (x: number): number => Math.round(x)

export function recommend(s: SimState): Recommendation[] {
  const base = buildBaseline(s)
  const now = projectScenario(base, NO_CHANGE)
  const recs: Recommendation[] = []

  const plus2 = projectScenario(base, { ...NO_CHANGE, evsDelta: 2 })
  const util = rho(base, base.staff, base.phases.clean) * 100
  if (util >= 60 || base.phases.waitClean > 20) {
    recs.push({
      id: 'evs',
      severity: util >= 80 ? 'critical' : 'warning',
      title: 'Add 2 cleaners on the 2–6 PM shift',
      detail: `Peak-hour cleaner load is ${round(util)}% and beds wait ${round(base.phases.waitClean)} min for a cleaner.`,
      impact: `Cuts average turnover by about ${round(now.turnover - plus2.turnover)} min`,
    })
  }

  if (base.beforeNoon < TARGETS.beforeNoon) {
    const lift = projectScenario(base, { ...NO_CHANGE, beforeNoonShift: 10 })
    recs.push({
      id: 'noon',
      severity: 'warning',
      title: 'Move physician sign-off rounds earlier',
      detail: `Only ${round(base.beforeNoon)}% of discharges leave before noon (target ${TARGETS.beforeNoon}%). Start rounds with likely-discharge patients and write orders by 09:30.`,
      impact: `+10 pts before noon trims boarding by ~${(now.boarding - lift.boarding).toFixed(1)} patients`,
    })
  }

  const top = pareto(inRange(s.cycles, s.now - 7 * MIN_PER_DAY, s.now + 1))[0]
  if (top) {
    const share = Math.round(top.cumulativePct)
    recs.push({
      id: 'barrier',
      severity: 'info',
      title: `${BARRIER_BY_ID[top.id].label} is the #1 bottleneck`,
      detail: `Averages ${round(top.avg)} min per affected discharge across ${top.count} cases this week (${share}% of all barrier minutes).`,
      impact:
        top.id === 'pharmacy'
          ? 'Pre-fill meds-to-beds the evening before for planned discharges'
          : top.id === 'physician'
            ? 'Add a 10:00 discharge huddle with hospitalists'
            : top.id === 'transport'
              ? 'Pre-book rides when the order is written'
              : 'Assign a dedicated coordinator to this barrier',
    })
  }

  if (base.transportMin > 35 || base.phases.orderToLeft > 100) {
    const cut = projectScenario(base, { ...NO_CHANGE, transportCut: 15 })
    recs.push({
      id: 'transport',
      severity: 'info',
      title: 'Pre-book transport at order time',
      detail: `Transport + pickup averages ~${round(base.transportMin)} min after a patient is cleared to leave.`,
      impact: `Cutting 15 min speeds order→departure by ~${round(now.orderToLeft - cut.orderToLeft)} min`,
    })
  }

  const bd = boarders(s)
  if (bd.count >= 5) {
    recs.push({
      id: 'boarding',
      severity: bd.count >= 9 ? 'critical' : 'warning',
      title: 'Prioritise cleaning for units with ED boarders',
      detail: `${bd.count} ED patients are boarding, longest wait ${round(bd.maxWait)} min. Re-order the EVS queue by ED wait and open overflow Med-Surg beds.`,
      impact: 'The EVS queue already sorts by ED wait; assign idle cleaners to those units first',
    })
  }

  const us = unitSummary(s)
  const hot = UNITS.map((u) => ({ u, d: us[u.id].dirty })).sort((a, b) => b.d - a.d)[0]
  if (hot && hot.d >= 3) {
    recs.push({
      id: 'hot',
      severity: 'warning',
      title: `Dedicate a cleaner to ${hot.u.name}`,
      detail: `${hot.d} beds are waiting for or in cleaning there right now.`,
      impact: 'Floating a cleaner clears the backlog within one cleaning cycle',
    })
  }

  if (recs.length === 0)
    recs.push({
      id: 'ok',
      severity: 'ok',
      title: 'Operations on target',
      detail: 'No bottlenecks detected. Keep current staffing and rounding patterns.',
    })
  return recs
}
