// Persistence: Electron's preload bridge when present, otherwise localStorage.

const STORAGE_KEY = 'puppy-planner-data'

const bridge = typeof window !== 'undefined' ? window.planner : undefined

export const isElectron = typeof bridge?.load === 'function'

/** @returns {Promise<object | null>} the saved data, or null if there is none */
export async function loadData() {
  if (isElectron) return bridge.load()
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    return raw ? JSON.parse(raw) : null
  } catch (err) {
    console.error('Could not read planner data from localStorage:', err)
    return null
  }
}

/** @returns {Promise<void>} */
export async function saveData(data) {
  if (isElectron) {
    await bridge.save(data)
    return
  }
  localStorage.setItem(STORAGE_KEY, JSON.stringify(data))
}

/** Blocking save, for `beforeunload`. Returns true on success. */
export function saveDataSync(data) {
  try {
    if (isElectron) return bridge.saveSync(data) === true
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data))
    return true
  } catch (err) {
    console.error('Could not save planner data:', err)
    return false
  }
}
