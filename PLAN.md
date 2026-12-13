# 🐶 Puppy Planner: Build Plan

A pink kawaii desktop planner widget for Windows (React + Vite + Electron).

**How we work:**
- One phase at a time. After each phase, stop for a code review.
- When a phase is done, tick its box `[x]` and add a short **Done:** note.

## Decisions
- **Puppy art:** the user's own PNGs go in `src/assets/dogs/{wave,sleep,raincoat,read,cap,peek}.png`. Any missing image shows an SVG placeholder.
- **UI language:** English. Vocab translations are in Thai.
- **Vocab:** a built-in word bank (~60 words) plus words the user adds. *(Replaced in Round 2 by a categorized bank of about 150 words.)*
- **Window:** frameless, with 📌 pin, minimize and close buttons, plus a tray icon.
- **Storage:**
  - In Electron: JSON in `%APPDATA%/Puppy Planner/planner-data.json`.
  - In the browser (`npm run dev`): falls back to `localStorage`.

### Round 2 decisions (requirements of 2026-12-13, Phases 9–16)
- **Daily vocab:** exactly 3 words a day, one from each category: Business, Technology, Daily communication. When a category runs out of unlearned words, the slot takes an unlearned word from another category, then the least recently shown word. There are always 3 words whenever the bank has at least 3.
- **Vocab is fixed per day:** the 3 words are picked once, on the first open that day, and saved to `vocabDays`. A restart never changes them. 🔀 stays, but it re-picks and *saves* the new set, so the shuffled set also survives a restart. Days before the app was used, or days it was never opened, have no words. Future days show "Words appear on the day".
- **The history keeps snapshots:** each `vocabDays` entry stores a copy of the word's text, so editing or deleting a word in the bank never breaks a past day. Learned ⭐ and favorite state are looked up from the bank by id.
- **Old built-in vocab words:** the 60 v1 words (mostly general adjectives such as "adorable") are replaced by the new categorized bank. Their `learned` ticks carry over when the same word is in the new bank. The others are dropped, but they remain in the v1 backup. Custom words are kept and get the category `daily`, which the user can change.
- **Old to-dos:** v1 to-dos had no date. Migration puts them all, with their done state, on the day the migration runs.
- **Calendar cells:** event chips stay as they are. Tasks show as a small "☑ 2/5" badge, plus one preview line of the first unfinished task when there is room.
- **Shared selected day:** the selected date is shared across every window, so picking a day in the Calendar widget moves the To-do, Notes and Vocab widgets to it. Each of those panels also gets its own ‹ date › header, so it still works when the calendar is closed.
- **Widgets:** each of the 5 sections lives either **docked** in the dashboard (the main window) or **floating** in its own frameless window. ⧉ on a panel pops it out, and its dashboard slot reflows away. ⤓ on a floating widget docks it back. ✕ on a floating widget closes it: it is not shown anywhere, and it can be reopened from the tray or the dashboard's "Widgets" menu. Closing the dashboard hides it to the tray and leaves floating widgets open. One widget's windows never affect the others.
- **One source of truth across windows:** the main process holds the data. A window saves only the sections it changed (and only the changed days for date-keyed maps). Main merges them, writes the file and broadcasts the change to the other windows.
- **Customization:**
  - 6 pastel themes (Pink, Peach, Lavender, Mint, Sky, Lemon) that swap the accent scale (`--pink-*` is renamed `--accent-*`).
  - Background: gingham, dots or plain, in any theme color or a custom pastel.
  - Per widget: card tone, which puppy is shown, and window opacity (floating windows only).
  - Characters: every puppy slot can use a built-in pose or an imported image.
- **Image import:** PNG (plus JPG and WebP), at most 2 MB each, checked by file signature and not just by extension. In Electron, files are copied into `%APPDATA%/Puppy Planner/images/` and served through a read-only `planner-img://` protocol that the CSP allows. In the browser they are stored as data URLs in `localStorage`.
- **Pronunciation:** IPA plus a Thai-script reading. A 🔊 button uses the system's English voice (`speechSynthesis`) when one is available.

## Data shape (`schemaVersion: 2`)
```
events:    { "2026-12-01": [{ id, text, color }] }                  (same as v1)
todos:     { "2026-12-13": [{ id, text, done }] }                   (v1: a flat list)
vocab:     [{ id, word, category, thai, definition, example,
              usageThai, ipa, sayThai, learned, favorite, custom }] (category: business | tech | daily)
vocabDays: { "2026-12-13": [{ id, word, category, thai, definition,
              example, usageThai, ipa, sayThai }] }                 (3 snapshots a day)
notes:     { "2026-12-13": "text" }                                 (same as v1)
goals:     [{ id, text, progress }]                                 (same as v1)
appearance:{ theme, background: { pattern, color },
             characters: { <slot>: "pose:wave" | "img:<id>" },
             widgets: { <widget>: { tone, puppy, opacity } } }
images:    [{ id, name, file }]                                     (imported pictures)
settings:  { alwaysOnTop, openAtLogin }                             (owned by main, same as v1)
```
Widget windows (open/closed, docked/floating, bounds, pin) are layout, not planner data. Main owns them in `window-state.json`: `{ main: {bounds}, widgets: { todo: { mode, open, bounds, alwaysOnTop } } }`.

---

## Phases

- [x] **Phase 0: Plan file**
  - Write this `PLAN.md`.
  - **Done:** 2026-12-13

- [x] **Phase 1: Electron shell (backend)**
  - Add the dev dependencies `concurrently` and `wait-on`.
  - `vite.config.js`: `base: './'`, port 5173, `strictPort`.
  - `package.json`:
    - `"main": "electron/main.cjs"`
    - Scripts `electron:dev` and `start`.
  - `electron/main.cjs`:
    - Frameless window, default ~1180×800, minimum 820×560, pink background.
    - With `--dev`, load the dev URL. Otherwise load `dist/index.html`.
    - Save size and position to `window-state.json`.
  - `electron/preload.cjs`: `minimize`, `hide`, `setAlwaysOnTop`, `getAlwaysOnTop`.
  - Security: `contextIsolation`, `sandbox`, no `nodeIntegration`, and a CSP.
  - **Check:** `npm run electron:dev` opens the page in a frameless window.
  - **Done:** 2026-12-13. The CSP is a `<meta>` tag added by a Vite plugin (strict in the build, looser in dev for HMR). Added `postinstall: install-electron`, because Electron 45 no longer downloads its binary by itself. Dev, built mode, the preload API and saving the window state were all checked.

- [x] **Phase 2: Data layer (backend + store)**
  - IPC `planner:load` and `planner:save`. Saving writes a temp file, then renames it.
  - `src/store/storage.js`: uses `window.planner` when present, otherwise `localStorage`.
  - `src/store/usePlanner.js`:
    - Loads once.
    - Saves 400 ms after the last change, and on `beforeunload`.
    - Add, update and remove actions.
  - `src/data/vocabSeed.js`: ~60 words, each with Thai and an example sentence.
  - **Check:** data is still there after a restart.
  - **Done:** 2026-12-13. Added `src/store/schema.js` (defaults, `normalizeData` that repairs bad or hand-edited data, `dateKey`, `newId`). The `beforeunload` save uses a synchronous IPC (`planner:saveSync`) so it finishes before the window closes. Main-process writes are synchronous so they always land in order. A corrupt file is renamed to `planner-data.corrupt-<ts>.json` and the app starts fresh. If loading fails, the app never saves, so it can't overwrite the real file. Checked in Electron with a temporary harness: debounced save, save on close, restart, and corrupt-file recovery.

- [x] **Phase 3: Front-end base and theme**
  - Remove the Vite starter files and the counter.
  - Font: `@fontsource/mali` (Thai + Latin).
  - Styling:
    - Gingham background, pastel CSS vars, rounded panels.
    - Grid layout. Below 1000px wide, the side column stacks under the calendar.
  - `TitleBar.jsx`: drag region, 📌 pin, minimize, close (hides the window).
  - `Puppy.jsx` (image slot with SVG fallback) and `Deco.jsx` (hearts, flowers, bow, cheer bubble).
  - `src/assets/dogs/README.md`: lists the image file names to use.
  - **Done:** 2026-12-13. Removed the starter assets (`hero.png`, `react.svg`, `vite.svg`, `public/icons.svg`), and the favicon is now a pink paw. Added a shared `Panel.jsx` card. Placeholder panels for Phases 4–7 are wired to `usePlanner`, with a banner if loading or saving fails. `Puppy.jsx` finds images with `import.meta.glob`, so a missing PNG never breaks the build. The window buttons are hidden in the browser, where `window.planner` doesn't exist. The pin state is read from the window and not saved yet (Phase 8). Lint and build pass. Checked with screenshots at 1180 px and 860 px wide (stacked).

- [x] **Phase 4: Calendar**
  - `Calendar.jsx`:
    - Month header with ‹ › and a "Today" button.
    - Sun–Sat grid, with days from other months greyed.
    - Today has a ring. The selected day is highlighted.
    - Pastel event chips, then "+N" when there are more.
    - A dot on days that have a note.
  - `DayModal.jsx`: add, edit and delete events, choose a color. Esc and Enter work.
  - **Done:** 2026-12-13. The selected day lives in `App` (Notes will use it), and the shown month lives in `Calendar`. Click selects a day. Double-click, Enter or "＋ Plans" opens it. Double-clicking a chip opens that event ready to edit. Keyboard: arrows, PageUp/PageDown (month), Home/End (week). Always 6 rows. The number of chips that fit is measured with a `ResizeObserver`, and "+N" sits in the cell's top row so every chip slot holds a real chip. Six colors are in `src/data/eventColors.js`, and `''` falls back to pink. `useToday` rolls over at midnight and when the window wakes. The modal is a native `<dialog>`: Esc cancels an edit first, then closes; a backdrop click closes it too. Also added `src/utils/dates.js` and shared `.btn`, `.icon-btn`, `.field` and `.sr-only` styles. Checked with an Electron offscreen harness against the built app: add, edit, cancel, delete, Esc, backdrop, keyboard nav, chip double-click, localStorage save, note dots, and screenshots at 1180 and 860 px.

- [x] **Phase 5: To-do and Goals**
  - `TodoPanel.jsx`: add, check (with strike-through), double-click to edit, delete, clear done.
  - `GoalsPanel.jsx`: add, edit and delete goals. Progress bar with −10 / +10 and click-to-set. ✨ at 100%.
  - **Done:** 2026-12-13. Shared `AddForm.jsx` (type and press Enter; blank input is ignored) and `InlineInput.jsx` (Enter or click-away saves, Esc cancels, empty or unchanged text counts as a cancel, and focus goes back to ✏️ after a keyboard finish). Each row can be edited by double-clicking its text or with a ✏️ button (for the keyboard). The to-do checkbox is separate from the text, so double-clicking doesn't toggle it. "Clear done (N)" sits next to the "N of M done" count, because the peeking puppy covers the panel header. The progress bar is a `role="slider"`: click or drag (pointer capture) snaps to 5%, arrows ±5, PageUp/PageDown ±10, Home/End. −10 is disabled at 0 and +10 at 100. At 100% the goal gets a sparkling ✨ and a yellow fill. Lists scroll after 260 px, and the panels leave room for the corner puppy. Inputs are disabled until the data has loaded. Checked with an Electron offscreen harness against the built app (26 checks: add, blank, toggle, edit via dblclick/✏️, Enter, Esc, blur, empty revert, delete, clear done, ±10, keyboard, real mouse click and drag, ✨, localStorage save, reload) and screenshots at 1180 and 860 px.

- [x] **Phase 6: Vocab**
  - `VocabPanel.jsx`:
    - 5 words for today, rotated by date from words not yet learned.
    - The example shows on click.
    - ✓ marks a word learned, 🔀 shuffles.
  - `VocabModal.jsx`: add, edit and delete words, filter all / learned / custom.
  - **Done:** 2026-12-13. `src/utils/vocab.js` scores each unlearned word by a hash of (day, seed, id) and takes the 5 lowest. Ranking words one by one (instead of shuffling the list) means learning or adding a word changes at most one card, the same day always shows the same set, and a new day or 🔀 (a new random seed, kept for the session only) gives a fresh set. A word ticked ✓ stays on its card, struck through, until the next shuffle or day, so the tick can be undone. 🔀 is disabled when there are no more than 5 words to choose from, and there is a "learned every word 🎉" state. Clicking a word shows its example, with the word (and forms like "adapts") highlighted. Panel header: 🔀 and "All words". The word bank lists words A–Z, with filter pills that show counts (All / Learned / My words), a search that also matches Thai (Esc clears the search first), a learned checkbox, ✏️, 🗑 and a "mine" badge. One form (English / Thai / Example) adds a word or edits the one picked with ✏️. It blocks duplicate words (case-insensitive) with a hint, and scrolls to and flashes the word just added or saved. Extracted `Modal.jsx` (the `<dialog>` shell, Esc via `onEscape`, the backdrop rule, initial focus). `DayModal` now uses it, and `.day-form*` is renamed `.modal-form*`. Checked with an Electron offscreen harness against the built app (44 checks: picks, example toggle, ✓ and undo, saving, reload stability, shuffle, filters, search, Esc order, duplicate, add with Enter, edit, cancel, delete, backdrop, all-learned state, plus DayModal regression checks) and screenshots at 1180 and 860 px.

- [x] **Phase 7: Notes**
  - `NotesPanel.jsx`: journal for the selected date on lined paper, saved automatically.
  - **Done:** 2026-12-13. The panel follows the day selected on the calendar and shows its long date, with a "Today" badge for today. Every keystroke goes straight to the store's `setNote`, so the normal 400 ms save and the save on close cover it, and there is no draft to lose. Clearing the text removes the note and the calendar dot. The lined paper is CSS gradients (a pink margin line and rules) with `background-attachment: local`, so the rules scroll with the text. The textarea grows from 6 to 14 lines (you can resize it), then scrolls. A footer shows the word count, with room left for the corner puppy. Removed the now-unused `.placeholder` style and the `Panel` import from `App`. Checked with an Electron offscreen harness against the built app (20 checks: label and badge, typing, word count, dot, localStorage save, separate notes per day, switching back, clearing removes the note and dot, reload, long-note scroll) and screenshots at 1180 and 860 px.

- [x] **Phase 8: Tray and system integration**
  - `scripts/make-icon.mjs`: draws a 256px pink paw to `build/icon.png`.
  - Tray menu: Show / Hide, Always on top ✓, Start with Windows ✓, Quit.
  - Single instance: a second launch shows the existing window.
  - The pin state stays in sync between 📌 and the tray, and is saved.
  - **Done:** 2026-12-13. `make-icon.mjs` has no dependencies: it draws the favicon's paw on a soft pink rounded square with 4×4 supersampling and writes the PNG with `node:zlib` (`npm run icon`). The tray uses 16/24/32 px versions of it, and the window uses it as its taskbar icon. Clicking the tray icon shows the window. The menu's first item reads Show or Hide depending on whether the window is visible. Closing the window any way (✕, Alt+F4) now hides it to the tray. Only tray Quit, or Windows logging off or shutting down, really quits, and the page's save on close still runs then. The main process owns `settings`: it reads them from `planner-data.json` at startup, so the window opens already pinned, and it puts its own values into every load and save from the page, so a tray change is never overwritten. A tray change made before the page has saved anything updates only `settings` in the file, and is skipped if the file can't be read. Pin changes from 📌, the tray or the window itself all go through one function that saves the pin, ticks the tray and tells 📌 (new `onAlwaysOnTopChanged` in the preload). "Start with Windows" uses `setLoginItemSettings` and reads the real state back from Windows. It is only enabled in the installed app, because unpackaged it would register the bare `electron.exe`; it gets tested in Phase 9. **For Phase 9:** `build/icon.png` must be shipped in the package (add it to the builder's `files`), because main loads it at runtime. Checked with an Electron harness against the built app, using a temp data folder and the real tray menu items (25 checks: menu labels, disabled login item, 📌 → tray tick + save, tray → 📌 + save, a page save keeps the tray's pin, close hides, Show/Hide labels, a second launch exits and shows the window, tray Hide/Show/Quit, and after a relaunch the pin, tray tick, 📌 and data are all restored).

- [x] **Fix: calendar plans and reminders** (requested 2026-12-13, outside the numbered phases)
  - **Done:** 2026-12-13.
    - **＋ Plans bug:** under `npm run dev` / `electron:dev`, React StrictMode's unmount-and-remount closed the `<dialog>`, and its late `close` event shut every modal the moment it opened. `Modal.jsx` now ignores a close it caused itself.
    - **Plans:** each event gains `time` ("HH:MM", or '' for all day), `reminder` (0/5/10/30/60 minutes before, or null; it needs a time) and `done`. The data stays schema 1: `normalizeData` fills these fields in.
    - **Modal:** title, date, time, reminder and color. Saving with another date moves the plan, and the calendar follows it.
    - **Calendar:** shows the selected day's plans under the header, where you can tick, edit and delete them. Chips are sorted by time and show it. The shown month is always the selected day's month: ‹ › move the selection by a month, and a midnight rollover moves "today" along.
    - **Reminders:** `src/shared/reminders.js` is used by both the page and main (main loads it with `require(esm)`). Main checks every 15 s and on resume or unlock, and shows Windows toasts while the window is hidden in the tray. Sent reminders are recorded in `reminders-sent.json` as `planId@fireTime`, so nothing repeats after a restart, and editing a plan's time sets a new reminder. A reminder missed while the app was closed still shows until 5 min after the plan starts. Clicking a toast opens that day. The tray has "Send a test notification". In the browser, the Web Notification API is the fallback.
    - **Full plan text:** day cells no longer cut plans to "+N" (`useChipsFit` is gone). Chip text wraps, and each week row is `minmax(min-content, 1fr)`: it grows to fit its busiest day, the month scrolls when it no longer fits, and rows shrink back when plans are removed or the window grows. Below 1000 px the page scrolls instead, so each week takes its own height. The selected day's list also shows full, wrapped titles.
    - **For Phase 16:** ship `src/shared/` in the package, and set the builder `appId` to `com.puppyplanner.app` (the AppUserModelID main sets when packaged).
    - **Checks:** Electron harness with real mouse input (38 checks), including a toast shown while the window was hidden, no duplicates across re-checks and a restart, and screenshots at 1180 and 860 px.

- [x] **Phase 9: New vocab bank (content only)**
  - `src/data/vocabBank.js`: about 150 practical, common words, roughly 50 each for `business`, `tech` and `daily`. No rare or "exam" words.
  - Every entry has a fixed id, `word`, `category`, `thai`, `definition` (simple English), `example` (a natural sentence), `usageThai` (when and how to use it, 1–2 sentences in Thai), `ipa` and `sayThai`.
  - A small check script (`scripts/check-vocab.mjs`) fails on: a missing field, a duplicate word or id, an example that doesn't contain the word (or one of its forms), or an IPA without its `/…/` slashes.
  - No UI change yet. `vocabSeed.js` stays until Phase 10 migrates away from it.
  - **Check:** the script passes, and a manual read-through of the Thai text finds nothing awkward.
  - **Done:** 2026-12-13. There are 150 words, exactly 50 per category. Ids are written out as `bank-<word>` and not derived from the word, so fixing a spelling later never changes an id. The file also exports `VOCAB_CATEGORIES` (key → English label) for the UI. Entries are grouped by category in the source, and `category` is added when the file exports them. IPA is General American, and spelling is American (favor, neighbor, canceled). `sayThai` splits syllables with "-". Four entries are phrases: `follow up`, `log in`, `hang out` and `on the way`. 16 v1 words are in the new bank, so their learned ticks can carry over in Phase 10: appreciate, deadline, efficient, encourage, grateful, habit, nervous, opportunity, patient, postpone, priority, progress, punctual, reliable, remind and schedule. `npm run check:vocab` fails on:
    - unknown or missing fields, or extra spaces
    - duplicate ids or words (case-insensitive; checked even on an incomplete entry)
    - a bad id format or an unknown category
    - an example without the word or one of its forms (‑s/‑es/‑ed/‑ing, a dropped e, y→ies/ied, a doubled consonant, a small table of irregular forms; for a phrase, only the first word is inflected)
    - an IPA without `/…/`
    - Thai fields with no Thai text, or a `sayThai` that contains Latin letters
    - an English `definition` that contains Thai, or a definition or example with no closing punctuation

    It passes on the bank, and a broken copy (a missing field, a duplicate id, a duplicate word, an example without its word, and an IPA without slashes) was rejected with all 5 errors listed. Lint passes. **Still to do:** the user's own read-through of the Thai text.

- [x] **Phase 10: Schema v2 and safe migration**
  - `schema.js`: `SCHEMA_VERSION = 2`. `migrate(raw)` upgrades step by step (v1→v2) before `normalizeData`, which learns the new fields and sections.
  - v1→v2 follows the Round 2 decisions above: dated to-dos, the new vocab bank, kept custom words, carried-over learned ticks, and empty `vocabDays`, `appearance` and `images`.
  - Main makes a backup before overwriting an older file: it copies `planner-data.json` to `planner-data.v1-backup.json` and never overwrites that backup.
  - A file written by a *newer* version (`schemaVersion > 2`) opens read-only, with a banner and no saves, so an old build can't damage new data.
  - Main's `persistSettings` stub uses the current version.
  - Store actions:
    - To-dos by day: `addTodo(day, text)`, `updateTodo(day, id, patch)`, `removeTodo(day, id)`, `clearDoneTodos(day)`. An empty day's key is removed.
    - Vocab: the new fields, `favorite`, `setVocabDay(day, words)` and `removeVocabDay(day)`.
    - `updateAppearance`, `addImage` and `removeImage`.
  - Existing panels keep working on the new shape. The To-do panel temporarily shows the selected day's list.
  - **Check:** unit-style harness on hand-made v1 files (empty, typical, hand-edited and broken, a v1 file with old learned words and custom words, a "v3" file). Then migrate a real v1 file in Electron: the backup is made, nothing is lost, and the result reloads the same.
  - **Done:** 2026-12-13.
    - **Version helpers:** `src/shared/schemaVersion.js` holds `SCHEMA_VERSION`, `schemaVersionOf` (a file with no usable version counts as v1) and `isNewerSchema`. It has no imports, so main loads it with `require(esm)` like `reminders.js`.
    - **`schema.js`:** `migrate(raw, { today })` runs one step per version (`STEPS[1] = v1ToV2`). `prepareData(raw)` returns `{ data, readOnly, migratedFrom }`. `normalizeData` now cleans every section: invalid day keys are dropped from all four day maps, duplicate ids are replaced in every list (the history looks words up by id), `vocabDays` keeps only the snapshot text fields, and appearance and images are checked (known themes, patterns, tones and widgets; `pose:x` / `img:<id>` values; opacity 0.4–1; image files must be a plain `<id>.png|jpg|webp` name or a PNG/JPEG/WebP data URL, so no paths). It also exports `THEMES`, `BG_PATTERNS`, `WIDGETS`, `TONES`, `CATEGORY_KEYS` and `snapshotWords` for later phases. `vocabSeed.js` is deleted.
    - **v1 → v2 detail:** a custom v1 word that matches a bank word merges into the bank entry, keeping its learned tick. The user's own text for it is only in the backup. This avoids two copies of the same word.
    - **Saving once after migrating:** a migrated result is saved right away, so the migration runs only once and old to-dos stay on the day it ran.
    - **Backup:** main (`backupOlderFile`) and `storage.js` (key `puppy-planner-data.v1-backup`) copy the older data the first time newer data is written over it, with `COPYFILE_EXCL` so the backup is never replaced. If the copy fails, the save fails too. Main tracks the file's version from its own reads and writes (`diskVersion`), so a save doesn't re-read the file.
    - **Read-only:** a newer file loads with a banner, and the page never saves it. Main also refuses `planner:save`, `planner:saveSync` and `persistSettings` over it, and `storage.js` refuses in the browser.
    - **Store:** dated to-do actions (an empty day is removed), vocab with all the new fields (an unknown category falls back to `daily`), `setVocabDay` (stores snapshots) and `removeVocabDay`, `updateAppearance` (merges `background` and `characters`, and `widgets` one widget at a time), `addImage` (takes main's id when given) and `removeImage`, which resets every slot that used the image to its default.
    - **Panels:** `App` passes the selected day's to-dos to `TodoPanel`. Vocab and the word bank work unchanged on the new shape.
    - **Checks:** a Node harness on hand-made files (42 checks: empty and odd inputs, typical v1, hand-edited and broken v1, a custom duplicate, a v3 file, a v2 file with every new section, reload equality, no input mutation, idempotent normalize). An Electron harness against the built app with temp data folders (27 checks): migrating a real v1 file makes a byte-identical backup and keeps events, notes, goals, to-dos (with done state), learned ticks, custom words and the pin. A new to-do saves on today, and the backup isn't touched by later saves. A relaunch leaves the file and backup unchanged. A v3 file shows the banner, and page edits, a pin change and direct `save` / `saveSync` calls all leave it byte-identical. A fresh start writes v2 with no backup. A browser-storage check with a fake `localStorage` (5 checks) covered the same rules. Lint, build and `check:vocab` pass.

- [x] **Phase 11: Daily to-dos on the calendar**
  - `TodoPanel` is the selected day's list: a ‹ date › header with a Today badge, plus add, edit, tick, delete and clear done, all for that day only.
  - Calendar cells show a "☑ done/total" badge and, when there is room, a preview of the first unfinished task. The chip measuring takes the task line into account.
  - `DayModal` gets a Tasks section next to Plans, so a day's events and tasks can be edited in one place.
  - Moving between days with ‹ ›, the calendar or the keyboard always shows that day's own list, and tasks never leak between days.
  - **Check:** harness: add, edit, tick and delete tasks on several days. Each day keeps its own list, badges and previews match, Clear done only touches the shown day, and everything survives a reload. Screenshots at 1180 and 860 px.
  - **Done:** 2026-12-13.
    - **Shared pieces:** `TodoList.jsx` (count, Clear done and the rows, moved out of `TodoPanel`) is used by both the To-do panel and the day modal. `DayNav.jsx` is the ‹ date › header: ‹ › move by a day, a Today badge on today, and a "Today" button to jump back from any other day. It changes the shared selected day, so the calendar follows. Notes and Vocab can reuse it in later phases.
    - **To-do panel:** gets `day` and the store actions directly and binds every action to the shown day. The list is keyed by day, so an open edit never carries over to another day. The add box's placeholder and the empty text say whether it is today.
    - **Calendar cells:** a mint "☑ done/total" badge at the right of the day number (solid when all done), and under the plans a one-line, ellipsized preview of the first unfinished task. The cell's label for screen readers includes "N of M tasks done". Since the Fix round removed chip measuring (`useChipsFit`) and rows size to their content, there is nothing to measure: "when there is room" is a CSS container query on the cell that hides the preview under 76 px wide (and shrinks the badge under 64 px).
    - **Day modal:** Plans and a new Tasks section (add, tick, edit, delete, clear done for that day) side by side, 820 px wide; below 760 px they stack. Esc in a task edit only cancels the edit. The plan title still gets the first focus.
    - **Checks:** Electron offscreen harness against the built app with a fresh session (34 checks: Today badge and jump button, add/tick/edit (✏️ + Enter)/delete, badges and previews on two days, ‹ › and Today, Clear done only on the shown day, arrow-key and click navigation, an empty day, the modal's Tasks section (add, tick to all done → solid badge and no preview, delete, Esc in an edit keeps the modal open), reload, and the stored day keys) and screenshots at 1180 and 860 px. Lint and build pass.

- [x] **Phase 12: Daily vocab and history**
  - `utils/vocab.js`: `pickDay(bank, day, history, seed)` picks one word per category with the same hash ranking as now. It prefers words that are unlearned and never shown, and falls back as described in Round 2. The pick is deterministic, so two windows picking at the same moment agree.
  - Today's set is saved to `vocabDays` on first open and at midnight rollover. 🔀 re-picks and saves.
  - `VocabPanel` shows the selected day:
    - Today, or a past day with a saved set, shows 3 cards: category tag, word, 🔊, IPA and Thai reading, and Thai. Clicking a card shows the definition, example (with the word highlighted) and the Thai usage note.
    - ✓ learned and ⭐ favorite are on every card, including past days.
    - A past day with no saved set says so. Future days show "Words appear on the day".
  - Calendar: a small 📖 dot on days with a saved set.
  - `VocabModal` becomes "Word bank & history":
    - Bank tab: category pills, All / Learned / ⭐ Favorites / My words, search across English, Thai and the definition, and add/edit with all the new fields.
    - History tab: past days, newest first, with search. "Delete this day's words" asks to confirm.
  - **Check:** harness with a fake clock: a stable set across reloads, a new set at midnight, one word per category, fallbacks when a category is used up, a shuffle that persists, past-day review, an unopened day, a future day, learned and favorite from the history, search, delete-day, and a history snapshot that survives a word edit or delete.
  - **Done:** 2026-12-13.
    - **Picker (`utils/vocab.js`):** `pickDay(bank, day, history, seed)` fills the slots in order business, tech, daily. Each slot takes, from words not yet picked: (1) an unlearned word of its own category that was never shown, (2) its own category's unlearned word shown longest ago, (3) an unlearned word from another category (never shown first, then shown longest ago), (4) the word shown longest ago of any category (own category first on a tie). Ties go to the lowest hash of (day, seed, id). "Shown" comes from the whole `vocabDays` history (`lastShownMap`). So 🔀 avoids the current set, and the 150-word bank goes 50 days with no repeats. The v1 `pickDailyWords`, `poolSize` and kept-ids logic are gone. Also added `matchesQuery` (English, Thai, definition) and `CATEGORY_TAGS` (short names).
    - **Saving:** `App` saves today's set when `loaded`, there is no `vocabDays[today]` yet and the bank isn't empty. This covers the first open and the midnight rollover (`useToday`). 🔀 re-picks with `randomSeed()` and saves through `setVocabDay`. In read-only or load-error mode the set exists only in memory, as before.
    - **Panel:** shows the shared selected day, with a `DayNav` header. Each card has a category tag, the word, 🔊, IPA plus Thai reading, and Thai. ⭐ and ✓ always show. Clicking a card shows the definition, the example (word highlighted) and the Thai usage note. Card text comes from the snapshot. ✓/⭐ state is looked up in the bank by id, and both are disabled (with a note) if the word was deleted. 🔀 is enabled only on today. A future day says "Words appear on the day", and a past day with no set says "No words were saved for this day". The count line reads "Every word learned! 🎉" when that's true. Learning a word no longer changes the set.
    - **🔊:** `hooks/useSpeech.js` picks an English system voice (en-US and local voices first) and listens for `voiceschanged`. 🔊 is hidden when there is no English voice. A second click restarts instead of queueing.
    - **Calendar:** a lilac dot (tooltip "📖 Has vocab words") on days with a saved set, also in the cell's screen-reader label. The task badge and dots now share a `.cal-day__marks` group on the right of the day number.
    - **Word bank & history modal:**
      - **Bank tab:** category pills; All / Learned / ⭐ Favorites / My words, with counts per category; a search across English, Thai and the definition; ⭐ on every row. "＋ New word" or ✏️ opens a form with all 8 fields (English, category, Thai, IPA, Thai reading, meaning, example, Thai usage note). IPA gets its `/…/` added if missing, and duplicates are still blocked.
      - **History tab:** only days before today, newest first (today's set lives in the panel, and deleting it would just pick a new one). There is a search, and the snapshot text is shown. ✓/⭐ change the bank word, and words deleted from the bank show a "deleted" badge. "Show" opens that day in the panel. 🗑 asks inline: "Delete this day's words? Delete / Keep".
      - **Esc:** cancels the innermost thing first (an open form or a pending delete, through an `escapeRef` the open tab sets), then closes the modal.
    - **Checks:**
      - Node harness for the picker (75 checks): determinism, order independence, day and seed changes, 50 days with no repeats, then least recently shown; a used-up category, all words learned, a 2-word bank, an empty bank and a one-category bank; the shuffle avoids the current set; snapshot normalize; search.
      - Electron offscreen harness against the built app with a fake clock injected through CDP (49 checks): fresh set, reload stability, card details and IPA, a shuffle that persists, a real midnight rollover through the timer, the old day kept, calendar dots, past-day review following the calendar, ✓/⭐ from a past day without changing its set, unopened and future days (no sets made), category and favorite filters, search by definition, an all-field edit that leaves the history snapshot unchanged, the history tab (only past days, learned/favorite state, search, "deleted" badge), delete-day with confirm, Esc ordering, a new word with category and IPA, and days skipped while closed having no words.
      - Screenshots at 1180 and 860 px. Lint, build and `check:vocab` pass.

- [x] **Phase 13: One data source for many windows**
  - Main loads `planner-data.json` once (migrating it in main as well, using the same `schema.js` through a small CJS-compatible build or a shared ESM import) and keeps it in memory.
  - The preload gains `applyChanges(patch)`, which sends only the changed top-level sections, and only the changed days for `events`, `todos`, `notes` and `vocabDays`. It also gains `onChanged(cb)`.
  - Main merges the patch, writes the file (temp file then rename, as now) and broadcasts the patch to every *other* window.
  - `usePlanner` diffs by reference against the last synced state to build the patch. It applies incoming patches without echoing them back. The save on close still works.
  - The selected day is shared too: it is broadcast and not saved.
  - In the browser, `localStorage` plus the `storage` event does the same job between tabs.
  - **Check:** harness with 2 renderer windows: edits in both, including the same section within 400 ms on different days, all land. No echo loops. Quit right after an edit still saves. Corrupt-file and read-only handling still work.
  - **Done:** 2026-12-13.
    - **Patches (`src/shared/patch.js`, no imports so main loads it too):** a patch holds whole sections (`vocab`, `goals`, `appearance`, `images`) or, for `events`, `todos`, `notes` and `vocabDays`, only the changed days (`null` removes a day). `settings` and `schemaVersion` are never in a patch. Also `diffData`, `applyPatch`, `isValidPatch`, `sameJson`, `pick`, and the merge helpers below.
    - **Main holds the data:** `ensureStore()` reads the file once and runs the page's own `prepareData` (main `require`s `schema.js`), so migration, the v1 backup, corrupt-file recovery and read-only all happen in main. A migrated file is written right away. If the file can't be read, `planner:load` fails (the page shows its banner and never saves) and the next call tries again. Settings come from the store, and `persistSettings` writes the store (never when it failed to load or is read-only). Reminders read the plans from the store.
    - **Saving:** a window sends `{ patch, base }`: what changed, and the values it started from. Main merges against what was saved in between (`resolvePatch`), normalizes, writes the file (temp file then rename; all or nothing, so a failed write leaves memory unchanged), and gives the change the next `rev`. It answers `{ rev, patch }` to the sender and broadcasts the same to every other window that loaded the data. `planner:save`/`saveSync` are replaced by `planner:applyChanges`/`applyChangesSync`. Data and day IPC accept any window showing the app's own page (top frame, same URL without query), ready for Phase 14's widgets.
    - **Merging (`resolveKey`):** where only one side changed a key, that side wins. Where both changed a list of `{ id }` items (`events`, `todos`, `vocab`, `goals`, `images`), the lists are merged by id: their order, my edits to an item win, a removal on either side wins, and my new items go at the end. Anything else (a note, `appearance`, a day's vocab set) keeps the newer change. Equality is by content, so the same list never counts as a change.
    - **`usePlanner`:** `data` (shown) and `base` (what the store holds, as far as this window knows) live in one React state, so a save always sees a matching pair. 400 ms after a change it sends `diffData(base, data)`, and on `beforeunload` it sends synchronously. A failed save retries after 5 s. Answers and broadcasts are folded in by `receive`: `rev` per key decides which is newer (through `contextBridge` they can arrive in either order), and where this window has its own unsent change the two are resolved the same way main does. Announcements that arrive before the load's answer are queued. `updateSettings` is removed (main owns settings).
    - **Selected day:** `useSharedDay` replaces `App`'s `useState`. A pick is sent to main (`planner:setSelectedDay`, kept in memory, never saved) and broadcast to the other windows; a new or reloaded window starts on it. Received days aren't sent back. The midnight rollover still moves a window that had "today" selected.
    - **Browser:** `storage.js` runs the same protocol on localStorage: it merges with `resolvePatch`, answers with a local `rev`, and tells other tabs through the `storage` event. Each tab remembers the JSON it last saw, so a late event is ignored and a save that finds newer data passes on what the tab had missed. The day goes through a `BroadcastChannel`. Known limit (browser only): tabs can't write localStorage atomically, so two tabs saving in the same millisecond can lose one save.
    - **For Phase 16:** main now loads `src/store/schema.js`, `src/data/vocabBank.js` and `src/shared/*`, so ship all three folders.
    - **Checks:**
      - Node: 35 unit checks for `patch.js` (diff/apply round trip, removed days, settings never patched, list merge cases, the "same items, other order" case that once made two windows ping-pong, vocab sets never mixed, validation).
      - Electron harness (the real `main.cjs`, a temp data folder, a 2nd window on the same page):
        - **multi**, 20 checks, 3 runs in a row: the same section within 400 ms on different days plus a note, all saved and shown in both windows; shared day both ways (calendar and To-do panel); no writes while idle (no echo); 10 same-day to-dos added alternately in both windows all kept, with the file and both windows identical; invalid patches refused; a reloaded window gets the latest data and the shared day; a to-do added 20 ms before `app.quit()` is saved.
        - **corrupt** (5): the file is moved aside and the app saves fresh.
        - **read-only** (7): a v3 file shows the banner in both windows; UI edits and direct `applyChanges`/`applyChangesSync` are refused; the file stays byte-identical.
        - **v1** (11): a byte-identical backup, v2 written by main, old to-dos on today, events, ticks and custom words kept, the backup untouched after a save, and sync working.
      - Browser path (2 windows with no preload) (10): different days, the shared day through `BroadcastChannel`, and same-day edits 60 ms apart, all kept and identical.
      - Lint, build and `check:vocab` pass.
    - **Note:** a background (unfocused or hidden) window's timers are throttled to about 1 s, so its 400 ms save can take up to ~1 s. The save on close still covers quitting.

- [ ] **Phase 14: Independent widget windows**
  - The app can render a single widget: `index.html?widget=todo` shows just that panel with a slim widget title bar (drag, 📌, ⤓ dock, ✕ close). It is frameless and resizable, with sensible minimum sizes per widget.
  - Panels in the dashboard get ⧉ (pop out). The dashboard reflows when panels are floating. With everything floating it shows a friendly "all your widgets are on the desktop" state.
  - Main: `openWidget`, `closeWidget`, `dockWidget`, each widget's own pin, and bounds saved per widget in `window-state.json`, reusing the off-screen check.
  - On launch, the floating widgets that were open are restored at their saved bounds.
  - Tray: a "Widgets" submenu with a checkbox per widget, plus "Show dashboard".
  - The single-instance second launch shows the dashboard.
  - Quitting closes everything. Closing one widget never closes another.
  - All `fromOurWindow` checks become "is one of our windows".
  - In the browser, ⧉ opens the widget in a new tab (for testing). Dock and pin are hidden there.
  - **Check:** harness: pop out, move, resize, pin, dock, close and reopen from the tray. Relaunch restores the exact set and bounds. Disconnecting a display (a faked off-screen bound) falls back safely. Data edited in a widget shows up in the dashboard and the other widgets.

- [ ] **Phase 15: Customization**
  - A ⚙️ "Appearance" modal in the dashboard title bar:
    - Theme: 6 swatches.
    - Background: pattern and color, with a custom pastel color picker.
    - Characters: one row per puppy slot (header, each panel's peek puppy, cheer), each choosing a built-in pose or an imported image.
    - Image library: import, preview and delete. Deleting an image in use falls back to the slot's default pose.
  - Per-widget settings (a 🎨 button on each panel): card tone, puppy and window opacity (floating only).
  - Theme variables: rename `--pink-*` to `--accent-*`, and each theme sets that scale plus `--bg-*`. The Electron window background color follows the theme.
  - Image import (Electron): IPC `images:import` opens a file dialog in main, checks the size and signature, and copies the file to `images/<id>.<ext>`. `images:remove` deletes it. The `planner-img://<id>` protocol serves only files from that folder. The CSP adds `img-src planner-img: data:`.
  - Image import (browser): a file input stored as a data URL, with the same limits.
  - Changes apply live in every window (Phase 13 broadcast).
  - **Check:** harness: every theme and background, a custom color, an import of a valid PNG, rejection of a non-image renamed to .png and of a file over 2 MB, using it in a slot, deleting it (falls back), per-widget tone, puppy and opacity, and everything restored after a restart. Screenshots of each theme.

- [ ] **Phase 16: Packaging and final check**
  - Add `electron-builder`, a `dist` script and a `build` block (NSIS installer, desktop shortcut). Ship `build/icon.png`.
  - Add `release/` to `.gitignore`.
  - Run the full verification below.

---

## Verification
- **Every phase:** `npm run lint` passes, and the phase's own check is done.
- **Final:**
  - In the browser, test every panel: add, edit, delete.
  - In Electron: drag, resize, pin, minimize, close to tray, tray menu.
  - Quit and relaunch. Data, window size and position are restored.
  - Each widget: pop out, move, resize, pin, dock and close. Relaunch restores every widget's state and bounds.
  - Daily to-dos stay separate per day. Vocab is the same set after a restart, and past days can be reviewed.
  - Theme, background, characters and imported images are restored after a restart.
  - Upgrading from a real v1 data file keeps everything, and the v1 backup exists.
  - `npm run dist` builds `release/Puppy Planner Setup *.exe`, and the installed app runs.
