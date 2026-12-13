export const DAILY_COUNT = 5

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

/**
 * Today's words: the not-yet-learned words with the lowest hash of
 * (day, seed, id). Ranking each word on its own (instead of shuffling the
 * whole list) keeps the set stable: learning or adding one word swaps at most
 * one card, while a new day or a new seed gives a fresh set.
 *
 * `keepIds` are words learned during this view; they stay in place (shown as
 * learned) so a ✓ can be undone.
 */
export function pickDailyWords(vocab, day, seed = 0, keepIds = new Set(), count = DAILY_COUNT) {
  return vocab
    .filter((w) => !w.learned || keepIds.has(w.id))
    .map((w) => ({ w, rank: hash(`${day}|${seed}|${w.id}`) }))
    .sort((a, b) => a.rank - b.rank)
    .slice(0, count)
    .map((x) => x.w)
}

/** How many words could be picked (so 🔀 can tell whether shuffling shows anything new). */
export const poolSize = (vocab, keepIds = new Set()) =>
  vocab.reduce((n, w) => n + (!w.learned || keepIds.has(w.id) ? 1 : 0), 0)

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
