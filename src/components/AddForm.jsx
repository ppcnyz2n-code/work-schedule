import { useState } from 'react'

/** One-line "type and press Enter" form used by the side panels. */
export default function AddForm({ placeholder, label, onAdd, disabled, maxLength = 200 }) {
  const [text, setText] = useState('')

  const submit = (e) => {
    e.preventDefault()
    const clean = text.trim()
    if (!clean || disabled) return
    onAdd(clean)
    setText('')
  }

  return (
    <form className="add-form" onSubmit={submit}>
      <input
        className="field"
        value={text}
        maxLength={maxLength}
        placeholder={placeholder}
        aria-label={label}
        disabled={disabled}
        onChange={(e) => setText(e.target.value)}
      />
      <button type="submit" className="btn btn--primary add-form__btn" disabled={disabled || !text.trim()}
        aria-label={label}>
        ＋
      </button>
    </form>
  )
}
