// Plan times and reminders. No imports, so the Electron main process can load
// this same file (require(esm)) and both sides agree on when a reminder is due.

/** Minutes before the plan's time; `null` means no reminder. */
export const REMINDER_OPTIONS = [
  { value: null, label: 'No reminder' },
  { value: 0, label: 'At the time of the plan' },
  { value: 5, label: '5 minutes before' },
  { value: 10, label: '10 minutes before' },
  { value: 30, label: '30 minutes before' },
  { value: 60, label: '1 hour before' },
]

export const REMINDER_VALUES = [0, 5, 10, 30, 60]

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/

/** "HH:MM" (24 h) or '' when the value isn't a valid time. */
export const cleanTime = (v) => (typeof v === 'string' && TIME_RE.test(v) ? v : '')

/** One of REMINDER_VALUES, or null. */
export const cleanReminder = (v) => (REMINDER_VALUES.includes(v) ? v : null)

/** Short label for a reminder, e.g. "10 min before". */
export function reminderShort(minutes) {
  if (minutes === 0) return 'at time'
  if (minutes === 60) return '1 h before'
  return `${minutes} min before`
}

/** Plans with a time first, in time order; all-day plans keep their order after them. */
export function sortPlans(list = []) {
  return list
    .map((p, i) => [p, i])
    .sort(([a, i], [b, j]) => {
      const ta = cleanTime(a.time)
      const tb = cleanTime(b.time)
      if (ta && tb && ta !== tb) return ta < tb ? -1 : 1
      if (ta && !tb) return -1
      if (!ta && tb) return 1
      return i - j
    })
    .map(([p]) => p)
}

/** Local start time (ms) of a plan on "YYYY-MM-DD", or null if it has no time. */
export function planStart(day, time) {
  const t = cleanTime(time)
  if (!t || typeof day !== 'string' || !DAY_RE.test(day)) return null
  const [y, m, d] = day.split('-').map(Number)
  const [hh, mm] = t.split(':').map(Number)
  return new Date(y, m - 1, d, hh, mm, 0, 0).getTime()
}

// A reminder that was missed (app closed, PC asleep) is still sent late, but
// only until shortly after the plan has started. After that it's skipped.
export const LATE_GRACE_MS = 5 * 60 * 1000

/**
 * Reminders that should be shown now and haven't been sent yet.
 * `sent` is a { key: sentAtMs } record. The key includes the fire time, so
 * editing a plan's time or reminder arms a fresh reminder, while restarts and
 * repeated checks never repeat one.
 */
export function dueReminders(events, now, sent = {}) {
  const due = []
  if (!events || typeof events !== 'object') return due
  for (const [day, list] of Object.entries(events)) {
    if (!Array.isArray(list)) continue
    for (const plan of list) {
      if (!plan || typeof plan !== 'object' || plan.done === true) continue
      const minutes = cleanReminder(plan.reminder)
      if (minutes === null) continue
      const start = planStart(day, plan.time)
      if (start === null) continue
      const fireAt = start - minutes * 60 * 1000
      if (now < fireAt || now > start + LATE_GRACE_MS) continue
      const key = `${plan.id}@${fireAt}`
      if (sent[key]) continue
      due.push({ key, day, plan, start, fireAt })
    }
  }
  return due
}

/** Notification title and body for a due reminder. */
export function reminderMessage({ plan, start }, now) {
  const mins = Math.round((start - now) / 60000)
  let when
  if (mins <= 0) when = mins < -1 ? `Started at ${plan.time}` : `Starting now (${plan.time})`
  else if (mins < 60) when = `In ${mins} minute${mins === 1 ? '' : 's'} · ${plan.time}`
  else if (mins === 60) when = `In 1 hour · ${plan.time}`
  else when = `At ${plan.time}`
  return { title: `🐾 ${String(plan.text || 'Plan')}`, body: when }
}

/** Drop sent-keys older than `maxAgeMs`, so the record never grows forever. */
export function pruneSent(sent, now, maxAgeMs = 3 * 24 * 60 * 60 * 1000) {
  const out = {}
  for (const [k, at] of Object.entries(sent || {})) {
    if (Number.isFinite(at) && now - at < maxAgeMs) out[k] = at
  }
  return out
}
