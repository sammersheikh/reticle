// Map of shortcut input IDs to store keys
const shortcutMap = {
  'shortcut-area': 'shortcutArea',
  'shortcut-fullscreen': 'shortcutFullscreen',
  'shortcut-window': 'shortcutWindow',
  'shortcut-record': 'shortcutRecord',
};

async function init() {
  const prefs = await window.api.getPreferences();

  document.getElementById('save-folder').value = prefs.saveFolder || '';
  document.getElementById('default-color').value = prefs.defaultColor || '#ff0000';
  document.getElementById('color-label').textContent = prefs.defaultColor || '#ff0000';
  document.getElementById('default-stroke').value = String(prefs.strokeWidth || 4);
  document.getElementById('default-font-size').value = String(prefs.fontSize || 24);
  document.getElementById('default-tool').value = prefs.defaultTool || 'select';
  document.getElementById('right-click-select').checked = prefs.rightClickSelect !== false;
  document.getElementById('auto-save').checked = prefs.autoSave || false;
  document.getElementById('screenshot-chaining').checked = prefs.screenshotChaining !== false;
  document.getElementById('chain-timeout').value = String(prefs.chainTimeout || 60);
  document.getElementById('smart-naming').checked = prefs.smartNaming !== false; // default true
  document.getElementById('use-ai-model').checked = prefs.useAIModel || false;
  document.getElementById('record-audio').checked = prefs.recordAudio || false;

  // Load version info
  const appInfo = await window.api.getAppInfo();
  document.getElementById('version-text').textContent = `Reticle v${appInfo.version}`;
  const buildDate = new Date(appInfo.buildDate);
  document.getElementById('version-date').textContent = `Built ${buildDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}`;

  // Load model status
  updateModelUI();

  // Load shortcut values
  document.getElementById('shortcut-area').value = prefs.shortcutArea || '';
  document.getElementById('shortcut-fullscreen').value = prefs.shortcutFullscreen || '';
  document.getElementById('shortcut-window').value = prefs.shortcutWindow || '';
  document.getElementById('shortcut-record').value = prefs.shortcutRecord || '';
}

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

document.getElementById('right-click-select').addEventListener('change', (e) => {
  window.api.setPreference('rightClickSelect', e.target.checked);
});

document.getElementById('auto-save').addEventListener('change', (e) => {
  window.api.setPreference('autoSave', e.target.checked);
});

document.getElementById('record-audio').addEventListener('change', (e) => {
  window.api.setPreference('recordAudio', e.target.checked);
});

document.getElementById('screenshot-chaining').addEventListener('change', (e) => {
  window.api.setPreference('screenshotChaining', e.target.checked);
});

document.getElementById('chain-timeout').addEventListener('change', (e) => {
  window.api.setPreference('chainTimeout', parseInt(e.target.value));
});

document.getElementById('smart-naming').addEventListener('change', (e) => {
  window.api.setPreference('smartNaming', e.target.checked);
});

document.getElementById('use-ai-model').addEventListener('change', async (e) => {
  window.api.setPreference('useAIModel', e.target.checked);
  if (e.target.checked) {
    const status = await window.api.getModelStatus();
    if (status.status !== 'ready') {
      startModelDownload();
    }
  }
});

async function updateModelUI() {
  const status = await window.api.getModelStatus();
  const statusEl = document.getElementById('model-status');
  const actionsEl = document.getElementById('model-actions');
  const downloadBtn = document.getElementById('btn-download-model');
  const deleteBtn = document.getElementById('btn-delete-model');
  const progressContainer = document.getElementById('model-progress-container');

  progressContainer.style.display = 'none';
  actionsEl.style.display = 'flex';

  if (status.status === 'ready') {
    statusEl.textContent = `Model ready (${status.sizeMB}MB)`;
    statusEl.className = 'model-status ready';
    downloadBtn.style.display = 'none';
    deleteBtn.style.display = 'inline-block';
  } else {
    statusEl.textContent = 'Model not downloaded — OCR naming is active';
    statusEl.className = 'model-status';
    downloadBtn.style.display = 'inline-block';
    deleteBtn.style.display = 'none';
  }
}

async function startModelDownload() {
  const progressContainer = document.getElementById('model-progress-container');
  const progressFill = document.getElementById('model-progress');
  const progressText = document.getElementById('model-progress-text');
  const actionsEl = document.getElementById('model-actions');
  const statusEl = document.getElementById('model-status');

  progressContainer.style.display = 'flex';
  actionsEl.style.display = 'none';
  statusEl.textContent = 'Downloading model...';
  statusEl.className = 'model-status';

  window.api.onModelProgress((progress) => {
    progressFill.style.width = progress + '%';
    progressText.textContent = progress + '%';
  });

  await window.api.downloadModel();
  updateModelUI();
}

document.getElementById('btn-download-model').addEventListener('click', () => {
  startModelDownload();
});

document.getElementById('btn-delete-model').addEventListener('click', async () => {
  await window.api.deleteModel();
  document.getElementById('use-ai-model').checked = false;
  updateModelUI();
});

// Shortcut recording
let recordingInput = null;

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

function stopRecording() {
  if (recordingInput) {
    recordingInput.classList.remove('recording');
    const btn = document.querySelector(`[data-target="${recordingInput.id}"]`);
    if (btn) {
      btn.classList.remove('recording');
      btn.textContent = 'Record';
    }
    recordingInput = null;
  }
}

document.querySelectorAll('.shortcut-record').forEach((btn) => {
  btn.addEventListener('click', () => {
    const targetId = btn.dataset.target;
    const input = document.getElementById(targetId);

    if (recordingInput === input) {
      stopRecording();
      return;
    }

    stopRecording();
    recordingInput = input;
    input.classList.add('recording');
    btn.classList.add('recording');
    btn.textContent = 'Press keys...';
    input.value = 'Press shortcut...';
  });
});

document.addEventListener('keydown', async (e) => {
  if (!recordingInput) return;
  e.preventDefault();
  e.stopPropagation();

  const accel = toAccelerator(e);
  if (!accel) return; // Just a modifier, keep waiting

  const storeKey = shortcutMap[recordingInput.id];
  recordingInput.value = accel;
  stopRecording();
  window.api.setPreference(storeKey, accel);
});

// Clicking the input itself also starts recording
document.querySelectorAll('.shortcut-input').forEach((input) => {
  input.addEventListener('click', () => {
    const btn = document.querySelector(`[data-target="${input.id}"]`);
    if (btn) btn.click();
  });
});

document.getElementById('btn-close').addEventListener('click', () => {
  window.api.closePreferences();
});

init();
