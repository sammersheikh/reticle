# Screen Recording Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a "Record Screen" tray-menu action and a `Cmd+Shift+6` global hotkey that record an interactive screen video to a saved `.mov`.

**Architecture:** Reuse Reticle's existing `screencapture` shell-out. macOS 26.5's `screencapture -J video` records interactively (region or full screen, native menu-bar stop). The video path bypasses the image editor, thumbnail, chaining queue, and clipboard (all image-specific); it just records, copies the temp `.mov` into the save folder, and shows a notification that reveals the file in Finder.

**Tech Stack:** Electron 28, native `screencapture` (macOS 26.5), electron-store, electron-log. No new dependencies.

## Global Constraints

- No new npm dependencies (native `screencapture` only; no ffmpeg, no `desktopCapturer`).
- Conventional commit messages (`feat:`, `fix:`, `docs:`).
- Work stays on branch `feature/screen-recording` (already created off `feature/capture-reliability`). Do NOT push to the `origin` remote without explicit approval.
- Run from source with `npm start` during dev. Do NOT run `npm run build` (code-signing loop) unless packaging is explicitly requested.
- Writing-style rules for every user-visible string and code comment: no emojis, no "Happy to…", no em/en dashes (use comma, period, colon, parens, or spaced hyphen).
- Video output is always timestamp-named (`Recording YYYY-MM-DD at HH.MM.SS.mov`); smart/OCR naming is image-only.
- `screencapture` video uses `-J video`, adds `-g` only when mic audio is enabled, and does NOT pass `-x` (the native start/stop chime is the only "recording" feedback, since there is no thumbnail during recording).

---

### Task 1: Video capture in `capture.js` (with automated test)

**Files:**
- Modify: `src/capture.js`
- Create: `test/capture.test.js`
- Modify: `package.json` (add `test` script)

**Interfaces:**
- Consumes: nothing (foundation task).
- Produces:
  - `videoCaptureArgs(audio: boolean) -> string[]` — `['-J','video']`, plus `'-g'` when `audio` is true.
  - `captureVideo({ audio }: { audio?: boolean }) -> Promise<string|null>` — resolves to a temp `.mov` path, `null` on cancel; rejects on real `screencapture` failure.
  - `getTempPath(ext?: string) -> string` — temp path ending in `.${ext}` (default `png`).

- [ ] **Step 1: Write the failing test**

Create `test/capture.test.js`:

```js
const assert = require('assert');
const { videoCaptureArgs, captureVideo, getTempPath } = require('../src/capture');

// videoCaptureArgs builds the right screencapture flags
assert.deepStrictEqual(videoCaptureArgs(false), ['-J', 'video'], 'no audio -> -J video only');
assert.deepStrictEqual(videoCaptureArgs(true), ['-J', 'video', '-g'], 'audio -> adds -g');
assert.ok(!videoCaptureArgs(false).includes('-x'), 'video keeps the start/stop chime (no -x)');

// getTempPath generalization: default stays .png, video is .mov
assert.ok(getTempPath().endsWith('.png'), 'default temp path is .png');
assert.ok(getTempPath('mov').endsWith('.mov'), 'video temp path is .mov');

// captureVideo is exported and callable (not invoked here: it would launch the recorder)
assert.strictEqual(typeof captureVideo, 'function', 'captureVideo is exported as a function');

console.log('capture.test.js: all assertions passed');
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node test/capture.test.js`
Expected: FAIL — `TypeError: videoCaptureArgs is not a function` (the new exports do not exist yet).

- [ ] **Step 3: Implement in `src/capture.js`**

Generalize `getTempPath` to accept an extension. Change:

```js
function getTempPath() {
  const id = `${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
  return path.join(os.tmpdir(), `screenshot_${id}.png`);
}
```

to:

```js
function getTempPath(ext = 'png') {
  const id = `${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
  return path.join(os.tmpdir(), `screenshot_${id}.${ext}`);
}
```

Generalize `runCapture` to take the extension. Change its signature and first line:

```js
function runCapture(args) {
  return new Promise((resolve, reject) => {
    const tempPath = getTempPath();
```

to:

```js
function runCapture(args, ext = 'png') {
  return new Promise((resolve, reject) => {
    const tempPath = getTempPath(ext);
```

Add the two new functions after `captureWindow`:

```js
function videoCaptureArgs(audio) {
  // -J video = interactive video selection (region or full screen, native
  // menu-bar stop). -g adds default mic input. No -x: keep the native
  // start/stop chime as the only "recording" feedback.
  const args = ['-J', 'video'];
  if (audio) args.push('-g');
  return args;
}

function captureVideo({ audio } = {}) {
  return runCapture(videoCaptureArgs(audio), 'mov');
}
```

Update the exports line to add the three new symbols:

```js
module.exports = { captureArea, captureFullscreen, captureWindow, captureVideo, videoCaptureArgs, getTempPath, cleanupTempFile, cleanupAllTempFiles };
```

- [ ] **Step 4: Wire the npm test script**

In `package.json`, change the `scripts` block:

```json
  "scripts": {
    "start": "electron .",
    "dev": "electron . --dev",
    "build": "electron-builder --mac"
  },
```

to:

```json
  "scripts": {
    "start": "electron .",
    "dev": "electron . --dev",
    "build": "electron-builder --mac",
    "test": "node test/capture.test.js"
  },
```

- [ ] **Step 5: Run test to verify it passes**

Run: `npm test`
Expected: PASS — prints `capture.test.js: all assertions passed`, exit code 0.

- [ ] **Step 6: Commit**

```bash
git add src/capture.js test/capture.test.js package.json
git commit -m "feat: add captureVideo via screencapture -J video"
```

---

### Task 2: Recording action and triggers in `main.js`

**Files:**
- Modify: `main.js`

**Interfaces:**
- Consumes: `captureVideo({ audio })` from Task 1.
- Produces: `doRecord()`, `generateVideoFilename()`, store keys `shortcutRecord` and `recordAudio`, the "Record Screen" tray item, and the `shortcutRecord` global hotkey.

- [ ] **Step 1: Import `captureVideo`**

Change the capture require (near the top):

```js
const { captureArea, captureFullscreen, captureWindow, cleanupAllTempFiles } = require('./src/capture');
```

to:

```js
const { captureArea, captureFullscreen, captureWindow, captureVideo, cleanupAllTempFiles } = require('./src/capture');
```

- [ ] **Step 2: Add store defaults**

In the `store` defaults, change:

```js
    shortcutArea: 'CommandOrControl+Shift+4',
    shortcutFullscreen: 'CommandOrControl+Shift+3',
    shortcutWindow: 'CommandOrControl+Shift+5',
  },
```

to:

```js
    shortcutArea: 'CommandOrControl+Shift+4',
    shortcutFullscreen: 'CommandOrControl+Shift+3',
    shortcutWindow: 'CommandOrControl+Shift+5',
    shortcutRecord: 'CommandOrControl+Shift+6',
    recordAudio: false,
  },
```

- [ ] **Step 3: Add the "Record Screen" item to the initial tray menu**

In `createTray`, the menu template has a "Capture Window" entry followed by a `{ type: 'separator' }`. Insert the Record Screen item between them. Change:

```js
    {
      label: 'Capture Window',
      accelerator: 'CommandOrControl+Shift+5',
      click: () => doCapture('window'),
    },
    { type: 'separator' },
```

to:

```js
    {
      label: 'Capture Window',
      accelerator: 'CommandOrControl+Shift+5',
      click: () => doCapture('window'),
    },
    {
      label: 'Record Screen',
      accelerator: 'CommandOrControl+Shift+6',
      click: () => doRecord(),
    },
    { type: 'separator' },
```

- [ ] **Step 4: Add `generateVideoFilename`**

Immediately after the existing `generateFilename` function, add:

```js
function generateVideoFilename() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `Recording ${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} at ${pad(now.getHours())}.${pad(now.getMinutes())}.${pad(now.getSeconds())}.mov`;
}
```

- [ ] **Step 5: Add `doRecord`**

Immediately after the existing `doCapture` function, add:

```js
async function doRecord() {
  let moviePath = null;
  try {
    moviePath = await captureVideo({ audio: store.get('recordAudio') });
  } catch (err) {
    log.error('Recording failed:', err);
    const perm = store.get('recordAudio') ? 'Screen Recording and Microphone' : 'Screen Recording';
    new Notification({
      title: 'Reticle',
      body: `Recording failed: ${err.message}. Check ${perm} permission in System Settings.`,
    }).show();
    return;
  }

  if (!moviePath) return; // User cancelled

  try {
    const folder = ensureSaveFolder();
    const savePath = path.join(folder, generateVideoFilename());
    fs.copyFileSync(moviePath, savePath);
    const note = new Notification({
      title: 'Reticle',
      body: 'Recording saved. Click to reveal in Finder.',
    });
    note.on('click', () => shell.showItemInFolder(savePath));
    note.show();
  } catch (err) {
    log.error('Failed to save recording:', err);
    new Notification({
      title: 'Reticle',
      body: `Failed to save recording: ${err.message}`,
    }).show();
  }
}
```

- [ ] **Step 6: Register the record hotkey**

In `registerShortcuts`, change the `shortcuts` array:

```js
  const shortcuts = [
    [store.get('shortcutArea'), () => doCapture('area')],
    [store.get('shortcutFullscreen'), () => doCapture('fullscreen')],
    [store.get('shortcutWindow'), () => doCapture('window')],
  ];
```

to:

```js
  const shortcuts = [
    [store.get('shortcutArea'), () => doCapture('area')],
    [store.get('shortcutFullscreen'), () => doCapture('fullscreen')],
    [store.get('shortcutWindow'), () => doCapture('window')],
    [store.get('shortcutRecord'), () => doRecord()],
  ];
```

- [ ] **Step 7: Add Record Screen to the rebuilt tray menu**

Still in `registerShortcuts`, the menu is rebuilt to refresh accelerator labels. Change:

```js
      { label: 'Capture Window', accelerator: store.get('shortcutWindow'), click: () => doCapture('window') },
      { type: 'separator' },
```

to:

```js
      { label: 'Capture Window', accelerator: store.get('shortcutWindow'), click: () => doCapture('window') },
      { label: 'Record Screen', accelerator: store.get('shortcutRecord'), click: () => doRecord() },
      { type: 'separator' },
```

- [ ] **Step 8: Add the record hotkey to the watchdog**

In `app.whenReady().then(...)`, the watchdog `setInterval` builds an `accels` list. Change:

```js
    const accels = [
      store.get('shortcutArea'),
      store.get('shortcutFullscreen'),
      store.get('shortcutWindow'),
    ].filter(Boolean);
```

to:

```js
    const accels = [
      store.get('shortcutArea'),
      store.get('shortcutFullscreen'),
      store.get('shortcutWindow'),
      store.get('shortcutRecord'),
    ].filter(Boolean);
```

- [ ] **Step 9: Syntax check**

Run: `node --check main.js`
Expected: no output, exit code 0 (syntax valid).

- [ ] **Step 10: Manual verification**

Run: `npm start`
Then verify:
1. Tray menu shows "Record Screen   ⌘⇧6" right under "Capture Window".
2. Clicking it opens the native video overlay; record a 2-3s region clip, then click the menu-bar stop button.
3. A Reticle notification "Recording saved…" appears; clicking it reveals a `Recording ….mov` in the Screenshots folder; the file plays.
4. Press `Cmd+Shift+6` and confirm the same overlay appears.
5. Press the overlay's Esc/cancel before recording: no file is saved, no error notification.

Quit the dev app when done.

- [ ] **Step 11: Commit**

```bash
git add main.js
git commit -m "feat: Record Screen tray item and Cmd+Shift+6 hotkey"
```

---

### Task 3: Preferences UI for audio toggle and record hotkey

**Files:**
- Modify: `src/preferences/preferences.html`
- Modify: `src/preferences/preferences.js`
- Modify: `main.js` (preferences window height)

**Interfaces:**
- Consumes: store keys `recordAudio` and `shortcutRecord` (Task 2); the existing `set-preference` IPC handler, which already calls `registerShortcuts()` for any key starting with `shortcut`.
- Produces: a `record-audio` checkbox and a `shortcut-record` shortcut row wired to those store keys.

- [ ] **Step 1: Add the audio toggle to `preferences.html`**

After the "Auto-Save to Folder" setting block (the `<div class="setting">` containing `id="auto-save"`, which closes with `</div>` before `<div class="section-header">Smart Naming</div>`), insert:

```html
    <div class="setting">
      <label>Record Microphone Audio</label>
      <div class="setting-row">
        <label class="toggle-label">
          <input type="checkbox" id="record-audio">
          <span>Capture microphone input while recording video</span>
        </label>
      </div>
      <div class="setting-row" style="margin-top: 4px;">
        <label style="color: var(--muted-foreground); font-size: 12px; font-weight: 500;">macOS records microphone input only, not system audio.</label>
      </div>
    </div>
```

- [ ] **Step 2: Add the Record Screen shortcut row to `preferences.html`**

After the "Capture Window" shortcut setting block (the `<div class="setting">` containing `id="shortcut-window"`), and before the `</div>` that closes `#content`, insert:

```html
    <div class="setting">
      <label>Record Screen</label>
      <div class="setting-row">
        <input type="text" class="shortcut-input" id="shortcut-record" readonly placeholder="Click to record...">
        <button class="shortcut-record" data-target="shortcut-record">Record</button>
      </div>
    </div>
```

- [ ] **Step 3: Register the shortcut mapping in `preferences.js`**

Change:

```js
const shortcutMap = {
  'shortcut-area': 'shortcutArea',
  'shortcut-fullscreen': 'shortcutFullscreen',
  'shortcut-window': 'shortcutWindow',
};
```

to:

```js
const shortcutMap = {
  'shortcut-area': 'shortcutArea',
  'shortcut-fullscreen': 'shortcutFullscreen',
  'shortcut-window': 'shortcutWindow',
  'shortcut-record': 'shortcutRecord',
};
```

- [ ] **Step 4: Load the new values in `init()`**

In `init()`, after the line `document.getElementById('use-ai-model').checked = prefs.useAIModel || false;`, add:

```js
  document.getElementById('record-audio').checked = prefs.recordAudio || false;
```

And after the line `document.getElementById('shortcut-window').value = prefs.shortcutWindow || '';`, add:

```js
  document.getElementById('shortcut-record').value = prefs.shortcutRecord || '';
```

- [ ] **Step 5: Persist the audio toggle on change**

After the existing `auto-save` change listener block, add:

```js
document.getElementById('record-audio').addEventListener('change', (e) => {
  window.api.setPreference('recordAudio', e.target.checked);
});
```

- [ ] **Step 6: Make the new rows reachable**

The preferences window is fixed-height and non-resizable; two new rows are added. In `main.js` `openPreferences`, change `height: 750,` to `height: 820,`.

- [ ] **Step 7: Syntax check**

Run: `node --check src/preferences/preferences.js && node --check main.js`
Expected: no output, exit code 0.

- [ ] **Step 8: Manual verification**

Run: `npm start`, open Preferences from the tray. Verify:
1. "Record Microphone Audio" toggle and the "macOS records microphone input only…" note appear.
2. "Record Screen" shortcut row appears under "Capture Window", pre-filled with `⌘⇧6` (Command+Shift+6).
3. All settings are reachable (no content cut off at the bottom).
4. Toggle "Record Microphone Audio" on, close and reopen Preferences: it stays on.
5. Rebind "Record Screen" to a new chord (e.g. `Cmd+Shift+0`); confirm the tray accelerator updates and the new chord triggers a recording.

Quit the dev app when done.

- [ ] **Step 9: Commit**

```bash
git add src/preferences/preferences.html src/preferences/preferences.js main.js
git commit -m "feat: preferences for record audio toggle and record hotkey"
```

---

### Task 4: End-to-end integration verification

**Files:** none (verification gate).

**Interfaces:**
- Consumes: the complete feature from Tasks 1-3.
- Produces: confidence that the interactive native flow works end to end.

- [ ] **Step 1: Full end-to-end run**

Run: `npm start`. Walk the full spec test checklist:
1. Record a **region** clip via the tray menu; stop via the menu-bar stop button; confirm the saved `.mov` plays and the notification reveals it in Finder.
2. Record a **full-screen** clip via `Cmd+Shift+6`; confirm save + notification + reveal.
3. Enable "Record Microphone Audio" in Preferences, record a clip while speaking; confirm the `.mov` contains audio.
4. Cancel a recording before it starts; confirm no file and no error notification.
5. Confirm a screenshot (`Cmd+Shift+4`) still works normally (thumbnail, clipboard, editor) and is unaffected by the recording code.

- [ ] **Step 2: Confirm the `-J video` path-honoring assumption**

Critical check: confirm `screencapture -J video <tempfile>.mov` actually writes to our temp path (interactive modes can sometimes route output to the default screenshot location). If a recording completes but no notification fires, inspect `~/Library/Logs/reticle/main.log` (dev uses lowercase `reticle`) for `screencapture exited 0 but wrote no file`. If that occurs, the fallback is to drop `-J video` in favor of `-v` (full-screen, non-interactive) which reliably honors the file path; revisit the spec's "interactive" decision with the user before changing it.

- [ ] **Step 3: Report**

Summarize results to the user with evidence (which clips recorded, file paths, whether audio worked). Do NOT claim success for any checklist item not actually observed.

---

## Notes for the implementer

- This project has no test framework. Task 1 adds a single dependency-free `node` assertion file for the pure logic; everything else is verified manually by running the app, which is this project's established practice. Do not introduce jest/mocha/vitest.
- Global shortcuts and the native recording overlay cannot be exercised headlessly or by a subagent (no pixels, no synthetic global hotkeys when the session is locked). The manual steps must be run by a human at the machine.
- After all tasks pass and the user confirms, the standard close-out is the `superpowers:finishing-a-development-branch` skill (merge decision is the user's call; do not push to `origin` without asking).
