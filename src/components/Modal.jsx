import { useEffect, useId, useRef } from 'react'

/**
 * Shared shell for the app's modals: a native <dialog> with a title row and ✕.
 *
 * Esc runs `onEscape` (default: close), so a modal can cancel an edit first.
 * Clicking the backdrop closes it, but only when the press both started and
 * ended there, so dragging a text selection out of the box doesn't close it.
 * `initialFocusRef` gets focus when the modal opens.
 */
export default function Modal({ title, icon, className = '', onClose, onEscape, initialFocusRef, children }) {
  const dialogRef = useRef(null)
  const pressedBackdrop = useRef(false)
  const titleId = useId()
  // Set while *we* close the dialog (unmount, or StrictMode's dev-only
  // unmount + remount). The dialog's `close` event comes later, async, and must
  // not be taken as the user closing it: that used to shut every modal the
  // instant it opened under `npm run dev` / `electron:dev`.
  const selfClosing = useRef(false)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog.open) dialog.showModal()
    initialFocusRef?.current?.focus()
    return () => {
      if (dialog.open) {
        selfClosing.current = true
        dialog.close()
      }
    }
  }, [initialFocusRef])

  // Handle Esc ourselves (and stop the dialog's own close) so `onEscape` decides.
  const onKeyDown = (e) => {
    if (e.key !== 'Escape') return
    e.preventDefault()
    e.stopPropagation()
    ;(onEscape ?? onClose)()
  }

  return (
    <dialog
      ref={dialogRef}
      className={`modal ${className}`.trim()}
      aria-labelledby={titleId}
      onKeyDown={onKeyDown}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onClose={() => {
        if (selfClosing.current) {
          selfClosing.current = false
          // StrictMode re-opened it after our close: keep it as it is.
          return
        }
        onClose()
      }}
      onMouseDown={(e) => {
        pressedBackdrop.current = e.target === e.currentTarget
      }}
      onClick={(e) => {
        if (pressedBackdrop.current && e.target === e.currentTarget) onClose()
        pressedBackdrop.current = false
      }}
    >
      <div className="modal__box">
        <header className="modal__head">
          <h2 id={titleId} className="modal__title">
            {icon && <span aria-hidden="true">{icon}</span>} {title}
          </h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close" title="Close (Esc)">
            ✕
          </button>
        </header>
        {children}
      </div>
    </dialog>
  )
}
