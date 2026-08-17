window.api.onRecordTick((label) => {
  document.getElementById('timer').textContent = label;
});

document.getElementById('btn-stop').addEventListener('click', () => {
  window.api.stopRecording();
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    e.preventDefault();
    window.api.stopRecording();
  }
});
