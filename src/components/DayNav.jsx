import { addDaysToKey, longDate, shortDate } from '../utils/dates.js'

/**
 * "‹ Sun, Dec 13 ›" header for a panel that shows one day. ‹ › move by a day,
 * and when another day is shown a "Today" button jumps back. The day is the
 * app's shared selected day, so the calendar follows.
 */
export default function DayNav({ day, today, onChange, className = '' }) {
  const isToday = day === today
  return (
    <div className={`day-nav ${className}`.trim()}>
      <button type="button" className="cal-nav__btn" onClick={() => onChange(addDaysToKey(day, -1))}
        aria-label="Previous day" title="Previous day">‹</button>
      <span className="day-nav__label" title={longDate(day)} aria-live="polite">
        {isToday && <span className="day-nav__today">Today</span>}
        <span className="sr-only">{longDate(day)}</span>
        <span aria-hidden="true">{shortDate(day)}</span>
      </span>
      <button type="button" className="cal-nav__btn" onClick={() => onChange(addDaysToKey(day, 1))}
        aria-label="Next day" title="Next day">›</button>
      {!isToday && (
        <button type="button" className="day-nav__back" onClick={() => onChange(today)}
          title="Go to today">
          Today
        </button>
      )}
    </div>
  )
}
