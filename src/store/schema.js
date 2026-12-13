import { vocabBank, VOCAB_CATEGORIES } from '../data/vocabBank.js'
import { cleanReminder, cleanTime } from '../shared/reminders.js'
import { SCHEMA_VERSION, isNewerSchema, schemaVersionOf } from '../shared/schemaVersion.js'

export { SCHEMA_VERSION }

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

// ---------- vocabulary ----------

export const CATEGORY_KEYS = Object.keys(VOCAB_CATEGORIES) // business | tech | daily
const DEFAULT_CATEGORY = 'daily'

/** The text fields of a word; a vocabDays snapshot keeps exactly these. */
export const WORD_TEXT_FIELDS = [
  'word', 'category', 'thai', 'definition', 'example', 'usageThai', 'ipa', 'sayThai',
]

// ---------- appearance (used from Phase 15) ----------

export const THEMES = ['pink', 'peach', 'lavender', 'mint', 'sky', 'lemon']
export const BG_PATTERNS = ['gingham', 'dots', 'plain']
export const WIDGETS = ['calendar', 'todo', 'goals', 'vocab', 'notes']
export const TONES = ['pink', 'peach', 'lilac', 'mint', 'sky', 'yellow']
export const MIN_OPACITY = 0.4

// A puppy slot holds a built-in pose ("pose:wave") or an imported image ("img:<id>").
const CHARACTER_RE = /^(pose:[a-z]+|img:[\w-]{1,64})$/
const SLOT_RE = /^[a-z][\w-]{0,31}$/
const HEX_RE = /^#[0-9a-f]{6}$/i
// Electron keeps a file name inside its images folder; the browser keeps a data URL.
const IMAGE_FILE_RE = /^[\w-]{1,64}\.(png|jpe?g|webp)$/i
const IMAGE_DATA_RE = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/

const defaultAppearance = () => ({
  theme: 'pink',
  background: { pattern: 'gingham', color: '' }, // '' = the theme's own color
  characters: {},
  widgets: {},
})

// ---------- defaults ----------

const bankVocab = () =>
  vocabBank.map((w) => ({ ...w, learned: false, favorite: false, custom: false }))

export function createDefaultData() {
  return {
    schemaVersion: SCHEMA_VERSION,
    events: {},
    todos: {},
    vocab: bankVocab(),
    vocabDays: {},
    notes: {},
    goals: [],
    appearance: defaultAppearance(),
    images: [],
    settings: { alwaysOnTop: false, openAtLogin: false },
  }
}

// ---------- helpers ----------

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const str = (v) => (typeof v === 'string' ? v : '')
const clampProgress = (v) =>
  Number.isFinite(v) ? Math.min(100, Math.max(0, Math.round(v))) : 0
const cleanCategory = (v) => (CATEGORY_KEYS.includes(v) ? v : DEFAULT_CATEGORY)
const normWord = (w) => w.trim().toLocaleLowerCase()

/** Map a { "YYYY-MM-DD": value } object, dropping bad days and empty results. */
function cleanDayMap(raw, cleanValue) {
  const out = {}
  if (!isObject(raw)) return out
  for (const [day, value] of Object.entries(raw)) {
    if (!DAY_RE.test(day)) continue
    const clean = cleanValue(value)
    if (clean !== undefined) out[day] = clean
  }
  return out
}

/** Clean a list of objects, giving each a unique id (the first one keeps it). */
function cleanList(raw, keep, clean) {
  if (!Array.isArray(raw)) return []
  const seen = new Set()
  const out = []
  for (const item of raw) {
    if (!isObject(item) || !keep(item)) continue
    let id = str(item.id)
    if (!id || seen.has(id)) id = newId()
    seen.add(id)
    out.push({ id, ...clean(item) })
  }
  return out
}

const nonEmpty = (list) => (list.length ? list : undefined)

const cleanTodos = (list) =>
  nonEmpty(
    cleanList(list, (t) => typeof t.text === 'string', (t) => ({ text: t.text, done: t.done === true })),
  )

/** The text fields of a word, cleaned. */
const wordText = (w) => ({
  word: w.word,
  category: cleanCategory(w.category),
  thai: str(w.thai),
  definition: str(w.definition),
  example: str(w.example),
  usageThai: str(w.usageThai),
  ipa: str(w.ipa),
  sayThai: str(w.sayThai),
})

const hasWord = (w) => typeof w.word === 'string' && w.word.trim() !== ''

/** A vocabDays entry: copies of the words' text, so later bank edits never change it. */
export const snapshotWords = (words) =>
  nonEmpty(cleanList(words, hasWord, wordText))

function cleanAppearance(raw) {
  const base = defaultAppearance()
  if (!isObject(raw)) return base
  const bg = isObject(raw.background) ? raw.background : {}
  const color = str(bg.color)

  const characters = {}
  if (isObject(raw.characters)) {
    for (const [slot, value] of Object.entries(raw.characters)) {
      if (SLOT_RE.test(slot) && CHARACTER_RE.test(str(value))) characters[slot] = value
    }
  }

  const widgets = {}
  if (isObject(raw.widgets)) {
    for (const key of WIDGETS) {
      const w = raw.widgets[key]
      if (!isObject(w)) continue
      const clean = {}
      if (TONES.includes(w.tone)) clean.tone = w.tone
      if (CHARACTER_RE.test(str(w.puppy))) clean.puppy = w.puppy
      if (Number.isFinite(w.opacity)) clean.opacity = Math.min(1, Math.max(MIN_OPACITY, w.opacity))
      if (Object.keys(clean).length) widgets[key] = clean
    }
  }

  return {
    theme: THEMES.includes(raw.theme) ? raw.theme : base.theme,
    background: {
      pattern: BG_PATTERNS.includes(bg.pattern) ? bg.pattern : base.background.pattern,
      color: THEMES.includes(color) || HEX_RE.test(color) ? color.toLowerCase() : '',
    },
    characters,
    widgets,
  }
}

// ---------- migration ----------

/**
 * v1 → v2 (Round 2):
 * - to-dos had no date: they all go, with their done state, on `today`;
 * - the 60 built-in v1 words are replaced by the categorized bank. A learned
 *   tick carries over when the same word is in the bank; the rest are dropped
 *   (they stay in the v1 backup that main / storage.js makes);
 * - custom words are kept, in the `daily` category. One that matches a bank
 *   word merges into it (its learned tick carries over);
 * - vocabDays, appearance and images start empty.
 */
function v1ToV2(raw, { today }) {
  const todos = {}
  if (Array.isArray(raw.todos) && raw.todos.length) todos[today] = raw.todos

  let vocab = raw.vocab
  if (Array.isArray(raw.vocab)) {
    const learned = new Set()
    const custom = []
    for (const w of raw.vocab) {
      if (!isObject(w) || !hasWord(w)) continue
      if (w.learned === true) learned.add(normWord(w.word))
      if (w.custom === true) custom.push(w)
    }
    const bankWords = new Set(vocabBank.map((w) => normWord(w.word)))
    vocab = [
      ...bankVocab().map((w) => ({ ...w, learned: learned.has(normWord(w.word)) })),
      ...custom
        .filter((w) => !bankWords.has(normWord(w.word)))
        .map((w) => ({
          id: w.id,
          word: w.word,
          category: DEFAULT_CATEGORY,
          thai: w.thai,
          example: w.example,
          learned: w.learned === true,
          custom: true,
        })),
    ]
  }

  return {
    ...raw,
    schemaVersion: 2,
    todos,
    vocab,
    vocabDays: {},
    appearance: defaultAppearance(),
    images: [],
  }
}

const STEPS = { 1: v1ToV2 } // version → function that upgrades it by one

/**
 * Upgrade loaded data, one version at a time, up to SCHEMA_VERSION. The
 * result still goes through `normalizeData`. Data that isn't an object, or
 * that is already current (or newer), is returned unchanged.
 * `today` is the day v1 to-dos are put on.
 */
export function migrate(raw, { today = dateKey() } = {}) {
  let version = schemaVersionOf(raw)
  if (version === null || version >= SCHEMA_VERSION) return raw
  let data = raw
  while (version < SCHEMA_VERSION) {
    data = STEPS[version](data, { today })
    version += 1
  }
  return data
}

/**
 * Loaded data (anything) → what the app runs on.
 * - `readOnly`: the data was written by a newer app version. It is shown as
 *   well as this version understands it, but must never be saved.
 * - `migratedFrom`: the older version it was upgraded from, or null. A
 *   migrated result should be saved right away, so the migration (and the day
 *   it put old to-dos on) runs only once.
 */
export function prepareData(raw, options) {
  const version = schemaVersionOf(raw)
  const readOnly = isNewerSchema(raw)
  const migratedFrom = version !== null && version < SCHEMA_VERSION ? version : null
  const data = normalizeData(readOnly ? raw : migrate(raw, options))
  return { data, readOnly, migratedFrom }
}

// ---------- normalize ----------

/**
 * Turn current-version data (possibly hand-edited) into a valid schema-2
 * object. Bad entries are dropped instead of crashing the UI; a missing
 * section gets its default.
 */
export function normalizeData(raw) {
  const base = createDefaultData()
  if (!isObject(raw)) return base

  const events = cleanDayMap(raw.events, (list) =>
    nonEmpty(
      cleanList(list, (e) => typeof e.text === 'string', (e) => {
        const time = cleanTime(e.time) // "HH:MM", or '' for an all-day plan
        return {
          text: e.text,
          color: str(e.color),
          time,
          reminder: time ? cleanReminder(e.reminder) : null, // minutes before, or null
          done: e.done === true,
        }
      }),
    ),
  )

  const todos = cleanDayMap(raw.todos, cleanTodos)

  const vocab = Array.isArray(raw.vocab)
    ? cleanList(raw.vocab, hasWord, (v) => ({
        ...wordText(v),
        learned: v.learned === true,
        favorite: v.favorite === true,
        custom: v.custom === true,
      }))
    : base.vocab

  const vocabDays = cleanDayMap(raw.vocabDays, snapshotWords)

  const notes = cleanDayMap(raw.notes, (text) => (typeof text === 'string' && text ? text : undefined))

  const goals = cleanList(raw.goals, (g) => typeof g.text === 'string', (g) => ({
    text: g.text,
    progress: clampProgress(g.progress),
  }))

  const images = cleanList(
    raw.images,
    (i) => IMAGE_FILE_RE.test(str(i.file)) || IMAGE_DATA_RE.test(str(i.file)),
    (i) => ({ name: str(i.name), file: i.file }),
  )

  // In Electron the main process owns these: it puts its own values in on load
  // and on every save, so a copy here is never written back over a tray change.
  const s = isObject(raw.settings) ? raw.settings : {}
  const settings = {
    alwaysOnTop: s.alwaysOnTop === true,
    openAtLogin: s.openAtLogin === true,
  }

  return {
    schemaVersion: SCHEMA_VERSION,
    events,
    todos,
    vocab,
    vocabDays,
    notes,
    goals,
    appearance: cleanAppearance(raw.appearance),
    images,
    settings,
  }
}
