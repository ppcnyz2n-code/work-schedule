import { useEffect, useRef } from 'react'
import { dueReminders, pruneSent, reminderMessage } from '../shared/reminders.js'

const bridge = typeof window !== 'undefined' ? window.planner : undefined
const inElectron = typeof bridge?.load === 'function'
const SENT_KEY = 'puppy-planner-reminders-sent'
const CHECK_MS = 15 * 1000

const canNotify = () => typeof Notification !== 'undefined'

/**
 * Called when a plan with a reminder is saved. In a browser, ask for
 * permission while we still have the click's user gesture. In Electron the
 * main process shows the notifications, and no permission is needed.
 */
export function requestNotificationPermission() {
  if (inElectron || !canNotify()) return
  if (Notification.permission === 'default') Notification.requestPermission().catch(() => {})
}

function readSent() {
  try {
    return JSON.parse(localStorage.getItem(SENT_KEY) || '{}') || {}
  } catch {
    return {}
  }
}

/**
 * Reminder notifications.
 *
 * - Electron: the main process watches the saved plans and shows real Windows
 *   notifications, even while this window is hidden in the tray. Here we only
 *   listen for a click on one, to show that plan's day.
 * - Browser (`npm run dev`): this page checks every 15 s and uses the web
 *   Notification API. Sent reminders are remembered in localStorage.
 */
export function useReminders(events, loaded, onOpenDay) {
  const openRef = useRef(onOpenDay)
  const eventsRef = useRef(events)
  useEffect(() => {
    openRef.current = onOpenDay
    eventsRef.current = events
  })

  useEffect(() => {
    if (!inElectron) return
    return bridge.onOpenDay?.((day) => openRef.current(day))
  }, [])

  const checkRef = useRef(null)
  useEffect(() => {
    if (inElectron || !loaded || !canNotify()) return
    const check = () => {
      if (Notification.permission !== 'granted') return
      const now = Date.now()
      const sent = pruneSent(readSent(), now)
      const due = dueReminders(eventsRef.current, now, sent)
      if (!due.length) return
      for (const r of due) sent[r.key] = now
      // Mark first, so another tab or a quick re-check can't show it twice.
      localStorage.setItem(SENT_KEY, JSON.stringify(sent))
      for (const r of due) {
        const { title, body } = reminderMessage(r, now)
        const n = new Notification(title, { body, tag: r.key })
        n.onclick = () => {
          window.focus()
          openRef.current(r.day)
          n.close()
        }
      }
    }
    checkRef.current = check
    check()
    const timer = setInterval(check, CHECK_MS)
    return () => {
      clearInterval(timer)
      checkRef.current = null
    }
  }, [loaded])

  // In the browser, also check right after the plans change (e.g. a plan just
  // added for a few minutes from now).
  useEffect(() => {
    checkRef.current?.()
  }, [events])
}
