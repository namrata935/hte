import { useEffect, useId, useRef } from 'react'
import { animate, useMotionValue, useReducedMotion } from 'framer-motion'

export function AnimatedNumber({
  value,
  decimals = 0,
  className,
  suffix = '',
}: {
  value: number
  decimals?: number
  className?: string
  suffix?: string
}) {
  const reduce = useReducedMotion()
  const ref = useRef<HTMLSpanElement>(null)
  const mv = useMotionValue(reduce ? value : 0)
  useEffect(
    () =>
      mv.on('change', (v) => {
        if (ref.current) ref.current.textContent = v.toFixed(decimals) + suffix
      }),
    [mv, decimals, suffix],
  )
  useEffect(() => {
    if (reduce) {
      mv.set(value)
      return
    }
    const c = animate(mv, value, { duration: 0.28, ease: 'easeOut' })
    return () => c.stop()
  }, [value, reduce, mv])
  return (
    <span ref={ref} className={className}>
      {(reduce ? value : 0).toFixed(decimals) + suffix}
    </span>
  )
}

export function Sparkline({
  data,
  color,
  height = 36,
}: {
  data: number[]
  color: string
  height?: number
}) {
  const id = useId().replace(/:/g, '')
  if (data.length < 2) return <div style={{ height }} />
  const w = 120
  const min = Math.min(...data)
  const max = Math.max(...data)
  const span = max - min || 1
  const pts = data.map(
    (d, i) =>
      [(i / (data.length - 1)) * w, height - 4 - ((d - min) / span) * (height - 10)] as const,
  )
  const path = pts
    .map((p, i) => `${i === 0 ? 'M' : 'L'}${p[0].toFixed(1)},${p[1].toFixed(1)}`)
    .join(' ')
  const last = pts[pts.length - 1]
  return (
    <svg
      viewBox={`0 0 ${w} ${height}`}
      className="w-full"
      style={{ height }}
      preserveAspectRatio="none"
      aria-hidden
    >
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={color} stopOpacity="0.28" />
          <stop offset="1" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={`${path} L${w},${height} L0,${height} Z`} fill={`url(#${id})`} />
      <path
        d={path}
        fill="none"
        stroke={color}
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
      <circle cx={last[0]} cy={last[1]} r="2.6" fill={color} vectorEffect="non-scaling-stroke" />
    </svg>
  )
}

export function Ring({
  pct,
  size = 120,
  stroke = 10,
  color = '#14B8A6',
  children,
}: {
  pct: number
  size?: number
  stroke?: number
  color?: string
  children?: React.ReactNode
}) {
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  const id = useId().replace(/:/g, '')
  const clamped = Math.max(0, Math.min(100, pct))
  return (
    <div className="relative" style={{ width: size, height: size }}>
      <svg
        width={size}
        height={size}
        className="-rotate-90"
        role="img"
        aria-label={`${Math.round(clamped)} percent`}
      >
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#14B8A6" />
            <stop offset="1" stopColor={color === '#14B8A6' ? '#3B82F6' : color} />
          </linearGradient>
        </defs>
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="hsl(var(--mute) / 0.15)"
          strokeWidth={stroke}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={`url(#${id})`}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - clamped / 100)}
          style={{ transition: 'stroke-dashoffset 0.28s ease-out' }}
        />
      </svg>
      <div className="absolute inset-0 grid place-items-center">{children}</div>
    </div>
  )
}

export function ChartTooltip({
  active,
  payload,
  label,
  unit = 'min',
  title,
}: {
  active?: boolean
  payload?: { name?: string; value?: number | string; color?: string; dataKey?: string | number }[]
  label?: string | number
  unit?: string
  title?: string
}) {
  if (!active || !payload?.length) return null
  return (
    <div className="surface glass min-w-[140px] px-3 py-2 text-xs shadow-lift">
      <p className="mb-1 font-medium">{title ?? label}</p>
      {payload.map((p) => (
        <div
          key={String(p.dataKey ?? p.name)}
          className="flex items-center justify-between gap-4 py-0.5"
        >
          <span className="flex items-center gap-1.5 text-mute">
            <span className="h-2 w-2 rounded-sm" style={{ background: p.color }} />
            {p.name}
          </span>
          <span className="num font-medium">
            {typeof p.value === 'number' ? Math.round(p.value * 10) / 10 : p.value}
            {unit && <span className="text-mute"> {unit}</span>}
          </span>
        </div>
      ))}
    </div>
  )
}
