const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  // Thumbnail actions
  copyToClipboard: (filePath) => ipcRenderer.invoke('copy-to-clipboard', filePath),
  openEditor: (filePath) => ipcRenderer.invoke('open-editor', filePath),
  dismissThumbnail: () => ipcRenderer.invoke('dismiss-thumbnail'),
  startDrag: (filePath) => ipcRenderer.send('start-drag', filePath),
  thumbnailHover: (hovering) => ipcRenderer.send('thumbnail-hover', hovering),
  thumbnailImageReady: () => ipcRenderer.send('thumbnail-image-ready'),
  copyAllToClipboard: () => ipcRenderer.invoke('copy-all-to-clipboard'),
  clearQueue: () => ipcRenderer.invoke('clear-queue'),
  getQueueCount: () => ipcRenderer.invoke('get-queue-count'),

  // Editor actions
  saveToFile: (dataURL) => ipcRenderer.invoke('save-to-file', dataURL),
  saveAs: (dataURL) => ipcRenderer.invoke('save-as', dataURL),
  copyImageToClipboard: (dataURL) => ipcRenderer.invoke('copy-image-to-clipboard', dataURL),
  copyFilesToClipboard: (paths) => ipcRenderer.invoke('copy-files-to-clipboard', paths),
  copyTextToClipboard: (text) => ipcRenderer.invoke('copy-text-to-clipboard', text),
  closeEditor: () => ipcRenderer.invoke('close-editor'),
  getImagePath: () => ipcRenderer.invoke('get-image-path'),
  getQueue: () => ipcRenderer.invoke('get-queue'),
  setEditorImage: (imagePath) => ipcRenderer.invoke('set-editor-image', imagePath),

  // Preferences
  getPreferences: () => ipcRenderer.invoke('get-preferences'),
  setPreference: (key, value) => ipcRenderer.invoke('set-preference', key, value),
  selectFolder: () => ipcRenderer.invoke('select-folder'),
  closePreferences: () => ipcRenderer.invoke('close-preferences'),
  validateShortcut: (accelerator) => ipcRenderer.invoke('validate-shortcut', accelerator),
  getAppInfo: () => ipcRenderer.invoke('get-app-info'),

  // AI Model
  getModelStatus: () => ipcRenderer.invoke('get-model-status'),
  downloadModel: () => ipcRenderer.invoke('download-model'),
  deleteModel: () => ipcRenderer.invoke('delete-model'),
  onModelProgress: (callback) => {
    ipcRenderer.removeAllListeners('model-download-progress');
    ipcRenderer.on('model-download-progress', (_, progress) => callback(progress));
  },

  // Region recording
  completeOverlaySelection: (points) => ipcRenderer.send('overlay-complete', points),
  cancelOverlaySelection: () => ipcRenderer.send('overlay-cancel'),
  stopRecording: () => ipcRenderer.send('stop-recording'),
  onOverlayInit: (callback) => {
    ipcRenderer.removeAllListeners('overlay-init');
    ipcRenderer.on('overlay-init', (_, bounds) => callback(bounds));
  },
  onRecordTick: (callback) => {
    ipcRenderer.removeAllListeners('record-tick');
    ipcRenderer.on('record-tick', (_, label) => callback(label));
  },
  openPath: (filePath) => ipcRenderer.invoke('open-path', filePath),

  // Events from main — each replaces the previous listener to prevent leaks
  onAutoDismiss: (callback) => {
    ipcRenderer.removeAllListeners('auto-dismiss');
    ipcRenderer.on('auto-dismiss', () => callback());
  },
  onSetImage: (callback) => {
    ipcRenderer.removeAllListeners('set-image');
    ipcRenderer.on('set-image', (_, imgPath, queueCount) => callback(imgPath, queueCount));
  },
  onEditorImage: (callback) => {
    ipcRenderer.removeAllListeners('editor-image');
    ipcRenderer.on('editor-image', (_, imgPath) => callback(imgPath));
  },
});
