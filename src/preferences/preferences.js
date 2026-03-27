async function init() {
  const prefs = await window.api.getPreferences();

  document.getElementById('save-folder').value = prefs.saveFolder || '';
  document.getElementById('default-color').value = prefs.defaultColor || '#ff0000';
  document.getElementById('color-label').textContent = prefs.defaultColor || '#ff0000';
  document.getElementById('default-stroke').value = String(prefs.strokeWidth || 4);
  document.getElementById('default-font-size').value = String(prefs.fontSize || 24);
  document.getElementById('default-tool').value = prefs.defaultTool || 'select';
}

document.getElementById('btn-browse').addEventListener('click', async () => {
  const folder = await window.api.selectFolder();
  if (folder) {
    document.getElementById('save-folder').value = folder;
    window.api.setPreference('saveFolder', folder);
  }
});

document.getElementById('default-color').addEventListener('input', (e) => {
  const color = e.target.value;
  document.getElementById('color-label').textContent = color;
  window.api.setPreference('defaultColor', color);
});

document.getElementById('default-stroke').addEventListener('change', (e) => {
  window.api.setPreference('strokeWidth', parseInt(e.target.value));
});

document.getElementById('default-font-size').addEventListener('change', (e) => {
  window.api.setPreference('fontSize', parseInt(e.target.value));
});

document.getElementById('default-tool').addEventListener('change', (e) => {
  window.api.setPreference('defaultTool', e.target.value);
});

document.getElementById('btn-close').addEventListener('click', () => {
  window.api.closePreferences();
});

init();
