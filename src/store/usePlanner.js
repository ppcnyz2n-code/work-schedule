import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { applyChanges, applyChangesSync, loadData, onChanged } from './storage.js'
import { CATEGORY_KEYS, createDefaultData, newId, snapshotWords } from './schema.js'
import { cleanReminder, cleanTime } from '../shared/reminders.js'
import {
  applyPatch, diffData, patchKeys, pick, resolveKey, sameJson, setAt, valueAt,
} from '../shared/patch.js'

const SAVE_DELAY_MS = 400
const RETRY_DELAY_MS = 5000

const replaceById = (list, id, patch) =>
  list.map((item) => (item.id === id ? { ...item, ...patch, id } : item))
const removeById = (list, id) => list.filter((item) => item.id !== id)
const clampProgress = (v) => Math.min(100, Math.max(0, Math.round(Number(v) || 0)))

/** Set one day of a { "YYYY-MM-DD": list } map; an empty or missing list removes the day. */
function withDay(map, day, list) {
  const next = { ...map }
  if (list?.length) next[day] = list
  else delete next[day]
  return next
}

/** Change one day's to-do list with `fn`; a day that ends up empty is removed. */
function updateDayTodos(d, day, fn) {
  const list = d.todos[day]
  if (!list) return d
  const next = fn(list)
  return next === list ? d : { ...d, todos: withDay(d.todos, day, next) }
}

const cleanWordPatch = (patch) =>
  'category' in patch && !CATEGORY_KEYS.includes(patch.category)
    ? { ...patch, category: 'daily' }
    : patch

/**
 * Fold one `{ rev, patch }` from the store (another window's change, or the
 * answer to this window's save) into this window's state `s`:
 * - `base` takes the store's value for each key, unless this window has
 *   already heard a newer one (`revs`: the rev each key was last set at).
 *   Answers and announcements can arrive in either order; rev sorts them out.
 * - `data` takes it too where this window has no change of its own; where it
 *   has one, the two are resolved like the store does (resolveKey), and the
 *   rest is sent with the next save.
 * `sent`: the change this window sent, when `message` is the answer to it.
 */
function receive(s, message, sent = null) {
  const { rev, patch } = message ?? {}
  if (!s.base || !Number.isFinite(rev) || !patch || typeof patch !== 'object') return s
  const revs = { ...s.revs }
  const baseOut = {}
  const dataOut = {}
  let changed = false
  for (const key of patchKeys(patch)) {
    if (rev <= (revs[key] ?? s.rev0)) continue // older than what we already have
    changed = true
    revs[key] = rev
    const theirs = valueAt(patch, key)
    setAt(baseOut, key, theirs)
    // What this window's own edit to the key started from.
    const sentValue = sent ? valueAt(sent.patch, key) : undefined
    const from = sentValue !== undefined ? sentValue : valueAt(s.base, key)
    setAt(dataOut, key, resolveKey(key, from, valueAt(s.data, key), theirs))
  }
  if (!changed) return s
  return { ...s, base: applyPatch(s.base, baseOut), data: applyPatch(s.data, dataOut), revs }
}

/** This window's unsaved changes, as `{ patch, base }`, or null. */
function pendingChange(s) {
  if (!s.data || !s.base) return null
  const patch = diffData(s.base, s.data, sameJson)
  return patch && { patch, base: pick(s.base, patch) }
}

const EMPTY_SYNC = { data: null, base: null, revs: {}, rev0: 0 }

/**
 * The planner's data, for one window.
 *
 * - Loads once on mount (`loaded` is false until then; `data` is null). It
 *   arrives already migrated (by main in Electron, by storage.js in a browser).
 * - Keeps `data` (what this window shows) and `base` (what the store holds,
 *   as far as this window knows) in one state, so they always match up.
 * - 400 ms after the last change it sends only what differs from `base`, with
 *   the base values, and right away on `beforeunload`. A failed save is
 *   retried 5 s later, and on unload.
 * - The store merges changes from several windows in one place and announces
 *   the result; this window applies it without echoing it back (receive).
 * - If loading fails, the app runs on defaults but never saves, so a
 *   temporary read error can't wipe the real file (`loadError` is set).
 * - Data from a newer app version is shown but never saved (`readOnly`).
 */
export function usePlanner() {
  const [sync, setSync] = useState(EMPTY_SYNC)
  const [loadError, setLoadError] = useState(null)
  const [saveError, setSaveError] = useState(null)
  const [readOnly, setReadOnly] = useState(false)

  const syncRef = useRef(EMPTY_SYNC) // the last rendered state, for saving
  const timerRef = useRef(null)
  const canSaveRef = useRef(false)

  // ---- load once, then follow other windows ----
  useEffect(() => {
    let cancelled = false
    let loaded = false
    const early = [] // announcements that beat the load's answer here
    // Subscribe first: changes can arrive right after the load is answered.
    const unsubscribe = onChanged((message) => {
      if (cancelled) return
      if (!loaded) early.push(message)
      else setSync((s) => receive(s, message))
    })
    loadData()
      .then(({ data: initial, readOnly: tooNew, rev = 0 }) => {
        if (cancelled) return
        loaded = true
        canSaveRef.current = !tooNew
        setReadOnly(tooNew)
        const start = { data: initial, base: initial, revs: {}, rev0: rev }
        setSync(early.reduce((s, message) => receive(s, message), start))
      })
      .catch((err) => {
        if (cancelled) return
        console.error('Could not load planner data:', err)
        const initial = createDefaultData()
        setLoadError(err)
        setSync({ ...EMPTY_SYNC, data: initial, base: initial })
      })
    return () => {
      cancelled = true
      unsubscribe()
    }
  }, [])

  // ---- save ----
  const flush = useCallback(() => {
    clearTimeout(timerRef.current)
    if (!canSaveRef.current) return
    const change = pendingChange(syncRef.current)
    if (!change) return
    const answer = applyChangesSync(change)
    if (answer) {
      syncRef.current = receive(syncRef.current, answer, change)
      setSync((s) => receive(s, answer, change))
    }
  }, [])

  const save = useCallback(function save() {
    if (!canSaveRef.current) return
    const change = pendingChange(syncRef.current)
    if (!change) return
    applyChanges(change)
      .then((answer) => {
        setSync((s) => receive(s, answer, change))
        setSaveError(null)
      })
      .catch((err) => {
        // `base` is unchanged, so the next save sends this change again.
        console.error('Could not save planner data:', err)
        setSaveError(err)
        clearTimeout(timerRef.current)
        timerRef.current = setTimeout(save, RETRY_DELAY_MS)
      })
  }, [])

  useEffect(() => {
    syncRef.current = sync
    if (!sync.data || !canSaveRef.current) return
    clearTimeout(timerRef.current)
    timerRef.current = setTimeout(save, SAVE_DELAY_MS)
  }, [sync, save])

  useEffect(() => {
    window.addEventListener('beforeunload', flush)
    return () => {
      window.removeEventListener('beforeunload', flush)
      flush()
    }
  }, [flush])

  // ---- actions ----
  // Ids are made outside the state updaters so the updaters stay pure.
  const update = useCallback((fn) => {
    setSync((s) => (s.data ? { ...s, data: fn(s.data) } : s))
  }, [])

  const data = sync.data

  const actions = useMemo(
    () => ({
      // events (plans): { "YYYY-MM-DD": [{ id, text, color, time, reminder, done }] }
      addEvent(day, { text, color = '', time = '', reminder = null }) {
        const t = cleanTime(time)
        const event = {
          id: newId(),
          text,
          color,
          time: t,
          reminder: t ? cleanReminder(reminder) : null,
          done: false,
        }
        update((d) => ({
          ...d,
          events: { ...d.events, [day]: [...(d.events[day] ?? []), event] },
        }))
        return event.id
      },
      // A `date` in the patch that differs from `day` moves the plan to that day.
      updateEvent(day, id, { date, ...patch }) {
        const clean = { ...patch }
        if ('time' in clean) clean.time = cleanTime(clean.time)
        if ('reminder' in clean) clean.reminder = cleanReminder(clean.reminder)
        update((d) => {
          const list = d.events[day]
          const current = list?.find((e) => e.id === id)
          if (!current) return d
          const next = { ...current, ...clean, id }
          if (!next.time) next.reminder = null
          let events
          if (!date || date === day) {
            events = withDay(d.events, day, list.map((e) => (e.id === id ? next : e)))
          } else {
            events = withDay(d.events, day, removeById(list, id))
            events[date] = [...(events[date] ?? []), next]
          }
          return { ...d, events }
        })
      },
      removeEvent(day, id) {
        update((d) =>
          d.events[day] ? { ...d, events: withDay(d.events, day, removeById(d.events[day], id)) } : d,
        )
      },

      // todos: { "YYYY-MM-DD": [{ id, text, done }] }; an empty day is removed
      addTodo(day, text) {
        const todo = { id: newId(), text, done: false }
        update((d) => ({ ...d, todos: { ...d.todos, [day]: [...(d.todos[day] ?? []), todo] } }))
        return todo.id
      },
      updateTodo(day, id, patch) {
        update((d) => updateDayTodos(d, day, (list) => replaceById(list, id, patch)))
      },
      removeTodo(day, id) {
        update((d) => updateDayTodos(d, day, (list) => removeById(list, id)))
      },
      clearDoneTodos(day) {
        update((d) =>
          updateDayTodos(d, day, (list) => (list.some((t) => t.done) ? list.filter((t) => !t.done) : list)),
        )
      },

      // vocab: [{ id, word, category, thai, definition, example, usageThai,
      //           ipa, sayThai, learned, favorite, custom }]
      addVocab({
        word, category = 'daily', thai = '', definition = '', example = '',
        usageThai = '', ipa = '', sayThai = '',
      }) {
        const item = {
          id: newId(),
          ...cleanWordPatch({ word, category, thai, definition, example, usageThai, ipa, sayThai }),
          learned: false,
          favorite: false,
          custom: true,
        }
        update((d) => ({ ...d, vocab: [...d.vocab, item] }))
        return item.id
      },
      updateVocab(id, patch) {
        update((d) => ({ ...d, vocab: replaceById(d.vocab, id, cleanWordPatch(patch)) }))
      },
      removeVocab(id) {
        update((d) => ({ ...d, vocab: removeById(d.vocab, id) }))
      },

      // vocabDays: { "YYYY-MM-DD": [word snapshot] }. Keeps copies of the
      // words' text (not just ids); an empty list removes the day.
      setVocabDay(day, words) {
        const snapshot = snapshotWords(words)
        update((d) => ({ ...d, vocabDays: withDay(d.vocabDays, day, snapshot) }))
      },
      removeVocabDay(day) {
        update((d) => (d.vocabDays[day] ? { ...d, vocabDays: withDay(d.vocabDays, day, null) } : d))
      },

      // notes: { "YYYY-MM-DD": "text" }; an empty note is removed
      setNote(day, text) {
        update((d) => {
          const notes = { ...d.notes }
          if (text) notes[day] = text
          else delete notes[day]
          return { ...d, notes }
        })
      },

      // goals: [{ id, text, progress 0–100 }]
      addGoal(text) {
        const goal = { id: newId(), text, progress: 0 }
        update((d) => ({ ...d, goals: [...d.goals, goal] }))
        return goal.id
      },
      updateGoal(id, patch) {
        const clean =
          'progress' in patch ? { ...patch, progress: clampProgress(patch.progress) } : patch
        update((d) => ({ ...d, goals: replaceById(d.goals, id, clean) }))
      },
      removeGoal(id) {
        update((d) => ({ ...d, goals: removeById(d.goals, id) }))
      },

      // appearance: { theme, background: { pattern, color },
      //               characters: { <slot>: "pose:wave" | "img:<id>" },
      //               widgets: { <widget>: { tone, puppy, opacity } } }
      // `background` and `characters` merge; `widgets` merges per widget.
      updateAppearance(patch) {
        update((d) => {
          const a = d.appearance
          const next = { ...a, ...patch }
          if (patch.background) next.background = { ...a.background, ...patch.background }
          if (patch.characters) next.characters = { ...a.characters, ...patch.characters }
          if (patch.widgets) {
            next.widgets = { ...a.widgets }
            for (const [key, w] of Object.entries(patch.widgets)) {
              next.widgets[key] = { ...a.widgets[key], ...w }
            }
          }
          return { ...d, appearance: next }
        })
      },

      // images: [{ id, name, file }]. Electron's import names the file after
      // the id, so it passes one in; otherwise one is made here.
      addImage({ id = newId(), name = '', file }) {
        const image = { id, name, file }
        update((d) => ({ ...d, images: [...removeById(d.images, id), image] }))
        return id
      },
      // Every puppy slot that used the image falls back to its default pose.
      removeImage(id) {
        const ref = `img:${id}`
        update((d) => {
          const a = d.appearance
          const characters = Object.fromEntries(
            Object.entries(a.characters).filter(([, v]) => v !== ref),
          )
          const widgets = Object.fromEntries(
            Object.entries(a.widgets).map(([key, w]) => {
              if (w.puppy !== ref) return [key, w]
              const rest = { ...w }
              delete rest.puppy
              return [key, rest]
            }),
          )
          return { ...d, images: removeById(d.images, id), appearance: { ...a, characters, widgets } }
        })
      },

    }),
    [update],
  )

  return { data, loaded: data !== null, loadError, saveError, readOnly, actions }
}
