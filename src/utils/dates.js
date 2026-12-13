import { dateKey } from '../store/schema.js'

export { dateKey }

/** "YYYY-MM-DD" -> local Date at midnight. */
export function parseKey(key) {
  const [y, m, d] = key.split('-').map(Number)
  return new Date(y, m - 1, d)
}

/** Shift a "YYYY-MM-DD" key by whole days (DST-safe: works on calendar fields). */
export function addDaysToKey(key, days) {
  const d = parseKey(key)
  return dateKey(new Date(d.getFullYear(), d.getMonth(), d.getDate() + days))
}

/** Same day-of-month in another month, clamped to that month's length. */
export function addMonthsToKey(key, months) {
  const d = parseKey(key)
  const lastDay = new Date(d.getFullYear(), d.getMonth() + months + 1, 0).getDate()
  return dateKey(new Date(d.getFullYear(), d.getMonth() + months, Math.min(d.getDate(), lastDay)))
}

/** The 42 days (6 weeks, Sun–Sat) shown for a month. */
export function monthCells(year, month) {
  const offset = new Date(year, month, 1).getDay()
  return Array.from({ length: 42 }, (_, i) => new Date(year, month, 1 - offset + i))
}

export const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

export const monthTitle = (year, month) =>
  new Date(year, month, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' })

export const longDate = (key) =>
  parseKey(key).toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  })

export const shortDate = (key) =>
  parseKey(key).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
