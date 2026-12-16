import * as Dialog from '@radix-ui/react-dialog'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { Check, Circle, Rocket, X } from 'lucide-react'
import { useStore } from '@/store/useStore'
import {
  BARRIER_BY_ID,
  STATE_META,
  UNIT_BY_ID,
  bedDelay,
  fmtDate,
  fmtTime,
  type Bed,
  type CycleStamps,
  type SimState,
} from '@/sim'
import { BARRIER_COLOR, BARRIER_ICON, STATE_ICON } from '@/lib/meta'
import { cn, fmtDur } from '@/lib/utils'
import { Button, Chip } from '@/components/ui/primitives'

const STEPS: { key: keyof CycleStamps; label: string; hint: string }[] = [
  { key: 'orderAt', label: 'Discharge ordered', hint: 'Physician order written' },
  { key: 'readyAt', label: 'Discharge ready', hint: 'All barriers cleared' },
  { key: 'leftAt', label: 'Patient left', hint: 'Bed handed to EVS' },
  { key: 'cleanStartAt', label: 'Cleaning started', hint: 'Cleaner on the bed' },
  { key: 'cleanDoneAt', label: 'Cleaning done', hint: 'Bed ready to use' },
  { key: 'assignedAt', label: 'Next patient assigned', hint: 'Bed management match' },
  { key: 'arrivedAt', label: 'Next patient arrived', hint: 'Cycle complete' },
]

function Timeline({ bed, now }: { bed: Bed; now: number }) {
  const st = bed.stamps
  const lastIdx = STEPS.reduce((acc, s, i) => (st[s.key] !== undefined ? i : acc), -1)
  return (
    <ol className="relative ml-1.5 space-y-0">
      {STEPS.map((s, i) => {
        const t = st[s.key]
        const done = t !== undefined
        const current = i === lastIdx + 1
        const prev = i > 0 ? st[STEPS[i - 1].key] : undefined
        return (
          <li key={s.key} className="relative flex gap-3 pb-5 last:pb-0">
            {i < STEPS.length - 1 && (
              <span
                className={cn(
                  'absolute left-[9px] top-5 h-[calc(100%-12px)] w-px',
                  done ? 'bg-brand-teal/60' : 'bg-mute/20',
                )}
              />
            )}
            <span
              className={cn(
                'relative z-10 mt-0.5 grid h-[19px] w-[19px] shrink-0 place-items-center rounded-full border',
                done
                  ? 'brand-grad border-transparent text-white'
                  : current
                    ? 'border-brand-teal bg-card text-brand-teal'
                    : 'bg-card text-mute/50',
              )}
            >
              {done ? (
                <Check className="h-3 w-3" strokeWidth={3} aria-hidden />
              ) : current ? (
                <span className="live-dot h-1.5 w-1.5 rounded-full bg-brand-teal" />
              ) : (
                <Circle className="h-2 w-2" aria-hidden />
              )}
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline justify-between gap-2">
                <p className={cn('text-[13px] font-medium', !done && !current && 'text-mute')}>
                  {s.label}
                </p>
                <p className="num text-[11px] text-mute">
                  {done ? fmtTime(t) : current ? 'in progress' : ''}
                </p>
              </div>
              <p className="text-[11px] text-mute">
                {done && prev !== undefined
                  ? `+${fmtDur(t - prev)} after previous step`
                  : current && prev !== undefined
                    ? `${fmtDur(now - prev)} elapsed so far`
                    : s.hint}
              </p>
            </div>
          </li>
        )
      })}
    </ol>
  )
}

function Content({ sim, bed }: { sim: SimState; bed: Bed }) {
  const expedite = useStore((s) => s.expedite)
  const go = useStore((s) => s.go)
  const select = useStore((s) => s.selectBed)
  const meta = STATE_META[bed.state]
  const Icon = STATE_ICON[bed.state]
  const dc = bed.caseId ? sim.cases.find((c) => c.id === bed.caseId) : undefined
  const delay = bedDelay(bed, sim.now)
  const stamps = bed.stamps
  const total =
    stamps.arrivedAt !== undefined && stamps.leftAt !== undefined
      ? stamps.arrivedAt - stamps.leftAt
      : undefined
  return (
    <>
      <div className="flex items-start justify-between gap-3 border-b p-5">
        <div>
          <Dialog.Title className="text-lg font-semibold tracking-tight">{bed.label}</Dialog.Title>
          <Dialog.Description className="text-xs text-mute">
            {UNIT_BY_ID[bed.unit].name} · {fmtDate(sim.now)}
          </Dialog.Description>
          <div className="mt-3 flex flex-wrap gap-1.5">
            <Chip color={meta.color} icon={Icon}>
              {meta.label}
            </Chip>
            {delay !== 'none' && (
              <Chip color={delay === 'crit' ? '#EF4444' : '#F59E0B'}>
                {delay === 'crit' ? 'Critical delay' : 'Delayed'}
              </Chip>
            )}
            <Chip className="num">{fmtDur(sim.now - bed.since)} in state</Chip>
          </div>
        </div>
        <Dialog.Close asChild>
          <Button variant="ghost" size="icon" aria-label="Close drawer">
            <X className="h-4 w-4" />
          </Button>
        </Dialog.Close>
      </div>

      <div className="scroll-thin flex-1 space-y-6 overflow-y-auto p-5">
        <div className="grid grid-cols-2 gap-3">
          {bed.patient && <Fact label="Patient" value={bed.patient.initials} />}
          {bed.patient && (
            <Fact label="Length of stay" value={fmtDur(sim.now - bed.patient.admittedAt)} />
          )}
          {bed.incoming && (
            <Fact label="Incoming" value={`${bed.incoming.initials} · ${bed.incoming.source}`} />
          )}
          {bed.incoming && (
            <Fact label="Arrives in" value={fmtDur(Math.max(0, bed.incoming.arriveAt - sim.now))} />
          )}
          {bed.blockedReason && <Fact label="Blocked for" value={bed.blockedReason} />}
          {total !== undefined && <Fact label="Turnover" value={fmtDur(total)} />}
          <Fact label="Synthetic ID" value={bed.id.toUpperCase()} />
        </div>

        {dc && (
          <section>
            <h3 className="label mb-2">Discharge barriers</h3>
            {dc.barriers.length === 0 ? (
              <p className="text-xs text-mute">No barriers on this discharge.</p>
            ) : (
              <ul className="space-y-2">
                {dc.barriers.map((b) => {
                  const BI = BARRIER_ICON[b.id]
                  const span = Math.max(1, b.clearsAt - b.startedAt)
                  const pct = b.cleared
                    ? 100
                    : Math.min(100, ((sim.now - b.startedAt) / span) * 100)
                  return (
                    <li key={b.id} className="rounded-xl border p-2.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="flex items-center gap-1.5 font-medium">
                          <BI
                            className="h-3.5 w-3.5"
                            style={{ color: BARRIER_COLOR[b.id] }}
                            aria-hidden
                          />
                          {BARRIER_BY_ID[b.id].label}
                        </span>
                        <span className="num text-mute">
                          {b.cleared ? 'Cleared' : `ETA ${fmtDur(b.clearsAt - sim.now)}`}
                        </span>
                      </div>
                      <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-mute/15">
                        <div
                          className="h-full rounded-full transition-all"
                          style={{
                            width: `${pct}%`,
                            background: b.cleared ? '#22C55E' : BARRIER_COLOR[b.id],
                          }}
                        />
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
          </section>
        )}

        <section>
          <h3 className="label mb-3">Bed cycle timeline</h3>
          {Object.keys(stamps).length === 0 ? (
            <p className="rounded-xl bg-mute/5 p-3 text-xs text-mute">
              No active turnover cycle. A timeline appears once a discharge is ordered.
            </p>
          ) : (
            <Timeline bed={bed} now={sim.now} />
          )}
        </section>

        <section>
          <h3 className="label mb-2">Recent state changes</h3>
          <ul className="space-y-1.5">
            {[...bed.log]
              .reverse()
              .slice(0, 6)
              .map((l, i) => (
                <li key={i} className="flex items-center justify-between text-xs">
                  <span className="flex items-center gap-1.5">
                    <span
                      className="h-2 w-2 rounded-sm"
                      style={{ background: STATE_META[l.state].color }}
                    />
                    {STATE_META[l.state].label}
                  </span>
                  <span className="num text-mute">
                    {fmtDate(l.at)} {fmtTime(l.at)}
                  </span>
                </li>
              ))}
          </ul>
        </section>
      </div>

      <div className="flex gap-2 border-t p-4">
        {dc && dc.stage !== 'left' && (
          <Button variant="primary" className="flex-1" onClick={() => expedite(dc.id)}>
            <Rocket className="h-4 w-4" aria-hidden />
            Expedite discharge
          </Button>
        )}
        {dc && (
          <Button
            className="flex-1"
            onClick={() => {
              select(null)
              go('pipeline')
            }}
          >
            Open pipeline
          </Button>
        )}
        {bed.taskId && (
          <Button
            className="flex-1"
            onClick={() => {
              select(null)
              go('evs')
            }}
          >
            Open EVS queue
          </Button>
        )}
        {!dc && !bed.taskId && (
          <Dialog.Close asChild>
            <Button className="flex-1">Close</Button>
          </Dialog.Close>
        )}
      </div>
    </>
  )
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border bg-mute/5 px-3 py-2">
      <p className="label">{label}</p>
      <p className="num mt-0.5 truncate text-sm font-medium">{value}</p>
    </div>
  )
}

export function BedDrawer() {
  const id = useStore((s) => s.selectedBedId)
  const select = useStore((s) => s.selectBed)
  const sim = useStore((s) => s.sim)
  const reduce = useReducedMotion()
  const bed = sim?.beds.find((b) => b.id === id)
  return (
    <Dialog.Root open={!!id && !!bed} onOpenChange={(o) => !o && select(null)}>
      <AnimatePresence>
        {id && bed && sim && (
          <Dialog.Portal forceMount>
            <Dialog.Overlay asChild forceMount>
              <motion.div
                className="fixed inset-0 z-50 bg-slate-950/30 backdrop-blur-[2px]"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.18 }}
              />
            </Dialog.Overlay>
            <Dialog.Content asChild forceMount>
              <motion.aside
                className="glass fixed inset-y-0 right-0 z-50 flex w-full max-w-[420px] flex-col border-l shadow-2xl"
                initial={reduce ? { opacity: 0 } : { x: 440 }}
                animate={reduce ? { opacity: 1 } : { x: 0 }}
                exit={reduce ? { opacity: 0 } : { x: 440 }}
                transition={{ type: 'spring', stiffness: 520, damping: 42 }}
              >
                <Content sim={sim} bed={bed} />
              </motion.aside>
            </Dialog.Content>
          </Dialog.Portal>
        )}
      </AnimatePresence>
    </Dialog.Root>
  )
}
