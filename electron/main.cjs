const {
  app, BrowserWindow, Menu, Notification, Tray, ipcMain, nativeImage, powerMonitor, screen, shell,
} = require('electron')
const fs = require('node:fs')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
// Shared with the page (ESM, loaded through Node's require(esm)), so both
// sides agree on when a reminder is due.
const { dueReminders, pruneSent, reminderMessage } = require('../src/shared/reminders.js')
const { SCHEMA_VERSION, schemaVersionOf } = require('../src/shared/schemaVersion.js')
// The same migration and clean-up the page uses, so main can hold the data.
const { normalizeData, prepareData } = require('../src/store/schema.js')
const { applyPatch, isValidPatch, pick, resolvePatch } = require('../src/shared/patch.js')

const isDev = process.argv.includes('--dev')
const DEV_URL = 'http://localhost:5173'
const BG_PINK = '#ffe4ec'

const DEFAULT_SIZE = { width: 1180, height: 800 }
const MIN_SIZE = { width: 820, height: 560 }

/** @type {BrowserWindow | null} */
let win = null
/** @type {Tray | null} */
let tray = null
// True once the user really quits (tray "Quit", or Windows shutting down).
// Until then, closing the window only hides it to the tray.
let isQuitting = false

// ---------- single instance ----------

// A second launch just brings the existing window back.
if (!app.requestSingleInstanceLock()) {
  app.quit()
  process.exit(0)
}
app.on('second-instance', () => showWindow())

// Windows shows toast notifications only for an app with an AppUserModelID.
// Unpackaged (dev) it must be the exe path; Phase 16's builder appId must match
// the packaged one.
const APP_ID = 'com.puppyplanner.app'
app.setAppUserModelId(app.isPackaged ? APP_ID : process.execPath)

// ---------- window state (size + position) ----------

const stateFile = () => path.join(app.getPath('userData'), 'window-state.json')

function loadWindowState() {
  try {
    const s = JSON.parse(fs.readFileSync(stateFile(), 'utf8'))
    const ok = ['x', 'y', 'width', 'height'].every((k) => Number.isFinite(s[k]))
    if (!ok) return { ...DEFAULT_SIZE }
    const bounds = {
      x: s.x,
      y: s.y,
      width: Math.max(s.width, MIN_SIZE.width),
      height: Math.max(s.height, MIN_SIZE.height),
    }
    // Only restore the position if the window is still on a connected display.
    const area = screen.getDisplayMatching(bounds).workArea
    const visible =
      bounds.x < area.x + area.width &&
      bounds.x + bounds.width > area.x &&
      bounds.y < area.y + area.height &&
      bounds.y + bounds.height > area.y
    return visible ? bounds : { width: bounds.width, height: bounds.height }
  } catch {
    return { ...DEFAULT_SIZE }
  }
}

function saveWindowState() {
  if (!win || win.isDestroyed() || win.isMinimized()) return
  const bounds = win.isMaximized() ? win.getNormalBounds() : win.getBounds()
  try {
    fs.mkdirSync(path.dirname(stateFile()), { recursive: true })
    fs.writeFileSync(stateFile(), JSON.stringify(bounds))
  } catch (err) {
    console.error('Could not save window state:', err)
  }
}

let saveTimer = null
function scheduleSaveWindowState() {
  clearTimeout(saveTimer)
  saveTimer = setTimeout(saveWindowState, 500)
}

// ---------- settings (alwaysOnTop, openAtLogin) ----------
//
// The main process owns `settings`: the tray can change them while the page is
// hidden or not loaded yet. They live in planner-data.json with the rest of the
// data, and every save from the page has its `settings` replaced with these.

// "Start with Windows" registers the running exe; for an unpackaged app that is
// the bare electron.exe, so the option is only offered in the installed app.
const canOpenAtLogin = app.isPackaged

const settings = { alwaysOnTop: false, openAtLogin: false }

function loadSettings() {
  try {
    const s = ensureStore().data.settings
    settings.alwaysOnTop = s.alwaysOnTop
    settings.openAtLogin = s.openAtLogin
  } catch {
    // Unreadable file: keep the defaults. The page shows the load error.
  }
  // The user can also turn the login item off in Task Manager, so ask Windows.
  if (canOpenAtLogin) settings.openAtLogin = app.getLoginItemSettings().openAtLogin
}

// Write the data with the new settings. Skipped when the file couldn't be
// loaded (so this can never replace real data with defaults) or is read-only.
function persistSettings() {
  if (!store) {
    console.error('Settings not saved: the data file could not be loaded')
    return
  }
  if (store.readOnly) {
    console.warn('Settings not saved: planner-data.json is from a newer version')
    return
  }
  try {
    writePlannerData(store.data)
  } catch (err) {
    console.error('Could not save settings:', err)
  }
}

function setAlwaysOnTop(flag) {
  if (win && !win.isDestroyed()) win.setAlwaysOnTop(flag)
  syncAlwaysOnTop()
}

// Called after any change to the window's on-top state, whoever made it:
// saves it, updates the tray's tick and tells the page's 📌 button.
function syncAlwaysOnTop() {
  if (!win || win.isDestroyed()) return
  const on = win.isAlwaysOnTop()
  if (on !== settings.alwaysOnTop) {
    settings.alwaysOnTop = on
    persistSettings()
  }
  updateTrayMenu()
  win.webContents.send('window:alwaysOnTopChanged', on)
}

function setOpenAtLogin(flag) {
  if (!canOpenAtLogin) return
  app.setLoginItemSettings({ openAtLogin: flag })
  settings.openAtLogin = app.getLoginItemSettings().openAtLogin
  persistSettings()
  updateTrayMenu()
}

// ---------- tray ----------

// Phase 16: the packaged app must ship this file (add it to the builder's `files`).
const iconPath = path.join(__dirname, '..', 'build', 'icon.png')

function trayImage() {
  const full = nativeImage.createFromPath(iconPath)
  if (full.isEmpty()) {
    console.error('Tray icon missing; run `npm run icon` to make', iconPath)
    return full
  }
  // 16 px at 100% display scaling, 24 px at 150%, 32 px at 200%.
  const img = nativeImage.createEmpty()
  for (const scaleFactor of [1, 1.5, 2]) {
    const size = Math.round(16 * scaleFactor)
    img.addRepresentation({
      scaleFactor,
      buffer: full.resize({ width: size, height: size, quality: 'best' }).toPNG(),
    })
  }
  return img
}

function createTray() {
  tray = new Tray(trayImage())
  tray.setToolTip('Puppy Planner')
  tray.on('click', () => showWindow())
  updateTrayMenu()
}

function updateTrayMenu() {
  if (!tray || tray.isDestroyed()) return
  const visible = Boolean(win && !win.isDestroyed() && win.isVisible())
  tray.setContextMenu(
    Menu.buildFromTemplate([
      visible
        ? { label: 'Hide', click: () => win?.hide() }
        : { label: 'Show', click: () => showWindow() },
      { type: 'separator' },
      {
        label: 'Always on top',
        type: 'checkbox',
        checked: settings.alwaysOnTop,
        click: (item) => setAlwaysOnTop(item.checked),
      },
      {
        label: canOpenAtLogin ? 'Start with Windows' : 'Start with Windows (installed app only)',
        type: 'checkbox',
        checked: settings.openAtLogin,
        enabled: canOpenAtLogin,
        click: (item) => setOpenAtLogin(item.checked),
      },
      { type: 'separator' },
      { label: 'Send a test notification', click: () => showTestNotification() },
      { type: 'separator' },
      { label: 'Quit', click: () => app.quit() },
    ]),
  )
}

// ---------- window ----------

function showWindow() {
  if (!win || win.isDestroyed()) return
  if (win.isMinimized()) win.restore()
  win.show()
  win.focus()
}

function createWindow() {
  win = new BrowserWindow({
    ...loadWindowState(),
    alwaysOnTop: settings.alwaysOnTop,
    icon: iconPath,
    minWidth: MIN_SIZE.width,
    minHeight: MIN_SIZE.height,
    frame: false,
    backgroundColor: BG_PINK,
    show: false,
    title: 'Puppy Planner',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webSecurity: true,
    },
  })

  win.once('ready-to-show', () => win.show())
  win.on('resize', scheduleSaveWindowState)
  win.on('move', scheduleSaveWindowState)
  win.on('show', updateTrayMenu)
  win.on('hide', updateTrayMenu)
  win.on('always-on-top-changed', syncAlwaysOnTop)
  // Windows is logging off or shutting down: let the window really close.
  const allowClose = () => {
    isQuitting = true
  }
  win.on('query-session-end', allowClose)
  win.on('session-end', allowClose)
  win.on('close', (event) => {
    clearTimeout(saveTimer)
    saveWindowState()
    // Alt+F4 and the like hide to the tray, the same as the ✕ button.
    if (!isQuitting) {
      event.preventDefault()
      win.hide()
    }
  })
  win.on('closed', () => {
    win = null
  })

  // Never open new windows inside the app; send http(s) links to the browser.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url)
    return { action: 'deny' }
  })
  // Block navigation away from the app's own page.
  win.webContents.on('will-navigate', (event, url) => {
    const allowed = isDev ? url.startsWith(DEV_URL) : url.startsWith('file://')
    if (!allowed) event.preventDefault()
  })

  if (isDev) {
    win.loadURL(DEV_URL)
  } else {
    win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'))
  }
}

// ---------- IPC ----------

function fromOurWindow(event) {
  return win && !win.isDestroyed() && event.sender === win.webContents
}

// The top frame of a window showing the app's own page. Any number of windows
// may show it (Phase 14's widgets will), so data IPC checks the page, not the window.
const appPageUrl = isDev
  ? `${DEV_URL}/`
  : pathToFileURL(path.join(__dirname, '..', 'dist', 'index.html')).href

function fromPlannerPage(event) {
  const frame = event.senderFrame
  if (!frame || frame !== event.sender.mainFrame) return false
  if (!BrowserWindow.fromWebContents(event.sender)) return false
  return frame.url.split(/[?#]/)[0] === appPageUrl
}

ipcMain.handle('window:minimize', (event) => {
  if (fromOurWindow(event)) win.minimize()
})
ipcMain.handle('window:hide', (event) => {
  if (fromOurWindow(event)) win.hide()
})
ipcMain.handle('window:setAlwaysOnTop', (event, flag) => {
  if (!fromOurWindow(event)) return false
  setAlwaysOnTop(flag === true)
  return win.isAlwaysOnTop()
})
ipcMain.handle('window:getAlwaysOnTop', (event) => {
  return fromOurWindow(event) ? win.isAlwaysOnTop() : false
})

// ---------- windows that follow the data ----------
//
// A page joins when it loads the data or asks for the selected day, and
// leaves when its webContents is destroyed. A reloaded page loads again, so
// it never misses a change.

const followers = new Set()

function follow(webContents) {
  if (followers.has(webContents)) return
  followers.add(webContents)
  webContents.once('destroyed', () => followers.delete(webContents))
}

/** Send to every following page except `except` (the one that made the change). */
function broadcast(channel, payload, except) {
  for (const wc of followers) {
    if (wc !== except && !wc.isDestroyed()) wc.send(channel, payload)
  }
}

// ---------- selected day (shared, never saved) ----------

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/
let selectedDay = null

ipcMain.handle('planner:getSelectedDay', (event) => {
  if (!fromPlannerPage(event)) return null
  follow(event.sender)
  return selectedDay
})
ipcMain.on('planner:setSelectedDay', (event, day) => {
  if (!fromPlannerPage(event) || typeof day !== 'string' || !DAY_RE.test(day)) return
  follow(event.sender)
  if (day === selectedDay) return
  selectedDay = day
  broadcast('planner:selectedDay', day, event.sender)
})

// ---------- planner data ----------
//
// Main holds the data: it loads (and migrates) the file once, merges each
// window's changes into it, writes the file and tells the other windows.

const MAX_DATA_BYTES = 5 * 1024 * 1024
const dataFile = () => path.join(app.getPath('userData'), 'planner-data.json')

// The schema version of the file on disk (null: no file, or not valid JSON).
// Kept up to date by every read and write here, so a save needn't re-read it.
// undefined until the first look.
let diskVersion

// { data, readOnly } once loaded. `data` is migrated and normalized.
// `readOnly`: the file is from a newer app version and is never written.
let store = null

function readPlannerData() {
  let raw
  try {
    raw = fs.readFileSync(dataFile(), 'utf8')
  } catch (err) {
    if (err.code === 'ENOENT') {
      diskVersion = null
      return null // first run
    }
    throw err
  }
  try {
    const data = JSON.parse(raw)
    diskVersion = schemaVersionOf(data)
    return data
  } catch {
    diskVersion = null
    // Keep the broken file for recovery, then start fresh.
    const backup = dataFile().replace(/\.json$/, `.corrupt-${Date.now()}.json`)
    try {
      fs.renameSync(dataFile(), backup)
    } catch (err) {
      console.error('Could not back up corrupt planner data:', err)
    }
    console.error('planner-data.json was not valid JSON; moved to', backup)
    return null
  }
}

/**
 * The loaded data, loading it on first use. Throws if the file exists but
 * can't be read (the page then shows an error and never saves); the next call
 * tries again.
 */
function ensureStore() {
  if (store) return store
  const { data, readOnly, migratedFrom } = prepareData(readPlannerData())
  store = { data, readOnly }
  if (migratedFrom !== null && !readOnly) {
    // Save the migrated result right away, so the migration (and the day it
    // put old to-dos on) runs only once. If this fails, the next save retries.
    try {
      writePlannerData(data)
    } catch (err) {
      console.error('Could not save migrated planner data:', err)
    }
  }
  rememberPlans(data)
  return store
}

function serializePlannerData(data) {
  const isPlainObject =
    data !== null && typeof data === 'object' && !Array.isArray(data)
  if (!isPlainObject || typeof data.schemaVersion !== 'number') {
    throw new Error('Invalid planner data')
  }
  const json = JSON.stringify(data, null, 2)
  if (Buffer.byteLength(json, 'utf8') > MAX_DATA_BYTES) {
    throw new Error('Planner data is too large')
  }
  return json
}

// Like readPlannerData, but without moving a corrupt file away. Throws if the
// file exists but can't be read, so a save never goes ahead unchecked.
function peekDiskVersion() {
  let raw
  try {
    raw = fs.readFileSync(dataFile(), 'utf8')
  } catch (err) {
    if (err.code === 'ENOENT') return null
    throw new Error(`Could not check the data file before saving: ${err.message}`)
  }
  try {
    return schemaVersionOf(JSON.parse(raw))
  } catch {
    return null
  }
}

// Before data from an older schema is first overwritten, copy the file to
// planner-data.v<N>-backup.json. An existing backup is never replaced, so it
// always holds the last file that version wrote. Throws if the copy fails:
// better an unsaved change than an old file lost without a backup.
function backupOlderFile(version) {
  const backup = dataFile().replace(/\.json$/, `.v${version}-backup.json`)
  try {
    fs.copyFileSync(dataFile(), backup, fs.constants.COPYFILE_EXCL)
    console.log('Backed up the schema', version, 'data file to', backup)
  } catch (err) {
    if (err.code !== 'EEXIST') throw err
  }
}

// Synchronous on purpose: the file is small, and doing every write on the main
// thread in order means an older save can never land after a newer one.
function writePlannerData(data) {
  const json = serializePlannerData({ ...data, settings: { ...settings } })
  if (data.schemaVersion > SCHEMA_VERSION) throw new Error('Unknown planner data version')
  if (diskVersion === undefined) diskVersion = peekDiskVersion()
  // A file from a newer app version is read-only: this version could lose
  // whatever it doesn't understand.
  if (diskVersion !== null && diskVersion > SCHEMA_VERSION) {
    throw new Error('planner-data.json is from a newer version of Puppy Planner; not saving')
  }
  if (diskVersion !== null && data.schemaVersion > diskVersion) backupOlderFile(diskVersion)
  const target = dataFile()
  const tmp = `${target}.tmp`
  fs.mkdirSync(path.dirname(target), { recursive: true })
  try {
    fs.writeFileSync(tmp, json, 'utf8')
    fs.renameSync(tmp, target)
  } catch (err) {
    fs.rmSync(tmp, { force: true })
    throw err
  }
  diskVersion = data.schemaVersion
}

// Every change main applies gets the next revision number. A window uses it to
// order what it hears (its own save's answer and other windows' broadcasts
// can reach it in either order), so it always ends up on main's latest value.
let rev = 0

/**
 * Save one window's change: `patch` holds its new values and `base` the values
 * it started from (see src/shared/patch.js). Where something was saved in
 * between, the two are merged here, in one place, so every window converges
 * on the same result. Writes the file, tells the other windows, and returns
 * `{ rev, patch }`: what main now holds for those keys.
 * All or nothing: if the write fails, the data in memory stays as it was and
 * the error goes back to the window, which sends the change again later.
 */
function applyChangesFrom(sender, change) {
  const current = ensureStore()
  if (current.readOnly) {
    throw new Error('planner-data.json is from a newer version of Puppy Planner; not saving')
  }
  const { patch, base } = change && typeof change === 'object' ? change : {}
  if (!isValidPatch(patch) || !isValidPatch(base)) throw new Error('Invalid planner change')
  const next = normalizeData(applyPatch(current.data, resolvePatch(current.data, patch, base)))
  writePlannerData(next)
  current.data = next
  rememberPlans(next)
  const message = { rev: ++rev, patch: pick(next, patch) }
  broadcast('planner:changed', message, sender)
  return message
}

ipcMain.handle('planner:load', (event) => {
  if (!fromPlannerPage(event)) throw new Error('Not allowed')
  const { data, readOnly } = ensureStore()
  follow(event.sender)
  return { data: { ...data, settings: { ...settings } }, readOnly, rev }
})
ipcMain.handle('planner:applyChanges', (event, change) => {
  if (!fromPlannerPage(event)) throw new Error('Not allowed')
  return applyChangesFrom(event.sender, change)
})
// Used from `beforeunload`, where an async save might not finish in time.
// Returns the same answer as applyChanges, or null if it failed.
ipcMain.on('planner:applyChangesSync', (event, change) => {
  if (!fromPlannerPage(event)) {
    event.returnValue = null
    return
  }
  try {
    event.returnValue = applyChangesFrom(event.sender, change)
  } catch (err) {
    console.error('Could not save planner data:', err)
    event.returnValue = null
  }
})

// ---------- reminders ----------
//
// Main shows the reminders, so they arrive while the window is hidden in the
// tray (a hidden page's timers are throttled). It follows the plans in the
// data main holds, checks every 15 s and on wake from sleep, and remembers
// what it has sent in reminders-sent.json, so a restart or a re-check never
// repeats one. A sent-key holds the plan id and the fire time, so moving a
// plan's time or reminder arms a new one.

const REMINDER_CHECK_MS = 15 * 1000
const sentFile = () => path.join(app.getPath('userData'), 'reminders-sent.json')

let plans = {} // events from planner-data.json: { "YYYY-MM-DD": [plan] }
let sent = null // { key: sentAtMs }, loaded lazily
const liveNotifications = new Set() // keep them referenced so click handlers survive GC

function rememberPlans(data) {
  plans = data && typeof data.events === 'object' && data.events ? data.events : {}
  // A plan added or moved to "now" shouldn't wait for the next tick.
  setImmediate(checkReminders)
}

function loadSent() {
  if (sent) return sent
  try {
    const raw = JSON.parse(fs.readFileSync(sentFile(), 'utf8'))
    sent = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}
  } catch {
    sent = {}
  }
  return sent
}

function saveSent() {
  try {
    const tmp = `${sentFile()}.tmp`
    fs.mkdirSync(path.dirname(sentFile()), { recursive: true })
    fs.writeFileSync(tmp, JSON.stringify(sent))
    fs.renameSync(tmp, sentFile())
  } catch (err) {
    console.error('Could not save sent reminders:', err)
  }
}

function notify({ title, body, day }) {
  if (!Notification.isSupported()) return null
  const n = new Notification({ title, body, icon: iconPath, silent: false })
  liveNotifications.add(n)
  const forget = () => liveNotifications.delete(n)
  n.on('click', () => {
    forget()
    showWindow()
    if (day && win && !win.isDestroyed()) win.webContents.send('planner:openDay', day)
  })
  n.on('close', forget)
  n.on('failed', (_e, error) => {
    forget()
    console.error('Notification failed:', error)
  })
  n.show()
  return n
}

function checkReminders() {
  const now = Date.now()
  sent = pruneSent(loadSent(), now)
  const due = dueReminders(plans, now, sent)
  if (!due.length) return
  // Mark and save first, so a crash mid-way can't make them show twice.
  for (const r of due) sent[r.key] = now
  saveSent()
  for (const r of due) notify({ ...reminderMessage(r, now), day: r.day })
}

function showTestNotification() {
  notify({ title: '🐾 Puppy Planner', body: 'Notifications are working! Woof 🐶' })
}

function startReminders() {
  try {
    ensureStore() // remembers the plans
  } catch (err) {
    console.error('Could not read plans for reminders:', err)
  }
  setInterval(checkReminders, REMINDER_CHECK_MS)
  powerMonitor.on('resume', checkReminders)
  powerMonitor.on('unlock-screen', checkReminders)
}

// ---------- app lifecycle ----------

app.whenReady().then(() => {
  loadSettings()
  createWindow()
  createTray()
  startReminders()
})

app.on('before-quit', () => {
  isQuitting = true
})

// Only reached when quitting: closing the window normally just hides it.
app.on('window-all-closed', () => {
  app.quit()
})
