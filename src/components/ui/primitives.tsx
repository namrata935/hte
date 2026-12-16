import { forwardRef, type ButtonHTMLAttributes, type HTMLAttributes, type ReactNode } from 'react'
import * as TooltipPrimitive from '@radix-ui/react-tooltip'
import * as SliderPrimitive from '@radix-ui/react-slider'
import * as SwitchPrimitive from '@radix-ui/react-switch'
import { cva, type VariantProps } from 'class-variance-authority'
import { Inbox, type LucideIcon } from 'lucide-react'
import { cn } from '@/lib/utils'

export const Card = forwardRef<
  HTMLDivElement,
  HTMLAttributes<HTMLDivElement> & { interactive?: boolean }
>(({ className, interactive, ...p }, ref) => (
  <div ref={ref} className={cn('surface', interactive && 'lift', className)} {...p} />
))
Card.displayName = 'Card'

const button = cva(
  'inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-xl text-[13px] font-medium transition-all duration-200 disabled:pointer-events-none disabled:opacity-50 active:scale-[0.98]',
  {
    variants: {
      variant: {
        primary:
          'brand-grad text-white shadow-[0_4px_14px_-4px_rgba(20,184,166,0.6)] hover:brightness-110',
        outline: 'border bg-card hover:bg-mute/10',
        ghost: 'hover:bg-mute/10 text-mute hover:text-fg',
        danger: 'border border-crit/30 bg-crit/10 text-crit hover:bg-crit/15',
      },
      size: { sm: 'h-8 px-3', md: 'h-9 px-3.5', icon: 'h-9 w-9' },
    },
    defaultVariants: { variant: 'outline', size: 'md' },
  },
)

export const Button = forwardRef<
  HTMLButtonElement,
  ButtonHTMLAttributes<HTMLButtonElement> & VariantProps<typeof button>
>(({ className, variant, size, ...p }, ref) => (
  <button ref={ref} className={cn(button({ variant, size }), className)} {...p} />
))
Button.displayName = 'Button'

export function Tip({
  children,
  content,
  side = 'top',
}: {
  children: ReactNode
  content: ReactNode
  side?: 'top' | 'bottom' | 'left' | 'right'
}) {
  return (
    <TooltipPrimitive.Root delayDuration={150}>
      <TooltipPrimitive.Trigger asChild>{children}</TooltipPrimitive.Trigger>
      <TooltipPrimitive.Portal>
        <TooltipPrimitive.Content
          side={side}
          sideOffset={8}
          collisionPadding={12}
          className="glass z-[100] max-w-[280px] rounded-xl border px-3 py-2 text-xs shadow-lift"
          style={{ borderColor: 'var(--line)' }}
        >
          {content}
          <TooltipPrimitive.Arrow className="fill-card" />
        </TooltipPrimitive.Content>
      </TooltipPrimitive.Portal>
    </TooltipPrimitive.Root>
  )
}
export const TooltipProvider = TooltipPrimitive.Provider

export function Chip({
  children,
  color,
  className,
  icon: Icon,
  title,
}: {
  children: ReactNode
  color?: string
  className?: string
  icon?: LucideIcon
  title?: string
}) {
  return (
    <span
      title={title}
      className={cn(
        'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium leading-4',
        className,
      )}
      style={
        color ? { color, borderColor: `${color}40`, backgroundColor: `${color}14` } : undefined
      }
    >
      {Icon && <Icon className="h-3 w-3" aria-hidden />}
      {children}
    </span>
  )
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('skeleton', className)} aria-hidden />
}

export function EmptyState({
  icon: Icon = Inbox,
  title,
  hint,
}: {
  icon?: LucideIcon
  title: string
  hint?: string
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-4 py-10 text-center">
      <div className="grid h-11 w-11 place-items-center rounded-2xl bg-mute/10 text-mute">
        <Icon className="h-5 w-5" aria-hidden />
      </div>
      <p className="text-sm font-medium">{title}</p>
      {hint && <p className="max-w-[260px] text-xs text-mute">{hint}</p>}
    </div>
  )
}

export function Segmented<T extends string | number>({
  value,
  onChange,
  options,
  label,
}: {
  value: T
  onChange: (v: T) => void
  options: { value: T; label: ReactNode; title?: string }[]
  label: string
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="inline-flex rounded-xl border bg-mute/5 p-0.5"
    >
      {options.map((o) => (
        <button
          key={String(o.value)}
          role="radio"
          aria-checked={o.value === value}
          title={o.title}
          onClick={() => onChange(o.value)}
          className={cn(
            'rounded-[10px] px-2.5 py-1 text-xs font-medium transition-all duration-200',
            o.value === value ? 'bg-card text-fg shadow-card' : 'text-mute hover:text-fg',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function Slider({
  value,
  onChange,
  min,
  max,
  step = 1,
  label,
}: {
  value: number
  onChange: (v: number) => void
  min: number
  max: number
  step?: number
  label: string
}) {
  return (
    <SliderPrimitive.Root
      className="relative flex h-5 w-full touch-none select-none items-center"
      value={[value]}
      min={min}
      max={max}
      step={step}
      onValueChange={(v) => onChange(v[0])}
      aria-label={label}
    >
      <SliderPrimitive.Track className="relative h-1.5 grow rounded-full bg-mute/20">
        <SliderPrimitive.Range className="absolute h-full rounded-full brand-grad" />
      </SliderPrimitive.Track>
      <SliderPrimitive.Thumb className="block h-5 w-5 rounded-full border-2 border-white bg-brand-teal shadow-lift transition-transform hover:scale-110 focus-visible:scale-110" />
    </SliderPrimitive.Root>
  )
}

export function Switch({
  checked,
  onChange,
  label,
}: {
  checked: boolean
  onChange: (v: boolean) => void
  label: string
}) {
  return (
    <SwitchPrimitive.Root
      checked={checked}
      onCheckedChange={onChange}
      aria-label={label}
      className="relative h-5 w-9 shrink-0 rounded-full bg-mute/30 transition-colors data-[state=checked]:bg-brand-teal"
    >
      <SwitchPrimitive.Thumb className="block h-4 w-4 translate-x-0.5 rounded-full bg-white shadow transition-transform data-[state=checked]:translate-x-[18px]" />
    </SwitchPrimitive.Root>
  )
}

export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string
  subtitle?: string
  actions?: ReactNode
}) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-[22px] font-semibold tracking-tight">{title}</h1>
        {subtitle && <p className="mt-0.5 text-sm text-mute">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}
