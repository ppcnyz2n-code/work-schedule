import Panel from './Panel.jsx'
import AddForm from './AddForm.jsx'
import DayNav from './DayNav.jsx'
import TodoList from './TodoList.jsx'

/**
 * The selected day's to-do list, with its own ‹ date › header so it still
 * works without the calendar. Every action is bound to the shown day, so a
 * task can never land on (or be cleared from) another day.
 */
export default function TodoPanel({
  day, today, todos = [], disabled, onDayChange, onAdd, onUpdate, onRemove, onClearDone,
}) {
  return (
    <Panel title="To-do" icon="✅" tone="mint" puppy="raincoat" className="todo-panel">
      <DayNav day={day} today={today} onChange={onDayChange} />

      <AddForm
        placeholder={day === today ? 'Add a task for today…' : 'Add a task for this day…'}
        label="Add task"
        onAdd={(text) => onAdd(day, text)}
        disabled={disabled}
      />

      {/* Keyed by day: an open edit or a focused row never carries over to another day. */}
      <TodoList
        key={day}
        todos={todos}
        disabled={disabled}
        empty={day === today ? 'Nothing to do yet. Enjoy the day! 🌸' : 'No tasks for this day 🌸'}
        onUpdate={(id, patch) => onUpdate(day, id, patch)}
        onRemove={(id) => onRemove(day, id)}
        onClearDone={() => onClearDone(day)}
      />
    </Panel>
  )
}
