// Small decorative SVGs: hearts, flowers, a bow and a cheer speech bubble.
// All are aria-hidden except the cheer bubble, which carries readable text.

export function Heart({ size = 20, color = '#f27aa0', className = '', style }) {
  return (
    <svg className={`deco deco-heart ${className}`.trim()} style={style} width={size} height={size}
      viewBox="0 0 24 24" aria-hidden="true">
      <path fill={color}
        d="M12 21s-7.5-4.6-9.6-9.2C.9 8.4 3 4.5 6.7 4.5c2.1 0 3.6 1.2 5.3 3.1 1.7-1.9 3.2-3.1 5.3-3.1 3.7 0 5.8 3.9 4.3 7.3C19.5 16.4 12 21 12 21z" />
    </svg>
  )
}

export function Flower({ size = 24, color = '#ffc2d6', center = '#ffd86b', className = '', style }) {
  const petals = [0, 72, 144, 216, 288]
  return (
    <svg className={`deco deco-flower ${className}`.trim()} style={style} width={size} height={size}
      viewBox="0 0 24 24" aria-hidden="true">
      {petals.map((deg) => (
        <ellipse key={deg} cx="12" cy="6.5" rx="4" ry="5" fill={color} transform={`rotate(${deg} 12 12)`} />
      ))}
      <circle cx="12" cy="12" r="3.4" fill={center} />
    </svg>
  )
}

export function Bow({ size = 32, color = '#f27aa0', className = '', style }) {
  return (
    <svg className={`deco deco-bow ${className}`.trim()} style={style} width={size}
      height={size * 0.66} viewBox="0 0 36 24" aria-hidden="true">
      <path fill={color} d="M18 12 C12 2 2 2 3 10 C4 17 12 17 18 12 Z" />
      <path fill={color} d="M18 12 C24 2 34 2 33 10 C32 17 24 17 18 12 Z" />
      <path fill={color} opacity="0.85" d="M16 13 L11 23 L15 21 L17 23 Z M20 13 L25 23 L21 21 L19 23 Z" />
      <circle cx="18" cy="12" r="3.4" fill="#ffd1df" stroke={color} strokeWidth="1.5" />
    </svg>
  )
}

/** A rounded speech bubble with a short cheer, e.g. "You can do it!" */
export function CheerBubble({ children = 'You can do it!', tail = 'left', className = '' }) {
  return <div className={`cheer-bubble cheer-bubble--${tail} ${className}`.trim()}>{children}</div>
}
