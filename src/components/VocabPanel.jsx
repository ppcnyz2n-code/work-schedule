import { useMemo, useState } from 'react'
import Panel from './Panel.jsx'
import DayNav from './DayNav.jsx'
import { CATEGORY_TAGS, DAILY_COUNT, highlightWord } from '../utils/vocab.js'
import { useEnglishVoice } from '../hooks/useSpeech.js'

/**
 * The selected day's 3 words (one per category), from the saved `vocabDays`
 * history. App picks and saves today's set on the first open of the day, so a
 * restart never changes it; 🔀 (today only) re-picks and saves a new set.
 *
 * A card shows the history's own copy of the word's text, so editing or
 * deleting a bank word never changes a past day. ✓ learned and ⭐ favorite
 * are looked up in the bank by id, so they work on past days too (and are
 * disabled when the word has since been deleted).
 *
 * Click a card to show its definition, example and Thai usage note.
 */
export default function VocabPanel({
  day, today, vocab = [], vocabDays = {}, disabled, onDayChange, onUpdate, onShuffle, onOpenBank,
}) {
  const [openId, setOpenId] = useState(null)
  const [openDay, setOpenDay] = useState(day)
  const { voice, speak } = useEnglishVoice()

  // A different day closes the open card.
  if (openDay !== day) {
    setOpenDay(day)
    setOpenId(null)
  }

  const bankById = useMemo(() => new Map(vocab.map((w) => [w.id, w])), [vocab])
  const words = vocabDays[day] ?? []
  const isToday = day === today
  const learnedCount = vocab.filter((w) => w.learned).length
  const canShuffle = !disabled && isToday && vocab.length > DAILY_COUNT

  const actions = (
    <>
      <button type="button" className="icon-btn" onClick={onShuffle} disabled={!canShuffle}
        aria-label="Pick 3 new words for today"
        title={isToday ? 'Pick 3 new words for today' : 'Only today’s words can be shuffled'}>
        🔀
      </button>
      <button type="button" className="btn btn--small" onClick={onOpenBank} disabled={disabled}
        title="Word bank and past days">
        All words
      </button>
    </>
  )

  let empty = null
  if (!words.length) {
    if (day > today) empty = 'Words appear on the day 🌱'
    else if (!isToday) empty = 'No words were saved for this day.'
    else if (!vocab.length) empty = 'No words yet. Add some in “All words”. 📖'
    else empty = disabled ? 'Loading…' : 'Picking today’s words…'
  }

  return (
    <Panel title="Vocab" icon="📚" tone="lilac" puppy="read" className="vocab-panel" actions={actions}>
      <DayNav day={day} today={today} onChange={onDayChange} />

      {vocab.length > 0 && (
        <div className="list-count list-count--top">
          <span>{isToday ? 'Today’s words' : 'Words of the day'}</span>
          <span>
            {learnedCount === vocab.length ? 'Every word learned! 🎉' : `${learnedCount} of ${vocab.length} learned`}
          </span>
        </div>
      )}

      {empty ? (
        <p className="list-empty">{empty}</p>
      ) : (
        <ul className="vocab-list" aria-label={isToday ? 'Today’s words' : 'Words of the day'}>
          {words.map((w) => (
            <VocabCard
              key={w.id}
              word={w}
              bankWord={bankById.get(w.id)}
              open={openId === w.id}
              disabled={disabled}
              canSpeak={Boolean(voice)}
              onSpeak={() => speak(w.word)}
              onToggleOpen={() => setOpenId((id) => (id === w.id ? null : w.id))}
              onUpdate={(patch) => onUpdate(w.id, patch)}
            />
          ))}
        </ul>
      )}
    </Panel>
  )
}

function VocabCard({ word: w, bankWord, open, disabled, canSpeak, onSpeak, onToggleOpen, onUpdate }) {
  const detailId = `vocab-detail-${w.id}`
  const learned = bankWord?.learned === true
  const favorite = bankWord?.favorite === true
  const gone = !bankWord
  const cls = ['vocab-card', open && 'is-open', learned && 'is-learned'].filter(Boolean).join(' ')

  return (
    <li className={cls} data-id={w.id}>
      <button
        type="button"
        className="vocab-card__main"
        aria-expanded={open}
        aria-controls={open ? detailId : undefined}
        onClick={onToggleOpen}
        title={open ? 'Hide details' : 'Show meaning and example'}
      >
        <span className="vocab-card__line">
          <span className={`cat-tag cat-tag--${w.category}`}>{CATEGORY_TAGS[w.category]}</span>
          <span className="vocab-card__word" lang="en">{w.word}</span>
        </span>
        {(w.ipa || w.sayThai) && (
          <span className="vocab-card__say">
            {w.ipa && <span className="vocab-card__ipa">{w.ipa}</span>}
            {w.sayThai && <span lang="th">{w.sayThai}</span>}
          </span>
        )}
        {w.thai && <span className="vocab-card__thai" lang="th">{w.thai}</span>}
      </button>

      <span className="vocab-card__tools">
        {canSpeak && (
          <button type="button" className="icon-btn vocab-say" onClick={onSpeak}
            aria-label={`Say "${w.word}"`} title="Listen">🔊</button>
        )}
        <button
          type="button"
          className="vocab-fav"
          aria-pressed={favorite}
          aria-label={`Favorite "${w.word}"`}
          title={gone ? 'This word was deleted from the bank' : favorite ? 'Remove from favorites' : 'Add to favorites'}
          disabled={disabled || gone}
          onClick={() => onUpdate({ favorite: !favorite })}
        >
          {favorite ? '⭐' : '☆'}
        </button>
        <button
          type="button"
          className="vocab-check"
          aria-pressed={learned}
          aria-label={`Learned "${w.word}"`}
          title={gone ? 'This word was deleted from the bank' : learned ? 'Learned! Click to undo' : 'Mark as learned'}
          disabled={disabled || gone}
          onClick={() => onUpdate({ learned: !learned })}
        >
          ✓
        </button>
      </span>

      {open && (
        <div id={detailId} className="vocab-card__detail">
          {w.definition && <p className="vocab-card__def" lang="en">{w.definition}</p>}
          {w.example ? (
            <p className="vocab-card__example" lang="en">
              {highlightWord(w.example, w.word).map((p, i) => (p.hit ? <mark key={i}>{p.text}</mark> : p.text))}
            </p>
          ) : (
            <p className="vocab-card__none">No example yet. Add one in “All words”.</p>
          )}
          {w.usageThai && <p className="vocab-card__usage" lang="th">{w.usageThai}</p>}
          {gone && <p className="vocab-card__none">This word is no longer in your word bank.</p>}
        </div>
      )}
    </li>
  )
}
