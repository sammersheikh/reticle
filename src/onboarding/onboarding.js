const onboarding = document.getElementById('onboarding');
const pages = Array.from(document.querySelectorAll('.ob__page'));
const dotsEl = document.getElementById('dots');
const els = {
  back: document.getElementById('btn-back'),
  next: document.getElementById('btn-next'),
  skip: document.getElementById('btn-skip'),
  tour: document.getElementById('btn-tour'),
  step: document.getElementById('step-label'),
  permStatus: document.getElementById('perm-status'),
  permGrant: document.getElementById('perm-grant'),
  filename: document.getElementById('demo-filename'),
};

let index = 0;
let finishing = false;
let filenameTimer = null;
let prefs = null;

/* ── Decorative demos ───────────────────────────────────── */

document.getElementById('ob-mark').innerHTML = reticleIcon('reticle', 13);
document.getElementById('demo-mark').innerHTML = reticleIcon('reticle', 44);
document.getElementById('demo-shield').innerHTML = reticleIcon('shield', 30);
document.getElementById('perm-icon').innerHTML = reticleIcon('eye', 16);
document.getElementById('demo-check').innerHTML = reticleIcon('check', 46);
document.querySelectorAll('.demo__tool').forEach((tool) => {
  tool.innerHTML = reticleIcon(tool.dataset.tool, 15);
});

/* ── Pager ──────────────────────────────────────────────── */

pages.forEach((page, i) => {
  page.style.setProperty('--ob-i', '0');
  Array.from(page.querySelectorAll('.ob__visual, .ob__copy > *')).forEach((child, j) => {
    child.style.setProperty('--ob-i', String(j));
  });

  const dot = document.createElement('span');
  dot.className = 'ob__dot';
  dotsEl.appendChild(dot);
});
const dots = Array.from(dotsEl.children);

function syncChrome() {
  pages.forEach((page, i) => {
    page.classList.toggle('is-active', i === index);
    page.classList.toggle('is-before', i < index);
  });
  dots.forEach((dot, i) => dot.classList.toggle('is-active', i === index));

  els.back.disabled = index === 0;
  els.step.textContent = 'Step ' + (index + 1) + ' of ' + pages.length;
  const last = index === pages.length - 1;
  els.next.textContent = last ? 'Start capturing' : 'Next';
  els.next.classList.toggle('btn--primary', true);
  els.tour.hidden = !last;
  els.skip.style.visibility = last ? 'hidden' : 'visible';

  if (pages[index].dataset.page === 'flow') startFilenameDemo();
  else stopFilenameDemo();
}

function go(dir) {
  const next = index + dir;
  if (next < 0 || next >= pages.length) return;
  index = next;
  syncChrome();
}

document.getElementById('btn-next').addEventListener('click', () => {
  if (index === pages.length - 1) finish(false);
  else go(1);
});
els.back.addEventListener('click', () => go(-1));
els.skip.addEventListener('click', () => finish(false));
els.tour.addEventListener('click', () => finish(true));

document.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowRight' || e.key === 'Enter') {
    e.preventDefault();
    if (index === pages.length - 1) finish(false);
    else go(1);
  } else if (e.key === 'ArrowLeft') {
    e.preventDefault();
    go(-1);
  }
});

/* ── Filename demo (real naming examples) ───────────────── */

const FILENAMES = [
  'Screenshot 2026-09-19.png',
  'Q3 roadmap sync.png',
  'Checkout error state.png',
  'Invoice 8841 detail.png',
];

function startFilenameDemo() {
  stopFilenameDemo();
  let i = 0;
  filenameTimer = setInterval(() => {
    i = (i + 1) % FILENAMES.length;
    ReticleUI.swapText(els.filename, FILENAMES[i]);
  }, 2600);
}
function stopFilenameDemo() {
  if (filenameTimer) clearInterval(filenameTimer);
  filenameTimer = null;
}

/* ── Permission checklist ───────────────────────────────── */

const STATUS_LABELS = {
  granted: 'Granted',
  denied: 'Denied',
  restricted: 'Restricted',
  'not-determined': 'Not set',
  unknown: 'Checking…',
};

function renderPermission(status) {
  els.permStatus.dataset.status = status;
  ReticleUI.swapText(els.permStatus, STATUS_LABELS[status] || STATUS_LABELS.unknown);
  if (status === 'granted') {
    els.permGrant.textContent = 'Done';
    els.permGrant.disabled = true;
    els.permGrant.classList.remove('btn--primary');
    els.permGrant.classList.add('btn--secondary');
  } else {
    els.permGrant.textContent = status === 'denied' ? 'Open Settings' : 'Grant';
    els.permGrant.disabled = false;
    els.permGrant.classList.add('btn--primary');
    els.permGrant.classList.remove('btn--secondary');
  }
}

els.permGrant.addEventListener('click', () => {
  window.api.openPermissionSettings();
});

window.api.onPermissionStatus((status) => renderPermission(status));

/* ── Init / finish ──────────────────────────────────────── */

window.api.onOnboardingInit((data) => {
  prefs = data.preferences || {};
  document.querySelectorAll('[data-keys]').forEach((node) => {
    const accel = prefs[node.dataset.keys];
    node.innerHTML = accel ? ReticleUI.kbd(accel) : '';
  });
  renderPermission((data.permission && data.permission.status) || 'unknown');
  if (data.permission && data.permission.granted) {
    els.permStatus.dataset.status = 'granted';
  }
  syncChrome();
  requestAnimationFrame(() => onboarding.classList.add('is-open'));
});

function finish(seeTour) {
  if (finishing) return;
  finishing = true;
  onboarding.classList.remove('is-open');
  onboarding.classList.add('is-closing');
  const wait = ReticleUI.reduceMotion.matches ? 0 : 170;
  setTimeout(() => window.api.onboardingFinish(seeTour), wait);
}

syncChrome();
