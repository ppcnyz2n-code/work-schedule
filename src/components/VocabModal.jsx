import { useEffect, useMemo, useRef, useState } from 'react'
import Modal from './Modal.jsx'

const FILTERS = [
  { key: 'all', label: 'All', test: () => true },
  { key: 'learned', label: 'Learned', test: (w) => w.learned },
  { key: 'custom', label: 'My words', test: (w) => w.custom },
]
const EMPTY_FORM = { word: '', thai: '', example: '' }

const norm = (s) => s.trim().toLocaleLowerCase()

/**
 * The word bank: every word, filterable (all / learned / custom) and
 * searchable. Tick to mark learned, ✏️ to edit, 🗑 to delete.
 *
 * Like DayModal, one form at the bottom adds a word or edits the one picked
 * with ✏️. Enter submits. Esc cancels an edit first, then closes.
 */
export default function VocabModal({ vocab = [], onAdd, onUpdate, onRemove, onClose }) {
  const wordRef = useRef(null)
  const listRef = useRef(null)
  const [filter, setFilter] = useState('all')
  const [query, setQuery] = useState('')
  const [editingId, setEditingId] = useState(null)
  const [form, setForm] = useState(EMPTY_FORM)
  const [flashId, setFlashId] = useState(null)

  // The word being edited was deleted: drop back to "add".
  if (editingId && !vocab.some((w) => w.id === editingId)) {
    setEditingId(null)
    setForm(EMPTY_FORM)
  }

  const counts = useMemo(
    () => Object.fromEntries(FILTERS.map((f) => [f.key, vocab.filter(f.test).length])),
    [vocab],
  )

  const shown = useMemo(() => {
    const test = FILTERS.find((f) => f.key === filter).test
    const q = norm(query)
    return vocab
      .filter((w) => test(w) && (!q || norm(w.word).includes(q) || w.thai.toLocaleLowerCase().includes(q)))
      .sort((a, b) => a.word.localeCompare(b.word, 'en', { sensitivity: 'base' }))
  }, [vocab, filter, query])

  // Bring a just-added or just-saved word into view and flash it.
  useEffect(() => {
    if (!flashId) return
    listRef.current?.querySelector(`[data-id="${CSS.escape(flashId)}"]`)?.scrollIntoView({ block: 'nearest' })
    const t = setTimeout(() => setFlashId(null), 1200)
    return () => clearTimeout(t)
  }, [flashId])

  const word = form.word.trim()
  const duplicate = word && vocab.some((w) => w.id !== editingId && norm(w.word) === norm(word))
  const canSubmit = word && !duplicate

  const setField = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }))

  const startEdit = (w) => {
    setEditingId(w.id)
    setForm({ word: w.word, thai: w.thai, example: w.example })
    wordRef.current?.focus()
  }

  const cancelEdit = () => {
    setEditingId(null)
    setForm(EMPTY_FORM)
    wordRef.current?.focus()
  }

  const submit = (e) => {
    e.preventDefault()
    if (!canSubmit) return
    const clean = { word, thai: form.thai.trim(), example: form.example.trim() }
    let id = editingId
    if (editingId) {
      onUpdate(editingId, clean)
      setEditingId(null)
    } else {
      id = onAdd(clean)
      // A new word is unlearned and custom: make sure the list can show it.
      if (filter === 'learned') setFilter('all')
      setQuery('')
    }
    setFlashId(id)
    setForm(EMPTY_FORM)
    wordRef.current?.focus()
  }

  return (
    <Modal
      title="Word bank"
      icon="📖"
      className="vocab-modal"
      initialFocusRef={wordRef}
      onClose={onClose}
      onEscape={editingId ? cancelEdit : onClose}
    >
      <div className="vocab-toolbar">
        <div className="pills" role="group" aria-label="Show">
          {FILTERS.map((f) => (
            <button key={f.key} type="button" className="pill" aria-pressed={filter === f.key}
              onClick={() => setFilter(f.key)}>
              {f.label} <span className="pill__count">{counts[f.key]}</span>
            </button>
          ))}
        </div>
        <input
          type="search"
          className="field vocab-toolbar__search"
          value={query}
          placeholder="Search…"
          aria-label="Search words"
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            // Esc clears the search first; a second Esc reaches the modal.
            if (e.key === 'Escape' && query) {
              e.preventDefault()
              e.stopPropagation()
              setQuery('')
            }
          }}
        />
      </div>

      {shown.length ? (
        <ul ref={listRef} className="item-list vocab-bank">
          {shown.map((w) => (
            <li
              key={w.id}
              data-id={w.id}
              className={`item vocab-row${w.learned ? ' is-learned' : ''}${w.id === editingId ? ' is-editing' : ''}${w.id === flashId ? ' is-flash' : ''}`}
            >
              <label className="check" title={w.learned ? 'Learned' : 'Mark as learned'}>
                <input type="checkbox" checked={w.learned}
                  onChange={(e) => onUpdate(w.id, { learned: e.target.checked })} />
                <span className="check__box" aria-hidden="true" />
                <span className="sr-only">Learned "{w.word}"</span>
              </label>
              <span className="vocab-row__text">
                <span className="vocab-row__word" lang="en">
                  {w.word}
                  {w.custom && <span className="badge">mine</span>}
                </span>
                {w.thai && <span className="vocab-row__thai" lang="th">{w.thai}</span>}
              </span>
              <span className="item__tools">
                <button type="button" className="icon-btn" onClick={() => startEdit(w)}
                  aria-label={`Edit "${w.word}"`} title="Edit">✏️</button>
                <button type="button" className="icon-btn icon-btn--danger" onClick={() => onRemove(w.id)}
                  aria-label={`Delete "${w.word}"`} title="Delete">🗑️</button>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="day-empty">
          {query ? 'No words match your search.' : filter === 'learned' ? 'No learned words yet. You can do it! 💪'
            : filter === 'custom' ? 'You have not added any words yet.' : 'No words yet. Add one below 🐾'}
        </p>
      )}

      <form className="modal-form vocab-form" onSubmit={submit}>
        <span className="modal-form__label">{editingId ? 'Edit word' : 'New word'}</span>
        <div className="vocab-form__grid">
          <label className="vocab-form__field">
            <span className="vocab-form__caption">English</span>
            <input ref={wordRef} className="field" value={form.word} maxLength={60} lang="en"
              placeholder="e.g. sparkle" autoComplete="off" onChange={setField('word')}
              aria-invalid={duplicate || undefined} aria-describedby={duplicate ? 'vocab-dupe' : undefined} />
          </label>
          <label className="vocab-form__field">
            <span className="vocab-form__caption">Thai</span>
            <input className="field" value={form.thai} maxLength={120} lang="th"
              placeholder="เช่น ส่องประกาย" autoComplete="off" onChange={setField('thai')} />
          </label>
          <label className="vocab-form__field vocab-form__field--wide">
            <span className="vocab-form__caption">Example</span>
            <input className="field" value={form.example} maxLength={200} lang="en"
              placeholder="e.g. Her eyes sparkle when she sees a puppy." autoComplete="off"
              onChange={setField('example')} />
          </label>
        </div>
        {duplicate && (
          <p id="vocab-dupe" className="form-hint" role="status">“{word}” is already in your word bank.</p>
        )}
        <div className="modal-form__actions">
          {editingId && <button type="button" className="btn" onClick={cancelEdit}>Cancel</button>}
          <button type="submit" className="btn btn--primary" disabled={!canSubmit}>
            {editingId ? 'Save' : 'Add'}
          </button>
        </div>
      </form>
    </Modal>
  )
}
