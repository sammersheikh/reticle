let currentFilePath = null;

window.api.onSetImage((filePath) => {
  currentFilePath = filePath;
  document.getElementById('preview').src = `file://${filePath}`;
});

document.getElementById('btn-edit').addEventListener('click', () => {
  if (currentFilePath) {
    window.api.openEditor(currentFilePath);
  }
});

document.getElementById('btn-copy').addEventListener('click', () => {
  if (currentFilePath) {
    window.api.copyToClipboard(currentFilePath);
    window.api.dismissThumbnail();
  }
});

document.getElementById('btn-dismiss').addEventListener('click', () => {
  window.api.dismissThumbnail();
});

// Drag support
document.getElementById('preview').addEventListener('dragstart', (e) => {
  e.preventDefault();
  if (currentFilePath) {
    window.api.startDrag(currentFilePath);
  }
});
