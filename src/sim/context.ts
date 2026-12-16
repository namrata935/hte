import { BARRIER_BY_ID, MIN_PER_DAY, TARGETS, UNITS } from './constants'
import { fmtDate, fmtTime } from './clock'
import { recommend } from './forecast'
import {
  boarders,
  computeKpis,
  deriveAlerts,
  dischargedToday,
  inRange,
  pareto,
  unitSummary,
} from './metrics'
import type { SimState } from './types'

export const SYSTEM_PROMPT =
  'You are a friendly, knowledgeable AI assistant built into BedFlow, a hospital bed-management demo. ' +
  'You can talk about anything the user asks: general knowledge, writing, coding, math, advice, small talk. ' +
  'You also have a live snapshot of the (synthetic) hospital below. Use it whenever the question is about the hospital, ' +
  'quoting its numbers, and ignore it otherwise. Keep answers clear and reasonably concise.'

/** Compact plain-text snapshot of the live simulation, used to ground LLM answers. */
export function buildContext(s: SimState): string {
  const k = computeKpis(s)
  const b = boarders(s)
  const d = dischargedToday(s)
  const us = unitSummary(s)
  const lines: string[] = [
    `Time: ${fmtDate(s.now)} ${fmtTime(s.now)} (simulated). ED surge active: ${s.now < s.surgeUntil ? 'yes' : 'no'}.`,
    `KPIs: avg turnover ${Math.round(k.turnover)} min (target <= ${TARGETS.turnover}); order-to-departure ${Math.round(k.orderToLeft)} min (target <= ${TARGETS.orderToLeft}); ` +
      `discharged before noon ${Math.round(k.beforeNoon)}% rolling (target >= ${TARGETS.beforeNoon}%), today ${d.beforeNoon}/${d.total}; occupancy ${k.occupancy.toFixed(1)}% (target <= ${TARGETS.occupancyMax}%); ` +
      `predicted discharges today ${k.predicted}; EVS utilization ${Math.round(k.utilization)}%.`,
    `ED boarding: ${b.count} patients, avg wait ${Math.round(b.avgWait)} min, longest ${Math.round(b.maxWait)} min.`,
    'Units: ' +
      UNITS.map(
        (u) =>
          `${u.name} ${us[u.id].present}/${us[u.id].total} occupied, ${us[u.id].ready} ready, ${us[u.id].dirty} dirty, ${us[u.id].delayed} delayed`,
      ).join('; ') +
      '.',
    `Cleaning queue: ${s.tasks.filter((t) => t.status === 'queued').length} queued, ${s.tasks.filter((t) => t.status === 'in_progress').length} in progress. Cleaners on tasks: ${s.cleaners.filter((c) => c.taskId).length}.`,
    `Discharge pipeline: ${s.cases.filter((c) => c.stage === 'pending').length} pending, ${s.cases.filter((c) => c.stage === 'ready').length} ready, ${s.cases.filter((c) => c.stage === 'transport').length} transport arranged.`,
  ]
  const top = pareto(inRange(s.cycles, s.now - 7 * MIN_PER_DAY, s.now + 1)).slice(0, 4)
  if (top.length)
    lines.push(
      'Top delay barriers this week: ' +
        top
          .map(
            (r) => `${BARRIER_BY_ID[r.id].label} (${Math.round(r.avg)} min avg, ${r.count} cases)`,
          )
          .join('; ') +
        '.',
    )
  const alerts = deriveAlerts(s)
  lines.push(
    'Active alerts: ' +
      (alerts.length ? alerts.map((a) => `${a.title} [${a.severity}]`).join('; ') : 'none') +
      '.',
  )
  lines.push(
    'Rule-based recommendations: ' +
      recommend(s)
        .map((r) => r.title + (r.impact ? ` (${r.impact})` : ''))
        .join('; ') +
      '.',
  )
  return lines.join('\n')
}
