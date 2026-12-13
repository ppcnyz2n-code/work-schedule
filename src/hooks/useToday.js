import { useEffect, useState } from 'react'
import { dateKey } from '../store/schema.js'

/**
 * Today's "YYYY-MM-DD" key, kept fresh for a widget that stays open for days:
 * a timer fires just after midnight, and focus / wake-from-sleep re-checks
 * (timers can fire late after the PC sleeps).
 */
export function useToday() {
  const [today, setToday] = useState(() => dateKey())

  useEffect(() => {
    let timer
    const refresh = () => setToday(dateKey())
    const schedule = () => {
      const now = new Date()
      const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
      timer = setTimeout(() => {
        refresh()
        schedule()
      }, midnight - now + 500)
    }
    const onVisible = () => {
      if (document.visibilityState === 'visible') refresh()
    }

    schedule()
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('focus', refresh)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [])

  return today
}
