import { useRef, useState } from 'react'
import Panel from './Panel.jsx'
import AddForm from './AddForm.jsx'
import InlineInput from './InlineInput.jsx'

/**
 * To-do list: add, tick (strike-through), double-click or ✏️ to edit,
 * 🗑 to delete, and "Clear done" next to the count.
 */
export default function TodoPanel({ todos = [], disabled, onAdd, onUpdate, onRemove, onClearDone }) {
  const doneCount = todos.filter((t) => t.done).length

  return (
    <Panel
      title="To-do"
      icon="✅"
      tone="mint"
      puppy="raincoat"
      className="todo-panel"
    >
      <AddForm placeholder="Add a task…" label="Add task" onAdd={onAdd} disabled={disabled} />

      {todos.length === 0 ? (
        <p className="list-empty">Nothing to do yet. Enjoy the day! 🌸</p>
      ) : (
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
              <TodoItem key={t.id} todo={t} onUpdate={onUpdate} onRemove={onRemove} />
            ))}
          </ul>
        </>
      )}
    </Panel>
  )
}

function TodoItem({ todo, onUpdate, onRemove }) {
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
          onChange={(e) => onUpdate(todo.id, { done: e.target.checked })}
        />
        <span className="check__box" aria-hidden="true" />
        <span className="sr-only">{todo.text}</span>
      </label>

      {editing ? (
        <InlineInput initial={todo.text} label="Edit task" onDone={doneEditing} />
      ) : (
        <span className="item__text" onDoubleClick={() => setEditing(true)} title="Double-click to edit">
          {todo.text}
        </span>
      )}

      {!editing && (
        <span className="item__tools">
          <button ref={editBtnRef} type="button" className="icon-btn" aria-label={`Edit "${todo.text}"`}
            onClick={() => setEditing(true)}>
            ✏️
          </button>
          <button type="button" className="icon-btn icon-btn--danger" aria-label={`Delete "${todo.text}"`}
            onClick={() => onRemove(todo.id)}>
            🗑
          </button>
        </span>
      )}
    </li>
  )
}
