// Map of shortcut field IDs to store keys
const shortcutMap = {
  'shortcut-area': 'shortcutArea',
  'shortcut-fullscreen': 'shortcutFullscreen',
  'shortcut-window': 'shortcutWindow',
  'shortcut-record': 'shortcutRecord',
};

const switches = {};

function bindSwitch(id, storeKey, onChange) {
  const handle = ReticleUI.initSwitch(document.getElementById(id), (on) => {
    window.api.setPreference(storeKey, on);
    if (onChange) onChange(on);
  });
  switches[id] = handle;
  return handle;
}

async function init() {
  const prefs = await window.api.getPreferences();

  document.getElementById('save-folder').value = prefs.saveFolder || '';
  document.getElementById('default-color').value = prefs.defaultColor || '#ff0000';
  document.getElementById('color-label').textContent = prefs.defaultColor || '#ff0000';
  document.getElementById('default-stroke').value = String(prefs.strokeWidth || 4);
  document.getElementById('default-font-size').value = String(prefs.fontSize || 24);
  document.getElementById('default-tool').value = prefs.defaultTool || 'select';

  bindSwitch('right-click-select', 'rightClickSelect');
  bindSwitch('auto-save', 'autoSave');
  bindSwitch('screenshot-chaining', 'screenshotChaining');
  bindSwitch('smart-naming', 'smartNaming');
  bindSwitch('use-ai-model', 'useAIModel', updateDeepSeekStatus);

  switches['right-click-select'].set(prefs.rightClickSelect !== false);
  switches['auto-save'].set(prefs.autoSave || false);
  switches['screenshot-chaining'].set(prefs.screenshotChaining !== false);
  switches['smart-naming'].set(prefs.smartNaming !== false);
  switches['use-ai-model'].set(prefs.useAIModel || false);

  document.getElementById('chain-timeout').value = String(prefs.chainTimeout || 60);
  document.getElementById('deepseek-api-key').value = prefs.deepseekApiKey || '';
  updateDeepSeekStatus();

  // Version and build info
  const appInfo = await window.api.getAppInfo();
  document.getElementById('version-text').textContent = 'v' + appInfo.version;
  const buildDate = new Date(appInfo.buildDate);
  document.getElementById('version-date').textContent =
    'Built ' + buildDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

  // Shortcut values
  document.querySelectorAll('.shortcut-field').forEach((field) => {
    field.dataset.value = prefs[shortcutMap[field.id]] || '';
    renderShortcut(field);
  });
}

/* ── General ─────────────────────────────────────────────── */

document.getElementById('btn-browse').addEventListener('click', async () => {
  const folder = await window.api.selectFolder();
  if (folder) {
    document.getElementById('save-folder').value = folder;
    window.api.setPreference('saveFolder', folder);
  }
});

document.getElementById('default-color').addEventListener('input', (e) => {
  const color = e.target.value;
  document.getElementById('color-label').textContent = color;
  window.api.setPreference('defaultColor', color);
});

document.getElementById('default-stroke').addEventListener('change', (e) => {
  window.api.setPreference('strokeWidth', parseInt(e.target.value));
});

document.getElementById('default-font-size').addEventListener('change', (e) => {
  window.api.setPreference('fontSize', parseInt(e.target.value));
});

document.getElementById('default-tool').addEventListener('change', (e) => {
  window.api.setPreference('defaultTool', e.target.value);
});

document.getElementById('chain-timeout').addEventListener('change', (e) => {
  window.api.setPreference('chainTimeout', parseInt(e.target.value));
});

/* ── Naming ──────────────────────────────────────────────── */

document.getElementById('deepseek-api-key').addEventListener('input', (e) => {
  updateDeepSeekStatus();
  window.api.setPreference('deepseekApiKey', e.target.value.trim());
});

function updateDeepSeekStatus() {
  const statusEl = document.getElementById('model-status');
  const enabled = switches['use-ai-model'].get();
  const hasKey = document.getElementById('deepseek-api-key').value.trim().length > 0;
  if (enabled && hasKey) {
    statusEl.textContent = 'DeepSeek Flash will name screenshots. OCR is the fallback.';
    statusEl.className = 'model-status ready';
  } else if (enabled) {
    statusEl.textContent = 'Waiting for an API key, naming stays on OCR.';
    statusEl.className = 'model-status t-shimmer';
  } else {
    statusEl.textContent = 'OCR naming is active.';
    statusEl.className = 'model-status';
  }
}

/* ── Shortcuts ───────────────────────────────────────────── */

let recording = null;

function renderShortcut(field) {
  const keysEl = field.querySelector('.shortcut-field__keys');
  const accel = field.dataset.value || '';
  if (accel) {
    keysEl.innerHTML = ReticleUI.kbd(accel);
  } else {
    keysEl.innerHTML = '<span class="shortcut-field__placeholder">Not set</span>';
  }
}

function stopRecording() {
  if (!recording) return;
  const { field, row, label, icon } = recording;
  row.classList.remove('is-recording');
  field.classList.remove('is-recording');
  label.textContent = 'Record';
  renderShortcut(field);
  if (icon) ReticleUI.iconSwap(icon, reticleIcon('keyboard', 14));
  recording = null;
}

function startRecording(field) {
  if (recording) stopRecording();
  const row = field.closest('.shortcut-row');
  const btn = row.querySelector('.shortcut-record');
  const label = btn.querySelector('.shortcut-record__label');
  const icon = btn.querySelector('.shortcut-record__icon');
  recording = { field, row, label, icon };
  row.classList.add('is-recording');
  field.classList.add('is-recording');
  field.querySelector('.shortcut-field__keys').innerHTML = '<span class="shortcut-field__prompt">Press keys...</span>';
  label.textContent = 'Cancel';
  if (icon) ReticleUI.iconSwap(icon, reticleIcon('record', 14));
}

function toAccelerator(e) {
  const parts = [];
  if (e.metaKey) parts.push('Command');
  if (e.ctrlKey) parts.push('Control');
  if (e.altKey) parts.push('Alt');
  if (e.shiftKey) parts.push('Shift');

  const key = e.key;
  // Ignore standalone modifier keys
  if (['Meta', 'Control', 'Alt', 'Shift'].includes(key)) return null;

  // Map special keys
  const keyMap = {
    'ArrowUp': 'Up', 'ArrowDown': 'Down', 'ArrowLeft': 'Left', 'ArrowRight': 'Right',
    ' ': 'Space', 'Escape': 'Escape', 'Enter': 'Return', 'Backspace': 'Backspace',
    'Delete': 'Delete', 'Tab': 'Tab',
  };
  const mappedKey = keyMap[key] || (key.length === 1 ? key.toUpperCase() : key);
  parts.push(mappedKey);

  // Require at least one modifier
  if (parts.length < 2) return null;

  return parts.join('+');
}

document.querySelectorAll('.shortcut-record').forEach((btn) => {
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    const field = document.getElementById(btn.dataset.target);
    if (recording && recording.field === field) stopRecording();
    else startRecording(field);
  });
});

// Clicking the keycap field itself also starts recording
document.querySelectorAll('.shortcut-field').forEach((field) => {
  field.addEventListener('click', () => {
    if (recording && recording.field === field) stopRecording();
    else startRecording(field);
  });
});

document.addEventListener('keydown', async (e) => {
  if (!recording) return;
  e.preventDefault();
  e.stopPropagation();

  if (e.key === 'Escape' && !e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey) {
    stopRecording();
    return;
  }

  const accel = toAccelerator(e);
  if (!accel) {
    // Incomplete combo: shake the row, keep recording
    if (!['Meta', 'Control', 'Alt', 'Shift'].includes(e.key)) ReticleUI.shake(recording.row);
    return;
  }

  let valid = true;
  try {
    valid = await window.api.validateShortcut(accel);
  } catch {
    valid = true;
  }
  if (!valid) {
    ReticleUI.shake(recording.row);
    return;
  }

  const field = recording.field;
  field.dataset.value = accel;
  window.api.setPreference(shortcutMap[field.id], accel);
  stopRecording();
});

/* ── About ───────────────────────────────────────────────── */

document.getElementById('about-whats-new').addEventListener('click', () => {
  window.api.showWhatsNew();
});

document.getElementById('about-feature-tour').addEventListener('click', () => {
  window.api.showFeatureTour();
});

document.getElementById('about-welcome-tour').addEventListener('click', () => {
  window.api.showWelcomeTour();
});

/* ── Section nav ─────────────────────────────────────────── */

const paneOrder = ['general', 'naming', 'shortcuts', 'about'];
const paneByValue = {};
document.querySelectorAll('.pane').forEach((pane) => {
  paneByValue[pane.dataset.pane] = pane;
});

let activePane = 'general';
let paneTimer = null;

function showPane(value) {
  if (value === activePane || !paneByValue[value]) return;
  const dir = paneOrder.indexOf(value) > paneOrder.indexOf(activePane) ? 1 : -1;
  const next = paneByValue[value];
  const prev = paneByValue[activePane];

  next.hidden = false;
  next.classList.remove('is-exit-left', 'is-exit-right');
  prev.classList.remove('is-enter-left', 'is-enter-right');
  next.classList.add(dir === 1 ? 'is-enter-right' : 'is-enter-left');
  prev.classList.add(dir === 1 ? 'is-exit-left' : 'is-exit-right');

  ReticleUI.resetStagger(next);
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      next.classList.remove('is-enter-left', 'is-enter-right');
      ReticleUI.stagger(next);
    });
  });

  clearTimeout(paneTimer);
  paneTimer = setTimeout(() => {
    prev.hidden = true;
    prev.classList.remove('is-exit-left', 'is-exit-right');
  }, 280);

  activePane = value;
}

ReticleUI.initSegmented(document.getElementById('prefs-nav'), (value) => showPane(value));

/* ── Chrome ──────────────────────────────────────────────── */

document.getElementById('prefs-mark').innerHTML = reticleIcon('reticle', 13);
document.getElementById('about-mark').innerHTML = reticleIcon('reticle', 28);
document.querySelectorAll('[data-icon]').forEach((el) => {
  el.innerHTML = reticleIcon(el.dataset.icon, Number(el.dataset.iconSize) || 16);
});
document.querySelectorAll('[data-chevron]').forEach((el) => {
  el.innerHTML = reticleIcon('chevronRight', 15);
});

document.getElementById('btn-close').addEventListener('click', () => {
  window.api.closePreferences();
});

ReticleUI.stagger(document.querySelector('.pane[data-pane="general"]'));
init();
