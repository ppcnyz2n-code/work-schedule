import { useMemo, useState } from 'react'
import Panel from './Panel.jsx'
import { DAILY_COUNT, highlightWord, pickDailyWords, poolSize } from '../utils/vocab.js'

const freshView = (day) => ({ day, seed: 0, kept: new Set() })

/**
 * Today's 5 words, picked by date from the words not yet learned.
 *
 * Click a word to show its example. ✓ marks it learned: it stays on the card
 * (ticked) until the next shuffle or the next day, so a mis-click can be undone.
 * 🔀 picks a new set. "All words" opens the word bank (VocabModal).
 */
export default function VocabPanel({ vocab = [], today, disabled, onUpdate, onOpenBank }) {
  // seed 0 = the day's own set, so reopening the app shows the same words.
  const [view, setView] = useState(() => freshView(today))
  const [openId, setOpenId] = useState(null)

  if (view.day !== today) {
    setView(freshView(today))
    setOpenId(null)
  }

  const words = useMemo(
    () => pickDailyWords(vocab, view.day, view.seed, view.kept),
    [vocab, view],
  )
  const learnedCount = vocab.filter((w) => w.learned).length
  const canShuffle = !disabled && poolSize(vocab) > DAILY_COUNT

  const shuffle = () => {
    setView((v) => ({ day: v.day, seed: (v.seed + 1 + Math.floor(Math.random() * 1e6)) >>> 0, kept: new Set() }))
    setOpenId(null)
  }

  const toggleLearned = (w) => {
    const learned = !w.learned
    if (learned) setView((v) => ({ ...v, kept: new Set(v.kept).add(w.id) }))
    onUpdate(w.id, { learned })
  }

  const actions = (
    <>
      <button type="button" className="icon-btn" onClick={shuffle} disabled={!canShuffle}
        aria-label="Shuffle today's words" title="Shuffle">
        🔀
      </button>
      <button type="button" className="btn btn--small" onClick={onOpenBank} disabled={disabled}
        title="See, add and edit all words">
        All words
      </button>
    </>
  )

  return (
    <Panel title="Vocab" icon="📚" tone="lilac" puppy="read" className="vocab-panel" actions={actions}>
      {vocab.length > 0 && (
        <div className="list-count list-count--top">
          <span>Today's words</span>
          <span>
            {learnedCount} of {vocab.length} learned
          </span>
        </div>
      )}

      {words.length === 0 ? (
        <p className="list-empty">
          {vocab.length
            ? 'You learned every word! 🎉 Add more in “All words”.'
            : 'No words yet. Add some in “All words”. 📖'}
        </p>
      ) : (
        <ul className="vocab-list">
          {words.map((w) => (
            <VocabCard
              key={w.id}
              word={w}
              open={openId === w.id}
              disabled={disabled}
              onToggleOpen={() => setOpenId((id) => (id === w.id ? null : w.id))}
              onToggleLearned={() => toggleLearned(w)}
            />
          ))}
        </ul>
      )}
    </Panel>
  )
}

function VocabCard({ word: w, open, disabled, onToggleOpen, onToggleLearned }) {
  const exampleId = `vocab-ex-${w.id}`
  return (
    <li className={`vocab-card${open ? ' is-open' : ''}${w.learned ? ' is-learned' : ''}`}>
      <button
        type="button"
        className="vocab-card__main"
        aria-expanded={open}
        aria-controls={open ? exampleId : undefined}
        onClick={onToggleOpen}
        title={open ? 'Hide example' : 'Show example'}
      >
        <span className="vocab-card__word" lang="en">{w.word}</span>
        {w.thai && <span className="vocab-card__thai" lang="th">{w.thai}</span>}
      </button>

      <button
        type="button"
        className="vocab-check"
        aria-pressed={w.learned}
        aria-label={`Learned "${w.word}"`}
        title={w.learned ? 'Learned! Click to undo' : 'Mark as learned'}
        disabled={disabled}
        onClick={onToggleLearned}
      >
        ✓
      </button>

      {open && (
        <p id={exampleId} className="vocab-card__example" lang="en">
          {w.example
            ? highlightWord(w.example, w.word).map((p, i) => (p.hit ? <mark key={i}>{p.text}</mark> : p.text))
            : <span className="vocab-card__none">No example yet. Add one in “All words”.</span>}
        </p>
      )}
    </li>
  )
}
