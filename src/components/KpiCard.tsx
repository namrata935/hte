import {
  ArrowDownRight,
  ArrowUpRight,
  CheckCircle2,
  AlertTriangle,
  OctagonAlert,
  Minus,
} from 'lucide-react'
import { Card, Tip } from '@/components/ui/primitives'
import { AnimatedNumber, Sparkline } from '@/components/ui/visuals'
import { cn } from '@/lib/utils'

export type Status = 'good' | 'warn' | 'bad'
const STATUS = {
  good: { color: '#22C55E', Icon: CheckCircle2, label: 'On target' },
  warn: { color: '#F59E0B', Icon: AlertTriangle, label: 'Watch' },
  bad: { color: '#EF4444', Icon: OctagonAlert, label: 'Off target' },
} as const

export interface KpiProps {
  label: string
  value: number
  decimals?: number
  unit?: string
  delta: number
  /** is an increase good? */
  upIsGood: boolean | null
  series: number[]
  status: Status
  /** 0..1 progress towards target (1 = at target) */
  progress: number
  targetText: string
  hint?: string
  sub?: string
}

export function KpiCard({
  label,
  value,
  decimals = 0,
  unit,
  delta,
  upIsGood,
  series,
  status,
  progress,
  targetText,
  hint,
  sub,
}: KpiProps) {
  const st = STATUS[status]
  const flat = Math.abs(delta) < 0.5
  const good = upIsGood === null ? null : delta > 0 === upIsGood
  const dColor = flat || good === null ? 'hsl(var(--mute))' : good ? '#22C55E' : '#EF4444'
  return (
    <Card interactive className="flex flex-col p-5">
      <div className="flex items-start justify-between gap-2">
        <Tip content={hint ?? label}>
          <span className="label cursor-help">{label}</span>
        </Tip>
        <Tip content={st.label}>
          <st.Icon className="h-4 w-4" style={{ color: st.color }} aria-label={st.label} />
        </Tip>
      </div>
      <div className="mt-2 flex items-end gap-2">
        <AnimatedNumber
          value={value}
          decimals={decimals}
          className="num text-[2.5rem] font-semibold leading-none tracking-tight"
        />
        {unit && <span className="num pb-1 text-sm text-mute">{unit}</span>}
        <span
          className="num mb-1 ml-auto flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[11px] font-medium"
          style={{
            color: dColor,
            background: `${flat || good === null ? 'rgba(148,163,184' : good ? 'rgba(34,197,94' : 'rgba(239,68,68'},0.14)`,
          }}
          title="Change vs 24 h ago"
        >
          {flat ? (
            <Minus className="h-3 w-3" aria-hidden />
          ) : delta > 0 ? (
            <ArrowUpRight className="h-3 w-3" aria-hidden />
          ) : (
            <ArrowDownRight className="h-3 w-3" aria-hidden />
          )}
          {flat ? '0.0' : Math.abs(delta) > 999 ? '999+' : Math.abs(delta).toFixed(1)}%
        </span>
      </div>
      <div className="mt-3 -mx-1">
        <Sparkline data={series} color={st.color} />
      </div>
      <div className="mt-3">
        <div className="h-1 overflow-hidden rounded-full bg-mute/15">
          <div
            className={cn('h-full rounded-full transition-all duration-300')}
            style={{
              width: `${Math.max(4, Math.min(100, progress * 100))}%`,
              background: st.color,
            }}
          />
        </div>
        <div className="mt-1.5 flex justify-between text-[11px] text-mute">
          <span>{targetText}</span>
          {sub && <span className="num">{sub}</span>}
        </div>
      </div>
    </Card>
  )
}
