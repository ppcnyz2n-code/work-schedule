import { useEffect, useState } from 'react'
import { Heart } from './Deco.jsx'

const bridge = typeof window !== 'undefined' ? window.planner : undefined
const hasWindowControls = typeof bridge?.minimize === 'function'

// Frameless-window title bar: the whole bar is a drag region, the buttons are not.
// In the browser (`npm run dev`) there is no window to control, so the buttons are hidden.
export default function TitleBar() {
  const [pinned, setPinned] = useState(false)

  useEffect(() => {
    if (!hasWindowControls) return
    let cancelled = false
    // The main process owns the pin (it is saved there, and the tray can change it).
    const unsubscribe = bridge.onAlwaysOnTopChanged?.((on) => setPinned(on))
    bridge.getAlwaysOnTop().then((on) => {
      if (!cancelled) setPinned(on)
    })
    return () => {
      cancelled = true
      unsubscribe?.()
    }
  }, [])

  const togglePin = async () => {
    setPinned(await bridge.setAlwaysOnTop(!pinned))
  }

  return (
    <header className="titlebar">
      <div className="titlebar__brand">
        <span className="titlebar__paw" aria-hidden="true">🐾</span>
        <span className="titlebar__name">Puppy Planner</span>
        <Heart size={14} />
      </div>

      {hasWindowControls && (
        <div className="titlebar__controls">
          <button
            type="button"
            className={`titlebar__btn titlebar__btn--pin${pinned ? ' is-on' : ''}`}
            onClick={togglePin}
            aria-pressed={pinned}
            title={pinned ? 'Unpin (stop staying on top)' : 'Pin (stay on top)'}
          >
            📌
          </button>
          <button type="button" className="titlebar__btn" onClick={() => bridge.minimize()}
            title="Minimize" aria-label="Minimize">
            <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
              <path d="M2 6.5h8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
          </button>
          <button type="button" className="titlebar__btn titlebar__btn--close"
            onClick={() => bridge.hide()} title="Close" aria-label="Close">
            <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
              <path d="M3 3l6 6M9 3l-6 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
          </button>
        </div>
      )}
    </header>
  )
}
