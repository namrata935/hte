import { useMemo, useState, type DragEvent } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  CheckCircle2,
  Clock,
  GripVertical,
  Hourglass,
  Rocket,
  Truck,
  DoorOpen,
  ChevronRight,
  Filter,
  PartyPopper,
} from 'lucide-react'
import { useStore } from '@/store/useStore'
import {
  BARRIER_BY_ID,
  BARRIERS,
  STAGE_LABEL,
  TARGETS,
  UNITS,
  UNIT_BY_ID,
  casePriority,
  dischargedToday,
  expectedLeaveAt,
  fmtTime,
  type BarrierId,
  type CaseStage,
  type DischargeCase,
  type SimState,
  type UnitId,
} from '@/sim'
import { BARRIER_COLOR, BARRIER_ICON } from '@/lib/meta'
import {
  Button,
  Card,
  Chip,
  EmptyState,
  PageHeader,
  Segmented,
  Tip,
} from '@/components/ui/primitives'
import { Ring } from '@/components/ui/visuals'
import { cn, fmtDur } from '@/lib/utils'

const COLS: { stage: CaseStage; icon: typeof Clock; color: string; hint: string }[] = [
  { stage: 'pending', icon: Hourglass, color: '#F59E0B', hint: 'Barriers outstanding' },
  { stage: 'ready', icon: CheckCircle2, color: '#22C55E', hint: 'Cleared, needs a ride' },
  { stage: 'transport', icon: Truck, color: '#6366F1', hint: 'Pickup en route' },
  { stage: 'left', icon: DoorOpen, color: '#94A3B8', hint: 'Left in the last 24 h' },
]
const NEXT: Record<CaseStage, CaseStage | null> = {
  pending: 'ready',
  ready: 'transport',
  transport: 'left',
  left: null,
}

function priorityColor(p: number): string {
  return p >= 70 ? '#EF4444' : p >= 45 ? '#F59E0B' : '#3B82F6'
}

function CaseCard({
  c,
  sim,
  dragging,
  onDragStart,
  onDragEnd,
}: {
  c: DischargeCase
  sim: SimState
  dragging: boolean
  onDragStart: (e: DragEvent, id: string) => void
  onDragEnd: () => void
}) {
  const expedite = useStore((s) => s.expedite)
  const move = useStore((s) => s.move)
  const select = useStore((s) => s.selectBed)
  const bed = sim.beds.find((b) => b.id === c.bedId)
  const p = casePriority(sim, c)
  const eta = expectedLeaveAt(c, sim.now, sim.params.transportFactor)
  const left = c.stage === 'left'
  const next = NEXT[c.stage]
  const open = c.barriers.filter((b) => !b.cleared)
  return (
    <motion.div
      layout="position"
      initial={{ opacity: 0, scale: 0.97 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.96 }}
      transition={{ duration: 0.2 }}
    >
      <div
        draggable={!left}
        onDragStart={(e) => onDragStart(e, c.id)}
        onDragEnd={onDragEnd}
        className={cn(
          'surface lift group p-3.5',
          !left && 'cursor-grab active:cursor-grabbing',
          dragging && 'opacity-40',
          c.expedited && !left && 'ring-1 ring-brand-teal/50',
        )}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1.5">
            {!left && <GripVertical className="h-4 w-4 shrink-0 text-mute/50" aria-hidden />}
            <button
              onClick={() => select(c.bedId)}
              className="truncate text-left text-[13px] font-semibold hover:underline"
              aria-label={`Open ${bed?.label} timeline`}
            >
              {bed?.label}
            </button>
            <span className="num text-[11px] text-mute">{c.initials}</span>
          </div>
          {!left && (
            <Tip content="Priority score: unit demand, ED wait, time since order">
              <span
                className="num rounded-md px-1.5 py-0.5 text-[11px] font-semibold"
                style={{ color: priorityColor(p), background: `${priorityColor(p)}1A` }}
              >
                P{p}
              </span>
            </Tip>
          )}
        </div>
        <p className="mt-0.5 text-[11px] text-mute">{UNIT_BY_ID[c.unit].name}</p>

        {c.stage === 'pending' && (
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {open.length === 0 && (
              <Chip color="#22C55E" icon={CheckCircle2}>
                Clearing…
              </Chip>
            )}
            {open.map((b) => (
              <Chip
                key={b.id}
                color={BARRIER_COLOR[b.id]}
                icon={BARRIER_ICON[b.id]}
                title={BARRIER_BY_ID[b.id].label}
              >
                {BARRIER_BY_ID[b.id].short}{' '}
                <span className="num opacity-70">{fmtDur(Math.max(0, b.clearsAt - sim.now))}</span>
              </Chip>
            ))}
          </div>
        )}
        {c.stage !== 'pending' && c.barriers.length > 0 && (
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {c.barriers.map((b) => (
              <Chip key={b.id} className="opacity-60" icon={BARRIER_ICON[b.id]}>
                {BARRIER_BY_ID[b.id].short}
              </Chip>
            ))}
          </div>
        )}

        <div className="mt-3 flex flex-wrap items-center justify-between gap-x-2 gap-y-2">
          <div className="flex flex-wrap items-center gap-1.5 whitespace-nowrap text-[11px] text-mute">
            <Clock className="h-3.5 w-3.5" aria-hidden />
            {left ? (
              <span className="num">Left {fmtTime(c.leftAt ?? sim.now)}</span>
            ) : (
              <span>
                <span className="num font-medium text-fg">{fmtTime(eta)}</span> · in{' '}
                {fmtDur(Math.max(0, eta - sim.now))}
              </span>
            )}
            {c.expedited && (
              <Chip color="#14B8A6" className="ml-1">
                Expedited
              </Chip>
            )}
            {c.manual && !c.expedited && <Chip className="ml-1">Manual</Chip>}
          </div>
          {!left && (
            <div className="flex gap-1">
              <Button
                size="sm"
                variant="outline"
                className="h-7 px-2 text-[11px]"
                onClick={() => expedite(c.id)}
                aria-label={`Expedite ${bed?.label}`}
              >
                <Rocket className="h-3 w-3" aria-hidden />
                Expedite
              </Button>
              {next && (
                <Tip content={`Move to ${STAGE_LABEL[next]}`}>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="h-7 w-7"
                    onClick={() => move(c.id, next)}
                    aria-label={`Move ${bed?.label} to ${STAGE_LABEL[next]}`}
                  >
                    <ChevronRight className="h-4 w-4" />
                  </Button>
                </Tip>
              )}
            </div>
          )}
        </div>
      </div>
    </motion.div>
  )
}

type Window = 'all' | '2h' | '4h'

export function Pipeline() {
  const sim = useStore((s) => s.sim)
  const move = useStore((s) => s.move)
  const [unit, setUnit] = useState<UnitId | 'all'>('all')
  const [barrier, setBarrier] = useState<BarrierId | 'all'>('all')
  const [win, setWin] = useState<Window>('all')
  const [dragId, setDragId] = useState<string | null>(null)
  const [over, setOver] = useState<CaseStage | null>(null)

  const cols = useMemo(() => {
    if (!sim) return null
    const limit = win === 'all' ? Infinity : win === '2h' ? 120 : 240
    const passes = (c: DischargeCase): boolean => {
      if (unit !== 'all' && c.unit !== unit) return false
      if (barrier !== 'all' && !c.barriers.some((b) => b.id === barrier)) return false
      if (
        c.stage !== 'left' &&
        expectedLeaveAt(c, sim.now, sim.params.transportFactor) - sim.now > limit
      )
        return false
      return true
    }
    const by: Record<CaseStage, DischargeCase[]> = {
      pending: [],
      ready: [],
      transport: [],
      left: [],
    }
    for (const c of sim.cases) if (passes(c)) by[c.stage].push(c)
    by.pending.sort((a, b) => casePriority(sim, b) - casePriority(sim, a))
    by.ready.sort((a, b) => casePriority(sim, b) - casePriority(sim, a))
    by.transport.sort((a, b) => (a.pickupAt ?? 0) - (b.pickupAt ?? 0))
    by.left.sort((a, b) => (b.leftAt ?? 0) - (a.leftAt ?? 0))
    by.left = by.left.slice(0, 6)
    return by
  }, [sim, unit, barrier, win])

  if (!sim || !cols) return null
  const today = dischargedToday(sim)
  const pct = today.total ? (today.beforeNoon / today.total) * 100 : 0
  const afterNoon = sim.now % 1440 >= 720
  const hit = pct >= TARGETS.beforeNoon

  const onDragStart = (e: DragEvent, id: string) => {
    e.dataTransfer.setData('text/plain', id)
    e.dataTransfer.effectAllowed = 'move'
    setDragId(id)
  }
  const onDrop = (stage: CaseStage, e: DragEvent) => {
    e.preventDefault()
    const id = e.dataTransfer.getData('text/plain') || dragId
    setOver(null)
    setDragId(null)
    if (id) move(id, stage)
  }

  const select =
    'h-9 rounded-xl border bg-card px-2.5 text-[13px] outline-none focus-visible:ring-2 focus-visible:ring-info'
  return (
    <div>
      <PageHeader
        title="Discharge Pipeline"
        subtitle="Drag cards forward as barriers clear. Moving a card past Pending marks its barriers as manually cleared."
      />

      <div className="mb-6 grid gap-6 lg:grid-cols-[320px_1fr]">
        <Card className="flex items-center gap-5 p-5">
          <Ring pct={Math.min(100, (pct / TARGETS.beforeNoon) * 100)} size={112} stroke={11}>
            <div className="text-center leading-none">
              <div className="num text-[1.6rem] font-semibold">
                {Math.round(pct)}
                <span className="text-sm text-mute">%</span>
              </div>
              <div className="num mt-1 text-[10px] text-mute">
                {today.beforeNoon}/{today.total}
              </div>
            </div>
          </Ring>
          <div className="min-w-0">
            <p className="label">Discharged before noon</p>
            <p className="mt-1 text-sm font-medium">
              {hit ? (
                <span className="flex items-center gap-1 text-ok">
                  <PartyPopper className="h-4 w-4" aria-hidden />
                  Target met
                </span>
              ) : afterNoon ? (
                'Target missed today'
              ) : (
                'In progress'
              )}
            </p>
            <p className="mt-1 text-xs text-mute">
              Target {TARGETS.beforeNoon}% by 12:00. Ring fills to the target.
            </p>
          </div>
        </Card>
        <Card className="flex flex-wrap items-center gap-x-4 gap-y-3 p-5">
          <span className="flex items-center gap-1.5 text-xs font-medium text-mute">
            <Filter className="h-3.5 w-3.5" aria-hidden />
            Filters
          </span>
          <label className="flex items-center gap-2 text-xs text-mute">
            Unit
            <select
              className={select}
              value={unit}
              onChange={(e) => setUnit(e.target.value as UnitId | 'all')}
              aria-label="Filter by unit"
            >
              <option value="all">All units</option>
              {UNITS.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-2 text-xs text-mute">
            Barrier
            <select
              className={select}
              value={barrier}
              onChange={(e) => setBarrier(e.target.value as BarrierId | 'all')}
              aria-label="Filter by barrier"
            >
              <option value="all">Any barrier</option>
              {BARRIERS.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.label}
                </option>
              ))}
            </select>
          </label>
          <div className="flex items-center gap-2 text-xs text-mute">
            Expected
            <Segmented<Window>
              label="Time window"
              value={win}
              onChange={setWin}
              options={[
                { value: 'all', label: 'Any time' },
                { value: '2h', label: '≤ 2 h' },
                { value: '4h', label: '≤ 4 h' },
              ]}
            />
          </div>
          {(unit !== 'all' || barrier !== 'all' || win !== 'all') && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setUnit('all')
                setBarrier('all')
                setWin('all')
              }}
            >
              Clear
            </Button>
          )}
        </Card>
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {COLS.map((col) => {
          const items = cols[col.stage]
          const isOver = over === col.stage
          return (
            <section
              key={col.stage}
              aria-label={`${STAGE_LABEL[col.stage]} column`}
              onDragOver={(e) => {
                if (col.stage !== 'pending') {
                  e.preventDefault()
                  setOver(col.stage)
                }
              }}
              onDragLeave={() => setOver((o) => (o === col.stage ? null : o))}
              onDrop={(e) => onDrop(col.stage, e)}
              className={cn(
                'flex min-h-[420px] flex-col rounded-2xl border bg-mute/[0.04] p-3 transition-colors',
                isOver && 'border-brand-teal bg-brand-teal/5',
              )}
            >
              <header className="mb-3 flex items-center justify-between px-1.5">
                <div className="flex items-center gap-2">
                  <col.icon className="h-4 w-4" style={{ color: col.color }} aria-hidden />
                  <h2 className="text-[13px] font-semibold">{STAGE_LABEL[col.stage]}</h2>
                </div>
                <span className="num rounded-full bg-mute/15 px-2 text-[11px] font-medium">
                  {items.length}
                </span>
              </header>
              <div className="space-y-3">
                <AnimatePresence initial={false}>
                  {items.map((c) => (
                    <CaseCard
                      key={c.id}
                      c={c}
                      sim={sim}
                      dragging={dragId === c.id}
                      onDragStart={onDragStart}
                      onDragEnd={() => {
                        setDragId(null)
                        setOver(null)
                      }}
                    />
                  ))}
                </AnimatePresence>
              </div>
              {items.length === 0 && (
                <EmptyState
                  icon={col.icon}
                  title={`Nothing ${col.stage === 'left' ? 'left yet' : 'here'}`}
                  hint={
                    unit !== 'all' || barrier !== 'all' || win !== 'all'
                      ? 'Try clearing a filter.'
                      : col.hint
                  }
                />
              )}
            </section>
          )
        })}
      </div>
    </div>
  )
}
