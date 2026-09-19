const panel = document.getElementById('panel');
const els = {
  version: document.getElementById('menu-version'),
  status: document.getElementById('menu-status'),
  lastSection: document.getElementById('last-section'),
  lastImage: document.getElementById('last-image'),
  lastVideo: document.getElementById('last-video'),
  lastVideoBadge: document.getElementById('last-video-badge'),
  lastEmpty: document.getElementById('last-empty'),
  queueCount: document.getElementById('queue-count'),
  copyAll: document.getElementById('btn-copy-all'),
  recordItem: document.getElementById('item-record'),
  recordLabel: document.getElementById('record-label'),
  recordIcon: document.getElementById('record-icon'),
  whatsNewDot: document.getElementById('whats-new-dot'),
};

els.lastImage.addEventListener('error', () => {
  els.lastImage.removeAttribute('src');
  els.lastEmpty.hidden = false;
});

document.getElementById('menu-mark').innerHTML = reticleIcon('reticle', 16);
document.querySelectorAll('[data-icon]').forEach((node) => {
  node.innerHTML = reticleIcon(node.dataset.icon, 16);
});

let state = null;
let recTimer = null;
let closing = false;

function isVideo(path) {
  return /\.(mov|mp4|webm|m4v)$/i.test(path || '');
}

function formatElapsed(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(s / 60);
  return String(m).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
}

function startRecTicker() {
  stopRecTicker();
  if (!state || !state.isRecording || !state.recordingStartedAt) return;
  const tick = () => {
    if (!state || !state.isRecording) return;
    els.status.textContent = formatElapsed(Date.now() - state.recordingStartedAt);
  };
  tick();
  recTimer = setInterval(tick, 1000);
}
function stopRecTicker() {
  if (recTimer) clearInterval(recTimer);
  recTimer = null;
}

function render(next) {
  state = next;

  els.version.textContent = 'v' + state.version;
  document.getElementById('keys-area').innerHTML = ReticleUI.kbd(state.shortcuts.area);
  document.getElementById('keys-fullscreen').innerHTML = ReticleUI.kbd(state.shortcuts.fullscreen);
  document.getElementById('keys-window').innerHTML = ReticleUI.kbd(state.shortcuts.window);
  document.getElementById('keys-record').innerHTML = state.isRecording ? '' : ReticleUI.kbd(state.shortcuts.record);

  els.recordItem.classList.toggle('is-recording', !!state.isRecording);
  els.recordLabel.textContent = state.isRecording ? 'Stop Recording' : 'Record Area';
  ReticleUI.iconSwap(els.recordIcon, reticleIcon(state.isRecording ? 'stop' : 'record', 16));

  if (state.isRecording) {
    els.status.hidden = false;
    startRecTicker();
  } else {
    els.status.hidden = true;
    stopRecTicker();
  }

  const hasLast = !!state.lastImage;
  els.lastSection.hidden = !hasLast;
  if (hasLast) {
    const path = state.lastImage;
    if (isVideo(path)) {
      els.lastImage.style.display = 'none';
      els.lastImage.removeAttribute('src');
      els.lastVideo.style.display = 'block';
      els.lastVideoBadge.hidden = false;
      els.lastVideo.src = 'file://' + path;
    } else {
      els.lastVideo.pause();
      els.lastVideo.removeAttribute('src');
      els.lastVideo.style.display = 'none';
      els.lastVideoBadge.hidden = true;
      els.lastImage.style.display = 'block';
      els.lastImage.src = 'file://' + path;
    }
  } else {
    els.lastVideo.pause();
    els.lastVideo.removeAttribute('src');
  }

  if (state.queueCount > 1) {
    els.queueCount.textContent = String(state.queueCount);
    els.queueCount.hidden = false;
    els.copyAll.hidden = false;
    els.copyAll.classList.add('t-badge-pop');
    els.queueCount.classList.add('t-badge-pop');
  } else {
    els.queueCount.hidden = true;
    els.copyAll.hidden = true;
  }

  els.whatsNewDot.hidden = !state.hasUnseenWhatsNew;
}

function measure() {
  return Math.ceil(panel.getBoundingClientRect().height) + 20; // + body padding
}

function open() {
  closing = false;
  panel.classList.remove('is-closing');
  requestAnimationFrame(() => {
    els.lastVideo.play().catch(() => {});
    panel.classList.add('is-open');
  });
  window.api.menuReady(measure());
}

function close(done) {
  if (closing) return;
  closing = true;
  stopRecTicker();
  els.lastVideo.pause();
  panel.classList.remove('is-open');
  panel.classList.add('is-closing');
  const wait = ReticleUI.reduceMotion.matches ? 0 : 160;
  setTimeout(() => {
    panel.classList.remove('is-closing');
    if (done) done();
  }, wait);
}

window.api.onMenuState((next) => {
  render(next);
  open();
});

window.api.onMenuClose(() => {
  close(() => window.api.menuHide());
});

document.querySelectorAll('[data-action]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const action = btn.dataset.action;
    close(() => window.api.menuAction(action));
  });
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    e.preventDefault();
    close(() => window.api.menuHide());
  }
});

// Re-measure after fonts settle so the window never clips a row
document.fonts.ready.then(() => {
  if (panel.classList.contains('is-open')) window.api.menuReady(measure());
});
