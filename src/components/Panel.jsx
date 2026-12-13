import Puppy from './Puppy.jsx'

// A rounded pastel card with a title row and an optional puppy in the corner.
export default function Panel({ title, icon, puppy, tone = 'pink', actions, className = '', children }) {
  return (
    <section className={`panel panel--${tone} ${className}`.trim()}>
      <header className="panel__head">
        <h2 className="panel__title">
          {icon && <span className="panel__icon" aria-hidden="true">{icon}</span>}
          {title}
        </h2>
        {actions && <div className="panel__actions">{actions}</div>}
      </header>
      <div className="panel__body">{children}</div>
      {puppy && <Puppy pose={puppy} size={64} className="panel__puppy" />}
    </section>
  )
}
