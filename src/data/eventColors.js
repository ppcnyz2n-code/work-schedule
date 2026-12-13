// Pastel colors an event chip can use. Stored on the event as the `key`.
// '' (older or hand-edited events) falls back to the first one.
export const EVENT_COLORS = [
  { key: 'pink', label: 'Pink', bg: '#ffd1df', border: '#f792b2' },
  { key: 'peach', label: 'Peach', bg: '#ffe0cc', border: '#ffb98f' },
  { key: 'yellow', label: 'Yellow', bg: '#fff1b8', border: '#f5d56b' },
  { key: 'mint', label: 'Mint', bg: '#d2f3e6', border: '#8fd6bd' },
  { key: 'sky', label: 'Sky', bg: '#d6ebff', border: '#94c4f0' },
  { key: 'lilac', label: 'Lilac', bg: '#e6dcff', border: '#b8a2f0' },
]

export const DEFAULT_EVENT_COLOR = EVENT_COLORS[0].key

export const eventColor = (key) =>
  EVENT_COLORS.find((c) => c.key === key) ?? EVENT_COLORS[0]
