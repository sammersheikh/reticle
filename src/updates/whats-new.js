/* What's New registry.

   Intentionally code, not JSON: the copy ships with the build it
   describes, so there is no version skew between a bundled file and
   the running binary. Lookup is an exact match on the app's marketing
   version; a version with no entry is a silent no-op.

   Adding a release: bump package.json, add an entry keyed by the new
   version, keep bullets to 3-5 short lines with a shared icon name. */

const entries = {
  '1.7.1': {
    version: '1.7.1',
    title: 'Sharp at real size',
    bullets: [
      { icon: 'image', text: 'Retina screenshots now open at their true size, crisp instead of doubled and blurry.' },
      { icon: 'plus', text: 'Zoom the editor with the new controls, Cmd plus and minus, or a trackpad pinch.' },
      { icon: 'download', text: 'Saves and copies keep full resolution, and pastes land at the right size.' },
    ],
  },
  '1.7.0': {
    version: '1.7.0',
    title: 'A sharper Reticle',
    bullets: [
      { icon: 'sparkles', text: 'The menu bar panel is redesigned: capture, record, and your latest screenshot, one click away.' },
      { icon: 'book', text: 'A guided first-run tour shows the whole workflow, from shortcut to annotated export.' },
      { icon: 'wand', text: 'Every window got quieter chrome, softer corners, and motion that explains itself.' },
      { icon: 'keyboard', text: 'Preferences now edits shortcuts with keycap controls and clearer sections.' },
    ],
  },
};

function entryFor(version) {
  return entries[version] || null;
}

module.exports = { entries, entryFor };
