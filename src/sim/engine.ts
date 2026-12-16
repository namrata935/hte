import {
  BARRIERS,
  HOURLY_ADMIT_PROFILE,
  HOURLY_ORDER_PROFILE,
  MIN_PER_DAY,
  UNITS,
  UNIT_BARRIER_BIAS,
  UNIT_BY_ID,
  requestsPerDay,
} from './constants'
import { logNormal, nextRand, pick, weighted } from './rng'
import type {
  Bed,
  BedRequest,
  BedState,
  Cleaner,
  CleaningTask,
  DischargeCase,
  RequestSource,
  SimEvent,
  SimState,
  UnitId,
} from './types'
import { hourOf } from './clock'
import { historyPoint } from './metrics'

const CLEANER_NAMES = [
  'Marcus T.',
  'Priya N.',
  'Luis G.',
  'Aisha K.',
  'Daniel O.',
  'Mei L.',
  'Tomas R.',
  'Grace A.',
  'Omar S.',
  'Hana B.',
  'Victor P.',
  'Lena W.',
]
/** Units whose beds can absorb each other's overflow after a short wait. */
const MEDSURG: UnitId[] = ['msa', 'msb', 'cardio', 'ortho']
const OVERFLOW_GROUP: Record<UnitId, UnitId[]> = {
  msa: MEDSURG,
  msb: MEDSURG,
  cardio: MEDSURG,
  ortho: MEDSURG,
  icu: [],
  peds: [],
  mat: [],
  edh: [],
}
const LETTERS = [...'ABCDEFGHJKLMNPRSTVW']
export const MAX_CLEANERS = CLEANER_NAMES.length
export const WARMUP_DAYS = 21
export const LIVE_START_MINUTE = WARMUP_DAYS * MIN_PER_DAY + 8 * 60 + 30

function initials(s: SimState): string {
  return pick(s, LETTERS) + pick(s, LETTERS)
}

function newId(s: SimState, prefix: string): string {
  s.idSeq += 1
  return `${prefix}${s.idSeq}`
}

export function onShiftCount(now: number, staff: number): number {
  const h = hourOf(now)
  return h >= 7 && h < 23 ? staff : Math.max(1, Math.floor(staff / 2))
}

export function pushEvent(s: SimState, severity: SimEvent['severity'], text: string): void {
  s.events.unshift({ id: newId(s, 'e'), t: s.now, severity, text })
  if (s.events.length > 40) s.events.length = 40
}

function setBedState(s: SimState, bed: Bed, state: BedState): void {
  bed.state = state
  bed.since = s.now
  bed.log.push({ state, at: s.now })
  if (bed.log.length > 14) bed.log.shift()
}

// ---------------------------------------------------------------- creation

export function createSim(seed = 20260302, warmupDays = WARMUP_DAYS): SimState {
  const s: SimState = {
    seed,
    rng: seed,
    now: 0,
    acc: 0,
    idSeq: 0,
    beds: [],
    cases: [],
    tasks: [],
    requests: [],
    cleaners: [],
    params: { evsStaff: 5, transportFactor: 1, autoDispatch: true },
    surgeUntil: -1,
    cycles: [],
    history: [],
    events: [],
  }
  for (const u of UNITS) {
    for (let i = 1; i <= u.beds; i++) {
      const occupied = nextRand(s) < 0.9
      const bed: Bed = {
        id: `${u.id}-${i}`,
        unit: u.id,
        label: `${u.short}-${String(i).padStart(2, '0')}`,
        state: occupied ? 'occupied' : 'ready',
        since: 0,
        stamps: {},
        log: [{ state: occupied ? 'occupied' : 'ready', at: 0 }],
      }
      if (occupied)
        bed.patient = {
          initials: initials(s),
          admittedAt: -Math.floor(nextRand(s) * 5 * MIN_PER_DAY),
        }
      s.beds.push(bed)
    }
  }
  for (let i = 0; i < MAX_CLEANERS; i++) {
    s.cleaners.push({ id: `c${i + 1}`, name: CLEANER_NAMES[i], doneCount: 0, busyMinutes: 0 })
  }
  const target = warmupDays * MIN_PER_DAY + 8 * 60 + 30
  while (s.now < target) stepMinute(s)
  s.events = []
  return s
}

// ------------------------------------------------------------------- ticking

/** Advance the simulation by `dtMin` simulated minutes (fractions are accumulated). Returns a new state. */
export function tick(prev: SimState, dtMin: number): SimState {
  const s = fork(prev)
  s.acc += dtMin
  while (s.acc >= 1) {
    s.acc -= 1
    stepMinute(s)
  }
  return s
}

/** Copy the live parts of a state. `cycles` and `history` are append-only logs and are shared. */
export function fork(s: SimState): SimState {
  const { cycles, history, ...live } = s
  return { ...structuredClone(live), cycles, history }
}

function stepMinute(s: SimState): void {
  s.now += 1
  const hour = hourOf(s.now)
  const surge = s.now < s.surgeUntil

  // 0. long-waiting requests are transferred out to a partner facility
  if (s.now % 15 === 0 && s.requests.some((r) => s.now - r.createdAt > 6 * 60))
    s.requests = s.requests.filter((r) => s.now - r.createdAt <= 6 * 60)

  // 1. bed requests (admissions)
  const queued: Record<string, number> = {}
  for (const r of s.requests) queued[r.unit] = (queued[r.unit] ?? 0) + 1
  for (const u of UNITS) {
    let lambda = (requestsPerDay(u) * HOURLY_ADMIT_PROFILE[hour]) / 60
    if (surge && u.id !== 'edh' && u.id !== 'mat') lambda *= 2.6
    // diversion / balking keeps queues bounded when a unit is saturated
    else lambda *= Math.max(0.1, 1 - (queued[u.id] ?? 0) / 7)
    if (nextRand(s) < lambda) addRequest(s, u.id)
  }

  // 2. discharge orders
  for (const bed of s.beds) {
    if (bed.state !== 'occupied' || !bed.patient) continue
    const u = UNIT_BY_ID[bed.unit]
    if (s.now - bed.patient.admittedAt < u.minLos) continue
    if (nextRand(s) < (u.orderRate * HOURLY_ORDER_PROFILE[hour]) / 60) createCase(s, bed)
  }

  // 3. discharge cases
  const bedById = new Map(s.beds.map((b) => [b.id, b]))
  for (const c of s.cases) {
    const bed = bedById.get(c.bedId)
    if (!bed || c.stage === 'left') continue
    if (c.stage === 'pending') {
      for (const b of c.barriers) if (!b.cleared && b.clearsAt <= s.now) b.cleared = true
      if (c.barriers.every((b) => b.cleared)) markReady(s, c, bed)
    } else if (c.stage === 'ready') {
      if (c.arrangeAt !== undefined && s.now >= c.arrangeAt) arrangeTransport(s, c)
    } else if (c.stage === 'transport') {
      if (c.pickupAt !== undefined && s.now >= c.pickupAt) patientLeaves(s, c, bed)
    }
  }
  if (s.now % 60 === 0)
    s.cases = s.cases.filter((c) => c.stage !== 'left' || (c.leftAt ?? 0) > s.now - MIN_PER_DAY)

  // 4. patient left -> EVS handoff
  for (const bed of s.beds) {
    if (bed.state === 'patient_left' && bed.handoffAt !== undefined && s.now >= bed.handoffAt) {
      setBedState(s, bed, 'needs_cleaning')
      const task: CleaningTask = {
        id: newId(s, 't'),
        bedId: bed.id,
        unit: bed.unit,
        createdAt: s.now,
        status: 'queued',
        duration: cleanDuration(s, bed.unit),
        isolation: false,
      }
      task.isolation = task.duration > UNIT_BY_ID[bed.unit].cleanMedian * 1.7
      bed.taskId = task.id
      s.tasks.push(task)
    }
  }

  // 5. EVS
  runEvs(s, bedById)

  // 6. maintenance blocks
  for (const bed of s.beds) {
    if (bed.state === 'ready' && nextRand(s) < 1 / (MIN_PER_DAY * 45)) {
      setBedState(s, bed, 'blocked')
      bed.blockedUntil = s.now + Math.round(logNormal(s, 150, 0.5))
      bed.blockedReason = pick(s, [
        'Plumbing repair',
        'Equipment swap',
        'Isolation terminal clean',
        'Oxygen outlet fault',
      ])
    } else if (
      bed.state === 'blocked' &&
      bed.blockedUntil !== undefined &&
      s.now >= bed.blockedUntil
    ) {
      setBedState(s, bed, 'ready')
      bed.blockedUntil = undefined
      bed.blockedReason = undefined
    }
  }

  // 7. idle clean beds attract elective / transfer-in demand, then assign beds to waiting requests
  const idle: Record<string, number> = {}
  const waiting: Record<string, number> = {}
  for (const b of s.beds)
    if (b.state === 'ready' && s.now - b.since > 90) idle[b.unit] = (idle[b.unit] ?? 0) + 1
  for (const r of s.requests) waiting[r.unit] = (waiting[r.unit] ?? 0) + 1
  for (const u of UNITS)
    if ((idle[u.id] ?? 0) > (waiting[u.id] ?? 0) && nextRand(s) < 1 / 35)
      addRequest(s, u.id, u.id === 'edh' || u.id === 'mat' ? 'Triage' : 'Transfer')
  // assignment
  assignBeds(s)

  // 8. arrivals
  for (const bed of s.beds) {
    if (bed.state === 'assigned' && bed.incoming && s.now >= bed.incoming.arriveAt) {
      bed.stamps.arrivedAt = s.now
      const st = bed.stamps
      if (
        st.orderAt !== undefined &&
        st.readyAt !== undefined &&
        st.leftAt !== undefined &&
        st.cleanStartAt !== undefined &&
        st.cleanDoneAt !== undefined &&
        st.assignedAt !== undefined
      ) {
        const cs = s.cases.find((c) => c.bedId === bed.id && c.leftAt === st.leftAt)
        s.cycles.push({
          id: newId(s, 'y'),
          bedId: bed.id,
          bedLabel: bed.label,
          unit: bed.unit,
          orderAt: st.orderAt,
          readyAt: st.readyAt,
          leftAt: st.leftAt,
          cleanStartAt: st.cleanStartAt,
          cleanDoneAt: st.cleanDoneAt,
          assignedAt: st.assignedAt,
          arrivedAt: s.now,
          barriers: cs
            ? cs.barriers.map((b) => ({ id: b.id, minutes: Math.round(b.clearsAt - b.startedAt) }))
            : [],
        })
      }
      bed.patient = { initials: bed.incoming.initials, admittedAt: s.now }
      bed.incoming = undefined
      bed.stamps = {}
      bed.caseId = undefined
      bed.taskId = undefined
      setBedState(s, bed, 'occupied')
    }
  }

  // 9. sampling
  if (s.now % 30 === 0) {
    s.history.push(historyPoint(s))
    if (s.history.length > 48 * 30) s.history.shift()
  }
  if (s.cycles.length > 5000) s.cycles.splice(0, s.cycles.length - 5000)
  if (s.now % 60 === 0)
    s.tasks = s.tasks.filter((t) => t.status !== 'done' || (t.doneAt ?? 0) > s.now - 12 * 60)
}

// ----------------------------------------------------------------- requests

export function addRequest(s: SimState, unit: UnitId, source?: RequestSource): void {
  const src: RequestSource =
    source ??
    (unit === 'edh' || unit === 'mat'
      ? 'Triage'
      : weighted(
          s,
          ['ED', 'OR', 'Transfer'] as const,
          unit === 'ortho' || unit === 'cardio' ? [45, 45, 10] : [75, 10, 15],
        ))
  const req: BedRequest = {
    id: newId(s, 'r'),
    source: src,
    unit,
    createdAt: s.now,
    acuity: unit === 'icu' || nextRand(s) < 0.12 ? 'high' : 'normal',
    initials: initials(s),
  }
  s.requests.push(req)
}

/** Count of requests that represent ED boarders (waiting for an inpatient bed). */
export function isBoarder(r: BedRequest): boolean {
  return r.source === 'ED' && r.unit !== 'edh'
}

function assignBeds(s: SimState): void {
  if (s.requests.length === 0) return
  const sorted = [...s.requests].sort(
    (a, b) =>
      Number(b.acuity === 'high') - Number(a.acuity === 'high') || a.createdAt - b.createdAt,
  )
  const used = new Set<string>()
  for (const r of sorted) {
    const wait = s.now - r.createdAt
    let candidates = s.beds.filter(
      (b) => b.state === 'ready' && b.unit === r.unit && !used.has(b.id),
    )
    if (candidates.length === 0 && wait > 45) {
      const group = OVERFLOW_GROUP[r.unit]
      candidates = s.beds.filter(
        (b) =>
          b.state === 'ready' && b.unit !== r.unit && group.includes(b.unit) && !used.has(b.id),
      )
    }
    if (candidates.length === 0) continue
    candidates.sort((a, b) => a.since - b.since)
    const bed = candidates[0]
    used.add(bed.id)
    const transit = r.source === 'ED' ? 8 + nextRand(s) * 17 : 15 + nextRand(s) * 30
    bed.incoming = { initials: r.initials, source: r.source, arriveAt: s.now + Math.round(transit) }
    bed.stamps.assignedAt = s.now
    setBedState(s, bed, 'assigned')
    s.requests = s.requests.filter((x) => x.id !== r.id)
  }
}

// ------------------------------------------------------------- discharge flow

function barrierCount(s: SimState): number {
  return weighted(s, [0, 1, 2, 3], [12, 42, 30, 16])
}

export function createCase(s: SimState, bed: Bed): DischargeCase {
  const n = barrierCount(s)
  const bias = UNIT_BARRIER_BIAS[bed.unit] ?? {}
  const pool = [...BARRIERS]
  const chosen: DischargeCase['barriers'] = []
  for (let i = 0; i < n && pool.length > 0; i++) {
    const w = pool.map((b) => b.weight * (bias[b.id] ?? 1))
    if (w.every((x) => x === 0)) break
    const b = weighted(s, pool, w)
    pool.splice(pool.indexOf(b), 1)
    let minutes = logNormal(s, b.median, b.sigma)
    if (b.id === 'transport') minutes *= s.params.transportFactor
    chosen.push({
      id: b.id,
      startedAt: s.now,
      clearsAt: s.now + Math.max(5, Math.round(minutes)),
      cleared: false,
    })
  }
  const c: DischargeCase = {
    id: newId(s, 'd'),
    bedId: bed.id,
    unit: bed.unit,
    initials: bed.patient?.initials ?? '??',
    orderedAt: s.now,
    stage: 'pending',
    barriers: chosen,
    expedited: false,
    manual: false,
  }
  s.cases.push(c)
  bed.caseId = c.id
  bed.stamps = { orderAt: s.now }
  setBedState(s, bed, 'discharge_ordered')
  if (chosen.length === 0) {
    markReady(s, c, bed)
  }
  return c
}

function markReady(s: SimState, c: DischargeCase, bed: Bed): void {
  c.stage = 'ready'
  c.readyAt = s.now
  c.arrangeAt = s.now + Math.round((4 + nextRand(s) * 26) * s.params.transportFactor)
  bed.stamps.readyAt = s.now
  setBedState(s, bed, 'awaiting_pickup')
}

function arrangeTransport(s: SimState, c: DischargeCase): void {
  c.stage = 'transport'
  c.transportAt = s.now
  c.pickupAt = s.now + Math.max(4, Math.round((10 + nextRand(s) * 30) * s.params.transportFactor))
}

function patientLeaves(s: SimState, c: DischargeCase, bed: Bed): void {
  c.stage = 'left'
  c.leftAt = s.now
  bed.stamps.leftAt = s.now
  bed.patient = undefined
  bed.handoffAt = s.now + 2 + Math.floor(nextRand(s) * 4)
  setBedState(s, bed, 'patient_left')
}

// ------------------------------------------------------------------------ EVS

export function cleanDuration(s: SimState, unit: UnitId): number {
  const base = logNormal(s, UNIT_BY_ID[unit].cleanMedian, 0.26)
  return Math.round(Math.max(12, nextRand(s) < 0.07 ? base * 1.9 : base))
}

export function taskPriority(s: SimState, t: CleaningTask): number {
  let edWait = 0
  let demand = 0
  for (const r of s.requests) {
    if (r.unit !== t.unit) continue
    demand += 1
    if (r.source === 'ED') edWait = Math.max(edWait, s.now - r.createdAt)
  }
  const age = s.now - t.createdAt
  return Math.round(
    edWait * 0.8 + demand * 18 + age * 0.6 + (t.unit === 'icu' ? 15 : 0) + (t.isolation ? 5 : 0),
  )
}

function runEvs(s: SimState, bedById: Map<string, Bed>): void {
  const active = onShiftCount(s.now, s.params.evsStaff)
  const cleanerById = new Map(s.cleaners.map((c) => [c.id, c]))

  // progress tasks
  for (const t of s.tasks) {
    const bed = bedById.get(t.bedId)
    if (!bed) continue
    if (
      t.status === 'assigned' &&
      s.params.autoDispatch &&
      t.startAt !== undefined &&
      s.now >= t.startAt
    ) {
      startTask(s, t, bed)
    } else if (
      t.status === 'in_progress' &&
      t.startedAt !== undefined &&
      s.now >= t.startedAt + t.duration
    ) {
      finishTask(s, t, bed)
    }
  }
  for (const c of s.cleaners) if (c.taskId) c.busyMinutes += 1

  // dispatch
  if (!s.params.autoDispatch) return
  const queued = s.tasks.filter((t) => t.status === 'queued')
  if (queued.length === 0) return
  queued.sort((a, b) => taskPriority(s, b) - taskPriority(s, a))
  for (const c of s.cleaners.slice(0, active)) {
    if (c.taskId) continue
    const t = queued.shift()
    if (!t) break
    assignTask(s, t, cleanerById.get(c.id) ?? c)
  }
}

function assignTask(s: SimState, t: CleaningTask, c: Cleaner): void {
  t.status = 'assigned'
  t.cleanerId = c.id
  t.assignedAt = s.now
  t.startAt = s.now + 3 + Math.floor(nextRand(s) * 5)
  c.taskId = t.id
}

function startTask(s: SimState, t: CleaningTask, bed: Bed): void {
  t.status = 'in_progress'
  t.startedAt = s.now
  bed.stamps.cleanStartAt = s.now
  setBedState(s, bed, 'cleaning')
}

function finishTask(s: SimState, t: CleaningTask, bed: Bed): void {
  t.status = 'done'
  t.doneAt = s.now
  bed.stamps.cleanDoneAt = s.now
  bed.taskId = undefined
  const c = s.cleaners.find((x) => x.id === t.cleanerId)
  if (c) {
    c.taskId = undefined
    c.doneCount += 1
  }
  setBedState(s, bed, 'ready')
}

// -------------------------------------------------------------------- actions

export interface ActionResult {
  state: SimState
  ok: boolean
  message: string
}

function run(prev: SimState, fn: (s: SimState) => { ok: boolean; message: string }): ActionResult {
  const s = fork(prev)
  const r = fn(s)
  return { state: s, ...r }
}

export function expediteCase(prev: SimState, caseId: string): ActionResult {
  return run(prev, (s) => {
    const c = s.cases.find((x) => x.id === caseId)
    const bed = c && s.beds.find((b) => b.id === c.bedId)
    if (!c || !bed) return { ok: false, message: 'Discharge not found' }
    if (c.stage === 'left') return { ok: false, message: 'Patient has already left' }
    c.expedited = true
    if (c.stage === 'pending') {
      for (const b of c.barriers)
        if (!b.cleared) b.clearsAt = s.now + Math.max(3, Math.round((b.clearsAt - s.now) * 0.35))
      pushEvent(s, 'info', `Expedite requested for ${bed.label} — barriers escalated`)
      return { ok: true, message: `${bed.label} escalated: barrier owners paged, ETA cut ~65%` }
    }
    if (c.stage === 'ready') {
      c.arrangeAt = s.now
      pushEvent(s, 'info', `Expedite: transport dispatched for ${bed.label}`)
      return { ok: true, message: `${bed.label}: transport dispatched immediately` }
    }
    c.pickupAt = Math.min(c.pickupAt ?? s.now + 5, s.now + 6)
    pushEvent(s, 'info', `Expedite: pickup for ${bed.label} prioritised`)
    return { ok: true, message: `${bed.label}: pickup prioritised, leaving in ≤6 min` }
  })
}

const STAGE_RANK = { pending: 0, ready: 1, transport: 2, left: 3 } as const

export function moveCase(
  prev: SimState,
  caseId: string,
  target: DischargeCase['stage'],
): ActionResult {
  return run(prev, (s) => {
    const c = s.cases.find((x) => x.id === caseId)
    const bed = c && s.beds.find((b) => b.id === c.bedId)
    if (!c || !bed) return { ok: false, message: 'Discharge not found' }
    if (STAGE_RANK[target] <= STAGE_RANK[c.stage]) {
      return {
        ok: false,
        message: c.stage === target ? 'Already in that column' : 'Discharges only move forward',
      }
    }
    if (c.stage === 'pending') {
      for (const b of c.barriers) b.cleared = true
      c.manual = true
      markReady(s, c, bed)
    }
    if (target === 'ready') return { ok: true, message: `${bed.label}: barriers manually cleared` }
    if (c.stage === 'ready') arrangeTransport(s, c)
    if (target === 'transport') return { ok: true, message: `${bed.label}: transport arranged` }
    patientLeaves(s, c, bed)
    return { ok: true, message: `${bed.label}: patient left, EVS notified` }
  })
}

export function assignCleaner(prev: SimState, taskId: string, cleanerId: string): ActionResult {
  return run(prev, (s) => {
    const t = s.tasks.find((x) => x.id === taskId)
    const c = s.cleaners.find((x) => x.id === cleanerId)
    if (!t || !c) return { ok: false, message: 'Task or cleaner not found' }
    if (t.status !== 'queued') return { ok: false, message: 'Task already assigned' }
    if (c.taskId) return { ok: false, message: `${c.name} is busy` }
    assignTask(s, t, c)
    if (!s.params.autoDispatch) t.startAt = undefined
    return {
      ok: true,
      message: `${c.name} assigned to ${s.beds.find((b) => b.id === t.bedId)?.label ?? ''}`,
    }
  })
}

export function startCleaning(prev: SimState, taskId: string): ActionResult {
  return run(prev, (s) => {
    const t = s.tasks.find((x) => x.id === taskId)
    const bed = t && s.beds.find((b) => b.id === t.bedId)
    if (!t || !bed || t.status !== 'assigned')
      return { ok: false, message: 'Assign a cleaner first' }
    startTask(s, t, bed)
    return { ok: true, message: `Cleaning started: ${bed.label}` }
  })
}

export function finishCleaning(prev: SimState, taskId: string): ActionResult {
  return run(prev, (s) => {
    const t = s.tasks.find((x) => x.id === taskId)
    const bed = t && s.beds.find((b) => b.id === t.bedId)
    if (!t || !bed || t.status !== 'in_progress')
      return { ok: false, message: 'Task is not in progress' }
    finishTask(s, t, bed)
    return { ok: true, message: `${bed.label} is clean and ready` }
  })
}

export function triggerSurge(prev: SimState): ActionResult {
  return run(prev, (s) => {
    s.surgeUntil = s.now + 4 * 60
    const targets: UnitId[] = [
      'msa',
      'msb',
      'msa',
      'msb',
      'cardio',
      'icu',
      'ortho',
      'msb',
      'msa',
      'cardio',
    ]
    for (const u of targets) addRequest(s, u, 'ED')
    pushEvent(s, 'critical', 'ED surge: mass-casualty drill triggered, 10 new boarders in 4 min')
    return { ok: true, message: 'ED surge triggered: 10 patients now boarding' }
  })
}

export function setParams(prev: SimState, p: Partial<SimState['params']>): SimState {
  const s = fork(prev)
  s.params = { ...s.params, ...p }
  return s
}

export function endSurge(prev: SimState): SimState {
  const s = fork(prev)
  s.surgeUntil = -1
  return s
}
