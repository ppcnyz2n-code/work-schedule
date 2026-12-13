import { useId, useRef, useState } from 'react'
import Modal from './Modal.jsx'
import AddForm from './AddForm.jsx'
import TodoList from './TodoList.jsx'
import { DEFAULT_EVENT_COLOR, EVENT_COLORS, eventColor } from '../data/eventColors.js'
import { longDate } from '../utils/dates.js'
import { REMINDER_OPTIONS, reminderShort, sortPlans } from '../shared/reminders.js'

const MAX_LEN = 200
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/

const blankForm = (day) => ({ text: '', date: day, time: '', reminder: null, color: DEFAULT_EVENT_COLOR })
const formFor = (day, ev) => ({
  text: ev.text,
  date: day,
  time: ev.time ?? '',
  reminder: ev.reminder ?? null,
  color: eventColor(ev.color).key,
})

/**
 * The plans for one day (always the day selected on the calendar): tick done,
 * edit, delete, and one form that adds a plan or edits the one picked with ✏️.
 *
 * A plan has a title, a date, an optional time and an optional reminder (which
 * needs a time). Saving with another date moves the plan there, and the
 * calendar follows it, so the modal then shows that day.
 *
 * Next to the plans is the same day's task list (add, tick, edit, delete,
 * clear done), so a day's plans and tasks are edited in one place. On narrow
 * windows the two sections stack.
 *
 * Enter submits. Esc cancels an edit first, then closes the modal.
 */
export default function DayModal({
  day, events = [], initialEditId, onAdd, onUpdate, onRemove, onClose, onWantNotifications,
  todos = [], onAddTodo, onUpdateTodo, onRemoveTodo, onClearDoneTodos,
}) {
  const inputRef = useRef(null)
  const idBase = useId()
  const plans = sortPlans(events)

  const initial = events.find((e) => e.id === initialEditId)
  const [editing, setEditing] = useState(initial ? { day, id: initial.id } : null)
  const [form, setForm] = useState(() => (initial ? formFor(day, initial) : blankForm(day)))

  // The plan being edited was deleted (or moved away): drop back to "add".
  if (editing && !(editing.day === day && events.some((e) => e.id === editing.id))) {
    setEditing(null)
    setForm(blankForm(day))
  }
  // The calendar moved to another day while adding: a new plan defaults to it.
  const [seenDay, setSeenDay] = useState(day)
  if (seenDay !== day) {
    setSeenDay(day)
    if (!editing) setForm((f) => ({ ...f, date: day }))
  }

  const set = (patch) => setForm((f) => ({ ...f, ...patch }))

  const startEdit = (ev) => {
    setEditing({ day, id: ev.id })
    setForm(formFor(day, ev))
    inputRef.current?.focus()
  }

  const cancelEdit = () => {
    setEditing(null)
    setForm(blankForm(day))
    inputRef.current?.focus()
  }

  const dateOk = DAY_RE.test(form.date)
  const canSave = Boolean(form.text.trim()) && dateOk

  const submit = (e) => {
    e.preventDefault()
    if (!canSave) return
    const values = {
      text: form.text.trim(),
      color: form.color,
      time: form.time,
      reminder: form.time ? form.reminder : null,
    }
    if (values.reminder !== null) onWantNotifications?.()
    if (editing) {
      onUpdate(editing.day, editing.id, { ...values, date: form.date })
    } else {
      onAdd(form.date, values)
    }
    setEditing(null)
    setForm(blankForm(form.date))
    inputRef.current?.focus()
  }

  return (
    <Modal
      title={longDate(day)}
      icon="🗓️"
      className="day-modal"
      initialFocusRef={inputRef}
      onClose={onClose}
      onEscape={editing ? cancelEdit : onClose}
    >
      <div className="day-modal__cols">
        <section className="day-modal__col day-modal__plans" aria-labelledby={`${idBase}-plans`}>
          <h3 className="day-modal__heading" id={`${idBase}-plans`}>
            <span aria-hidden="true">📌</span> Plans
          </h3>
          {plans.length ? (
            <ul className="day-events">
              {plans.map((ev) => {
                const c = eventColor(ev.color)
                return (
                  <li
                    key={ev.id}
                    className={`day-event${ev.id === editing?.id ? ' is-editing' : ''}${ev.done ? ' is-done' : ''}`}
                    style={{ '--chip-bg': c.bg, '--chip-border': c.border }}
                  >
                    <label className="check" title={ev.done ? 'Mark not done' : 'Mark done'}>
                      <input
                        type="checkbox"
                        checked={ev.done}
                        onChange={() => onUpdate(day, ev.id, { done: !ev.done })}
                        aria-label={`Done: ${ev.text}`}
                      />
                      <span className="check__box" aria-hidden="true" />
                    </label>
                    <span className="plan-time">{ev.time || 'All day'}</span>
                    <span className="day-event__text">{ev.text}</span>
                    {ev.reminder !== null && (
                      <span className="plan-bell" title={`Reminder: ${reminderShort(ev.reminder)}`}>
                        🔔<span className="sr-only">Reminder {reminderShort(ev.reminder)}</span>
                      </span>
                    )}
                    <button type="button" className="icon-btn" onClick={() => startEdit(ev)}
                      aria-label={`Edit "${ev.text}"`} title="Edit">✏️</button>
                    <button type="button" className="icon-btn icon-btn--danger" onClick={() => onRemove(day, ev.id)}
                      aria-label={`Delete "${ev.text}"`} title="Delete">🗑️</button>
                  </li>
                )
              })}
            </ul>
          ) : (
            <p className="day-empty">No plans yet. Add one below 🐾</p>
          )}
    
          <form className="modal-form plan-form" onSubmit={submit}>
            <label className="modal-form__label" htmlFor="plan-title">
              {editing ? 'Edit plan' : 'New plan'}
            </label>
            <input
              id="plan-title"
              ref={inputRef}
              className="field"
              value={form.text}
              maxLength={MAX_LEN}
              placeholder="e.g. Coffee with Mint ☕"
              autoComplete="off"
              onChange={(e) => set({ text: e.target.value })}
            />
    
            <div className="plan-form__grid">
              <label className="plan-form__field">
                <span className="plan-form__caption">Date</span>
                <input
                  type="date"
                  className="field"
                  value={form.date}
                  required
                  aria-invalid={!dateOk}
                  onChange={(e) => set({ date: e.target.value })}
                />
              </label>
              <label className="plan-form__field">
                <span className="plan-form__caption">Time</span>
                <span className="plan-form__time">
                  <input
                    type="time"
                    className="field"
                    value={form.time}
                    onChange={(e) => set({ time: e.target.value })}
                  />
                  {form.time && (
                    <button type="button" className="icon-btn" title="No time (all day)"
                      aria-label="Clear time" onClick={() => set({ time: '' })}>✕</button>
                  )}
                </span>
              </label>
              <label className="plan-form__field">
                <span className="plan-form__caption">Reminder</span>
                <select
                  className="field"
                  value={form.time && form.reminder !== null ? String(form.reminder) : ''}
                  disabled={!form.time}
                  onChange={(e) => set({ reminder: e.target.value === '' ? null : Number(e.target.value) })}
                >
                  {REMINDER_OPTIONS.map((o) => (
                    <option key={String(o.value)} value={o.value === null ? '' : String(o.value)}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {!form.time && <p className="form-hint form-hint--soft">Set a time to get a reminder 🔔</p>}
    
            <fieldset className="swatches">
              <legend className="sr-only">Color</legend>
              {EVENT_COLORS.map((c) => (
                <label key={c.key} className="swatch" title={c.label}
                  style={{ '--chip-bg': c.bg, '--chip-border': c.border }}>
                  <input
                    type="radio"
                    name="event-color"
                    value={c.key}
                    checked={form.color === c.key}
                    onChange={() => set({ color: c.key })}
                  />
                  <span className="swatch__dot" aria-hidden="true" />
                  <span className="sr-only">{c.label}</span>
                </label>
              ))}
            </fieldset>
    
            <div className="modal-form__actions">
              {editing && (
                <button type="button" className="btn" onClick={cancelEdit}>Cancel</button>
              )}
              <button type="submit" className="btn btn--primary" disabled={!canSave}>
                {editing ? 'Save' : 'Add plan'}
              </button>
            </div>
          </form>
        </section>

        <section className="day-modal__col day-modal__tasks" aria-labelledby={`${idBase}-tasks`}>
          <h3 className="day-modal__heading" id={`${idBase}-tasks`}>
            <span aria-hidden="true">☑</span> Tasks
          </h3>
          <AddForm placeholder="Add a task…" label="Add task" onAdd={(text) => onAddTodo(day, text)} />
          {/* Keyed by day: a moved plan can switch the day, and an open edit must not follow. */}
          <TodoList
            key={day}
            todos={todos}
            empty="No tasks for this day 🌸"
            onUpdate={(id, patch) => onUpdateTodo(day, id, patch)}
            onRemove={(id) => onRemoveTodo(day, id)}
            onClearDone={() => onClearDoneTodos(day)}
          />
        </section>
      </div>
    </Modal>
  )
}
