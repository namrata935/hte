import { describe, expect, it } from 'vitest'
import {
  avgPhases,
  beforeNoonShare,
  bedDelay,
  heatmap,
  inRange,
  lagCdf,
  pareto,
  phases,
  slowest,
  turnoverByUnit,
  type Bed,
  type CycleRecord,
} from '../src/sim'

function cycle(over: Partial<CycleRecord> = {}): CycleRecord {
  return {
    id: 'y',
    bedId: 'icu-1',
    bedLabel: 'ICU-01',
    unit: 'icu',
    orderAt: 1000,
    readyAt: 1060,
    leftAt: 1100,
    cleanStartAt: 1130,
    cleanDoneAt: 1170,
    assignedAt: 1190,
    arrivedAt: 1210,
    barriers: [],
    ...over,
  }
}

describe('turnover calculations', () => {
  it('splits a cycle into phases that add up to turnover', () => {
    const p = phases(cycle())
    expect(p).toEqual({
      waitClean: 30,
      clean: 40,
      waitAssign: 20,
      transit: 20,
      turnover: 110,
      orderToLeft: 100,
    })
    expect(p.waitClean + p.clean + p.waitAssign + p.transit).toBe(p.turnover)
  })

  it('averages phases and groups by unit', () => {
    const cs = [cycle(), cycle({ arrivedAt: 1250, unit: 'msa' })]
    expect(avgPhases(cs).turnover).toBe(130)
    const byUnit = turnoverByUnit(cs)
    expect(byUnit.find((u) => u.unit === 'icu')?.turnover).toBe(110)
    expect(byUnit.find((u) => u.unit === 'msa')?.n).toBe(1)
    expect(byUnit.find((u) => u.unit === 'peds')?.n).toBe(0)
  })

  it('filters by arrival range', () => {
    const cs = [cycle({ arrivedAt: 100 }), cycle({ arrivedAt: 500 }), cycle({ arrivedAt: 900 })]
    expect(inRange(cs, 200, 900)).toHaveLength(1)
  })

  it('ranks slowest cycles first', () => {
    const cs = [
      cycle({ id: 'a' }),
      cycle({ id: 'b', arrivedAt: 2000 }),
      cycle({ id: 'c', arrivedAt: 1500 }),
    ]
    expect(slowest(cs, 2).map((c) => c.id)).toEqual(['b', 'c'])
  })

  it('computes the before-noon share', () => {
    const day = 1440
    expect(beforeNoonShare([day + 9 * 60, day + 11 * 60 + 59, day + 12 * 60, day + 15 * 60])).toBe(
      50,
    )
    expect(beforeNoonShare([])).toBe(0)
  })

  it('builds a Pareto sorted by total delay minutes with cumulative %', () => {
    const cs = [
      cycle({
        barriers: [
          { id: 'pharmacy', minutes: 60 },
          { id: 'labs', minutes: 20 },
        ],
      }),
      cycle({
        barriers: [
          { id: 'pharmacy', minutes: 40 },
          { id: 'snf', minutes: 80 },
        ],
      }),
    ]
    const p = pareto(cs)
    expect(p.map((r) => r.id)).toEqual(['pharmacy', 'snf', 'labs'])
    expect(p[0].minutes).toBe(100)
    expect(p[0].avg).toBe(50)
    expect(p[p.length - 1].cumulativePct).toBeCloseTo(100)
  })

  it('buckets the heatmap by day of week and hour', () => {
    const monday9 = 9 * 60 + 5 // day 0 = Monday
    const cells = heatmap([
      cycle({ leftAt: monday9, arrivedAt: monday9 + 100 }),
      cycle({ leftAt: monday9 + 10, arrivedAt: monday9 + 150 }),
    ])
    expect(cells).toHaveLength(7 * 24)
    const cell = cells.find((c) => c.dow === 0 && c.hour === 9)
    expect(cell?.n).toBe(2)
    expect(cell?.avg).toBe(120)
  })

  it('flags delayed beds by time in state', () => {
    const bed = (state: Bed['state'], since: number): Bed => ({
      id: 'x',
      unit: 'icu',
      label: 'X',
      state,
      since,
      stamps: {},
      log: [],
    })
    expect(bedDelay(bed('needs_cleaning', 0), 30)).toBe('none')
    expect(bedDelay(bed('needs_cleaning', 0), 50)).toBe('warn')
    expect(bedDelay(bed('needs_cleaning', 0), 80)).toBe('crit')
    expect(bedDelay(bed('occupied', 0), 9999)).toBe('none')
  })

  it('has a monotonic lag CDF', () => {
    expect(lagCdf(0)).toBe(0)
    expect(lagCdf(60)).toBeLessThan(lagCdf(200))
    expect(lagCdf(200)).toBeCloseTo(0.5, 1)
    expect(lagCdf(5000)).toBeGreaterThan(0.99)
  })
})
