// Patches: how windows send each other (and the main process) only what changed.
//
// A patch is an object with some of the planner's sections:
// - a whole section (`vocab`, `goals`, `appearance`, `images`) holds its new value;
// - a day-keyed section (`events`, `todos`, `notes`, `vocabDays`) holds only the
//   days that changed: { "YYYY-MM-DD": newValue }, where null removes the day.
// `schemaVersion` and `settings` are never part of a patch (main owns settings).
//
// No imports, so the Electron main process can load this file too (require(esm)).

export const DAY_SECTIONS = ['events', 'todos', 'notes', 'vocabDays']
export const WHOLE_SECTIONS = ['vocab', 'goals', 'appearance', 'images']
const SECTIONS = [...DAY_SECTIONS, ...WHOLE_SECTIONS]

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/
/** Equal content (a missing value counts as null). Saved data is plain JSON. */
export const sameJson = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)

/**
 * What changed from `base` to `next`, as a patch (null when nothing did).
 * `same(a, b)` decides whether two values are equal: by reference by default,
 * which is right for immutable React state.
 */
export function diffData(base, next, same = Object.is) {
  const patch = {}
  for (const key of WHOLE_SECTIONS) {
    if (!same(base[key], next[key])) patch[key] = next[key]
  }
  for (const key of DAY_SECTIONS) {
    const a = base[key] ?? {}
    const b = next[key] ?? {}
    if (a === b) continue
    const days = {}
    for (const day of Object.keys(b)) {
      if (!same(a[day], b[day])) days[day] = b[day]
    }
    for (const day of Object.keys(a)) {
      if (!(day in b)) days[day] = null
    }
    if (Object.keys(days).length) patch[key] = days
  }
  return Object.keys(patch).length ? patch : null
}

/** `data` with `patch` applied. Untouched sections and days keep their objects. */
export function applyPatch(data, patch) {
  const out = { ...data }
  for (const key of WHOLE_SECTIONS) {
    if (key in patch) out[key] = patch[key]
  }
  for (const key of DAY_SECTIONS) {
    if (!(key in patch)) continue
    const days = { ...data[key] }
    for (const [day, value] of Object.entries(patch[key])) {
      if (value === null || value === undefined) delete days[day]
      else days[day] = value
    }
    out[key] = days
  }
  return out
}

/** Every (section, day) a patch touches, e.g. ['vocab', 'todos/2026-12-13']. */
export const patchKeys = (patch) =>
  Object.entries(patch).flatMap(([key, value]) =>
    DAY_SECTIONS.includes(key) ? Object.keys(value).map((day) => `${key}/${day}`) : [key],
  )

/** Read one patch key (see patchKeys) from data. */
export function valueAt(data, key) {
  const [section, day] = key.split('/')
  return day === undefined ? data[section] : data[section]?.[day]
}

// Lists of { id } items that two windows may both change at about the same
// time: these are merged item by item instead of one replacing the other.
// (Not vocabDays: two different picks of a day's words must not mix.)
const MERGE_SECTIONS = ['events', 'todos', 'vocab', 'goals', 'images']

/**
 * Three-way merge of a list of { id } items: `base` is the common original,
 * `mine` and `theirs` the two changed versions. Follows `theirs` order, with
 * my changes to an item winning, a removal on either side winning, and my
 * new items added at the end. `same` compares two versions of an item.
 */
export function mergeList(base, mine, theirs, same = sameJson) {
  const baseById = new Map(base.map((item) => [item.id, item]))
  const mineById = new Map(mine.map((item) => [item.id, item]))
  const theirIds = new Set(theirs.map((item) => item.id))
  const out = []
  for (const item of theirs) {
    const own = mineById.get(item.id)
    if (own) out.push(same(own, baseById.get(item.id)) ? item : own)
    else if (!baseById.has(item.id)) out.push(item) // new from them
    // else: I removed it
  }
  for (const item of mine) {
    if (!baseById.has(item.id) && !theirIds.has(item.id)) out.push(item) // new from me
  }
  return out
}

/**
 * One patch key that both sides changed from `old`: the merged value for a
 * list (see MERGE_SECTIONS), or undefined when mine should simply win.
 */
export function mergeKey(key, old, mine, theirs, same = sameJson) {
  const section = key.split('/')[0]
  const isList = (v) => v === null || v === undefined || Array.isArray(v)
  if (!MERGE_SECTIONS.includes(section) || !isList(mine) || !isList(theirs) || !isList(old)) {
    return undefined
  }
  const merged = mergeList(old ?? [], mine ?? [], theirs ?? [], same)
  return DAY_SECTIONS.includes(section) && !merged.length ? null : merged
}

/** Set one patch key (see patchKeys) in a patch. */
export function setAt(patch, key, value) {
  const [section, day] = key.split('/')
  if (day === undefined) patch[section] = value
  else (patch[section] ??= {})[day] = value
}

/**
 * One key that may have been changed on two sides since `old`: returns the
 * value to keep. Theirs if I changed nothing, mine if they changed nothing,
 * a merge if we both changed a list (see MERGE_SECTIONS), else mine.
 * Used by main (mine = a window's change, theirs = what is saved) and by a
 * window (mine = its unsaved change, theirs = what main just announced).
 */
export function resolveKey(key, old, mine, theirs) {
  if (sameJson(mine, old)) return theirs ?? null
  if (sameJson(theirs, old)) return mine ?? null
  const merged = mergeKey(key, old, mine, theirs)
  return (merged === undefined ? mine : merged) ?? null
}

/**
 * Saving a window's change: `patch` holds its new values and `base` (same
 * keys) the values it started from. Returns the values to save for those
 * keys, merged with whatever was saved since (`current`).
 */
export function resolvePatch(current, patch, base) {
  const out = {}
  for (const key of patchKeys(patch)) {
    setAt(out, key, resolveKey(key, valueAt(base, key), valueAt(patch, key), valueAt(current, key)))
  }
  return out
}

/** The values `data` holds for every key of `patch` (null for a missing day). */
export function pick(data, patch) {
  const out = {}
  for (const key of patchKeys(patch)) setAt(out, key, valueAt(data, key) ?? null)
  return out
}

/** True for a well-formed patch: known sections only, and real day keys. */
export function isValidPatch(patch) {
  if (!isObject(patch)) return false
  return Object.entries(patch).every(([key, value]) => {
    if (!SECTIONS.includes(key)) return false
    if (!DAY_SECTIONS.includes(key)) return value !== undefined
    return isObject(value) && Object.keys(value).every((day) => DAY_RE.test(day))
  })
}
