let currentFilePath = null;

// Hover detection — pause auto-dismiss while mouse is on thumbnail
const container = document.getElementById('container');
container.addEventListener('mouseenter', () => window.api.thumbnailHover(true));
container.addEventListener('mouseleave', () => window.api.thumbnailHover(false));

// Listen for auto-dismiss from main process
window.api.onAutoDismiss(() => {
  document.getElementById('container').classList.add('dismissing');
});

function isVideo(filePath) {
  return /\.(mov|mp4|webm|m4v)$/i.test(filePath || '');
}

window.api.onSetImage((filePath, queueCount) => {
  currentFilePath = filePath;

  // The window is reused across captures: clear any dismissing state and
  // replay the entrance animation
  container.classList.remove('dismissing');
  container.style.animation = 'none';
  void container.offsetWidth;
  container.style.animation = '';

  const img = document.getElementById('preview');
  const video = document.getElementById('preview-video');
  const videoBadge = document.getElementById('video-badge');
  const editBtn = document.getElementById('btn-edit');
  const badge = document.getElementById('queue-badge');
  const pasteAllBtn = document.getElementById('btn-paste-all');

  const ready = () => window.api.thumbnailImageReady();

  if (isVideo(filePath)) {
    img.style.display = 'none';
    img.removeAttribute('src');
    video.style.display = 'block';
    videoBadge.style.display = 'flex';
    editBtn.style.display = 'none';
    video.onloadeddata = ready;
    video.onerror = ready;
    video.src = `file://${filePath}`;
    video.currentTime = 0.1;
  } else {
    video.pause();
    video.removeAttribute('src');
    video.style.display = 'none';
    videoBadge.style.display = 'none';
    img.style.display = 'block';
    editBtn.style.display = 'flex';
    img.onload = ready;
    img.onerror = ready;
    img.src = `file://${filePath}`;
  }

  if (queueCount > 1) {
    badge.textContent = queueCount;
    badge.style.display = 'flex';
    pasteAllBtn.style.display = 'flex';
    pasteAllBtn.title = `Paste All ${queueCount} Screenshots`;
  } else {
    badge.style.display = 'none';
    pasteAllBtn.style.display = 'none';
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
  const container = document.getElementById('container');
  container.classList.add('dismissing');
  container.addEventListener('animationend', () => {
    if (callback) callback();
    window.api.dismissThumbnail();
  }, { once: true });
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
