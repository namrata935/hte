import { useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  CheckCheck,
  ChevronDown,
  Minus,
  Play,
  Plus,
  Sparkles,
  SprayCan,
  Timer,
  User,
  UserCheck,
  ShieldAlert,
} from 'lucide-react'
import { useShallow } from 'zustand/react/shallow'
import { useStore } from '@/store/useStore'
import {
  MAX_CLEANERS,
  TARGETS,
  UNIT_BY_ID,
  cleanerUtilization,
  fmtTime,
  isBoarder,
  onShift,
  taskPriority,
  type CleaningTask,
  type SimState,
} from '@/sim'
import { Button, Card, Chip, EmptyState, PageHeader, Switch, Tip } from '@/components/ui/primitives'
import { Ring } from '@/components/ui/visuals'
import { cn, fmtDur, fmtTimer } from '@/lib/utils'

const STATUS = {
  queued: { label: 'Queued', color: '#F59E0B' },
  assigned: { label: 'Assigned', color: '#3B82F6' },
  in_progress: { label: 'Cleaning', color: '#14B8A6' },
  done: { label: 'Done', color: '#22C55E' },
} as const
const ORDER = { in_progress: 0, assigned: 1, queued: 2, done: 3 } as const

function TaskRow({
  t,
  sim,
  clock,
  idle,
}: {
  t: CleaningTask
  sim: SimState
  clock: number
  idle: { id: string; name: string }[]
}) {
  const { assign, start, finish, selectBed } = useStore(
    useShallow((s) => ({
      assign: s.assign,
      start: s.start,
      finish: s.finish,
      selectBed: s.selectBed,
    })),
  )
  const bed = sim.beds.find((b) => b.id === t.bedId)
  const pr = taskPriority(sim, t)
  const cleaner = sim.cleaners.find((c) => c.id === t.cleanerId)
  const waiting = sim.requests.filter((r) => r.unit === t.unit)
  const edWait = Math.max(0, ...waiting.filter(isBoarder).map((r) => sim.now - r.createdAt))
  const st = STATUS[t.status]
  const dirtyFor = (t.startedAt ?? clock) - t.createdAt
  const elapsed = t.startedAt !== undefined ? (t.doneAt ?? clock) - t.startedAt : 0
  const pct = Math.min(100, (elapsed / t.duration) * 100)
  const hot = pr >= 60
  return (
    <motion.li
      layout="position"
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2 }}
      className={cn(
        'surface flex flex-wrap items-center gap-x-4 gap-y-2 p-3.5',
        t.status === 'done' && 'opacity-60',
      )}
    >
      <Tip content="Priority: ED wait for this unit + unit demand + time dirty">
        <span
          className="num grid h-10 w-12 shrink-0 place-items-center rounded-xl text-sm font-semibold"
          style={{
            color: hot ? '#EF4444' : '#64748B',
            background: hot ? 'rgba(239,68,68,.1)' : 'hsl(var(--mute)/.1)',
          }}
        >
          {t.status === 'done' ? <CheckCheck className="h-4 w-4 text-ok" aria-label="Done" /> : pr}
        </span>
      </Tip>
      <div className="min-w-[150px] flex-1">
        <div className="flex items-center gap-2">
          <button
            className="text-[13px] font-semibold hover:underline"
            onClick={() => selectBed(t.bedId)}
          >
            {bed?.label}
          </button>
          <Chip color={st.color}>{st.label}</Chip>
          {t.isolation && (
            <Chip color="#8B5CF6" icon={ShieldAlert} title="Extended isolation clean">
              Isolation
            </Chip>
          )}
        </div>
        <p className="mt-0.5 text-[11px] text-mute">
          {UNIT_BY_ID[t.unit].name} · dirty for <span className="num">{fmtDur(dirtyFor)}</span>
          {waiting.length > 0 && t.status !== 'done' && (
            <span className="text-warn">
              {' '}
              · {waiting.length} waiting{edWait > 0 && `, ED ${fmtDur(edWait)}`}
            </span>
          )}
        </p>
      </div>

      <div className="flex min-w-[230px] flex-1 items-center justify-end gap-3">
        {t.status === 'queued' && (
          <label className="relative">
            <span className="sr-only">Assign a cleaner to {bed?.label}</span>
            <select
              className="h-9 appearance-none rounded-xl border bg-card pl-3 pr-8 text-[13px] disabled:opacity-50"
              disabled={idle.length === 0}
              value=""
              onChange={(e) => e.target.value && assign(t.id, e.target.value)}
            >
              <option value="">{idle.length ? 'Assign cleaner…' : 'No idle cleaners'}</option>
              {idle.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <ChevronDown
              className="pointer-events-none absolute right-2.5 top-2.5 h-4 w-4 text-mute"
              aria-hidden
            />
          </label>
        )}
        {t.status === 'assigned' && (
          <>
            <span className="flex items-center gap-1.5 text-xs text-mute">
              <UserCheck className="h-4 w-4 text-info" aria-hidden />
              {cleaner?.name} en route
            </span>
            <Button size="sm" variant="primary" onClick={() => start(t.id)}>
              <Play className="h-3.5 w-3.5" aria-hidden />
              Start
            </Button>
          </>
        )}
        {t.status === 'in_progress' && (
          <>
            <div className="w-40">
              <div className="mb-1 flex items-center justify-between text-[11px] text-mute">
                <span className="truncate">{cleaner?.name}</span>
                <span className="num font-medium text-fg">{fmtTimer(elapsed)}</span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-mute/15">
                <div className="h-full rounded-full brand-grad" style={{ width: `${pct}%` }} />
              </div>
              <p className="num mt-0.5 text-[10px] text-mute">est. {t.duration}m</p>
            </div>
            <Button size="sm" onClick={() => finish(t.id)}>
              <CheckCheck className="h-3.5 w-3.5" aria-hidden />
              Finish
            </Button>
          </>
        )}
        {t.status === 'done' && (
          <span className="num text-xs text-mute">
            {cleaner?.name} · {fmtTime(t.doneAt ?? 0)}
          </span>
        )}
      </div>
    </motion.li>
  )
}

export function Evs() {
  const sim = useStore((s) => s.sim)
  const setParams = useStore((s) => s.setSimParams)
  const [showDone, setShowDone] = useState(false)
  const tasks = useMemo(() => {
    if (!sim) return []
    return [...sim.tasks].sort(
      (a, b) =>
        ORDER[a.status] - ORDER[b.status] ||
        (a.status === 'queued'
          ? taskPriority(sim, b) - taskPriority(sim, a)
          : (b.doneAt ?? 0) - (a.doneAt ?? 0)),
    )
  }, [sim])
  if (!sim) return null

  const clock = sim.now + sim.acc
  const active = onShift(sim)
  const idle = sim.cleaners
    .slice(0, active)
    .filter((c) => !c.taskId)
    .map((c) => ({ id: c.id, name: c.name }))
  const open = tasks.filter((t) => t.status !== 'done')
  const done = tasks.filter((t) => t.status === 'done').slice(0, 8)
  const util = cleanerUtilization(sim)
  const queued = open.filter((t) => t.status === 'queued').length

  return (
    <div>
      <PageHeader
        title="EVS Queue"
        subtitle="Dirty beds ranked by ED wait, unit demand and time dirty. Assign, start and finish cleans; timers run on simulated time."
      />
      <div className="grid gap-6 xl:grid-cols-12">
        <section className="space-y-3 xl:col-span-8" aria-label="Cleaning tasks">
          <div className="flex items-center justify-between">
            <p className="text-sm text-mute">
              <span className="num font-semibold text-fg">{open.length}</span> open ·{' '}
              <span className="num font-semibold text-fg">{queued}</span> waiting for a cleaner
            </p>
            <Chip icon={Timer} className="num">
              Sim clock {fmtTime(clock)}
            </Chip>
          </div>
          {open.length === 0 ? (
            <Card>
              <EmptyState
                icon={Sparkles}
                title="Queue is clear"
                hint="Every discharged bed has been cleaned. New tasks appear when patients leave."
              />
            </Card>
          ) : (
            <ul className="space-y-3">
              <AnimatePresence initial={false}>
                {open.map((t) => (
                  <TaskRow key={t.id} t={t} sim={sim} clock={clock} idle={idle} />
                ))}
              </AnimatePresence>
            </ul>
          )}
          {done.length > 0 && (
            <div>
              <button
                className="mb-2 flex items-center gap-1.5 text-xs font-medium text-mute hover:text-fg"
                onClick={() => setShowDone((v) => !v)}
                aria-expanded={showDone}
              >
                <ChevronDown
                  className={cn('h-4 w-4 transition-transform', showDone && 'rotate-180')}
                  aria-hidden
                />
                Recently completed ({done.length})
              </button>
              {showDone && (
                <ul className="space-y-2">
                  {done.map((t) => (
                    <TaskRow key={t.id} t={t} sim={sim} clock={clock} idle={idle} />
                  ))}
                </ul>
              )}
            </div>
          )}
        </section>

        <aside className="space-y-6 xl:col-span-4" aria-label="Crew">
          <Card className="p-5">
            <div className="flex items-center gap-5">
              <Ring pct={util} size={104} stroke={10}>
                <div className="text-center leading-none">
                  <span className="num text-2xl font-semibold">{Math.round(util)}</span>
                  <span className="text-xs text-mute">%</span>
                </div>
              </Ring>
              <div>
                <p className="label">Crew utilization</p>
                <p
                  className={cn(
                    'mt-1 text-sm font-medium',
                    util > 95 ? 'text-crit' : util > TARGETS.utilization ? 'text-warn' : 'text-ok',
                  )}
                >
                  {util > 95 ? 'Saturated' : util > TARGETS.utilization ? 'Stretched' : 'Healthy'}
                </p>
                <p className="mt-1 text-xs text-mute">
                  {sim.cleaners.slice(0, active).filter((c) => c.taskId).length} of {active}{' '}
                  cleaners busy
                </p>
              </div>
            </div>
            <div className="mt-5 flex items-center justify-between border-t pt-4">
              <div>
                <p className="text-[13px] font-medium">Cleaners on day shift</p>
                <p className="text-[11px] text-mute">Half this number covers nights</p>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  size="icon"
                  variant="outline"
                  className="h-8 w-8"
                  aria-label="Fewer cleaners"
                  disabled={sim.params.evsStaff <= 1}
                  onClick={() => setParams({ evsStaff: sim.params.evsStaff - 1 })}
                >
                  <Minus className="h-4 w-4" />
                </Button>
                <span className="num w-5 text-center font-semibold">{sim.params.evsStaff}</span>
                <Button
                  size="icon"
                  variant="outline"
                  className="h-8 w-8"
                  aria-label="More cleaners"
                  disabled={sim.params.evsStaff >= MAX_CLEANERS}
                  onClick={() => setParams({ evsStaff: sim.params.evsStaff + 1 })}
                >
                  <Plus className="h-4 w-4" />
                </Button>
              </div>
            </div>
            <div className="mt-4 flex items-center justify-between">
              <div>
                <p className="text-[13px] font-medium">Auto-dispatch</p>
                <p className="text-[11px] text-mute">Off = you assign and start every task</p>
              </div>
              <Switch
                label="Auto-dispatch cleaners"
                checked={sim.params.autoDispatch}
                onChange={(v) => setParams({ autoDispatch: v })}
              />
            </div>
          </Card>

          <Card className="p-5">
            <h2 className="mb-3 text-base font-semibold">Crew</h2>
            <ul className="space-y-2.5">
              {sim.cleaners
                .slice(0, Math.max(active, sim.cleaners.filter((c) => c.taskId).length))
                .map((c, i) => {
                  const t = sim.tasks.find((x) => x.id === c.taskId)
                  const bed = t && sim.beds.find((b) => b.id === t.bedId)
                  const onDuty = i < active
                  return (
                    <li key={c.id} className="flex items-center gap-3 text-[13px]">
                      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-mute/10 text-mute">
                        <User className="h-4 w-4" aria-hidden />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium">
                          {c.name}
                          {!onDuty && (
                            <span className="ml-1 text-[11px] font-normal text-mute">
                              (finishing)
                            </span>
                          )}
                        </p>
                        <p className="truncate text-[11px] text-mute">
                          {t && bed
                            ? `${t.status === 'in_progress' ? 'Cleaning' : 'Heading to'} ${bed.label}`
                            : 'Idle'}
                        </p>
                      </div>
                      {t?.status === 'in_progress' && t.startedAt !== undefined ? (
                        <span className="num text-xs font-medium">
                          {fmtTimer(clock - t.startedAt)}
                        </span>
                      ) : (
                        <span className="num text-[11px] text-mute">{c.doneCount} done</span>
                      )}
                      <span
                        className={cn('h-2 w-2 rounded-full', t ? 'bg-warn' : 'bg-ok')}
                        title={t ? 'Busy' : 'Idle'}
                      />
                    </li>
                  )
                })}
            </ul>
            {sim.params.evsStaff > 0 && (
              <p className="mt-3 flex items-center gap-1.5 text-[11px] text-mute">
                <SprayCan className="h-3.5 w-3.5" aria-hidden />
                Completed counts since the simulation began.
              </p>
            )}
          </Card>
        </aside>
      </div>
    </div>
  )
}
