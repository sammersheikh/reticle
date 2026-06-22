let currentFilePath = null;

// Hover detection — pause auto-dismiss while mouse is on thumbnail
const container = document.getElementById('container');
container.addEventListener('mouseenter', () => window.api.thumbnailHover(true));
container.addEventListener('mouseleave', () => window.api.thumbnailHover(false));

// Listen for auto-dismiss from main process
window.api.onAutoDismiss(() => {
  document.getElementById('container').classList.add('dismissing');
});

window.api.onSetImage((filePath, queueCount) => {
  currentFilePath = filePath;

  // The window is reused across captures: clear any dismissing state and
  // replay the entrance animation
  container.classList.remove('dismissing');
  container.style.animation = 'none';
  void container.offsetWidth;
  container.style.animation = '';

  // Tell main to show the window only once the new image has decoded,
  // so the previous capture never flashes
  const preview = document.getElementById('preview');
  preview.onload = () => window.api.thumbnailImageReady();
  preview.onerror = () => window.api.thumbnailImageReady();
  preview.src = `file://${filePath}`;

  const badge = document.getElementById('queue-badge');
  const pasteAllBtn = document.getElementById('btn-paste-all');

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

// Drag support
document.getElementById('preview').addEventListener('dragstart', (e) => {
  e.preventDefault();
  if (currentFilePath) {
    window.api.startDrag(currentFilePath);
  }
});
