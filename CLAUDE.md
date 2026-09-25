# Reticle - Project Notes

macOS menu bar screenshot + annotation app. Electron 28, Fabric.js 5, electron-store, electron-updater. No framework, no build step for the renderer: plain HTML/CSS/JS loaded from `src/`.

## Commands

| Task | Command |
|------|---------|
| Run the app | `npm start` |
| Unit tests | `npm test` (node --test, 57 tests) |
| Render every UI surface to PNGs | `npm run preview:ui` (writes to `/tmp/reticle-ui/<timestamp>/`) |
| Build DMG | `npm run build` |

Gotcha: in some agent shells `ELECTRON_RUN_AS_NODE=1` is set globally, which makes `electron` run as plain Node. Prefix with `env -u ELECTRON_RUN_AS_NODE` for the preview harness or launching the app.

## Architecture

Main process: `main.js` (windows, tray, global shortcuts, IPC, gating) + `preload.js` (`window.api`, 40+ methods, contextBridge). Every renderer shares the one preload.

Surfaces (all frameless or hiddenInset, all dark-only, all live in `src/`):

| Surface | Path | Window style |
|---------|------|--------------|
| Menu bar popover | `menu/` | frameless, transparent, positioned under the tray, content-height |
| Preferences | `preferences/` | hiddenInset, 480x800, 4 panes (General/Naming/Shortcuts/About) |
| Editor | `editor/` | hiddenInset, 80% of work area, Fabric canvas |
| Thumbnail popup | `thumbnail/` | frameless transparent panel, pre-warmed and reused |
| Onboarding | `onboarding/` | frameless transparent, 6 pages, live permission checklist |
| What's New | `whats-new/` | frameless transparent, one card per release |
| Feature tour | `tour/` | frameless transparent, 876x656, sidebar + detail |
| Recording HUD + frame | `recorder/` | frameless transparent |
| Region overlay | `overlay/` | one full-display panel per display |

Shared design system (the source of truth for any UI work):
- `src/shared/theme.css` - color/radius/shadow/type tokens, component primitives (.btn, .card, .row, .switch, .segmented, .kbd, .input), and motion recipes (.t-dropdown, .t-modal, .t-toast, .t-page, .t-panel, .t-stagger, .t-shimmer, .t-badge-pop, .t-text-swap, .t-icon-swap, .t-shake). Motion tokens follow the transitions.dev scale (`--duration-quick` 150ms, `--duration-fast` 250ms, `--ease-smooth-out`, etc.); reference files were adapted from transitions.dev (MIT).
- `src/shared/ui.js` - `window.ReticleUI`: initSwitch, initSegmented, showToast/hideToast, swapText, iconSwap, shake, stagger, kbd(accelerator), openLayer/closeLayer.
- `src/shared/icons.js` - `reticleIcon(name, size)` returns an inline SVG string.

Every surface is transparent + CSS-rounded + CSS-shadowed, with 28px body padding for aux windows (10px for the menu popover) so the shadow is not clipped.

## Capture resolution and editor zoom

- macOS captures are 2x pixels tagged 144 dpi. `src/png-dpi.js` reads/writes that pHYs tag.
- Editor scene = image pixels at full resolution. `imageScale` is the capture density, `zoom` is CSS px per image px, so real size is `zoom = 1 / imageScale` (shown as 100%). Math lives in `src/zoom-math.js`.
- Annotation sizes go through `pt()` so they are in points. Every export goes through `sceneDataURL()` (full res regardless of zoom) and passes `imageScale` to main, which re-tags the PNG.
- Clipboard writes use `public.png` raw bytes, not `clipboard.writeImage` (that drops the dpi tag and pastes at double size).
- Cmd +/-/0/9 are intercepted in `before-input-event` on the editor so the default View menu cannot page-zoom the UI.

## Update system (per-release placards)

- `src/updates/whats-new.js` - code-defined registry keyed by exact marketing version. Ships with the build, so there is no file/version skew. A version with no entry is a silent no-op.
- Flow: on launch, if `onboardingSeen` is false, open the onboarding window. Completing onboarding sets `onboardingSeen` and marks the current version's What's New seen (onboarding supersedes it). Otherwise, if the running version has a registry entry and `lastSeenWhatsNewVersion !== current`, open the What's New card.
- Entry points to the tour: What's New footer, Preferences > About (What's New / Feature Tour / Show Welcome Tour), menu bar panel.
- `src/tour/tour-data.js` - bundled tour inventory (`id/title/tagline/body/symbol/howTo/isNew`). Set `isNew: true` only for features that are new in the current release.

Adding a release:
1. Bump `package.json` version.
2. Add an entry to `whats-new.js` keyed by the new version (3-5 bullets, icons from `icons.js`).
3. Flip `isNew` in `tour-data.js` for the newly added features, clear it on the previous ones.
4. Rebuild.

## Store keys (electron-store, defaults in main.js)

Existing capture keys plus: `onboardingSeen` (bool), `lastSeenWhatsNewVersion` (string). String equality, never ordering: reinstalling shows the card once more, which is fine.

## Conventions

- Dark mode only. Do not add a light theme.
- UI changes should use the shared tokens/classes first; do not hardcode hsl() values in surface CSS.
- Keep motion on the shared tokens; every recipe has a `prefers-reduced-motion` guard, keep it.
- No emojis, no em-dashes or en-dashes in any output or string.
- Git: never work on `main`. Feature branch, conventional commits, merge with `--no-ff` after approval.
- Design changes: run `npm run preview:ui`, look at every affected PNG yourself, and embed screenshots of every affected surface (all onboarding pages, all Preferences panes, menu, editor, thumbnail, HUD) in the reply. The overlay cannot be captured; say so explicitly when it changes.

## Current state (2026-09-19)

v1.7.0, merged to `main`: full UI pass. Menu bar panel replaced the native context menu on left click (right click still pops the native menu); Preferences rebuilt with segmented panes, switches, and keycap shortcut recording; editor/thumbnail/HUD/overlay restyled onto the design system; first-run onboarding, What's New registry, and the feature tour added. `scripts/capture-ui.js` is the visual QA harness.

Not done / possible follow-ups:
- The onboarding skill's macOS capture pipeline (real screen recordings in the tour cards) was not executed; the tour detail currently uses a large icon slot designed to be swapped for a real clip (`tour.js` `renderDetail` visual slot).
- What's New registry contains only 1.7.0; future releases need an entry or they stay silent by design.
- Editor options-bar entrance and some micro-interactions are CSS-only; no per-tool icon swap animation.
