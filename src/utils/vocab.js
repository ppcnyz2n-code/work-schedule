import { CATEGORY_KEYS } from '../store/schema.js'

/** How many words a day gets: one per category. */
export const DAILY_COUNT = CATEGORY_KEYS.length

/** Short category names for tags and pills (VOCAB_CATEGORIES has the long ones). */
export const CATEGORY_TAGS = { business: 'Business', tech: 'Tech', daily: 'Daily' }

/** 32-bit FNV-1a with a murmur-style finish, so close strings spread out. */
function hash(str) {
  let h = 0x811c9dc5
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  h ^= h >>> 16
  h = Math.imul(h, 0x85ebca6b)
  h ^= h >>> 13
  h = Math.imul(h, 0xc2b2ae35)
  h ^= h >>> 16
  return h >>> 0
}

/** id → the latest day ("YYYY-MM-DD") the word was shown, from the vocabDays history. */
export function lastShownMap(history = {}) {
  const last = new Map()
  for (const [day, words] of Object.entries(history)) {
    for (const w of words) {
      const prev = last.get(w.id)
      if (!prev || day > prev) last.set(w.id, day)
    }
  }
  return last
}

/**
 * Compare two sort keys (arrays of numbers or strings) element by element.
 * Day keys compare correctly as strings; '' (never shown) sorts first.
 */
function compareKeys(a, b) {
  for (let i = 0; i < a.length; i++) {
    if (a[i] < b[i]) return -1
    if (a[i] > b[i]) return 1
  }
  return 0
}

/**
 * The words for one day: one per category (business, tech, daily, in that
 * order). Each slot takes, from the words not picked yet:
 *
 *   1. an unlearned word of its own category that was never shown,
 *   2. else its own category's unlearned word shown longest ago,
 *   3. else an unlearned word from another category (never shown first,
 *      then the one shown longest ago),
 *   4. else the word shown longest ago, of any category (never shown first,
 *      its own category first on a tie).
 *
 * Ties go to the lowest hash of (day, seed, id), so the pick is deterministic:
 * two windows picking the same day at the same moment agree, and a new day or
 * a new seed (🔀) gives a different set. There are always DAILY_COUNT words
 * when the bank has at least that many.
 */
export function pickDay(bank, day, history = {}, seed = 0) {
  const last = lastShownMap(history)
  const picked = []
  const used = new Set()

  for (const category of CATEGORY_KEYS) {
    let best = null
    let bestKey = null
    for (const w of bank) {
      if (used.has(w.id)) continue
      const own = w.category === category ? 0 : 1
      const shown = last.get(w.id) ?? ''
      const key = w.learned
        ? [2, shown, own, hash(`${day}|${seed}|${w.id}`)]
        : [own, shown, 0, hash(`${day}|${seed}|${w.id}`)]
      if (!best || compareKeys(key, bestKey) < 0) {
        best = w
        bestKey = key
      }
    }
    if (!best) break
    picked.push(best)
    used.add(best.id)
  }
  return picked
}

/** A fresh random seed for 🔀. */
export const randomSeed = () => (Math.floor(Math.random() * 0x7fffffff) + 1) >>> 0

const escapeRegExp = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/**
 * Split an example sentence into parts, marking where the word (or a form
 * that starts with it, like "adapts") appears: [{ text, hit }].
 */
export function highlightWord(sentence, word) {
  const w = word.trim()
  if (!w || !sentence) return [{ text: sentence, hit: false }]
  const parts = []
  let last = 0
  for (const m of sentence.matchAll(new RegExp(`\\b${escapeRegExp(w)}\\w*`, 'gi'))) {
    if (m.index > last) parts.push({ text: sentence.slice(last, m.index), hit: false })
    parts.push({ text: m[0], hit: true })
    last = m.index + m[0].length
  }
  if (last < sentence.length) parts.push({ text: sentence.slice(last), hit: false })
  return parts
}

const norm = (s) => (s ?? '').toLocaleLowerCase()

/** Does a word match a search? Looks at the English word, the Thai and the definition. */
export function matchesQuery(w, query) {
  const q = norm(query).trim()
  if (!q) return true
  return norm(w.word).includes(q) || norm(w.thai).includes(q) || norm(w.definition).includes(q)
}
