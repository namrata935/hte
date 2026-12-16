import { BARRIER_BY_ID, MIN_PER_DAY, STATE_META, TARGETS, UNITS } from './constants'
import { fmtTime } from './clock'
import { recommend } from './forecast'
import {
  boarders,
  cleanerUtilization,
  computeKpis,
  deriveAlerts,
  dischargedToday,
  inRange,
  onShift,
  pareto,
  unitSummary,
} from './metrics'
import type { SimState } from './types'

export type AssistantRoute = 'command' | 'pipeline' | 'analytics' | 'forecast' | 'evs'
export interface AssistantAction {
  label: string
  route?: AssistantRoute
  bedId?: string
}
export interface AssistantReply {
  text: string
  actions?: AssistantAction[]
}

export const SUGGESTIONS = [
  'What needs attention right now?',
  'How is ED boarding?',
  'Which units have dirty beds?',
  'What is the top bottleneck?',
  'What do you recommend?',
]

const has = (q: string, ...words: string[]): boolean => words.some((w) => q.includes(w))
const min = (x: number): string => `${Math.round(x)} min`

/** Rule-based assistant that answers from the live simulation state. Pure and deterministic. */
export function answer(s: SimState, question: string): AssistantReply {
  const q = question.toLowerCase().trim()
  if (!q)
    return {
      text: 'Ask me about boarding, turnover, units, cleaning, bottlenecks or a specific bed like "MS-A-05".',
    }

  // specific bed
  const bed = s.beds.find(
    (b) =>
      q.replace(/\s/g, '').includes(b.label.toLowerCase().replace(/-/g, '')) ||
      q.includes(b.label.toLowerCase()),
  )
  if (bed) {
    const dc = bed.caseId ? s.cases.find((c) => c.id === bed.caseId) : undefined
    const open = dc?.barriers.filter((b) => !b.cleared) ?? []
    let extra = ''
    if (bed.patient)
      extra += ` Patient ${bed.patient.initials}, stay ${Math.round((s.now - bed.patient.admittedAt) / 60)} h.`
    if (open.length)
      extra += ` Waiting on ${open.map((b) => BARRIER_BY_ID[b.id].short).join(', ')}.`
    if (bed.incoming)
      extra += ` Incoming ${bed.incoming.initials} (${bed.incoming.source}) arrives ${fmtTime(bed.incoming.arriveAt)}.`
    return {
      text: `${bed.label} is **${STATE_META[bed.state].label}**, ${min(s.now - bed.since)} in this state.${extra}`,
      actions: [{ label: `Open ${bed.label}`, bedId: bed.id }],
    }
  }

  // specific unit
  const unit = UNITS.find(
    (u) =>
      q.includes(u.name.toLowerCase()) ||
      q.includes(u.short.toLowerCase()) ||
      (u.id === 'cardio' && q.includes('cardio')) ||
      (u.id === 'ortho' && q.includes('ortho')) ||
      (u.id === 'edh' && q.includes('ed holding')),
  )
  if (unit && !has(q, 'boarding')) {
    const u = unitSummary(s)[unit.id]
    const waiting = s.requests.filter((r) => r.unit === unit.id).length
    const pending = s.cases.filter((c) => c.unit === unit.id && c.stage !== 'left').length
    return {
      text: `**${unit.name}**: ${u.present}/${u.total} beds occupied (${Math.round((u.present / u.total) * 100)}%), ${u.ready} ready, ${u.dirty} dirty or being cleaned, ${u.delayed} delayed. ${pending} discharges in flight, ${waiting} patients waiting for a bed.`,
      actions: [{ label: 'Open bed board', route: 'command' }],
    }
  }

  if (has(q, 'boarding', 'boarder', 'ed wait', 'surge')) {
    const b = boarders(s)
    const surge = s.now < s.surgeUntil
    return {
      text: `${b.count} ED patients are boarding (target ≤ ${TARGETS.boarding}); average wait ${min(b.avgWait)}, longest ${min(b.maxWait)}.${surge ? ' An ED surge is active, so demand is elevated.' : ''} ${s.beds.filter((x) => x.state === 'ready').length} clean beds are ready now.`,
      actions: [{ label: 'See forecast', route: 'forecast' }],
    }
  }
  if (has(q, 'dirty', 'clean', 'evs', 'housekeeping')) {
    const dirty = UNITS.map((u) => ({ u, n: unitSummary(s)[u.id].dirty }))
      .filter((x) => x.n > 0)
      .sort((a, b) => b.n - a.n)
    const queued = s.tasks.filter((t) => t.status === 'queued').length
    return {
      text: `${queued} cleaning tasks are queued; crew utilization is ${Math.round(cleanerUtilization(s))}% with ${onShift(s)} cleaners on shift. ${dirty.length ? 'Dirty or in cleaning: ' + dirty.map((d) => `${d.u.name} ${d.n}`).join(', ') + '.' : 'No dirty beds right now.'}`,
      actions: [{ label: 'Open EVS queue', route: 'evs' }],
    }
  }
  if (has(q, 'bottleneck', 'barrier', 'delay', 'pareto')) {
    const p = pareto(inRange(s.cycles, s.now - 7 * MIN_PER_DAY, s.now + 1)).slice(0, 3)
    if (!p.length) return { text: 'Not enough completed cycles yet to rank barriers.' }
    return {
      text: `Top delay causes this week: ${p.map((r, i) => `${i + 1}. ${BARRIER_BY_ID[r.id].label} (${Math.round(r.avg)} min avg, ${r.count} cases)`).join('; ')}.`,
      actions: [{ label: 'Open analytics', route: 'analytics' }],
    }
  }
  if (has(q, 'recommend', 'suggest', 'advice', 'what should', 'improve')) {
    const r = recommend(s).slice(0, 3)
    return {
      text: r.map((x) => `• **${x.title}**${x.impact ? ` — ${x.impact}` : ''}`).join('\n'),
      actions: [{ label: 'Try it in What-If', route: 'forecast' }],
    }
  }
  if (has(q, 'attention', 'alert', 'problem', 'urgent', 'wrong', 'issue', 'status', 'summary')) {
    const a = deriveAlerts(s)
    if (!a.length) return { text: 'All clear: no active alerts. Flow is within thresholds.' }
    return {
      text: a
        .slice(0, 4)
        .map((x) => `• ${x.title} (${x.severity}) — ${x.detail}`)
        .join('\n'),
      actions: [{ label: 'Open Command Center', route: 'command' }],
    }
  }
  if (has(q, 'turnover', 'turn around', 'turnaround')) {
    const k = computeKpis(s)
    return {
      text: `Average bed turnover is ${min(k.turnover)} over the last 24 h (target ≤ ${TARGETS.turnover}). Order → departure is ${min(k.orderToLeft)}.`,
      actions: [{ label: 'Open analytics', route: 'analytics' }],
    }
  }
  if (has(q, 'noon')) {
    const d = dischargedToday(s)
    const k = computeKpis(s)
    return {
      text: `${d.beforeNoon} of ${d.total} discharges today left before noon. The rolling 3-day rate is ${Math.round(k.beforeNoon)}% (target ${TARGETS.beforeNoon}%).`,
      actions: [{ label: 'Open pipeline', route: 'pipeline' }],
    }
  }
  if (has(q, 'occupan', 'capacity', 'full')) {
    const k = computeKpis(s)
    return {
      text: `Occupancy is ${k.occupancy.toFixed(1)}% (target ≤ ${TARGETS.occupancyMax}%). ${s.beds.filter((b) => b.state === 'blocked').length} beds are blocked.`,
    }
  }
  if (has(q, 'predict', 'expect', 'how many discharge', 'today')) {
    const k = computeKpis(s)
    return {
      text: `About ${k.predicted} discharges are expected today; ${dischargedToday(s).total} have left so far.`,
      actions: [{ label: 'Open forecast', route: 'forecast' }],
    }
  }
  if (has(q, 'ready', 'available', 'free bed', 'open bed')) {
    const r = unitSummary(s)
    const list = UNITS.filter((u) => r[u.id].ready > 0).map((u) => `${u.name} ${r[u.id].ready}`)
    return {
      text: list.length
        ? `Clean beds ready now: ${list.join(', ')}.`
        : 'No clean beds are ready right now.',
    }
  }
  // small talk, so it always replies
  const words = q.split(/[^a-z']+/)
  if (
    words.some((w) => ['hi', 'hello', 'hey', 'yo', 'sup'].includes(w)) ||
    has(q, 'good morning', 'good evening')
  )
    return {
      text: 'Hi! I can tell you how the hospital is doing right now. Try "what needs attention?", "how is ED boarding?" or "how is cardiology?".',
    }
  if (has(q, 'help', 'what can you', 'what can i ask', 'how do you work'))
    return {
      text: 'I answer from the live simulation: boarding, turnover, occupancy, dirty beds, bottlenecks, any unit ("how is cardiology?"), any bed ("MS-A-05"), and recommendations.',
      actions: [{ label: 'Open Command Center', route: 'command' }],
    }
  return {
    text: `I only answer hospital questions, and I couldn't match "${question.slice(0, 60)}". Try: "what needs attention?", "how is ED boarding?", "which units have dirty beds?", "top bottleneck?", or a bed like "ICU-03".`,
  }
}
