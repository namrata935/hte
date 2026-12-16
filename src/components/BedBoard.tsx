import { useMemo, useState } from 'react'
import { STATE_META, STATE_ORDER, UNITS, unitSummary, type BedState, type SimState } from '@/sim'
import { STATE_ICON } from '@/lib/meta'
import { cn } from '@/lib/utils'
import { BedTile } from './BedTile'
import { Card } from '@/components/ui/primitives'

export function BedBoard({ sim }: { sim: SimState }) {
  const [filter, setFilter] = useState<BedState | null>(null)
  const summary = unitSummary(sim)
  const caseByBed = useMemo(
    () => new Map(sim.cases.filter((c) => c.stage !== 'left').map((c) => [c.bedId, c])),
    [sim.cases],
  )
  const counts = useMemo(() => {
    const c = {} as Record<BedState, number>
    for (const s of STATE_ORDER) c[s] = 0
    for (const b of sim.beds) c[b.state] += 1
    return c
  }, [sim.beds])

  return (
    <Card className="p-5 md:p-6" data-tour="board">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold">Live bed board</h2>
          <p className="text-xs text-mute">
            Hover for details, click a bed for its timeline. Pulsing striped rings mark delays.
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter by bed state">
          {STATE_ORDER.map((st) => {
            const Icon = STATE_ICON[st]
            const m = STATE_META[st]
            const active = filter === st
            return (
              <button
                key={st}
                onClick={() => setFilter(active ? null : st)}
                aria-pressed={active}
                title={m.description}
                className={cn(
                  'flex items-center gap-1.5 rounded-full border px-2 py-1 text-[11px] font-medium transition-all',
                  active ? 'shadow-card' : 'opacity-90 hover:opacity-100',
                )}
                style={{
                  color: m.color,
                  borderColor: `color-mix(in srgb, ${m.color} ${active ? 80 : 35}%, transparent)`,
                  background: `color-mix(in srgb, ${m.color} ${active ? 22 : 10}%, transparent)`,
                }}
              >
                <Icon className="h-3 w-3" aria-hidden /> {m.label}{' '}
                <span className="num opacity-70">{counts[st]}</span>
              </button>
            )
          })}
        </div>
      </div>
      <div className="grid gap-x-8 gap-y-7 [grid-template-columns:repeat(auto-fill,minmax(330px,1fr))]">
        {UNITS.map((u) => {
          const sm = summary[u.id]
          const pct = Math.round((sm.present / sm.total) * 100)
          const beds = sim.beds.filter((b) => b.unit === u.id)
          return (
            <section key={u.id} aria-label={u.name}>
              <header className="mb-2.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="truncate text-[13px] font-semibold">{u.name}</h3>
                  <p className="num text-[11px] text-mute">
                    {sm.present}/{sm.total} · {sm.ready} ready
                    {sm.dirty > 0 && ` · ${sm.dirty} dirty`}
                  </p>
                </div>
                <div className="flex w-24 items-center gap-2" title={`${pct}% occupied`}>
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-mute/15">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{
                        width: `${pct}%`,
                        background:
                          pct >= 100
                            ? '#EF4444'
                            : pct >= 94
                              ? '#F59E0B'
                              : 'linear-gradient(90deg,#14B8A6,#3B82F6)',
                      }}
                    />
                  </div>
                  <span className="num w-8 text-right text-[11px] font-medium">{pct}%</span>
                </div>
              </header>
              <div className="flex flex-wrap gap-1.5">
                {beds.map((b) => (
                  <BedTile
                    key={b.id}
                    bed={b}
                    now={sim.now}
                    dim={filter !== null && b.state !== filter}
                    dc={caseByBed.get(b.id)}
                  />
                ))}
              </div>
            </section>
          )
        })}
      </div>
    </Card>
  )
}
