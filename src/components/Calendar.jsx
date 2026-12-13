import { useEffect, useMemo, useRef } from 'react'
import Panel from './Panel.jsx'
import Puppy from './Puppy.jsx'
import { Bow, CheerBubble, Flower, Heart } from './Deco.jsx'
import { eventColor } from '../data/eventColors.js'
import { reminderShort, sortPlans } from '../shared/reminders.js'
import {
  WEEKDAYS,
  addDaysToKey,
  addMonthsToKey,
  dateKey,
  longDate,
  monthCells,
  monthTitle,
  parseKey,
  shortDate,
} from '../utils/dates.js'

const KEY_STEPS = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }

/**
 * Month calendar, plus the plan list of the selected day.
 *
 * The month on screen is always the selected day's month: ‹ › move the
 * selection by a month (same day, clamped), so the month title, the highlighted
 * day and the plan list below can never disagree.
 *
 * Every plan is shown in full: chip text wraps, and a week row grows to fit
 * its busiest day (the grid scrolls when the month no longer fits), then
 * shrinks back when plans are removed or the window gets bigger.
 *
 * Click selects a day, double-click (or Enter) opens it, and double-clicking a
 * plan chip opens the day with that plan ready to edit. "＋ Plans" opens the
 * selected day ready to add.
 *
 * A day with tasks shows a "☑ done/total" badge and, under its plans, the
 * first unfinished task when the cell is wide enough (a CSS container query
 * hides that line in narrow cells). Rows size to their content, so the extra
 * line needs no measuring.
 *
 * Small dots mark a day with a note (yellow) and a day with saved vocab
 * words (lilac, 📖 in its tooltip).
 */
export default function Calendar({ today, selected, events, notes, todos, vocabDays = {}, onSelect, onOpen, onUpdatePlan, onRemovePlan }) {
  const sel = parseKey(selected)
  const view = { year: sel.getFullYear(), month: sel.getMonth() }
  const gridRef = useRef(null)
  const focusPending = useRef(false)

  const cells = useMemo(() => monthCells(view.year, view.month), [view.year, view.month])

  const select = (key) => onSelect(key)
  const shiftMonth = (delta) => select(addMonthsToKey(selected, delta))
  const goToday = () => select(today)

  // Keyboard: arrows move by day/week, PageUp/PageDown by month, Enter opens.
  const onGridKeyDown = (e) => {
    let next = null
    if (e.key in KEY_STEPS) next = addDaysToKey(selected, KEY_STEPS[e.key])
    else if (e.key === 'PageUp') next = addMonthsToKey(selected, -1)
    else if (e.key === 'PageDown') next = addMonthsToKey(selected, 1)
    else if (e.key === 'Home') next = addDaysToKey(selected, -parseKey(selected).getDay())
    else if (e.key === 'End') next = addDaysToKey(selected, 6 - parseKey(selected).getDay())
    else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      onOpen(selected)
      return
    }
    if (!next) return
    e.preventDefault()
    focusPending.current = true
    select(next)
  }

  // After a keyboard move, put focus on the newly selected cell.
  useEffect(() => {
    if (!focusPending.current) return
    focusPending.current = false
    gridRef.current?.querySelector(`[data-day="${selected}"]`)?.focus()
  }, [selected])

  // Roving tabindex: the selected day is always on screen.
  const tabStop = selected

  const weeks = []
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7))

  const dayPlans = sortPlans(events[selected])
  const doneCount = dayPlans.filter((p) => p.done).length

  return (
    <Panel
      className="calendar-panel"
      title={monthTitle(view.year, view.month)}
      icon="📅"
      actions={
        <>
          <div className="cal-nav">
            <button type="button" className="cal-nav__btn" onClick={() => shiftMonth(-1)}
              aria-label="Previous month" title="Previous month">‹</button>
            <button type="button" className="cal-nav__today" onClick={goToday}>Today</button>
            <button type="button" className="cal-nav__btn" onClick={() => shiftMonth(1)}
              aria-label="Next month" title="Next month">›</button>
          </div>
          <Bow size={30} />
        </>
      }
    >
      <div className="cal">
        <div className="calendar-hero">
          <Puppy pose="wave" size={64} />
          <CheerBubble>Have a pawsome day!</CheerBubble>
          <div className="calendar-hero__day">
            <span className="calendar-hero__date" data-testid="selected-label">
              {selected === today ? 'Today' : shortDate(selected)}
              <span className="calendar-hero__count">
                {dayPlans.length
                  ? ` · ${dayPlans.length} plan${dayPlans.length > 1 ? 's' : ''}` +
                    (doneCount ? ` (${doneCount} done)` : '')
                  : ''}
              </span>
            </span>
            <button type="button" className="btn btn--primary" onClick={() => onOpen(selected, null)}>
              ＋ Plans
            </button>
          </div>
        </div>

        <DayAgenda
          day={selected}
          plans={dayPlans}
          onEdit={(id) => onOpen(selected, id)}
          onUpdate={onUpdatePlan}
          onRemove={onRemovePlan}
        />

        <div
          className="cal-grid"
          role="grid"
          aria-label={monthTitle(view.year, view.month)}
          ref={gridRef}
          onKeyDown={onGridKeyDown}
        >
          <div className="cal-grid__row cal-grid__head" role="row">
            {WEEKDAYS.map((w, i) => (
              <div key={w} role="columnheader" className={`cal-weekday${i === 0 || i === 6 ? ' is-weekend' : ''}`}>
                {w}
              </div>
            ))}
          </div>

          {weeks.map((week) => (
            <div className="cal-grid__row" role="row" key={dateKey(week[0])}>
              {week.map((d) => {
                const key = dateKey(d)
                return (
                  <DayCell
                    key={key}
                    dayKey={key}
                    date={d}
                    outside={d.getMonth() !== view.month}
                    isToday={key === today}
                    isSelected={key === selected}
                    tabbable={key === tabStop}
                    dayEvents={events[key]}
                    dayTodos={todos[key]}
                    hasNote={Boolean(notes[key])}
                    hasWords={Boolean(vocabDays[key])}
                    onSelect={select}
                    onOpen={onOpen}
                  />
                )
              })}
            </div>
          ))}
        </div>
      </div>
      <Flower className="deco--corner deco--bl" size={26} />
      <Heart className="deco--corner deco--br" size={18} />
    </Panel>
  )
}

/** The selected day's plans: tick done, edit (opens the modal), delete. */
function DayAgenda({ day, plans, onEdit, onUpdate, onRemove }) {
  if (!plans.length) {
    return (
      <p className="agenda agenda--empty" aria-live="polite">
        No plans for {longDate(day)} yet. Tap <b>＋ Plans</b> to add one 🐾
      </p>
    )
  }
  return (
    <ul className="agenda" aria-label={`Plans for ${longDate(day)}`}>
      {plans.map((p) => {
        const c = eventColor(p.color)
        return (
          <li
            key={p.id}
            className={`agenda-item${p.done ? ' is-done' : ''}`}
            style={{ '--chip-bg': c.bg, '--chip-border': c.border }}
            onDoubleClick={() => onEdit(p.id)}
          >
            <label className="check" title={p.done ? 'Mark not done' : 'Mark done'}>
              <input
                type="checkbox"
                checked={p.done}
                onChange={() => onUpdate(day, p.id, { done: !p.done })}
                aria-label={`Done: ${p.text}`}
              />
              <span className="check__box" aria-hidden="true" />
            </label>
            <span className="plan-time">{p.time || 'All day'}</span>
            <span className="agenda-item__text" title={p.text}>{p.text}</span>
            {p.reminder !== null && (
              <span className="plan-bell" title={`Reminder: ${reminderShort(p.reminder)}`}>
                🔔<span className="plan-bell__label">{reminderShort(p.reminder)}</span>
              </span>
            )}
            <span className="agenda-item__tools">
              <button type="button" className="icon-btn" onClick={() => onEdit(p.id)}
                aria-label={`Edit "${p.text}"`} title="Edit">✏️</button>
              <button type="button" className="icon-btn icon-btn--danger" onClick={() => onRemove(day, p.id)}
                aria-label={`Delete "${p.text}"`} title="Delete">🗑️</button>
            </span>
          </li>
        )
      })}
    </ul>
  )
}

function DayCell({
  dayKey, date, outside, isToday, isSelected, tabbable, dayEvents, dayTodos, hasNote, hasWords,
  onSelect, onOpen,
}) {
  const plans = sortPlans(dayEvents)
  const n = plans.length
  const chipLabel = (p) => (p.time ? `${p.time} ${p.text}` : p.text)
  const tasks = dayTodos ?? []
  const tasksDone = tasks.filter((t) => t.done).length
  const nextTask = tasks.find((t) => !t.done)

  const label = [
    longDate(dayKey),
    isToday && 'today',
    n ? `${n} plan${n > 1 ? 's' : ''}` : 'no plans',
    tasks.length > 0 && `${tasksDone} of ${tasks.length} task${tasks.length > 1 ? 's' : ''} done`,
    hasNote && 'has a note',
    hasWords && 'has vocab words',
  ]
    .filter(Boolean)
    .join(', ')

  const cls = [
    'cal-day',
    outside && 'is-outside',
    isToday && 'is-today',
    isSelected && 'is-selected',
    (date.getDay() === 0 || date.getDay() === 6) && 'is-weekend',
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <div
      role="gridcell"
      className={cls}
      data-day={dayKey}
      tabIndex={tabbable ? 0 : -1}
      aria-selected={isSelected}
      aria-label={label}
      onClick={() => onSelect(dayKey)}
      onDoubleClick={() => onOpen(dayKey)}
    >
      <div className="cal-day__top">
        <span className="cal-day__num">{date.getDate()}</span>
        <span className="cal-day__marks">
          {tasks.length > 0 && (
            <span
              className={`cal-day__tasks${tasksDone === tasks.length ? ' is-all-done' : ''}`}
              title={`${tasksDone} of ${tasks.length} tasks done`}
              aria-hidden="true"
            >
              ☑ {tasksDone}/{tasks.length}
            </span>
          )}
          {hasNote && <span className="cal-day__note" title="Has a note" aria-hidden="true" />}
          {hasWords && <span className="cal-day__vocab" title="📖 Has vocab words" aria-hidden="true" />}
        </span>
      </div>
      <div className="cal-day__events" aria-hidden="true">
        {plans.map((ev) => {
          const c = eventColor(ev.color)
          return (
            <span
              key={ev.id}
              className={`cal-chip${ev.done ? ' is-done' : ''}`}
              style={{ '--chip-bg': c.bg, '--chip-border': c.border }}
              title={chipLabel(ev) + (ev.done ? ' (done)' : '')}
              onDoubleClick={(e) => {
                e.stopPropagation()
                onOpen(dayKey, ev.id)
              }}
            >
              {ev.time && <b className="cal-chip__time">{ev.time}</b>}
              {ev.text}
            </span>
          )
        })}
      </div>
      {nextTask && (
        <span className="cal-day__task" title={`Next task: ${nextTask.text}`} aria-hidden="true">
          {nextTask.text}
        </span>
      )}
    </div>
  )
}
