import { useCallback, useEffect, useState } from 'react'

const synth = typeof window !== 'undefined' ? window.speechSynthesis : undefined

/** The best English voice: US English first, then any English, local voices before online ones. */
function pickVoice(voices) {
  const en = voices.filter((v) => /^en([-_]|$)/i.test(v.lang))
  const rank = (v) => (/^en[-_]us$/i.test(v.lang) ? 0 : 2) + (v.localService ? 0 : 1)
  return en.sort((a, b) => rank(a) - rank(b))[0] ?? null
}

/**
 * Read English words aloud with the system's voices (`speechSynthesis`).
 * `voice` is null when no English voice is installed, so 🔊 can hide.
 * Voices often load after the page does, so this listens for `voiceschanged`.
 */
export function useEnglishVoice() {
  const [voice, setVoice] = useState(() => (synth ? pickVoice(synth.getVoices()) : null))

  useEffect(() => {
    if (!synth) return
    const update = () => setVoice(pickVoice(synth.getVoices()))
    update()
    synth.addEventListener('voiceschanged', update)
    return () => synth.removeEventListener('voiceschanged', update)
  }, [])

  const speak = useCallback(
    (text) => {
      if (!synth || !voice || !text) return
      synth.cancel() // a second click restarts instead of queueing
      const u = new SpeechSynthesisUtterance(text)
      u.voice = voice
      u.lang = voice.lang
      u.rate = 0.9
      synth.speak(u)
    },
    [voice],
  )

  return { voice, speak }
}
