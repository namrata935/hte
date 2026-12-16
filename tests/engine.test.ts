import { beforeAll, describe, expect, it } from 'vitest'
import {
  TOTAL_BEDS,
  assignCleaner,
  boarders,
  createSim,
  expediteCase,
  moveCase,
  tick,
  triggerSurge,
  type BedState,
  type SimState,
} from '../src/sim'

const VALID: Record<BedState, BedState[]> = {
  occupied: ['discharge_ordered'],
  discharge_ordered: ['awaiting_pickup'],
  awaiting_pickup: ['patient_left'],
  patient_left: ['needs_cleaning'],
  needs_cleaning: ['cleaning'],
  cleaning: ['ready'],
  ready: ['assigned', 'blocked'],
  assigned: ['occupied'],
  blocked: ['ready'],
}

let base: SimState
beforeAll(() => {
  base = createSim(7, 4)
})

describe('simulation engine', () => {
  it('creates ~120 beds across eight units', () => {
    expect(base.beds).toHaveLength(TOTAL_BEDS)
    expect(TOTAL_BEDS).toBe(120)
    expect(new Set(base.beds.map((b) => b.unit)).size).toBe(8)
  })

  it('is deterministic for a given seed', () => {
    const a = createSim(42, 2)
    const b = createSim(42, 2)
    expect(JSON.stringify(a.beds)).toBe(JSON.stringify(b.beds))
    let x = a
    let y = b
    for (let i = 0; i < 40; i++) {
      x = tick(x, 5)
      y = tick(y, 5)
    }
    expect(JSON.stringify(x.beds)).toBe(JSON.stringify(y.beds))
    expect(x.cycles.length).toBe(y.cycles.length)
    expect(
      createSim(43, 2).cycles.length === a.cycles.length &&
        JSON.stringify(createSim(43, 2).beds) === JSON.stringify(a.beds),
    ).toBe(false)
  })

  it('only follows the legal bed lifecycle', () => {
    let s = createSim(11, 3)
    for (let i = 0; i < 72; i++) s = tick(s, 10)
    for (const bed of s.beds) {
      for (let i = 1; i < bed.log.length; i++) {
        const from = bed.log[i - 1].state
        const to = bed.log[i].state
        expect(VALID[from], `${bed.label}: ${from} -> ${to}`).toContain(to)
      }
    }
  })

  it('records complete, ordered timestamps for each finished cycle', () => {
    expect(base.cycles.length).toBeGreaterThan(50)
    for (const c of base.cycles) {
      expect(c.orderAt).toBeLessThanOrEqual(c.readyAt)
      expect(c.readyAt).toBeLessThanOrEqual(c.leftAt)
      expect(c.leftAt).toBeLessThan(c.cleanStartAt)
      expect(c.cleanStartAt).toBeLessThan(c.cleanDoneAt)
      expect(c.cleanDoneAt).toBeLessThanOrEqual(c.assignedAt)
      expect(c.assignedAt).toBeLessThanOrEqual(c.arrivedAt)
    }
  })

  it('never double-books a bed or a cleaner', () => {
    let s = createSim(5, 2)
    for (let i = 0; i < 100; i++) {
      s = tick(s, 7)
      const ids = s.cases.filter((c) => c.stage !== 'left').map((c) => c.bedId)
      expect(new Set(ids).size).toBe(ids.length)
      const cleaners = s.tasks
        .filter((t) => t.status === 'assigned' || t.status === 'in_progress')
        .map((t) => t.cleanerId)
      expect(new Set(cleaners).size).toBe(cleaners.length)
    }
  })

  it('an ED surge adds boarders and raises an event', () => {
    const before = boarders(base).count
    const { state, ok } = triggerSurge(base)
    expect(ok).toBe(true)
    expect(boarders(state).count).toBeGreaterThanOrEqual(before + 10)
    expect(state.events[0].severity).toBe('critical')
    expect(state.surgeUntil).toBeGreaterThan(state.now)
  })

  it('expedite pulls barrier clear times forward', () => {
    let s = base
    for (let i = 0; i < 60 && !s.cases.some((c) => c.stage === 'pending' && c.barriers.length); i++)
      s = tick(s, 15)
    const c = s.cases.find(
      (x) => x.stage === 'pending' && x.barriers.some((b) => !b.cleared && b.clearsAt - s.now > 30),
    )
    if (!c) return
    const before = Math.max(...c.barriers.filter((b) => !b.cleared).map((b) => b.clearsAt))
    const r = expediteCase(s, c.id)
    const after = r.state.cases.find((x) => x.id === c.id)
    expect(r.ok).toBe(true)
    expect(after?.expedited).toBe(true)
    expect(
      Math.max(...(after?.barriers.filter((b) => !b.cleared).map((b) => b.clearsAt) ?? [0])),
    ).toBeLessThan(before)
  })

  it('moves discharges forward only', () => {
    let s = base
    for (let i = 0; i < 40 && !s.cases.some((c) => c.stage === 'pending'); i++) s = tick(s, 15)
    const c = s.cases.find((x) => x.stage === 'pending')
    expect(c).toBeDefined()
    if (!c) return
    const fwd = moveCase(s, c.id, 'transport')
    expect(fwd.ok).toBe(true)
    expect(fwd.state.cases.find((x) => x.id === c.id)?.stage).toBe('transport')
    expect(moveCase(fwd.state, c.id, 'pending').ok).toBe(false)
  })

  it('lets a queued cleaning task be assigned manually', () => {
    let s = createSim(9, 2)
    s = { ...s, params: { ...s.params, autoDispatch: false } }
    for (let i = 0; i < 80 && !s.tasks.some((t) => t.status === 'queued'); i++) s = tick(s, 15)
    const t = s.tasks.find((x) => x.status === 'queued')
    expect(t).toBeDefined()
    if (!t) return
    const idle = s.cleaners.filter((c) => !c.taskId)
    expect(idle.length).toBeGreaterThan(1)
    const r = assignCleaner(s, t.id, idle[0].id)
    expect(r.ok).toBe(true)
    expect(r.state.tasks.find((x) => x.id === t.id)?.status).toBe('assigned')
    expect(assignCleaner(r.state, t.id, idle[1].id).ok).toBe(false)
  })
})
