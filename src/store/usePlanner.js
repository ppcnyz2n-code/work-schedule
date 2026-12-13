import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { loadData, saveData, saveDataSync } from './storage.js'
import { createDefaultData, newId, normalizeData } from './schema.js'
import { cleanReminder, cleanTime } from '../shared/reminders.js'

const SAVE_DELAY_MS = 400

const replaceById = (list, id, patch) =>
  list.map((item) => (item.id === id ? { ...item, ...patch, id } : item))
const removeById = (list, id) => list.filter((item) => item.id !== id)
const clampProgress = (v) => Math.min(100, Math.max(0, Math.round(Number(v) || 0)))

/**
 * The planner's single source of truth.
 *
 * - Loads once on mount (`loaded` is false until then; `data` is null).
 * - Saves 400 ms after the last change, and right away on `beforeunload`.
 * - If loading fails, the app runs on defaults but never saves, so a
 *   temporary read error can't wipe the real file (`loadError` is set).
 */
export function usePlanner() {
  const [data, setData] = useState(null)
  const [loadError, setLoadError] = useState(null)
  const [saveError, setSaveError] = useState(null)

  const dataRef = useRef(null) // latest data, for the unload flush
  const loadedRef = useRef(null) // the object we loaded; no need to save it back
  const pendingRef = useRef(false) // a change has not been saved yet
  const timerRef = useRef(null)
  const canSaveRef = useRef(false)

  // ---- load once ----
  useEffect(() => {
    let cancelled = false
    loadData()
      .then((raw) => {
        if (cancelled) return
        const initial = normalizeData(raw)
        loadedRef.current = initial
        canSaveRef.current = true
        setData(initial)
      })
      .catch((err) => {
        if (cancelled) return
        console.error('Could not load planner data:', err)
        const initial = createDefaultData()
        loadedRef.current = initial
        setLoadError(err)
        setData(initial)
      })
    return () => {
      cancelled = true
    }
  }, [])

  // ---- save ----
  const flush = useCallback(() => {
    clearTimeout(timerRef.current)
    if (!pendingRef.current || !canSaveRef.current || !dataRef.current) return
    pendingRef.current = false
    if (!saveDataSync(dataRef.current)) pendingRef.current = true
  }, [])

  useEffect(() => {
    dataRef.current = data
    if (!data || data === loadedRef.current || !canSaveRef.current) return
    pendingRef.current = true
    timerRef.current = setTimeout(() => {
      pendingRef.current = false
      saveData(data)
        .then(() => setSaveError(null))
        .catch((err) => {
          console.error('Could not save planner data:', err)
          // Only retry on unload if nothing newer has been queued since.
          if (dataRef.current === data) pendingRef.current = true
          setSaveError(err)
        })
    }, SAVE_DELAY_MS)
    return () => clearTimeout(timerRef.current)
  }, [data])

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
    setData((prev) => (prev ? fn(prev) : prev))
  }, [])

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
          const events = { ...d.events }
          if (!date || date === day) {
            events[day] = list.map((e) => (e.id === id ? next : e))
          } else {
            const rest = removeById(list, id)
            if (rest.length) events[day] = rest
            else delete events[day]
            events[date] = [...(events[date] ?? []), next]
          }
          return { ...d, events }
        })
      },
      removeEvent(day, id) {
        update((d) => {
          if (!d.events[day]) return d
          const events = { ...d.events }
          const rest = removeById(events[day], id)
          if (rest.length) events[day] = rest
          else delete events[day]
          return { ...d, events }
        })
      },

      // todos: [{ id, text, done }]
      addTodo(text) {
        const todo = { id: newId(), text, done: false }
        update((d) => ({ ...d, todos: [...d.todos, todo] }))
        return todo.id
      },
      updateTodo(id, patch) {
        update((d) => ({ ...d, todos: replaceById(d.todos, id, patch) }))
      },
      removeTodo(id) {
        update((d) => ({ ...d, todos: removeById(d.todos, id) }))
      },
      clearDoneTodos() {
        update((d) => ({ ...d, todos: d.todos.filter((t) => !t.done) }))
      },

      // vocab: [{ id, word, thai, example, learned, custom }]
      addVocab({ word, thai = '', example = '' }) {
        const item = { id: newId(), word, thai, example, learned: false, custom: true }
        update((d) => ({ ...d, vocab: [...d.vocab, item] }))
        return item.id
      },
      updateVocab(id, patch) {
        update((d) => ({ ...d, vocab: replaceById(d.vocab, id, patch) }))
      },
      removeVocab(id) {
        update((d) => ({ ...d, vocab: removeById(d.vocab, id) }))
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

      // settings: { alwaysOnTop, openAtLogin }
      updateSettings(patch) {
        update((d) => ({ ...d, settings: { ...d.settings, ...patch } }))
      },
    }),
    [update],
  )

  return { data, loaded: data !== null, loadError, saveError, actions }
}
