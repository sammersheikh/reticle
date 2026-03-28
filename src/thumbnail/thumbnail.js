let currentFilePath = null;

window.api.onSetImage((filePath, queueCount) => {
  currentFilePath = filePath;
  document.getElementById('preview').src = `file://${filePath}`;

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
    window.api.openEditor(currentFilePath);
  }
});

document.getElementById('btn-copy').addEventListener('click', () => {
  if (currentFilePath) {
    window.api.copyToClipboard(currentFilePath);
    window.api.clearQueue();
    window.api.dismissThumbnail();
  }
});

document.getElementById('btn-paste-all').addEventListener('click', async () => {
  await window.api.copyAllToClipboard();
  window.api.dismissThumbnail();
});

document.getElementById('btn-dismiss').addEventListener('click', () => {
  window.api.clearQueue();
  window.api.dismissThumbnail();
});

// Drag support
document.getElementById('preview').addEventListener('dragstart', (e) => {
  e.preventDefault();
  if (currentFilePath) {
    window.api.startDrag(currentFilePath);
  }
});
