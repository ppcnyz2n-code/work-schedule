import { useCallback, useEffect, useRef, useState } from 'react'
import { getSharedDay, onSharedDay, shareDay } from '../store/storage.js'

/**
 * The selected day, shared by every window (never saved).
 *
 * Starts on the day another window has selected, or `today`. Picking a day
 * here tells the other windows; a day picked elsewhere is applied here
 * without being sent back. At the midnight rollover, a window that had
 * "today" selected moves on to the new day.
 */
export function useSharedDay(today) {
  const [selected, setSelectedState] = useState(today)
  const selectedRef = useRef(selected)
  const touchedRef = useRef(false) // picked here before the shared day arrived

  const apply = useCallback((day) => {
    selectedRef.current = day
    setSelectedState(day)
  }, [])

  useEffect(() => {
    let cancelled = false
    const unsubscribe = onSharedDay((day) => {
      touchedRef.current = true
      apply(day)
    })
    getSharedDay()
      .then((day) => {
        if (!cancelled && day && !touchedRef.current) apply(day)
      })
      .catch(() => {})
    return () => {
      cancelled = true
      unsubscribe()
    }
  }, [apply])

  const setSelected = useCallback(
    (day) => {
      touchedRef.current = true
      if (day === selectedRef.current) return
      apply(day)
      shareDay(day)
    },
    [apply],
  )

  // Midnight rollover.
  const prevToday = useRef(today)
  useEffect(() => {
    const before = prevToday.current
    if (before === today) return
    prevToday.current = today
    if (selectedRef.current === before) setSelected(today)
  }, [today, setSelected])

  return [selected, setSelected]
}
