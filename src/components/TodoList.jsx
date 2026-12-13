import { useRef, useState } from 'react'
import InlineInput from './InlineInput.jsx'

/**
 * One day's tasks: "N of M done" with "Clear done", then the rows (tick,
 * double-click or ✏️ to edit, 🗑 to delete). Used by the To-do panel and the
 * day modal, so both edit a day's tasks the same way.
 *
 * Every callback gets the task's id only; the parent has already bound the day.
 */
export default function TodoList({ todos, disabled, empty, onUpdate, onRemove, onClearDone }) {
  const doneCount = todos.filter((t) => t.done).length

  if (todos.length === 0) return <p className="list-empty">{empty}</p>

  return (
    <>
      {/* "Clear done" lives here, not in the header, where the peeking puppy sits. */}
      <div className="list-count">
        <span>
          {doneCount} of {todos.length} done
        </span>
        <button
          type="button"
          className="btn btn--small"
          disabled={disabled || doneCount === 0}
          onClick={onClearDone}
          title="Remove the finished tasks"
        >
          Clear done{doneCount ? ` (${doneCount})` : ''}
        </button>
      </div>
      <ul className="item-list">
        {todos.map((t) => (
          <TodoItem key={t.id} todo={t} disabled={disabled} onUpdate={onUpdate} onRemove={onRemove} />
        ))}
      </ul>
    </>
  )
}

function TodoItem({ todo, disabled, onUpdate, onRemove }) {
  const [editing, setEditing] = useState(false)
  const editBtnRef = useRef(null)

  const doneEditing = (text, { byKey }) => {
    setEditing(false)
    if (text) onUpdate(todo.id, { text })
    if (byKey) requestAnimationFrame(() => editBtnRef.current?.focus())
  }

  return (
    <li className={`item todo-item${todo.done ? ' is-done' : ''}`}>
      <label className="check">
        <input
          type="checkbox"
          checked={todo.done}
          disabled={disabled}
          onChange={(e) => onUpdate(todo.id, { done: e.target.checked })}
        />
        <span className="check__box" aria-hidden="true" />
        <span className="sr-only">{todo.text}</span>
      </label>

      {editing ? (
        <InlineInput initial={todo.text} label="Edit task" onDone={doneEditing} />
      ) : (
        <span className="item__text" onDoubleClick={() => !disabled && setEditing(true)}
          title="Double-click to edit">
          {todo.text}
        </span>
      )}

      {!editing && (
        <span className="item__tools">
          <button ref={editBtnRef} type="button" className="icon-btn" aria-label={`Edit "${todo.text}"`}
            disabled={disabled} onClick={() => setEditing(true)}>
            ✏️
          </button>
          <button type="button" className="icon-btn icon-btn--danger" aria-label={`Delete "${todo.text}"`}
            disabled={disabled} onClick={() => onRemove(todo.id)}>
            🗑
          </button>
        </span>
      )}
    </li>
  )
}
