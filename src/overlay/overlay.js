const dim = document.getElementById('dim');
const selection = document.getElementById('selection');
const sizeLabel = document.getElementById('size-label');
const hline = document.getElementById('hline');
const vline = document.getElementById('vline');

let displayBounds = { x: 0, y: 0, width: 0, height: 0 };
let dragging = false;
let startX = 0;
let startY = 0;

window.api.onOverlayInit((bounds) => {
  displayBounds = bounds || displayBounds;
});

function updateGuides(x, y) {
  hline.style.top = `${y}px`;
  vline.style.left = `${x}px`;
}

function updateSelection(x1, y1, x2, y2) {
  const left = Math.min(x1, x2);
  const top = Math.min(y1, y2);
  const width = Math.abs(x2 - x1);
  const height = Math.abs(y2 - y1);

  selection.style.display = 'block';
  selection.style.left = `${left}px`;
  selection.style.top = `${top}px`;
  selection.style.width = `${width}px`;
  selection.style.height = `${height}px`;
  dim.style.display = 'none';

  sizeLabel.classList.add('is-visible');
  sizeLabel.textContent = `${Math.round(width)} x ${Math.round(height)}`;
  const labelX = left;
  const labelY = top - 26 < 8 ? top + height + 8 : top - 26;
  sizeLabel.style.left = `${labelX}px`;
  sizeLabel.style.top = `${labelY}px`;
}

function resetSelection() {
  dragging = false;
  selection.style.display = 'none';
  sizeLabel.classList.remove('is-visible');
  dim.style.display = 'block';
}

document.addEventListener('mousemove', (e) => {
  updateGuides(e.clientX, e.clientY);
  if (dragging) {
    updateSelection(startX, startY, e.clientX, e.clientY);
  }
});

document.addEventListener('mousedown', (e) => {
  if (e.button !== 0) return;
  dragging = true;
  startX = e.clientX;
  startY = e.clientY;
  updateSelection(startX, startY, startX, startY);

  selection.classList.remove('is-entering');
  void selection.offsetWidth;
  selection.classList.add('is-entering');
});

document.addEventListener('mouseup', (e) => {
  if (!dragging || e.button !== 0) return;
  dragging = false;

  const x1 = displayBounds.x + startX;
  const y1 = displayBounds.y + startY;
  const x2 = displayBounds.x + e.clientX;
  const y2 = displayBounds.y + e.clientY;
  window.api.completeOverlaySelection({ x1, y1, x2, y2 });
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    e.preventDefault();
    resetSelection();
    window.api.cancelOverlaySelection();
  }
});

document.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  resetSelection();
  window.api.cancelOverlaySelection();
});
