const stopBtn = document.getElementById('btn-stop');
stopBtn.insertAdjacentHTML('afterbegin', window.reticleIcon('stop', 13));

window.api.onRecordTick((label) => {
  document.getElementById('timer').textContent = label;
});

stopBtn.addEventListener('click', () => {
  window.api.stopRecording();
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    e.preventDefault();
    window.api.stopRecording();
  }
});
