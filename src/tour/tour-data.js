/* Bundled feature tour inventory: one entry per user-facing feature,
   ordered by everyday importance. `symbol` names resolve against
   src/shared/icons.js. `isNew` drives NEW pills and should be true
   only for features introduced or substantially rebuilt in the
   current release. */

const TOUR_FEATURES = [
  {
    id: 'capture-area',
    title: 'Capture Area',
    tagline: 'Drag once, the region lands on your clipboard.',
    body: 'Press the shortcut, drag a region, and Reticle snaps it to the pixel, copies it to the clipboard, and shows a brief thumbnail. Pasting anywhere is one keystroke away. The selection overlay dims the screen so you can see exactly what is in frame before you let go.',
    symbol: 'area',
    howTo: [
      'Press Command Shift 4 (customizable in Preferences).',
      'Drag the region you want. Escape cancels.',
      'Paste straight into any app: the image is already on your clipboard.',
    ],
    isNew: false,
  },
  {
    id: 'capture-fullscreen',
    title: 'Capture Fullscreen',
    tagline: 'The whole display, no dialog, no clutter.',
    body: 'One shortcut grabs the entire display under your cursor and copies it instantly. Handy for showing full layouts, dashboards, or anything where selecting a region is more work than just grabbing everything.',
    symbol: 'fullscreen',
    howTo: [
      'Press Command Shift 3 over the display you want.',
      'Open the thumbnail to annotate, or keep working: it is already copied.',
    ],
    isNew: false,
  },
  {
    id: 'capture-window',
    title: 'Capture Window',
    tagline: 'Click a window; Reticle trims the rest.',
    body: 'Window capture highlights each window as you hover and captures just that surface with its shadow intact. Great for bug reports and documentation where the context of the window matters.',
    symbol: 'window',
    howTo: [
      'Press Command Shift 5.',
      'Move over the target window and click.',
      'The window is copied and queued like any other capture.',
    ],
    isNew: false,
  },
  {
    id: 'record-area',
    title: 'Record Area',
    tagline: 'Turn a region into a movie, stop from the HUD.',
    body: 'Select a region and Reticle records it to a QuickTime movie with a floating timer HUD and a live frame around the capture. Press the shortcut again or click Stop to finish; the file is copied and previewed like a screenshot.',
    symbol: 'record',
    howTo: [
      'Press Command Shift 6 and drag the region to record.',
      'Use the HUD to watch the timer; click Stop when done.',
      'Press Command Shift 6 again to stop without touching the HUD.',
    ],
    isNew: false,
  },
  {
    id: 'annotate',
    title: 'Annotate anything',
    tagline: 'Arrows, shapes, text, blur, counters.',
    body: 'The editor opens with the full toolset: arrows, rectangles, ovals, lines, freehand, text, highlight, blur, counters, and crop. Colors and stroke width are set once and remembered, undo is 50 steps deep, and every edit persists per queued screenshot.',
    symbol: 'edit',
    howTo: [
      'Open a capture from the thumbnail or press E on it.',
      'Pick a tool by letter: A arrows, R rectangles, T text, H highlight, B blur.',
      'Copy or save from the action bar when the markup reads the way you want.',
    ],
    isNew: false,
  },
  {
    id: 'copy-region',
    title: 'Copy and paste regions',
    tagline: 'Lift a piece of one screenshot onto another.',
    body: 'Press S to select a region, then Command C. Move to another screenshot in the queue and press Command V: the region arrives as a movable stamp you can position and style like any other object. Perfect for reusing a chart or a button across shots.',
    symbol: 'copy',
    howTo: [
      'In the editor, press S and drag around the area you want.',
      'Press Command C to lift it.',
      'Switch images with the queue arrows, then Command V to paste.',
    ],
    isNew: false,
  },
  {
    id: 'chaining',
    title: 'Screenshot chaining',
    tagline: 'Take a run of shots; they queue themselves.',
    body: 'Every capture joins a queue instead of replacing the last one. The thumbnail shows a count badge, Paste All puts the whole run on the clipboard as files, and the editor walks the queue with previous and next buttons. The queue clears itself after a timeout you control.',
    symbol: 'layers',
    howTo: [
      'Take several captures in a row without opening the editor.',
      'Use the badge on the thumbnail to see how many are queued.',
      'Click Paste All, or step through them in the editor.',
    ],
    isNew: false,
  },
  {
    id: 'smart-naming',
    title: 'Smart naming',
    tagline: 'Filenames read like the screenshot, not a timestamp.',
    body: 'On-device OCR reads the visible text and scores it: window titles and headings beat code and UI noise, so a screenshot of a planning doc saves as something like Q3 roadmap sync.png. When no text is found it falls back to a clean timestamp.',
    symbol: 'wand',
    howTo: [
      'Leave Smart Naming on in Preferences.',
      'Capture a screen with a clear heading.',
      'Save from the editor and check the suggested filename.',
    ],
    isNew: false,
  },
  {
    id: 'ai-naming',
    title: 'AI naming (optional)',
    tagline: 'Let a vision model name the hard ones.',
    body: 'With an API key in Preferences, Reticle can send the image to DeepSeek Flash for a smarter filename when OCR text is too thin to be useful. It is off by default and OCR remains the fallback, so naming never blocks a capture.',
    symbol: 'sparkles',
    howTo: [
      'Open Preferences and go to Smart Naming.',
      'Paste a DeepSeek API key and turn on AI naming.',
      'OCR still runs first; the model only steps in when text is sparse.',
    ],
    isNew: false,
  },
  {
    id: 'menu-bar-panel',
    title: 'Menu bar panel',
    tagline: 'Capture, record, and your last shot in one panel.',
    body: 'Click the Reticle icon for a redesigned panel: every capture mode with its shortcut, a live recording timer, your most recent screenshot with Edit, Copy, and Reveal actions, and one-click access to Preferences, What is New, and the feature tour.',
    symbol: 'grid',
    howTo: [
      'Click the viewfinder icon in the menu bar.',
      'Launch a capture or record straight from the list.',
      'Use the preview card to reopen or copy your last capture.',
    ],
    isNew: true,
  },
  {
    id: 'preferences',
    title: 'Preferences and shortcuts',
    tagline: 'Every key, every default, in one window.',
    body: 'Preferences groups capture behavior, annotation defaults, naming, and keyboard shortcuts into clear sections. Shortcuts are recorded with a keycap control that shows exactly what will be bound, and rejects combinations another app already owns.',
    symbol: 'sliders',
    howTo: [
      'Open Preferences from the menu bar panel.',
      'Click a shortcut field and press the new combination.',
      'Defaults for color, stroke width, and tool apply to new annotations.',
    ],
    isNew: false,
  },
  {
    id: 'updates',
    title: 'What is New and the tour',
    tagline: 'A short note with each release, replayable anytime.',
    body: 'After an update, Reticle greets you once with a short What is New card describing what changed. The full feature tour lives in the menu bar panel and in Preferences, so nothing is a one-time read: revisit any feature whenever you like.',
    symbol: 'sparkles',
    howTo: [
      'Read the What is New card after an update, or skip it.',
      'Reopen it from the menu bar panel.',
      'Take the full tour to see every workflow in order.',
    ],
    isNew: true,
  },
];

module.exports = { TOUR_FEATURES };
