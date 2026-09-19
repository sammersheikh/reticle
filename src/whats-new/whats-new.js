const sheet = document.getElementById('sheet');
const bulletsEl = document.getElementById('wn-bullets');

document.getElementById('wn-mark').innerHTML = reticleIcon('sparkles', 24);

let dismissing = false;

function dismiss(after) {
  if (dismissing) return;
  dismissing = true;
  sheet.classList.remove('is-open');
  sheet.classList.add('is-closing');
  const wait = ReticleUI.reduceMotion.matches ? 0 : 170;
  setTimeout(() => {
    if (after) after();
  }, wait);
}

window.api.onWhatsNewInit((entry) => {
  if (!entry) return;

  document.getElementById('wn-version').textContent = 'Version ' + entry.version;
  document.getElementById('wn-title').textContent = entry.title || 'What\u2019s New';

  bulletsEl.innerHTML = '';
  (entry.bullets || []).forEach((bullet, i) => {
    const row = document.createElement('div');
    row.className = 'wn__bullet';
    row.style.setProperty('--stagger-i', String(i));
    row.innerHTML =
      '<span class="wn__bullet-icon">' + reticleIcon(bullet.icon || 'sparkles', 15) + '</span>' +
      '<span class="wn__bullet-text"></span>';
    row.querySelector('.wn__bullet-text').textContent = bullet.text;
    bulletsEl.appendChild(row);
  });

  requestAnimationFrame(() => sheet.classList.add('is-open'));
  ReticleUI.stagger(bulletsEl);
});

document.getElementById('btn-continue').addEventListener('click', () => {
  dismiss(() => window.api.whatsNewSeen(false));
});

document.getElementById('btn-close').addEventListener('click', () => {
  dismiss(() => window.api.whatsNewSeen(false));
});

document.getElementById('btn-tour').addEventListener('click', () => {
  dismiss(() => window.api.whatsNewSeen(true));
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    e.preventDefault();
    dismiss(() => window.api.whatsNewSeen(false));
  } else if (e.key === 'Enter') {
    e.preventDefault();
    dismiss(() => window.api.whatsNewSeen(false));
  }
});
