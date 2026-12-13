import { vocabSeed } from '../data/vocabSeed.js'
import { cleanReminder, cleanTime } from '../shared/reminders.js'

export const SCHEMA_VERSION = 1

export const newId = () =>
  typeof crypto?.randomUUID === 'function'
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`

/** Local date as "YYYY-MM-DD" (not UTC, so it matches the user's calendar). */
export function dateKey(date = new Date()) {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

const seedVocab = () =>
  vocabSeed.map((w) => ({ ...w, learned: false, custom: false }))

export function createDefaultData() {
  return {
    schemaVersion: SCHEMA_VERSION,
    events: {},
    todos: [],
    vocab: seedVocab(),
    notes: {},
    goals: [],
    settings: { alwaysOnTop: false, openAtLogin: false },
  }
}

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const str = (v) => (typeof v === 'string' ? v : '')
const clampProgress = (v) =>
  Number.isFinite(v) ? Math.min(100, Math.max(0, Math.round(v))) : 0

/**
 * Turn whatever was loaded (possibly null, old or hand-edited) into a valid
 * schema-1 object. Bad entries are dropped instead of crashing the UI.
 */
export function normalizeData(raw) {
  const base = createDefaultData()
  if (!isObject(raw)) return base

  const events = {}
  if (isObject(raw.events)) {
    for (const [day, list] of Object.entries(raw.events)) {
      if (!Array.isArray(list)) continue
      const clean = list
        .filter((e) => isObject(e) && typeof e.text === 'string')
        .map((e) => {
          const time = cleanTime(e.time) // "HH:MM", or '' for an all-day plan
          return {
            id: str(e.id) || newId(),
            text: e.text,
            color: str(e.color),
            time,
            reminder: time ? cleanReminder(e.reminder) : null, // minutes before, or null
            done: e.done === true,
          }
        })
      if (clean.length) events[day] = clean
    }
  }

  const todos = Array.isArray(raw.todos)
    ? raw.todos
        .filter((t) => isObject(t) && typeof t.text === 'string')
        .map((t) => ({ id: str(t.id) || newId(), text: t.text, done: t.done === true }))
    : base.todos

  const vocab = Array.isArray(raw.vocab)
    ? raw.vocab
        .filter((v) => isObject(v) && typeof v.word === 'string')
        .map((v) => ({
          id: str(v.id) || newId(),
          word: v.word,
          thai: str(v.thai),
          example: str(v.example),
          learned: v.learned === true,
          custom: v.custom === true,
        }))
    : base.vocab

  const notes = {}
  if (isObject(raw.notes)) {
    for (const [day, text] of Object.entries(raw.notes)) {
      if (typeof text === 'string' && text) notes[day] = text
    }
  }

  const goals = Array.isArray(raw.goals)
    ? raw.goals
        .filter((g) => isObject(g) && typeof g.text === 'string')
        .map((g) => ({
          id: str(g.id) || newId(),
          text: g.text,
          progress: clampProgress(g.progress),
        }))
    : base.goals

  // In Electron the main process owns these: it puts its own values in on load
  // and on every save, so a copy here is never written back over a tray change.
  const s = isObject(raw.settings) ? raw.settings : {}
  const settings = {
    alwaysOnTop: s.alwaysOnTop === true,
    openAtLogin: s.openAtLogin === true,
  }

  return { schemaVersion: SCHEMA_VERSION, events, todos, vocab, notes, goals, settings }
}
