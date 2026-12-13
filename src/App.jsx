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
import { useReminders, requestNotificationPermission } from './hooks/useReminders.js'
import './App.css'

const EMPTY = {}
const NONE = []

function App() {
  const { data, loaded, loadError, saveError, actions } = usePlanner()
  const today = useToday()
  const [selected, setSelected] = useState(today)
  // { editId, n } while the plan modal is open. It always shows the selected
  // day, so the calendar, the modal and the plan list can't disagree.
  const [modal, setModal] = useState(null)
  const modalCount = useRef(0)

  // Midnight rollover: if "today" was selected, follow it to the new day.
  const prevToday = useRef(today)
  useEffect(() => {
    const before = prevToday.current
    if (before === today) return
    prevToday.current = today
    setSelected((s) => (s === before ? today : s))
  }, [today])
  const [bankOpen, setBankOpen] = useState(false)

  const events = data?.events ?? EMPTY
  const notes = data?.notes ?? EMPTY
  const todos = data?.todos ?? NONE
  const goals = data?.goals ?? NONE
  const vocab = data?.vocab ?? NONE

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

      {(loadError || saveError) && (
        <div className="banner" role="alert">
          {loadError
            ? 'Could not load your planner. Changes will not be saved this session.'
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
            onSelect={setSelected}
            onOpen={openDay}
            onUpdatePlan={actions.updateEvent}
            onRemovePlan={actions.removeEvent}
          />
        </div>

        <aside className="layout__side">
          <Puppy pose="peek" size={72} className="side-peek" />
          <TodoPanel
            todos={todos}
            disabled={!loaded}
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
            vocab={vocab}
            today={today}
            disabled={!loaded}
            onUpdate={actions.updateVocab}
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
          onClose={() => setModal(null)}
        />
      )}

      {bankOpen && (
        <VocabModal
          vocab={vocab}
          onAdd={actions.addVocab}
          onUpdate={actions.updateVocab}
          onRemove={actions.removeVocab}
          onClose={() => setBankOpen(false)}
        />
      )}
    </div>
  )
}

export default App
