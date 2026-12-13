import { useRef, useState } from 'react'
import Panel from './Panel.jsx'
import AddForm from './AddForm.jsx'
import InlineInput from './InlineInput.jsx'

const STEP = 10
const SNAP = 5 // click-to-set snaps to 5 %

/**
 * Goals with a progress bar: −10 / +10 buttons, click or drag the bar to set
 * it, or use the keyboard on the bar (arrows ±5, PageUp/PageDown ±10, Home/End).
 * A goal at 100 % gets ✨.
 */
export default function GoalsPanel({ goals = [], disabled, onAdd, onUpdate, onRemove }) {
  return (
    <Panel title="Goals" icon="🎯" tone="peach" puppy="sleep" className="goals-panel">
      <AddForm placeholder="Add a goal…" label="Add goal" onAdd={onAdd} disabled={disabled} />

      {goals.length === 0 ? (
        <p className="list-empty">No goals yet. Dream big! ⭐</p>
      ) : (
        <ul className="item-list goal-list">
          {goals.map((g) => (
            <GoalItem key={g.id} goal={g} onUpdate={onUpdate} onRemove={onRemove} />
          ))}
        </ul>
      )}
    </Panel>
  )
}

function GoalItem({ goal, onUpdate, onRemove }) {
  const [editing, setEditing] = useState(false)
  const editBtnRef = useRef(null)
  const done = goal.progress >= 100

  const setProgress = (progress) => {
    const clamped = Math.min(100, Math.max(0, progress))
    if (clamped !== goal.progress) onUpdate(goal.id, { progress: clamped })
  }

  const doneEditing = (text, { byKey }) => {
    setEditing(false)
    if (text) onUpdate(goal.id, { text })
    if (byKey) requestAnimationFrame(() => editBtnRef.current?.focus())
  }

  return (
    <li className={`item goal-item${done ? ' is-complete' : ''}`}>
      <div className="goal-item__row">
        {editing ? (
          <InlineInput initial={goal.text} label="Edit goal" onDone={doneEditing} />
        ) : (
          <span className="item__text" onDoubleClick={() => setEditing(true)} title="Double-click to edit">
            {done && <span className="goal-item__sparkle" aria-hidden="true">✨ </span>}
            {goal.text}
          </span>
        )}
        {!editing && (
          <span className="item__tools">
            <button ref={editBtnRef} type="button" className="icon-btn" aria-label={`Edit "${goal.text}"`}
              onClick={() => setEditing(true)}>
              ✏️
            </button>
            <button type="button" className="icon-btn icon-btn--danger" aria-label={`Delete "${goal.text}"`}
              onClick={() => onRemove(goal.id)}>
              🗑
            </button>
          </span>
        )}
      </div>

      <div className="goal-item__progress">
        <button type="button" className="step-btn" aria-label={`${goal.text}: minus ${STEP}%`}
          disabled={goal.progress <= 0} onClick={() => setProgress(goal.progress - STEP)}>
          −10
        </button>
        <ProgressBar label={goal.text} value={goal.progress} onChange={setProgress} />
        <button type="button" className="step-btn" aria-label={`${goal.text}: plus ${STEP}%`}
          disabled={goal.progress >= 100} onClick={() => setProgress(goal.progress + STEP)}>
          +10
        </button>
        <span className="goal-item__pct" aria-hidden="true">
          {goal.progress}%
        </span>
      </div>
    </li>
  )
}

function ProgressBar({ label, value, onChange }) {
  const dragging = useRef(false)

  const valueAt = (e) => {
    const rect = e.currentTarget.getBoundingClientRect()
    const ratio = rect.width ? (e.clientX - rect.left) / rect.width : 0
    return Math.round((Math.min(1, Math.max(0, ratio)) * 100) / SNAP) * SNAP
  }

  const onKeyDown = (e) => {
    const next = {
      ArrowRight: value + SNAP,
      ArrowUp: value + SNAP,
      ArrowLeft: value - SNAP,
      ArrowDown: value - SNAP,
      PageUp: value + STEP,
      PageDown: value - STEP,
      Home: 0,
      End: 100,
    }[e.key]
    if (next === undefined) return
    e.preventDefault()
    onChange(next)
  }

  return (
    <div
      className="progress"
      role="slider"
      tabIndex={0}
      aria-label={`${label} progress`}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={value}
      aria-valuetext={`${value}%`}
      title="Click or drag to set"
      onKeyDown={onKeyDown}
      onPointerDown={(e) => {
        if (e.button !== 0) return
        dragging.current = true
        e.currentTarget.setPointerCapture(e.pointerId)
        onChange(valueAt(e))
      }}
      onPointerMove={(e) => {
        if (dragging.current) onChange(valueAt(e))
      }}
      onPointerUp={() => (dragging.current = false)}
      onPointerCancel={() => (dragging.current = false)}
    >
      <div className="progress__fill" style={{ width: `${value}%` }} />
    </div>
  )
}
