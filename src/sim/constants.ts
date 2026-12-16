import type { BarrierId, BedState, UnitId } from './types'

export interface UnitDef {
  id: UnitId
  name: string
  short: string
  beds: number
  /** discharge orders per occupied bed per day */
  orderRate: number
  /** median cleaning minutes */
  cleanMedian: number
  /** minimum length of stay (min) before a discharge order can occur */
  minLos: number
}

export const UNITS: UnitDef[] = [
  {
    id: 'icu',
    name: 'ICU',
    short: 'ICU',
    beds: 14,
    orderRate: 0.32,
    cleanMedian: 48,
    minLos: 1440,
  },
  {
    id: 'msa',
    name: 'Med-Surg A',
    short: 'MS-A',
    beds: 20,
    orderRate: 0.48,
    cleanMedian: 32,
    minLos: 720,
  },
  {
    id: 'msb',
    name: 'Med-Surg B',
    short: 'MS-B',
    beds: 20,
    orderRate: 0.48,
    cleanMedian: 32,
    minLos: 720,
  },
  {
    id: 'cardio',
    name: 'Cardiology',
    short: 'CARD',
    beds: 16,
    orderRate: 0.44,
    cleanMedian: 34,
    minLos: 720,
  },
  {
    id: 'ortho',
    name: 'Orthopedics',
    short: 'ORTH',
    beds: 16,
    orderRate: 0.52,
    cleanMedian: 36,
    minLos: 720,
  },
  {
    id: 'peds',
    name: 'Pediatrics',
    short: 'PEDS',
    beds: 12,
    orderRate: 0.58,
    cleanMedian: 38,
    minLos: 600,
  },
  {
    id: 'mat',
    name: 'Maternity',
    short: 'MAT',
    beds: 12,
    orderRate: 0.75,
    cleanMedian: 40,
    minLos: 600,
  },
  {
    id: 'edh',
    name: 'ED Holding',
    short: 'EDH',
    beds: 10,
    orderRate: 1.7,
    cleanMedian: 24,
    minLos: 120,
  },
]

export const UNIT_BY_ID: Record<UnitId, UnitDef> = Object.fromEntries(
  UNITS.map((u) => [u.id, u]),
) as Record<UnitId, UnitDef>

export const TOTAL_BEDS = UNITS.reduce((a, u) => a + u.beds, 0)

export interface BarrierDef {
  id: BarrierId
  label: string
  short: string
  /** median minutes to clear */
  median: number
  sigma: number
  weight: number
}

export const BARRIERS: BarrierDef[] = [
  {
    id: 'pharmacy',
    label: 'Pharmacy meds-to-beds',
    short: 'Pharmacy',
    median: 62,
    sigma: 0.55,
    weight: 22,
  },
  {
    id: 'physician',
    label: 'Physician sign-off',
    short: 'Sign-off',
    median: 52,
    sigma: 0.7,
    weight: 24,
  },
  {
    id: 'transport',
    label: 'Transport / family pickup',
    short: 'Pickup',
    median: 70,
    sigma: 0.65,
    weight: 20,
  },
  { id: 'snf', label: 'SNF acceptance', short: 'SNF', median: 170, sigma: 0.75, weight: 6 },
  {
    id: 'labs',
    label: 'Labs / imaging pending',
    short: 'Labs',
    median: 68,
    sigma: 0.6,
    weight: 14,
  },
  {
    id: 'education',
    label: 'Patient education',
    short: 'Education',
    median: 40,
    sigma: 0.45,
    weight: 14,
  },
  {
    id: 'paperwork',
    label: 'Insurance / paperwork',
    short: 'Paperwork',
    median: 85,
    sigma: 0.8,
    weight: 10,
  },
]

export const BARRIER_BY_ID: Record<BarrierId, BarrierDef> = Object.fromEntries(
  BARRIERS.map((b) => [b.id, b]),
) as Record<BarrierId, BarrierDef>

/** Per-unit multipliers on barrier likelihood. */
export const UNIT_BARRIER_BIAS: Partial<Record<UnitId, Partial<Record<BarrierId, number>>>> = {
  icu: { physician: 2, labs: 2, snf: 1.5 },
  ortho: { snf: 3, transport: 1.5, pharmacy: 1.3 },
  cardio: { labs: 2, physician: 1.4 },
  peds: { education: 2.5, paperwork: 0.6, snf: 0 },
  mat: { education: 3, paperwork: 1.5, snf: 0, labs: 0.4 },
  edh: { labs: 1.8, snf: 0.3, education: 0.5 },
}

export const HOURLY_ORDER_PROFILE = normalise([
  0.2, 0.1, 0.1, 0.1, 0.1, 0.3, 1.0, 3.0, 6.5, 8.5, 9.5, 9.0, 7.0, 6.0, 5.5, 4.5, 3.5, 2.5, 1.5,
  1.0, 0.6, 0.4, 0.3, 0.25,
])

export const HOURLY_ADMIT_PROFILE = normalise([
  2, 1.5, 1.2, 1, 1, 1.2, 1.8, 2.5, 3.2, 3.8, 4.4, 5, 5.5, 5.6, 5.5, 5.2, 5, 4.8, 4.4, 4, 3.4, 3,
  2.6, 2.2,
])

function normalise(a: number[]): number[] {
  const sum = a.reduce((x, y) => x + y, 0)
  return a.map((x) => x / sum)
}

/**
 * Bed requests per unit per day. Derived from the bed cycle length (minimum stay + time to a discharge
 * order + ~6 h of discharge/turnover) so that occupancy settles around 88-93%.
 */
export const BED_LOAD_FACTOR = 1.0
export function requestsPerDay(u: UnitDef): number {
  const cycleDays = u.minLos / MIN_PER_DAY + 1 / u.orderRate + 0.25
  return (u.beds * BED_LOAD_FACTOR) / cycleDays
}

export interface StateMeta {
  label: string
  color: string
  description: string
}

export const STATE_META: Record<BedState, StateMeta> = {
  occupied: { label: 'Occupied', color: '#64748B', description: 'Patient in bed' },
  discharge_ordered: {
    label: 'Discharge ordered',
    color: '#0EA5E9',
    description: 'Waiting on barriers',
  },
  awaiting_pickup: {
    label: 'Awaiting pickup',
    color: '#6366F1',
    description: 'Cleared, awaiting ride',
  },
  patient_left: { label: 'Patient left', color: '#94A3B8', description: 'Handoff to EVS' },
  needs_cleaning: { label: 'Needs cleaning', color: '#F59E0B', description: 'Dirty, in queue' },
  cleaning: { label: 'Cleaning', color: '#EAB308', description: 'EVS working' },
  ready: { label: 'Ready', color: '#22C55E', description: 'Clean and available' },
  assigned: { label: 'Assigned', color: '#3B82F6', description: 'Incoming patient en route' },
  blocked: { label: 'Blocked', color: '#8B5CF6', description: 'Maintenance / isolation' },
}

export const STATE_ORDER: BedState[] = [
  'occupied',
  'discharge_ordered',
  'awaiting_pickup',
  'patient_left',
  'needs_cleaning',
  'cleaning',
  'ready',
  'assigned',
  'blocked',
]

export const STAGE_LABEL = {
  pending: 'Pending',
  ready: 'Ready',
  transport: 'Transport arranged',
  left: 'Left',
} as const

export const TARGETS = {
  turnover: 120,
  orderToLeft: 150,
  beforeNoon: 40,
  boarding: 4,
  occupancyMax: 92,
  utilization: 85,
  predicted: 42,
}

export const BASE_DATE = Date.UTC(2026, 2, 2) // Monday 2 March 2026
export const MIN_PER_DAY = 1440
