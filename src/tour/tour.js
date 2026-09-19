const tour = document.getElementById('tour');
const listEl = document.getElementById('tour-list');
const els = {
  visual: document.getElementById('detail-visual'),
  heading: document.getElementById('detail-heading'),
  title: document.getElementById('detail-title'),
  tagline: document.getElementById('detail-tagline'),
  body: document.getElementById('detail-body'),
  bodyGroup: document.getElementById('detail-body-group'),
  howto: document.getElementById('detail-howto'),
  steps: document.getElementById('detail-steps'),
  newPill: document.getElementById('detail-new'),
  count: document.getElementById('tour-count'),
  scroll: document.getElementById('tour-scroll'),
};

let features = [];
let selectedId = null;
let dismissing = false;

function renderList() {
  listEl.innerHTML = '';
  features.forEach((feature) => {
    const item = document.createElement('button');
    item.className = 'tour__item';
    item.setAttribute('role', 'option');
    item.setAttribute('aria-selected', String(feature.id === selectedId));
    item.innerHTML =
      '<span class="tour__item-icon">' + reticleIcon(feature.symbol, 15) + '</span>' +
      '<span class="tour__item-title"></span>' +
      (feature.isNew ? '<span class="tour__new">NEW</span>' : '');
    item.querySelector('.tour__item-title').textContent = feature.title;
    item.addEventListener('click', () => select(feature.id));
    listEl.appendChild(item);
  });
}

function renderDetail(feature) {
  els.visual.innerHTML = reticleIcon(feature.symbol, 58);
  els.title.textContent = feature.title;
  els.tagline.textContent = feature.tagline;
  els.body.textContent = feature.body;
  els.newPill.hidden = !feature.isNew;

  els.steps.innerHTML = '';
  (feature.howTo || []).forEach((step, i) => {
    const row = document.createElement('div');
    row.className = 'tour__step';
    row.innerHTML =
      '<span class="tour__step-num">' + (i + 1) + '</span>' +
      '<span class="tour__step-text"></span>';
    row.querySelector('.tour__step-text').textContent = step;
    els.steps.appendChild(row);
  });

  [els.heading, els.bodyGroup, els.howto].forEach((group) => {
    ReticleUI.resetStagger(group);
  });
  els.scroll.scrollTop = 0;
  requestAnimationFrame(() => {
    [els.heading, els.bodyGroup, els.howto].forEach((group) => ReticleUI.stagger(group));
  });
}

function select(id) {
  const feature = features.find((f) => f.id === id) || features[0];
  if (!feature) return;
  selectedId = feature.id;
  listEl.querySelectorAll('.tour__item').forEach((item, i) => {
    item.setAttribute('aria-selected', String(features[i].id === selectedId));
  });
  renderDetail(feature);
}

function dismiss() {
  if (dismissing) return;
  dismissing = true;
  tour.classList.remove('is-open');
  tour.classList.add('is-closing');
  const wait = ReticleUI.reduceMotion.matches ? 0 : 170;
  setTimeout(() => window.api.closeTour(), wait);
}

window.api.onTourInit((data) => {
  features = (data && data.features) || [];
  if (!features.length) {
    dismiss();
    return;
  }
  els.count.textContent = features.length + ' features';
  renderList();
  select(data.initialId || features[0].id);
  requestAnimationFrame(() => tour.classList.add('is-open'));
});

document.getElementById('btn-close').addEventListener('click', dismiss);
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    e.preventDefault();
    dismiss();
  }
});
