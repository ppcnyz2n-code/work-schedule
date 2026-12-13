const {
  app, BrowserWindow, Menu, Notification, Tray, ipcMain, nativeImage, powerMonitor, screen, shell,
} = require('electron')
const fs = require('node:fs')
const path = require('node:path')
// Shared with the page (ESM, loaded through Node's require(esm)), so both
// sides agree on when a reminder is due.
const { dueReminders, pruneSent, reminderMessage } = require('../src/shared/reminders.js')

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
    const s = JSON.parse(fs.readFileSync(dataFile(), 'utf8')).settings
    if (s && typeof s === 'object') {
      settings.alwaysOnTop = s.alwaysOnTop === true
      settings.openAtLogin = s.openAtLogin === true
    }
  } catch {
    // Missing or broken file: keep the defaults. readPlannerData deals with it.
  }
  // The user can also turn the login item off in Task Manager, so ask Windows.
  if (canOpenAtLogin) settings.openAtLogin = app.getLoginItemSettings().openAtLogin
}

// Write just the settings into the data file. Skipped when the file exists but
// can't be read or parsed, so this can never replace real data with a stub.
function persistSettings() {
  let data
  try {
    data = JSON.parse(fs.readFileSync(dataFile(), 'utf8'))
  } catch (err) {
    if (err.code !== 'ENOENT') {
      console.error('Could not save settings (data file unreadable):', err)
      return
    }
    data = { schemaVersion: 1 }
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return
  try {
    writePlannerData(data)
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

// Phase 9: the packaged app must ship this file (add it to the builder's `files`).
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

// ---------- planner data ----------

const MAX_DATA_BYTES = 5 * 1024 * 1024
const dataFile = () => path.join(app.getPath('userData'), 'planner-data.json')

function readPlannerData() {
  let raw
  try {
    raw = fs.readFileSync(dataFile(), 'utf8')
  } catch (err) {
    if (err.code === 'ENOENT') return null // first run
    throw err
  }
  try {
    return JSON.parse(raw)
  } catch {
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

// Synchronous on purpose: the file is small, and doing every write on the main
// thread in order means an older save can never land after a newer one.
function writePlannerData(data) {
  const json = serializePlannerData({ ...data, settings: { ...settings } })
  rememberPlans(data)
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
}

ipcMain.handle('planner:load', (event) => {
  if (!fromOurWindow(event)) return null
  const data = readPlannerData()
  rememberPlans(data)
  return data ? { ...data, settings: { ...settings } } : data
})
ipcMain.handle('planner:save', (event, data) => {
  if (!fromOurWindow(event)) return false
  writePlannerData(data)
  return true
})
// Used from `beforeunload`, where an async save might not finish in time.
ipcMain.on('planner:saveSync', (event, data) => {
  if (!fromOurWindow(event)) {
    event.returnValue = false
    return
  }
  try {
    writePlannerData(data)
    event.returnValue = true
  } catch (err) {
    console.error('Could not save planner data:', err)
    event.returnValue = false
  }
})

// ---------- reminders ----------
//
// Main shows the reminders, so they arrive while the window is hidden in the
// tray (a hidden page's timers are throttled). It keeps the plans from the
// last load / save, checks every 15 s and on wake from sleep, and remembers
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
    rememberPlans(readPlannerData())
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
