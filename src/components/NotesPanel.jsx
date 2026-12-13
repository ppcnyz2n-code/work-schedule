import { useId } from 'react'
import Panel from './Panel.jsx'
import { longDate } from '../utils/dates.js'

const countWords = (text) => (text.trim() ? text.trim().split(/\s+/).length : 0)

/**
 * Journal for the day selected on the calendar, on lined paper.
 *
 * Every keystroke goes straight to the store, which saves 400 ms after the
 * last change (and on close), so there is no draft that could be lost.
 * Clearing the text removes the note, and the calendar's dot with it.
 */
export default function NotesPanel({ day, today, text = '', disabled, onChange }) {
  const id = useId()
  const words = countWords(text)

  return (
    <Panel title="Notes" icon="📝" tone="yellow" puppy="cap" className="notes-panel">
      <label className="notes-date" htmlFor={id}>
        {day === today && <span className="notes-date__today">Today</span>}
        {longDate(day)}
      </label>

      <textarea
        id={id}
        className="notes-paper"
        value={text}
        onChange={(e) => onChange(day, e.target.value)}
        disabled={disabled}
        placeholder={day === today ? 'How was your day? 🐾' : 'Write a note for this day…'}
        spellCheck
      />

      <p className="notes-foot">
        {text ? `${words} word${words === 1 ? '' : 's'} · saved automatically` : 'Saved automatically'}
      </p>
    </Panel>
  )
}
