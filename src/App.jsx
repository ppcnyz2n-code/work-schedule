import { useEffect, useRef, useState } from 'react'
import TitleBar from './components/TitleBar.jsx'
import Puppy from './components/Puppy.jsx'
import Calendar from './components/Calendar.jsx'
import DayModal from './components/DayModal.jsx'
import TodoPanel from './components/TodoPanel.jsx'
import GoalsPanel from './components/GoalsPanel.jsx'
import VocabPanel from './components/VocabPanel.jsx'
import VocabModal from './components/VocabModal.jsx'
import NotesPanel from './components/NotesPanel.jsx'
import { usePlanner } from './store/usePlanner.js'
import { useToday } from './hooks/useToday.js'
import { useSharedDay } from './hooks/useSharedDay.js'
import { useReminders, requestNotificationPermission } from './hooks/useReminders.js'
import { pickDay, randomSeed } from './utils/vocab.js'
import './App.css'

const EMPTY = {}
const NONE = []

function App() {
  const { data, loaded, loadError, saveError, readOnly, actions } = usePlanner()
  const today = useToday()
  // Shared with every window; follows "today" over midnight.
  const [selected, setSelected] = useSharedDay(today)
  // { editId, n } while the plan modal is open. It always shows the selected
  // day, so the calendar, the modal and the plan list can't disagree.
  const [modal, setModal] = useState(null)
  const modalCount = useRef(0)
  const [bankOpen, setBankOpen] = useState(false)

  const events = data?.events ?? EMPTY
  const notes = data?.notes ?? EMPTY
  const todos = data?.todos ?? EMPTY
  const goals = data?.goals ?? NONE
  const vocab = data?.vocab ?? NONE
  const vocabDays = data?.vocabDays ?? EMPTY

  // Today's 3 words are picked once, on the first open of the day (and at the
  // midnight rollover), and saved, so a restart never changes them. The pick
  // is deterministic, so two windows doing this at once agree.
  const needsWords = loaded && !vocabDays[today] && vocab.length > 0
  useEffect(() => {
    if (needsWords) actions.setVocabDay(today, pickDay(vocab, today, vocabDays))
  }, [needsWords, today, vocab, vocabDays, actions])

  // 🔀: a new set for today, saved like the first one.
  const shuffleToday = () => actions.setVocabDay(today, pickDay(vocab, today, vocabDays, randomSeed()))

  const openDay = (day, editId = null) => {
    setSelected(day)
    if (loaded) setModal({ editId, n: ++modalCount.current })
  }

  // Reminder notifications: main process in Electron, this page in a browser.
  // Clicking one shows that plan's day.
  useReminders(events, loaded, (day) => setSelected(day))

  return (
    <div className="app">
      <TitleBar />

      {(loadError || readOnly || saveError) && (
        <div className="banner" role="alert">
          {loadError
            ? 'Could not load your planner. Changes will not be saved this session.'
            : readOnly
              ? 'Your planner was saved by a newer version of Puppy Planner, so it is open read-only. Changes will not be saved.'
              : 'Could not save your latest changes. The app will try again.'}
        </div>
      )}

      <main className="layout" aria-busy={!loaded}>
        <div className="layout__main">
          <Calendar
            today={today}
            selected={selected}
            events={events}
            notes={notes}
            todos={todos}
            vocabDays={vocabDays}
            onSelect={setSelected}
            onOpen={openDay}
            onUpdatePlan={actions.updateEvent}
            onRemovePlan={actions.removeEvent}
          />
        </div>

        <aside className="layout__side">
          <Puppy pose="peek" size={72} className="side-peek" />
          <TodoPanel
            day={selected}
            today={today}
            todos={todos[selected] ?? NONE}
            disabled={!loaded}
            onDayChange={setSelected}
            onAdd={actions.addTodo}
            onUpdate={actions.updateTodo}
            onRemove={actions.removeTodo}
            onClearDone={actions.clearDoneTodos}
          />
          <GoalsPanel
            goals={goals}
            disabled={!loaded}
            onAdd={actions.addGoal}
            onUpdate={actions.updateGoal}
            onRemove={actions.removeGoal}
          />
          <VocabPanel
            day={selected}
            today={today}
            vocab={vocab}
            vocabDays={vocabDays}
            disabled={!loaded}
            onDayChange={setSelected}
            onUpdate={actions.updateVocab}
            onShuffle={shuffleToday}
            onOpenBank={() => setBankOpen(true)}
          />
          <NotesPanel
            day={selected}
            today={today}
            text={notes[selected]}
            disabled={!loaded}
            onChange={actions.setNote}
          />
        </aside>
      </main>

      {modal && (
        <DayModal
          key={modal.n}
          day={selected}
          events={events[selected]}
          initialEditId={modal.editId}
          onAdd={(day, values) => {
            actions.addEvent(day, values)
            setSelected(day)
          }}
          onUpdate={(day, id, patch) => {
            actions.updateEvent(day, id, patch)
            if (patch.date) setSelected(patch.date)
          }}
          onWantNotifications={requestNotificationPermission}
          onRemove={actions.removeEvent}
          todos={todos[selected]}
          onAddTodo={actions.addTodo}
          onUpdateTodo={actions.updateTodo}
          onRemoveTodo={actions.removeTodo}
          onClearDoneTodos={actions.clearDoneTodos}
          onClose={() => setModal(null)}
        />
      )}

      {bankOpen && (
        <VocabModal
          vocab={vocab}
          vocabDays={vocabDays}
          today={today}
          onAdd={actions.addVocab}
          onUpdate={actions.updateVocab}
          onRemove={actions.removeVocab}
          onRemoveDay={actions.removeVocabDay}
          onShowDay={(day) => {
            setSelected(day)
            setBankOpen(false)
          }}
          onClose={() => setBankOpen(false)}
        />
      )}
    </div>
  )
}

export default App
