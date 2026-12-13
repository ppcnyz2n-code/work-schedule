import { useEffect, useMemo, useRef, useState } from 'react'
import Modal from './Modal.jsx'
import { VOCAB_CATEGORIES } from '../data/vocabBank.js'
import { CATEGORY_TAGS, matchesQuery } from '../utils/vocab.js'
import { longDate } from '../utils/dates.js'

const FILTERS = [
  { key: 'all', label: 'All', test: () => true },
  { key: 'learned', label: 'Learned', test: (w) => w.learned },
  { key: 'favorite', label: '⭐ Favorites', test: (w) => w.favorite },
  { key: 'custom', label: 'My words', test: (w) => w.custom },
]
const CATEGORY_PILLS = [{ key: 'all', label: 'All' }, ...Object.keys(VOCAB_CATEGORIES).map((key) => ({
  key, label: CATEGORY_TAGS[key],
}))]
const EMPTY_FORM = {
  word: '', category: 'daily', thai: '', ipa: '', sayThai: '', definition: '', example: '', usageThai: '',
}
const FORM_KEYS = Object.keys(EMPTY_FORM)

const norm = (s) => s.trim().toLocaleLowerCase()
/** "əˈdʒɛndə" → "/əˈdʒɛndə/": the bank writes IPA between slashes. */
const cleanIpa = (s) => {
  const t = s.trim().replace(/^\/+|\/+$/g, '').trim()
  return t ? `/${t}/` : ''
}

/** Esc inside a search box clears it first; a second Esc reaches the modal. */
const clearOnEscape = (query, setQuery) => (e) => {
  if (e.key === 'Escape' && query) {
    e.preventDefault()
    e.stopPropagation()
    setQuery('')
  }
}

/**
 * "Word bank & history", with two tabs:
 *
 * - Bank: every word, by category and filter (all / learned / favorites /
 *   mine), searchable in English, Thai and the definition. Tick learned, ⭐,
 *   ✏️ to edit (all fields), 🗑 to delete. "＋ New word" opens the form.
 * - History: the days before today that have saved words, newest first,
 *   searchable. ✓ and ⭐ change the bank word; a day's words can be deleted
 *   (after a confirm), and "Show" opens that day in the Vocab panel.
 *
 * Esc cancels the innermost thing first (an edit, a pending delete), then
 * closes.
 */
export default function VocabModal({
  vocab = [], vocabDays = {}, today, onAdd, onUpdate, onRemove, onRemoveDay, onShowDay, onClose,
}) {
  const [tab, setTab] = useState('bank')
  const searchRef = useRef(null)
  // The open tab puts a "cancel" here while it has something Esc should undo.
  const escapeRef = useRef(null)

  return (
    <Modal
      title="Word bank & history"
      icon="📖"
      className="vocab-modal"
      initialFocusRef={searchRef}
      onClose={onClose}
      onEscape={() => (escapeRef.current ? escapeRef.current() : onClose())}
    >
      <div className="tabs" role="tablist" aria-label="Word bank sections">
        {[
          ['bank', 'Word bank'],
          ['history', 'History'],
        ].map(([key, label]) => (
          <button key={key} type="button" role="tab" id={`vocab-tab-${key}`} className="tab"
            aria-selected={tab === key} aria-controls={`vocab-panel-${key}`}
            onClick={() => setTab(key)}>
            {label}
          </button>
        ))}
      </div>

      <div className="vocab-tab" role="tabpanel" id={`vocab-panel-${tab}`} aria-labelledby={`vocab-tab-${tab}`}>
        {tab === 'bank' ? (
          <BankTab vocab={vocab} searchRef={searchRef} escapeRef={escapeRef}
            onAdd={onAdd} onUpdate={onUpdate} onRemove={onRemove} />
        ) : (
          <HistoryTab vocab={vocab} vocabDays={vocabDays} today={today} escapeRef={escapeRef}
            onUpdate={onUpdate} onRemoveDay={onRemoveDay} onShowDay={onShowDay} />
        )}
      </div>
    </Modal>
  )
}

// ---------- Bank tab ----------

function BankTab({ vocab, searchRef, escapeRef, onAdd, onUpdate, onRemove }) {
  const wordRef = useRef(null)
  const listRef = useRef(null)
  const [category, setCategory] = useState('all')
  const [filter, setFilter] = useState('all')
  const [query, setQuery] = useState('')
  const [formOpen, setFormOpen] = useState(false)
  const [editingId, setEditingId] = useState(null)
  const [form, setForm] = useState(EMPTY_FORM)
  const [flashId, setFlashId] = useState(null)
  const focusWordRef = useRef(false) // focus the form's first field after the next render

  // The word being edited was deleted: close the form.
  if (editingId && !vocab.some((w) => w.id === editingId)) {
    setEditingId(null)
    setForm(EMPTY_FORM)
    setFormOpen(false)
  }

  const inCategory = useMemo(
    () => (category === 'all' ? vocab : vocab.filter((w) => w.category === category)),
    [vocab, category],
  )
  const counts = useMemo(
    () => Object.fromEntries(FILTERS.map((f) => [f.key, inCategory.filter(f.test).length])),
    [inCategory],
  )
  const shown = useMemo(() => {
    const test = FILTERS.find((f) => f.key === filter).test
    return inCategory
      .filter((w) => test(w) && matchesQuery(w, query))
      .sort((a, b) => a.word.localeCompare(b.word, 'en', { sensitivity: 'base' }))
  }, [inCategory, filter, query])

  // Bring a just-added or just-saved word into view and flash it.
  useEffect(() => {
    if (!flashId) return
    listRef.current?.querySelector(`[data-id="${CSS.escape(flashId)}"]`)?.scrollIntoView({ block: 'nearest' })
    const t = setTimeout(() => setFlashId(null), 1200)
    return () => clearTimeout(t)
  }, [flashId])

  // Focus the form's first field once it is on screen.
  useEffect(() => {
    if (!focusWordRef.current) return
    focusWordRef.current = false
    wordRef.current?.focus()
  })

  const closeForm = () => {
    setEditingId(null)
    setForm(EMPTY_FORM)
    setFormOpen(false)
    searchRef.current?.focus()
  }

  // Esc closes an open form (dropping an edit) before it closes the modal.
  useEffect(() => {
    escapeRef.current = formOpen ? closeForm : null
    return () => {
      escapeRef.current = null
    }
  })

  const word = form.word.trim()
  const duplicate = word && vocab.some((w) => w.id !== editingId && norm(w.word) === norm(word))
  const canSubmit = word && !duplicate

  const setField = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }))

  const openNew = () => {
    setEditingId(null)
    setForm({ ...EMPTY_FORM, category: category === 'all' ? 'daily' : category })
    setFormOpen(true)
    focusWordRef.current = true
  }

  const startEdit = (w) => {
    setEditingId(w.id)
    setForm(Object.fromEntries(FORM_KEYS.map((k) => [k, w[k] ?? ''])))
    setFormOpen(true)
    focusWordRef.current = true
  }

  const submit = (e) => {
    e.preventDefault()
    if (!canSubmit) return
    const clean = Object.fromEntries(FORM_KEYS.map((k) => [k, form[k].trim()]))
    clean.word = word
    clean.ipa = cleanIpa(form.ipa)
    let id = editingId
    if (editingId) {
      onUpdate(editingId, clean)
    } else {
      id = onAdd(clean)
      // A new word is unlearned, not a favorite and custom: make sure the list shows it.
      if (filter === 'learned' || filter === 'favorite') setFilter('all')
      if (category !== 'all' && category !== clean.category) setCategory('all')
      setQuery('')
    }
    setFlashId(id)
    setEditingId(null)
    setForm(EMPTY_FORM)
    setFormOpen(false)
    searchRef.current?.focus()
  }

  const emptyText = query
    ? 'No words match your search.'
    : {
        learned: 'No learned words here yet. You can do it! 💪',
        favorite: 'No favorites yet. Tap ☆ on a word to keep it here.',
        custom: 'You have not added any words here yet.',
      }[filter] ?? 'No words yet. Add one with “＋ New word” 🐾'

  return (
    <>
      <div className="vocab-toolbar">
        <div className="pills" role="group" aria-label="Category">
          {CATEGORY_PILLS.map((c) => (
            <button key={c.key} type="button" className={`pill pill--cat pill--${c.key}`}
              aria-pressed={category === c.key} onClick={() => setCategory(c.key)}>
              {c.label}
            </button>
          ))}
        </div>
        <div className="pills" role="group" aria-label="Show">
          {FILTERS.map((f) => (
            <button key={f.key} type="button" className="pill" aria-pressed={filter === f.key}
              onClick={() => setFilter(f.key)}>
              {f.label} <span className="pill__count">{counts[f.key]}</span>
            </button>
          ))}
        </div>
        <input
          ref={searchRef}
          type="search"
          className="field vocab-toolbar__search"
          value={query}
          placeholder="Search English, Thai or meaning…"
          aria-label="Search words"
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={clearOnEscape(query, setQuery)}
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
                  <span className={`cat-tag cat-tag--${w.category}`}>{CATEGORY_TAGS[w.category]}</span>
                  {w.custom && <span className="badge">mine</span>}
                </span>
                {w.thai && <span className="vocab-row__thai" lang="th">{w.thai}</span>}
              </span>
              <FavButton word={w} onUpdate={onUpdate} />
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
        <p className="day-empty vocab-bank vocab-bank--empty">{emptyText}</p>
      )}

      {formOpen ? (
        <form className="modal-form vocab-form" onSubmit={submit}>
          <span className="modal-form__label">{editingId ? `Edit “${vocab.find((w) => w.id === editingId)?.word}”` : 'New word'}</span>
          <div className="vocab-form__grid">
            <Field label="English">
              <input ref={wordRef} className="field" value={form.word} maxLength={60} lang="en"
                placeholder="e.g. sparkle" autoComplete="off" onChange={setField('word')}
                aria-invalid={duplicate || undefined} aria-describedby={duplicate ? 'vocab-dupe' : undefined} />
            </Field>
            <Field label="Category">
              <select className="field" value={form.category} onChange={setField('category')}>
                {Object.entries(VOCAB_CATEGORIES).map(([key, label]) => (
                  <option key={key} value={key}>{label}</option>
                ))}
              </select>
            </Field>
            <Field label="Thai">
              <input className="field" value={form.thai} maxLength={120} lang="th"
                placeholder="เช่น ส่องประกาย" autoComplete="off" onChange={setField('thai')} />
            </Field>
            <Field label="IPA">
              <input className="field" value={form.ipa} maxLength={80}
                placeholder="e.g. /ˈspɑːrkəl/" autoComplete="off" onChange={setField('ipa')} />
            </Field>
            <Field label="Thai reading">
              <input className="field" value={form.sayThai} maxLength={80} lang="th"
                placeholder="เช่น สปาร์-เคิ่ล" autoComplete="off" onChange={setField('sayThai')} />
            </Field>
            <Field label="Meaning (simple English)">
              <input className="field" value={form.definition} maxLength={200} lang="en"
                placeholder="e.g. To shine with small flashes of light." autoComplete="off"
                onChange={setField('definition')} />
            </Field>
            <Field label="Example" wide>
              <input className="field" value={form.example} maxLength={200} lang="en"
                placeholder="e.g. Her eyes sparkle when she sees a puppy." autoComplete="off"
                onChange={setField('example')} />
            </Field>
            <Field label="How to use it (Thai)" wide>
              <textarea className="field" rows={2} value={form.usageThai} maxLength={400} lang="th"
                placeholder="ใช้เมื่อ…" onChange={setField('usageThai')} />
            </Field>
          </div>
          {duplicate && (
            <p id="vocab-dupe" className="form-hint" role="status">“{word}” is already in your word bank.</p>
          )}
          <div className="modal-form__actions">
            <button type="button" className="btn" onClick={closeForm}>Cancel</button>
            <button type="submit" className="btn btn--primary" disabled={!canSubmit}>
              {editingId ? 'Save' : 'Add'}
            </button>
          </div>
        </form>
      ) : (
        <div className="modal-form__actions">
          <button type="button" className="btn btn--primary" onClick={openNew}>＋ New word</button>
        </div>
      )}
    </>
  )
}

function Field({ label, wide, children }) {
  return (
    <label className={`vocab-form__field${wide ? ' vocab-form__field--wide' : ''}`}>
      <span className="vocab-form__caption">{label}</span>
      {children}
    </label>
  )
}

function FavButton({ word: w, disabled, onUpdate }) {
  return (
    <button
      type="button"
      className="vocab-fav"
      aria-pressed={w.favorite}
      aria-label={`Favorite "${w.word}"`}
      title={w.favorite ? 'Remove from favorites' : 'Add to favorites'}
      disabled={disabled}
      onClick={() => onUpdate(w.id, { favorite: !w.favorite })}
    >
      {w.favorite ? '⭐' : '☆'}
    </button>
  )
}

// ---------- History tab ----------

function HistoryTab({ vocab, vocabDays, today, escapeRef, onUpdate, onRemoveDay, onShowDay }) {
  const [query, setQuery] = useState('')
  const [confirmDay, setConfirmDay] = useState(null)
  const bankById = useMemo(() => new Map(vocab.map((w) => [w.id, w])), [vocab])

  // Today's words live in the panel (deleting them would just pick a new set).
  const days = useMemo(
    () =>
      Object.keys(vocabDays)
        .filter((d) => d < today)
        .sort((a, b) => (a < b ? 1 : -1))
        .map((day) => ({ day, words: vocabDays[day].filter((w) => matchesQuery(w, query)) }))
        .filter((d) => d.words.length),
    [vocabDays, today, query],
  )
  const total = useMemo(() => Object.keys(vocabDays).filter((d) => d < today).length, [vocabDays, today])

  useEffect(() => {
    escapeRef.current = confirmDay ? () => setConfirmDay(null) : null
    return () => {
      escapeRef.current = null
    }
  })

  return (
    <>
      <div className="vocab-toolbar">
        <span className="vocab-toolbar__info">
          {total ? `${total} past day${total === 1 ? '' : 's'}` : 'No past days yet'}
        </span>
        <input
          type="search"
          className="field vocab-toolbar__search"
          value={query}
          placeholder="Search past words…"
          aria-label="Search past words"
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={clearOnEscape(query, setQuery)}
        />
      </div>

      {days.length ? (
        <ul className="vocab-history">
          {days.map(({ day, words }) => (
            <li key={day} className="history-day" data-day={day}>
              <div className="history-day__head">
                <h3 className="history-day__date">{longDate(day)}</h3>
                {confirmDay === day ? (
                  <span className="history-day__confirm" role="group" aria-label="Confirm delete">
                    <span>Delete this day’s words?</span>
                    <button type="button" className="btn btn--small btn--danger"
                      onClick={() => {
                        onRemoveDay(day)
                        setConfirmDay(null)
                      }}>
                      Delete
                    </button>
                    <button type="button" className="btn btn--small" autoFocus onClick={() => setConfirmDay(null)}>
                      Keep
                    </button>
                  </span>
                ) : (
                  <span className="history-day__tools">
                    <button type="button" className="btn btn--small" onClick={() => onShowDay(day)}
                      title="Open this day in the Vocab panel">
                      Show
                    </button>
                    <button type="button" className="icon-btn icon-btn--danger" onClick={() => setConfirmDay(day)}
                      aria-label={`Delete the words of ${longDate(day)}`} title="Delete this day’s words">
                      🗑️
                    </button>
                  </span>
                )}
              </div>
              <ul className="history-words">
                {words.map((w) => {
                  const b = bankById.get(w.id)
                  return (
                    <li key={w.id} className={`history-word${b?.learned ? ' is-learned' : ''}`}>
                      <span className={`cat-tag cat-tag--${w.category}`}>{CATEGORY_TAGS[w.category]}</span>
                      <span className="history-word__text">
                        <span className="history-word__word" lang="en">{w.word}</span>
                        {w.thai && <span className="history-word__thai" lang="th">{w.thai}</span>}
                      </span>
                      {b ? (
                        <>
                          <FavButton word={b} onUpdate={onUpdate} />
                          <button type="button" className="vocab-check" aria-pressed={b.learned}
                            aria-label={`Learned "${w.word}"`}
                            title={b.learned ? 'Learned! Click to undo' : 'Mark as learned'}
                            onClick={() => onUpdate(b.id, { learned: !b.learned })}>
                            ✓
                          </button>
                        </>
                      ) : (
                        <span className="badge badge--muted" title="This word was deleted from the bank">deleted</span>
                      )}
                    </li>
                  )
                })}
              </ul>
            </li>
          ))}
        </ul>
      ) : (
        <p className="day-empty vocab-history vocab-bank--empty">
          {query ? 'No past words match your search.' : 'Past days’ words will show up here. Come back tomorrow! 🐾'}
        </p>
      )}
    </>
  )
}
