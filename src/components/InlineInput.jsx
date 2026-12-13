import { useRef, useState } from 'react'

/**
 * A text box that edits one value in place.
 *
 * Enter saves, Esc cancels, and clicking away (blur) saves. Saving an empty or
 * unchanged value counts as a cancel. `onDone(text | null, { byKey })` runs
 * exactly once; `byKey` says the user finished with the keyboard, so the
 * caller can put focus back where it was.
 */
export default function InlineInput({ initial, onDone, label, maxLength = 200, className = '' }) {
  const [value, setValue] = useState(initial)
  const finished = useRef(false)

  const finish = (save, byKey) => {
    if (finished.current) return
    finished.current = true
    const clean = value.trim()
    onDone(save && clean && clean !== initial ? clean : null, { byKey })
  }

  return (
    <input
      className={`field field--inline ${className}`.trim()}
      value={value}
      maxLength={maxLength}
      aria-label={label}
      autoFocus
      onFocus={(e) => e.target.select()}
      onChange={(e) => setValue(e.target.value)}
      onBlur={() => finish(true, false)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault()
          finish(true, true)
        } else if (e.key === 'Escape') {
          e.preventDefault()
          e.stopPropagation()
          finish(false, true)
        }
      }}
    />
  )
}
