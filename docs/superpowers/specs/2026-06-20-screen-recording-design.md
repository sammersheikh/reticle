# Reticle Screen Recording — Design

**Date:** 2026-06-20
**Branch:** `feature/screen-recording` (off `feature/capture-reliability`)
**Status:** Approved, pre-implementation

## Goal

Add screen recording to Reticle as a tray-menu action plus a global hotkey,
producing a saved `.mov` file. Recording is a sibling of the existing
screenshot captures, not a new subsystem.

## Approach

Reuse the existing `screencapture` shell-out. On macOS 26.5 the native
`screencapture` binary records video, so there are **no new dependencies**
(no ffmpeg, no Electron `desktopCapturer`/`MediaRecorder` renderer).

Relevant `screencapture` flags (confirmed on this machine, macOS 26.5):

- `-J video` — interactive: drag a region or pick full screen, click Record;
  stop via the native menu-bar stop icon.
- `-g` — capture default microphone input during recording.
- `-v` — non-interactive full-screen recording (not used; we use `-J video`).

The recording path is deliberately simpler than the screenshot path: it
**bypasses the thumbnail window, the image editor, the chaining queue, and
clipboard auto-copy**, because those are all image-specific. Video just
records → saves → notifies.

## Decisions (from brainstorming)

| Decision | Choice |
|---|---|
| Start UX | Interactive (`-J video`): region or full screen, native menu-bar stop |
| Microphone audio | Off by default; Preferences toggle (`recordAudio`) adds `-g` |
| After stop | Save to save folder + Reticle notification; click notification reveals in Finder |
| Global hotkey | Yes, default `Cmd+Shift+6` (`shortcutRecord`), editable in Preferences |
| Tray placement | Right after "Capture Window", before the first separator |
| Editor/thumbnail | Video skips both — image-only pipelines |
| Clipboard | No clipboard write for video |
| Filename | `Recording YYYY-MM-DD at HH.MM.SS.mov` (timestamp; no smart/OCR naming) |
| Recording feedback | Skip `-x` for video so the native start/stop chime is audible (no thumbnail during recording) |

## Components

### 1. `src/capture.js`

- Generalize the temp-path helper so the extension is parameterizable
  (currently hardcoded to `.png`). The temp `.mov` is added to the same
  `tempFiles` set so `cleanupAllTempFiles()` removes it on quit.
- Add `captureVideo({ audio })`:
  - args: `['-J', 'video']`, plus `'-g'` when `audio` is true. Do **not**
    pass `-x` (keep the start/stop chime as feedback).
  - Runs through the shared runner with a `.mov` temp path.
  - Returns the temp `.mov` path, `null` on cancel (Esc / no file written),
    or throws on real stderr failure — same contract as the screenshot
    capture functions.
- Export `captureVideo` alongside the existing functions.

### 2. `main.js`

- `store` defaults: add `recordAudio: false` and
  `shortcutRecord: 'CommandOrControl+Shift+6'`.
- `doRecord()` (async):
  - `const moviePath = await captureVideo({ audio: store.get('recordAudio') })`
  - On error: reuse the existing failure `Notification` pattern, with body
    mentioning Screen Recording / Microphone permission.
  - On `null`: silent return (user cancelled), matching `doCapture`.
  - On success: copy the temp `.mov` into the save folder as
    `Recording YYYY-MM-DD at HH.MM.SS.mov`, then show a Reticle
    `Notification`. Wire its `click` event to
    `shell.showItemInFolder(savePath)`.
  - Does **not** touch `screenshotQueue`, the thumbnail window, the editor,
    or the clipboard.
- Tray menu (`createTray`): add `{ label: 'Record Screen', accelerator:
  store.get('shortcutRecord'), click: () => doRecord() }` immediately after
  "Capture Window", before the first separator.
- `registerShortcuts`:
  - add `[store.get('shortcutRecord'), () => doRecord()]` to the `shortcuts`
    array.
  - add the record accelerator to the rebuilt tray menu (the rebuild block
    mirrors `createTray`).
  - add `store.get('shortcutRecord')` to the watchdog `accels` list so the
    record hotkey self-heals like the other three.
- Add a dedicated `generateVideoFilename()` helper (parallel to the existing
  `generateFilename()`) producing `Recording YYYY-MM-DD at HH.MM.SS.mov`.
  Smart/OCR naming is not applied to video.

### 3. `src/preferences/`

- `preferences.html`:
  - Add a "Record Microphone Audio" toggle (`<input type="checkbox"
    id="record-audio">`) modeled on the `auto-save` row, with helper text:
    "macOS records microphone input only, not system audio."
  - Add a "Record Screen" shortcut row (`<input class="shortcut-input"
    id="shortcut-record">` + a `data-target="shortcut-record"` Record button),
    modeled on the existing three shortcut rows, placed after "Capture Window".
- `preferences.js`:
  - `shortcutMap['shortcut-record'] = 'shortcutRecord'`.
  - In `init()`: load `record-audio` checked state from `prefs.recordAudio`
    and `shortcut-record` value from `prefs.shortcutRecord`.
  - Add a `change` listener for `record-audio` calling
    `setPreference('recordAudio', e.target.checked)`.
  - The existing generic shortcut-recording keydown handler and the
    `set-preference` IPC (which re-registers on any `shortcut*` key) handle the
    new hotkey with no further changes.

## Data flow

```
hotkey / menu  → doRecord()
                   → captureVideo({audio})  → screencapture -J video [-g] tmp.mov
                         (user records, clicks menu-bar stop)
                   → copy tmp.mov → <saveFolder>/Recording …​.mov
                   → Notification("Recording saved")  --click--> reveal in Finder
```

## Edge cases

- **Cancel before recording** (Esc): `screencapture` writes no file → `null` →
  silent return.
- **Permission denied**: stderr is non-empty → throw → failure notification.
  Screen Recording is already granted (screenshots use it); microphone prompts
  on first `-g` use.
- **Recording while a screenshot thumbnail is showing**: independent — the
  video path never touches the thumbnail window or queue.
- **Large temp `.mov`**: added to `tempFiles`; removed by
  `cleanupAllTempFiles()` on quit. The saved copy in the save folder persists.
- **Hotkey already in use**: surfaced by the existing registration-failure
  notification, same as the other shortcuts.

## Testing

Manual, in the live app (recording is interactive; subagent/headless runs
can't drive the native overlay or see pixels):

1. `npm start` from source.
2. Trigger via tray menu and via `Cmd+Shift+6`.
3. Verify both region-selected and full-screen recordings.
4. Verify the menu-bar stop button ends the recording and writes the file.
5. Confirm the saved `.mov` plays and the notification reveals it in Finder.
6. Toggle "Record Microphone Audio" on; confirm the setting round-trips and a
   recording captures mic audio.
7. Rebind the record hotkey in Preferences; confirm the new binding works and
   the tray accelerator label updates.

No automated tests exist in this project; verification is manual per the
project's established practice.

## Addendum 2026-06-21 — macOS 26 share-dialog fix (v1.4.1)

Shipping `-J video` revealed that on macOS 26 the interactive video flag routes
through the ScreenCaptureKit "share your screen" picker (live preview, sharing
language) instead of the old Cmd+Shift+5 toolbar. Recording and saving worked
correctly, but the entry UX read as screen sharing.

Fix: `videoCaptureArgs` now returns `['-v']` (direct full-screen recording,
native menu-bar stop, no share picker) instead of `['-J','video']`. Verified
`screencapture -v` stops cleanly via SIGINT and writes a valid `.mov`
(SIGTERM does not finalize the file).

Trade-off accepted by the user: full-screen recording for now. Interactive
**region** selection without the share picker is a planned follow-up — macOS 26
has no `screencapture` flag for it, so it requires a custom drag-to-select
overlay in Reticle feeding `screencapture -v -R<x,y,w,h>` (coordinates map
cleanly between Electron screen points and `-R`; stop via SIGINT or native).

## Out of scope (YAGNI)

- System/internal audio capture (not supported by `screencapture`).
- In-app recording controls / timer / pause (rely on the native menu-bar stop).
- Video trimming or editing.
- Recording-specific thumbnail preview.
- Time-limited recordings (`-V`), show-clicks (`-k`).
