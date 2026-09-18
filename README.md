# Reticle

A minimalist screenshot and annotation tool for macOS, built with Electron.

Reticle lives in your menu bar and replaces the default macOS screenshot workflow with instant clipboard copying, a full annotation editor, screenshot chaining, and smart OCR-based file naming.

## Features

**Capture**
- Area, fullscreen, and window capture plus region video recording, with customizable keyboard shortcuts
- Screenshots auto-copy to clipboard instantly — paste anywhere without extra steps
- Record a selected screen region to a QuickTime movie; press the shortcut again or click Stop to finish
- Thumbnail preview appears briefly in the corner, then fades away

**Annotate**
- Full editor with arrows, rectangles, ovals, lines, freehand drawing, text, highlight, blur, counters, crop, and copy-region paste
- Copy a region of one screenshot and paste it onto another as a movable stamp (S to select, Cmd+V to paste)
- Change colors on selected objects — click a swatch to recolor any shape or text
- Undo/redo with keyboard shortcuts and toolbar buttons
- Custom rotation handles with visual indicators

**Screenshot Chaining**
- Take multiple screenshots in a row — they queue up automatically
- Badge shows count on the thumbnail popup
- "Paste All" copies all queued screenshots to clipboard at once
- Editor lets you cycle through queued images with Previous/Next navigation
- Edits persist when switching between images
- Configurable queue timeout (15s to 5 minutes)

**Smart Naming**
- OCR extracts visible text from screenshots to generate meaningful filenames
- Intelligent scoring prioritizes window titles and headings over code or UI noise
- Falls back to timestamp when no text is found
- Optional DeepSeek Flash vision naming (API key in Preferences; OCR is the fallback)

**Preferences**
- Customizable keyboard shortcuts for all capture modes
- Default annotation tool, color, stroke width, and font size
- Auto-save to folder
- Screenshot chaining toggle and queue timeout
- Save folder selection

## Install

### From DMG

Download the latest DMG from [Releases](https://github.com/sammersheikh/reticle/releases), open it, and drag Reticle to Applications.

On first launch, right-click the app and select "Open" (required for unsigned apps). Grant Screen Recording permission when prompted.

### From Source

```bash
git clone https://github.com/sammersheikh/reticle.git
cd reticle
npm install
npm start
```

### Build

```bash
npm run build
```

Outputs a DMG to `dist/`.

## Keyboard Shortcuts

| Action | Default |
|--------|---------|
| Capture Area | Cmd+Shift+4 |
| Capture Fullscreen | Cmd+Shift+3 |
| Capture Window | Cmd+Shift+5 |
| Record Area | Cmd+Shift+6 |

### Editor Shortcuts

| Tool | Key |
|------|-----|
| Select | V |
| Arrow | A |
| Rectangle | R |
| Oval | O |
| Line | L |
| Freehand | P |
| Text | T |
| Highlight | H |
| Blur | B |
| Counter | N |
| Crop | C |
| Copy region | S |
| Paste region | Cmd+V |
| Undo | Cmd+Z |
| Redo | Cmd+Shift+Z |
| Delete | Backspace |

## Tech Stack

- **Electron 28** — cross-platform desktop app
- **Fabric.js 5** — canvas-based annotation editor
- **electron-store** — persistent preferences
- **electron-builder** — app packaging and DMG creation
- **macOS Vision framework** — on-device OCR for smart naming
- **DeepSeek Flash** - optional vision naming via the Chat Completions API

## License

MIT
