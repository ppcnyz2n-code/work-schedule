// A puppy image slot. Uses the user's PNG from src/assets/dogs/<pose>.png when
// it exists, otherwise draws an SVG placeholder puppy for that pose.

// Missing files simply aren't in this map, so the build never breaks.
const images = import.meta.glob('../assets/dogs/*.png', { eager: true, import: 'default' })

// Poses: wave, sleep, raincoat, read, cap, peek (see src/assets/dogs/README.md)

const imageFor = (pose) => images[`../assets/dogs/${pose}.png`]

export default function Puppy({ pose = 'wave', size = 96, className = '', title }) {
  const src = imageFor(pose)
  const label = title ?? `Puppy (${pose})`
  const cls = `puppy puppy--${pose} ${className}`.trim()

  if (src) {
    return (
      <img className={cls} src={src} width={size} height={size} alt={label} draggable="false" />
    )
  }
  return <PuppySvg pose={pose} size={size} className={cls} label={label} />
}

const C = {
  fur: '#fff7f0',
  ear: '#f3c9a8',
  line: '#7a4a52',
  blush: '#ffb3c7',
  nose: '#5a3a40',
  pink: '#f27aa0',
  yellow: '#ffd86b',
  mint: '#9be0c8',
  book: '#a8c8ff',
}

function PuppySvg({ pose, size, className, label }) {
  const asleep = pose === 'sleep'
  return (
    <svg
      className={`${className} puppy--svg`}
      width={size}
      height={size}
      viewBox="0 0 120 120"
      role="img"
      aria-label={label}
    >
      {pose === 'peek' && <rect x="8" y="92" width="104" height="18" rx="9" fill={C.pink} />}

      {/* body (hidden behind the ledge when peeking) */}
      {pose !== 'peek' && (
        <ellipse cx="60" cy="96" rx="30" ry="20" fill={pose === 'raincoat' ? C.yellow : C.fur}
          stroke={C.line} strokeWidth="2.5" />
      )}

      {/* ears */}
      <ellipse cx="30" cy="52" rx="12" ry="20" fill={C.ear} stroke={C.line} strokeWidth="2.5"
        transform="rotate(20 30 52)" />
      <ellipse cx="90" cy="52" rx="12" ry="20" fill={C.ear} stroke={C.line} strokeWidth="2.5"
        transform="rotate(-20 90 52)" />

      {/* head */}
      <circle cx="60" cy="60" r="32" fill={C.fur} stroke={C.line} strokeWidth="2.5" />

      {/* eyes */}
      {asleep ? (
        <g stroke={C.line} strokeWidth="2.5" fill="none" strokeLinecap="round">
          <path d="M44 58 q5 5 10 0" />
          <path d="M66 58 q5 5 10 0" />
        </g>
      ) : (
        <g fill={C.line}>
          <circle cx="49" cy="57" r="4" />
          <circle cx="71" cy="57" r="4" />
          <circle cx="50.5" cy="55.5" r="1.3" fill="#fff" />
          <circle cx="72.5" cy="55.5" r="1.3" fill="#fff" />
        </g>
      )}

      {/* blush, nose, mouth */}
      <ellipse cx="41" cy="68" rx="5" ry="3" fill={C.blush} />
      <ellipse cx="79" cy="68" rx="5" ry="3" fill={C.blush} />
      <ellipse cx="60" cy="65" rx="4" ry="3" fill={C.nose} />
      <path d="M54 70 q3 4 6 0 q3 4 6 0" stroke={C.line} strokeWidth="2" fill="none"
        strokeLinecap="round" />

      <PoseExtras pose={pose} />
    </svg>
  )
}

function PoseExtras({ pose }) {
  switch (pose) {
    case 'wave':
      return (
        <g>
          <ellipse cx="98" cy="84" rx="8" ry="11" fill={C.fur} stroke={C.line} strokeWidth="2.5"
            transform="rotate(-25 98 84)" />
          <path d="M108 66 q4 4 0 8 M113 62 q6 7 0 14" stroke={C.pink} strokeWidth="2"
            fill="none" strokeLinecap="round" />
        </g>
      )
    case 'sleep':
      return (
        <g fill={C.pink} fontFamily="Mali, sans-serif" fontWeight="700">
          <text x="88" y="30" fontSize="14">z</text>
          <text x="98" y="20" fontSize="11">z</text>
          <text x="106" y="12" fontSize="8">z</text>
        </g>
      )
    case 'raincoat':
      return (
        <path d="M26 54 Q28 18 60 18 Q92 18 94 54 Q86 34 60 32 Q34 34 26 54 Z" fill={C.yellow}
          stroke={C.line} strokeWidth="2.5" strokeLinejoin="round" />
      )
    case 'read':
      return (
        <g stroke={C.line} strokeWidth="2.5" strokeLinejoin="round">
          <path d="M60 90 L32 84 L32 108 L60 114 Z" fill={C.book} />
          <path d="M60 90 L88 84 L88 108 L60 114 Z" fill={C.mint} />
        </g>
      )
    case 'cap':
      return (
        <g stroke={C.line} strokeWidth="2.5" strokeLinejoin="round">
          <path d="M32 40 Q34 18 60 18 Q86 18 88 40 Z" fill={C.pink} />
          <path d="M84 38 Q102 36 108 44 Q96 46 84 44 Z" fill={C.pink} />
          <circle cx="60" cy="18" r="3" fill={C.yellow} />
        </g>
      )
    case 'peek':
      return (
        <g fill={C.fur} stroke={C.line} strokeWidth="2.5">
          <ellipse cx="38" cy="92" rx="9" ry="6" />
          <ellipse cx="82" cy="92" rx="9" ry="6" />
        </g>
      )
    default:
      return null
  }
}
