import { memo } from 'react'
import { STATE_META, UNIT_BY_ID, BARRIER_BY_ID, bedDelay, type Bed, type Delay } from '@/sim'
import { STATE_ICON } from '@/lib/meta'
import { cn, fmtDur } from '@/lib/utils'
import { Tip } from '@/components/ui/primitives'
import { useStore } from '@/store/useStore'
import type { DischargeCase } from '@/sim'

interface Props {
  bed: Bed
  now: number
  dim: boolean
  dc?: DischargeCase
}

export const BedTile = memo(function BedTile({ bed, now, dim, dc }: Props) {
  const select = useStore((s) => s.selectBed)
  const meta = STATE_META[bed.state]
  const Icon = STATE_ICON[bed.state]
  const delay: Delay = bedDelay(bed, now)
  const num = bed.label.split('-').pop()
  const inState = now - bed.since
  const pending = dc?.barriers.filter((b) => !b.cleared) ?? []

  const tip = (
    <div className="space-y-1.5 py-0.5">
      <div className="flex items-center justify-between gap-6">
        <span className="font-semibold">{bed.label}</span>
        <span className="text-[11px] text-mute">{UNIT_BY_ID[bed.unit].name}</span>
      </div>
      <div className="flex items-center gap-1.5 font-medium" style={{ color: meta.color }}>
        <Icon className="h-3.5 w-3.5" aria-hidden /> {meta.label}
        {delay !== 'none' && (
          <span className="rounded bg-warn/20 px-1 text-[10px] text-warn">
            {delay === 'crit' ? 'CRITICAL DELAY' : 'DELAYED'}
          </span>
        )}
      </div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-[11px]">
        <dt className="text-mute">In state</dt>
        <dd className="num text-right">{fmtDur(inState)}</dd>
        {bed.patient && (
          <>
            <dt className="text-mute">Patient</dt>
            <dd className="num text-right">{bed.patient.initials}</dd>
            <dt className="text-mute">Length of stay</dt>
            <dd className="num text-right">{fmtDur(now - bed.patient.admittedAt)}</dd>
          </>
        )}
        {bed.incoming && (
          <>
            <dt className="text-mute">Incoming</dt>
            <dd className="num text-right">
              {bed.incoming.initials} · {bed.incoming.source}
            </dd>
          </>
        )}
        {bed.blockedReason && (
          <>
            <dt className="text-mute">Reason</dt>
            <dd className="text-right">{bed.blockedReason}</dd>
          </>
        )}
        {pending.length > 0 && (
          <>
            <dt className="text-mute">Barrier</dt>
            <dd className="text-right">
              {pending.map((b) => BARRIER_BY_ID[b.id].short).join(', ')}
            </dd>
          </>
        )}
        {pending.length === 0 && dc && dc.stage !== 'left' && (
          <>
            <dt className="text-mute">Barrier</dt>
            <dd className="text-right">None, cleared</dd>
          </>
        )}
      </dl>
      <p className="text-[10px] text-mute">Click for timeline</p>
    </div>
  )

  return (
    <Tip content={tip}>
      <button
        onClick={() => select(bed.id)}
        aria-label={`${bed.label}, ${meta.label}${delay !== 'none' ? ', delayed' : ''}, ${fmtDur(inState)} in state`}
        className={cn(
          'tile relative grid h-11 w-11 place-items-center rounded-xl border',
          delay === 'warn' && 'tile-warn stripes-delay',
          delay === 'crit' && 'tile-crit stripes-delay',
          dim && 'opacity-25',
        )}
        style={{
          color: meta.color,
          borderColor: `color-mix(in srgb, ${meta.color} ${delay === 'none' ? 38 : 80}%, transparent)`,
          backgroundColor: `color-mix(in srgb, ${meta.color} ${bed.state === 'ready' ? 24 : 14}%, transparent)`,
        }}
      >
        <Icon className="h-[15px] w-[15px]" strokeWidth={2.2} aria-hidden />
        <span className="num absolute bottom-[2px] right-[4px] text-[8px] leading-none opacity-80">
          {num}
        </span>
        {delay !== 'none' && (
          <span
            className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full border-2 border-card"
            style={{ background: delay === 'crit' ? '#EF4444' : '#F59E0B' }}
          />
        )}
      </button>
    </Tip>
  )
})
