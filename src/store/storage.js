// Persistence and sync between windows.
//
// Protocol (the same in Electron and in a browser):
// - loadData() → { data, readOnly, rev }: the data, already migrated and normalized.
// - A window saves { patch, base }: what it changed (see shared/patch.js) and
//   the values it started from. The store merges it with anything saved in
//   between and answers { rev, patch }: what it now holds for those keys.
// - Other windows hear the same { rev, patch } through onChanged. `rev` orders
//   the answers and announcements one window hears.
//
// Electron: the main process holds the data, migrates, merges and writes the
// file, and refuses to save over a file from a newer version.
//
// Browser (`npm run dev`): localStorage, with the same rules applied here:
// - before data from an older schema is first overwritten, a copy is kept
//   under its own key (e.g. "puppy-planner-data.v1-backup"), never replaced;
// - data written by a newer app version is never overwritten.
// Other tabs hear about a change through the `storage` event. Tabs can't
// write localStorage atomically, so two tabs saving in the same millisecond
// can still lose one save; a person can't edit two tabs that fast.
//
// The selected day is shared too, but never saved: through main in Electron,
// a BroadcastChannel in the browser.

import { SCHEMA_VERSION, schemaVersionOf } from '../shared/schemaVersion.js'
import {
  applyPatch, diffData, patchKeys, pick, resolvePatch, sameJson, setAt, valueAt,
} from '../shared/patch.js'
import { normalizeData, prepareData } from './schema.js'

const STORAGE_KEY = 'puppy-planner-data'
export const backupKey = (version) => `${STORAGE_KEY}.v${version}-backup`

const bridge = typeof window !== 'undefined' ? window.planner : undefined

export const isElectron = typeof bridge?.load === 'function'

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/

// ---------- browser helpers ----------
//
// A tab hears of other tabs' writes only later, through `storage` events, so
// it remembers the stored JSON it last knew (`lastSeen`):
// - a save that finds the store moved on since then also tells this tab what
//   it had missed;
// - a `storage` event is compared with `lastSeen`, not with its own oldValue,
//   so a late event for a write this tab has already seen changes nothing.
// In a tab, `rev` just counts what it has heard, in the order it heard it.

const parseRaw = (raw) => {
  try {
    return raw ? JSON.parse(raw) : null
  } catch (err) {
    console.error('Could not read planner data from localStorage:', err)
    return null
  }
}

let lastSeen = null
let localRev = 0
const changeListeners = new Set()
const emitChange = (patch) => {
  const message = { rev: ++localRev, patch }
  changeListeners.forEach((cb) => cb(message))
}

/** Write to localStorage, keeping a backup of older data and never replacing newer data. */
function writeLocal(data) {
  const current = localStorage.getItem(STORAGE_KEY)
  const version = schemaVersionOf(parseRaw(current))
  if (version !== null) {
    if (version > SCHEMA_VERSION) throw new Error('Saved data is from a newer version of Puppy Planner')
    if (version < data.schemaVersion && localStorage.getItem(backupKey(version)) === null) {
      localStorage.setItem(backupKey(version), current)
    }
  }
  const json = JSON.stringify(data)
  localStorage.setItem(STORAGE_KEY, json)
  lastSeen = json
}

/** The browser's version of main's save: merge, write, answer. */
function applyLocal(change) {
  const { patch, base } = change
  const raw = localStorage.getItem(STORAGE_KEY)
  const { data: current, readOnly } = prepareData(parseRaw(raw))
  if (readOnly) throw new Error('Saved data is from a newer version of Puppy Planner')
  const seenBefore = lastSeen
  const next = normalizeData(applyPatch(current, resolvePatch(current, patch, base)))
  writeLocal(next)
  const answer = { rev: ++localRev, patch: pick(next, patch) }
  if (raw !== seenBefore) {
    // Another tab wrote since this one last looked; its event will now be
    // ignored, so pass on what it changed (apart from the keys just saved).
    const missed = diffData(prepareData(parseRaw(seenBefore)).data, current, sameJson)
    const mine = new Set(patchKeys(patch))
    const others = missed && patchKeys(missed).filter((key) => !mine.has(key))
    if (others?.length) {
      const rest = {}
      for (const key of others) setAt(rest, key, valueAt(next, key) ?? null)
      setTimeout(() => emitChange(rest), 0)
    }
  }
  return answer
}

function onStorage(event) {
  if (event.storageArea !== localStorage || event.key !== STORAGE_KEY) return
  const raw = localStorage.getItem(STORAGE_KEY)
  if (raw === lastSeen) return
  const after = parseRaw(raw)
  // Only well-formed current data; anything else (cleared, corrupt, a newer
  // version) is picked up on the next load instead.
  if (schemaVersionOf(after) !== SCHEMA_VERSION) return
  const before = parseRaw(lastSeen)
  lastSeen = raw
  // Both were written by writeLocal, so comparing as JSON is exact.
  const changed = diffData(schemaVersionOf(before) === SCHEMA_VERSION ? before : {}, after, sameJson)
  if (changed) emitChange(pick(normalizeData(after), changed))
}

// ---------- data ----------

/** @returns {Promise<{ data: object, readOnly: boolean, rev: number }>} */
export async function loadData() {
  if (isElectron) return bridge.load()
  lastSeen = localStorage.getItem(STORAGE_KEY)
  const { data, readOnly, migratedFrom } = prepareData(parseRaw(lastSeen))
  // Save a migrated result right away, so the migration (and the day it put
  // old to-dos on) runs only once.
  if (migratedFrom !== null && !readOnly) {
    try {
      writeLocal(data)
    } catch (err) {
      console.error('Could not save migrated planner data:', err)
    }
  }
  return { data, readOnly, rev: localRev }
}

/** Save { patch, base }. @returns {Promise<{ rev, patch }>} the store's answer */
export async function applyChanges(change) {
  if (isElectron) return bridge.applyChanges(change)
  return applyLocal(change)
}

/** Blocking save, for `beforeunload`. Returns the answer, or null on failure. */
export function applyChangesSync(change) {
  try {
    return isElectron ? bridge.applyChangesSync(change) ?? null : applyLocal(change)
  } catch (err) {
    console.error('Could not save planner data:', err)
    return null
  }
}

/** Calls `callback({ rev, patch })` when another window or tab changes the data. Returns an unsubscribe. */
export function onChanged(callback) {
  if (isElectron) return bridge.onChanged(callback)
  if (typeof window === 'undefined') return () => {}
  if (!changeListeners.size) window.addEventListener('storage', onStorage)
  changeListeners.add(callback)
  return () => {
    changeListeners.delete(callback)
    if (!changeListeners.size) window.removeEventListener('storage', onStorage)
  }
}

// ---------- selected day ----------

const dayChannel =
  !isElectron && typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('puppy-planner-day') : null

/** @returns {Promise<string | null>} the day other windows have selected, if any */
export async function getSharedDay() {
  if (isElectron) {
    const day = await bridge.getSelectedDay()
    return DAY_RE.test(day ?? '') ? day : null
  }
  return null
}

/** Tell the other windows this window selected `day`. */
export function shareDay(day) {
  if (isElectron) bridge.setSelectedDay(day)
  else dayChannel?.postMessage(day)
}

/** Calls `callback(day)` when another window selects a day. Returns an unsubscribe. */
export function onSharedDay(callback) {
  if (isElectron) return bridge.onSelectedDay(callback)
  if (!dayChannel) return () => {}
  const listener = (event) => {
    if (typeof event.data === 'string' && DAY_RE.test(event.data)) callback(event.data)
  }
  dayChannel.addEventListener('message', listener)
  return () => dayChannel.removeEventListener('message', listener)
}
