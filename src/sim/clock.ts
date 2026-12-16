import { BASE_DATE, MIN_PER_DAY } from './constants'

export function minuteOfDay(t: number): number {
  return ((t % MIN_PER_DAY) + MIN_PER_DAY) % MIN_PER_DAY
}
export function hourOf(t: number): number {
  return Math.floor(minuteOfDay(t) / 60)
}
export function dayIndex(t: number): number {
  return Math.floor(t / MIN_PER_DAY)
}
/** 0 = Monday */
export function dowOf(t: number): number {
  return ((dayIndex(t) % 7) + 7) % 7
}
export function dateOf(t: number): Date {
  return new Date(BASE_DATE + dayIndex(t) * 86400000)
}
const DOW = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
export const DOW_LABELS = DOW
export function fmtTime(t: number): string {
  const m = Math.floor(minuteOfDay(t))
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
}
export function fmtDate(t: number): string {
  const d = dateOf(t)
  return `${DOW[dowOf(t)]} ${d.getUTCDate()} ${MON[d.getUTCMonth()]}`
}
export function dayToISO(day: number): string {
  return new Date(BASE_DATE + day * 86400000).toISOString().slice(0, 10)
}
export function isoToDay(iso: string): number {
  return Math.round((Date.parse(iso + 'T00:00:00Z') - BASE_DATE) / 86400000)
}
