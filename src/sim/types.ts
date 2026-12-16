export type UnitId = 'icu' | 'msa' | 'msb' | 'cardio' | 'ortho' | 'peds' | 'mat' | 'edh'

export type BedState =
  | 'occupied'
  | 'discharge_ordered'
  | 'awaiting_pickup'
  | 'patient_left'
  | 'needs_cleaning'
  | 'cleaning'
  | 'ready'
  | 'assigned'
  | 'blocked'

export type BarrierId =
  'pharmacy' | 'physician' | 'transport' | 'snf' | 'labs' | 'education' | 'paperwork'

export type CaseStage = 'pending' | 'ready' | 'transport' | 'left'
export type TaskStatus = 'queued' | 'assigned' | 'in_progress' | 'done'
export type RequestSource = 'ED' | 'OR' | 'Transfer' | 'Triage'
export type Severity = 'critical' | 'warning' | 'info'

export interface Patient {
  initials: string
  admittedAt: number
}

export interface CycleStamps {
  orderAt?: number
  readyAt?: number
  leftAt?: number
  cleanStartAt?: number
  cleanDoneAt?: number
  assignedAt?: number
  arrivedAt?: number
}

export interface Incoming {
  initials: string
  source: RequestSource
  arriveAt: number
}

export interface Bed {
  id: string
  unit: UnitId
  label: string
  state: BedState
  since: number
  patient?: Patient
  incoming?: Incoming
  caseId?: string
  taskId?: string
  /** patient_left -> needs_cleaning handoff time */
  handoffAt?: number
  blockedUntil?: number
  blockedReason?: string
  stamps: CycleStamps
  log: { state: BedState; at: number }[]
}

export interface Barrier {
  id: BarrierId
  startedAt: number
  clearsAt: number
  cleared: boolean
}

export interface DischargeCase {
  id: string
  bedId: string
  unit: UnitId
  initials: string
  orderedAt: number
  stage: CaseStage
  barriers: Barrier[]
  readyAt?: number
  arrangeAt?: number
  transportAt?: number
  pickupAt?: number
  leftAt?: number
  expedited: boolean
  manual: boolean
}

export interface CleaningTask {
  id: string
  bedId: string
  unit: UnitId
  createdAt: number
  status: TaskStatus
  cleanerId?: string
  assignedAt?: number
  startAt?: number
  startedAt?: number
  doneAt?: number
  duration: number
  isolation: boolean
}

export interface Cleaner {
  id: string
  name: string
  taskId?: string
  doneCount: number
  busyMinutes: number
}

export interface BedRequest {
  id: string
  source: RequestSource
  unit: UnitId
  createdAt: number
  acuity: 'high' | 'normal'
  initials: string
}

export interface CycleRecord {
  id: string
  bedId: string
  bedLabel: string
  unit: UnitId
  orderAt: number
  readyAt: number
  leftAt: number
  cleanStartAt: number
  cleanDoneAt: number
  assignedAt: number
  arrivedAt: number
  barriers: { id: BarrierId; minutes: number }[]
}

export interface HistoryPoint {
  t: number
  turnover: number
  orderToLeft: number
  beforeNoon: number
  boarding: number
  occupancy: number
  predicted: number
  utilization: number
}

export interface SimEvent {
  id: string
  t: number
  severity: Severity
  text: string
}

export interface SimParams {
  evsStaff: number
  transportFactor: number
  autoDispatch: boolean
}

export interface SimState {
  seed: number
  rng: number
  now: number
  acc: number
  idSeq: number
  beds: Bed[]
  cases: DischargeCase[]
  tasks: CleaningTask[]
  requests: BedRequest[]
  cleaners: Cleaner[]
  params: SimParams
  surgeUntil: number
  cycles: CycleRecord[]
  history: HistoryPoint[]
  events: SimEvent[]
}

export interface Alert {
  id: string
  severity: Severity
  title: string
  detail: string
  unit?: UnitId
}
