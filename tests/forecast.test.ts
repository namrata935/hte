import { beforeAll, describe, expect, it } from 'vitest'
import {
  NO_CHANGE,
  buildBaseline,
  buildForecast,
  createSim,
  projectScenario,
  recommend,
  triggerSurge,
  type Baseline,
  type SimState,
} from '../src/sim'

let s: SimState
let base: Baseline
beforeAll(() => {
  s = createSim(21, 5)
  base = buildBaseline(s)
})

describe('forecast', () => {
  it('produces 24 hourly points with non-negative flows', () => {
    const f = buildForecast(s)
    expect(f).toHaveLength(24)
    for (const p of f) {
      expect(p.discharges).toBeGreaterThanOrEqual(0)
      expect(p.admissions).toBeGreaterThan(0)
      expect(p.boarders).toBeGreaterThanOrEqual(0)
    }
    const total = f.reduce((a, p) => a + p.discharges, 0)
    expect(total).toBeGreaterThan(10)
    expect(total).toBeLessThan(120)
  })

  it('a surge raises forecast admissions and lowers projected free beds', () => {
    const calm = buildForecast(s)
    const surge = buildForecast(triggerSurge(s).state)
    expect(surge.slice(0, 4).reduce((a, p) => a + p.admissions, 0)).toBeGreaterThan(
      calm.slice(0, 4).reduce((a, p) => a + p.admissions, 0),
    )
    expect(surge[23].freeBeds).toBeLessThan(calm[23].freeBeds)
  })
})

describe('what-if projection', () => {
  it('returns the baseline when nothing changes', () => {
    const p = projectScenario(base, NO_CHANGE)
    expect(p.turnover).toBeCloseTo(base.phases.turnover, 5)
    expect(p.boarding).toBeCloseTo(base.boarding, 5)
    expect(p.occupancy).toBeCloseTo(Math.min(99, base.occupancy), 5)
  })

  it('more cleaners never increase turnover; fewer never decrease it', () => {
    const t = (d: number) => projectScenario(base, { ...NO_CHANGE, evsDelta: d }).turnover
    expect(t(2)).toBeLessThanOrEqual(t(0))
    expect(t(4)).toBeLessThanOrEqual(t(2))
    expect(t(-1)).toBeGreaterThanOrEqual(t(0))
  })

  it('earlier discharges and faster transport reduce turnover and boarding', () => {
    const b = { ...base, boarding: 8 }
    const none = projectScenario(b, NO_CHANGE)
    const noon = projectScenario(b, { ...NO_CHANGE, beforeNoonShift: 15 })
    const transport = projectScenario(b, { ...NO_CHANGE, transportCut: 20 })
    expect(noon.turnover).toBeLessThanOrEqual(none.turnover)
    expect(noon.boarding).toBeLessThan(none.boarding)
    expect(transport.orderToLeft).toBeLessThan(none.orderToLeft)
    expect(transport.boarding).toBeLessThanOrEqual(none.boarding)
    expect(noon.beforeNoon).toBeCloseTo(base.beforeNoon + 15)
  })

  it('stays within sane bounds under extreme sliders', () => {
    const p = projectScenario(base, { evsDelta: -3, beforeNoonShift: 0, transportCut: 0 })
    expect(Number.isFinite(p.turnover)).toBe(true)
    expect(p.occupancy).toBeLessThanOrEqual(99)
    expect(p.utilization).toBeLessThanOrEqual(100)
  })
})

describe('recommendations', () => {
  it('always returns at least one recommendation with text', () => {
    const recs = recommend(s)
    expect(recs.length).toBeGreaterThan(0)
    for (const r of recs) expect(r.title.length).toBeGreaterThan(5)
  })

  it('recommends relief when boarding is high', () => {
    const recs = recommend(triggerSurge(s).state)
    expect(recs.some((r) => r.id === 'boarding')).toBe(true)
  })
})
