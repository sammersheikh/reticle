let currentFilePath = null;

const container = document.getElementById('container');
const img = document.getElementById('preview');
const video = document.getElementById('preview-video');
const videoBadge = document.getElementById('video-badge');
const editBtn = document.getElementById('btn-edit');
const badge = document.getElementById('queue-badge');
const pasteAllBtn = document.getElementById('btn-paste-all');

for (const el of document.querySelectorAll('[data-icon]')) {
  el.insertAdjacentHTML('afterbegin', window.reticleIcon(el.dataset.icon, 17));
}

// Hover detection: pause auto-dismiss while the mouse is on the thumbnail
container.addEventListener('mouseenter', () => window.api.thumbnailHover(true));
container.addEventListener('mouseleave', () => window.api.thumbnailHover(false));

// Listen for auto-dismiss from main process
window.api.onAutoDismiss(() => {
  container.classList.add('dismissing');
  window.ReticleUI.hideToast(container);
});

function isVideo(filePath) {
  return /\.(mov|mp4|webm|m4v)$/i.test(filePath || '');
}

// The window is reused across captures: reset the toast state and replay
// the entrance recipe so every capture rises in again.
function playEntrance() {
  container.classList.remove('dismissing');
  container.classList.remove('is-open');
  void container.offsetWidth;
  container.classList.add('is-open');
}

window.api.onSetImage((filePath, queueCount) => {
  currentFilePath = filePath;
  playEntrance();

  const ready = () => window.api.thumbnailImageReady();

  if (isVideo(filePath)) {
    img.hidden = true;
    img.removeAttribute('src');
    video.hidden = false;
    videoBadge.hidden = false;
    editBtn.hidden = true;
    video.onloadeddata = ready;
    video.onerror = ready;
    video.src = `file://${filePath}`;
    video.currentTime = 0.1;
  } else {
    video.pause();
    video.removeAttribute('src');
    video.hidden = true;
    videoBadge.hidden = true;
    img.hidden = false;
    editBtn.hidden = false;
    img.onload = ready;
    img.onerror = ready;
    img.src = `file://${filePath}`;
  }

  if (queueCount > 1) {
    const appearing = badge.hidden;
    badge.textContent = queueCount;
    badge.hidden = false;
    pasteAllBtn.hidden = false;
    pasteAllBtn.title = `Paste All ${queueCount} Screenshots`;
    if (appearing) {
      badge.classList.remove('t-badge-pop');
      void badge.offsetWidth;
      badge.classList.add('t-badge-pop');
    }
  } else {
    badge.hidden = true;
    pasteAllBtn.hidden = true;
  }
});

document.getElementById('btn-edit').addEventListener('click', () => {
  if (currentFilePath) {
    dismissWithAnimation(() => {
      window.api.openEditor(currentFilePath);
    });
  }
});

function dismissWithAnimation(callback) {
  if (container.classList.contains('dismissing')) return;
  container.classList.add('dismissing');
  window.ReticleUI.hideToast(container);

  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    container.removeEventListener('transitionend', onEnd);
    if (callback) callback();
    window.api.dismissThumbnail();
  };
  const onEnd = (event) => {
    if (event.target === container && event.propertyName === 'opacity') finish();
  };
  container.addEventListener('transitionend', onEnd);
  setTimeout(finish, 350);
}

document.getElementById('btn-copy').addEventListener('click', () => {
  if (currentFilePath) {
    window.api.copyToClipboard(currentFilePath);
    window.api.clearQueue();
    dismissWithAnimation();
  }
});

document.getElementById('btn-paste-all').addEventListener('click', async () => {
  await window.api.copyAllToClipboard();
  dismissWithAnimation();
});

document.getElementById('btn-dismiss').addEventListener('click', () => {
  window.api.clearQueue();
  dismissWithAnimation();
});

function startFileDrag(e) {
  e.preventDefault();
  if (currentFilePath) {
    window.api.startDrag(currentFilePath);
  }
}

document.getElementById('preview').addEventListener('dragstart', startFileDrag);
document.getElementById('preview-video').addEventListener('dragstart', startFileDrag);

document.getElementById('preview-video').addEventListener('click', () => {
  if (currentFilePath) window.api.openPath(currentFilePath);
});
