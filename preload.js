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
  saveToFile: (dataURL, scale) => ipcRenderer.invoke('save-to-file', dataURL, scale),
  saveAs: (dataURL, scale) => ipcRenderer.invoke('save-as', dataURL, scale),
  copyImageToClipboard: (dataURL, scale) => ipcRenderer.invoke('copy-image-to-clipboard', dataURL, scale),
  getImageScale: (imagePath) => ipcRenderer.invoke('get-image-scale', imagePath),
  onEditorZoom: (callback) => {
    ipcRenderer.removeAllListeners('editor-zoom');
    ipcRenderer.on('editor-zoom', (_, action) => callback(action));
  },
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

  // Menu bar popover
  menuReady: (height) => ipcRenderer.send('menu-ready', height),
  menuHide: () => ipcRenderer.send('menu-hide'),
  menuAction: (action) => ipcRenderer.send('menu-action', action),
  onMenuState: (callback) => {
    ipcRenderer.removeAllListeners('menu-state');
    ipcRenderer.on('menu-state', (_, state) => callback(state));
  },
  onMenuClose: (callback) => {
    ipcRenderer.removeAllListeners('menu-close');
    ipcRenderer.on('menu-close', () => callback());
  },

  // Onboarding / What's New / Feature tour
  onOnboardingInit: (callback) => {
    ipcRenderer.removeAllListeners('onboarding-init');
    ipcRenderer.on('onboarding-init', (_, data) => callback(data));
  },
  onboardingFinish: (seeTour) => ipcRenderer.invoke('onboarding-finish', seeTour),
  onboardingReplaySeen: () => ipcRenderer.invoke('onboarding-replay-seen'),
  onWhatsNewInit: (callback) => {
    ipcRenderer.removeAllListeners('whats-new-init');
    ipcRenderer.on('whats-new-init', (_, entry) => callback(entry));
  },
  whatsNewSeen: (seeTour) => ipcRenderer.invoke('whats-new-seen', seeTour),
  onTourInit: (callback) => {
    ipcRenderer.removeAllListeners('tour-init');
    ipcRenderer.on('tour-init', (_, data) => callback(data));
  },
  closeTour: () => ipcRenderer.invoke('close-tour'),
  closeWhatsNew: () => ipcRenderer.invoke('close-whats-new'),
  closeOnboarding: () => ipcRenderer.invoke('close-onboarding'),
  showWelcomeTour: () => ipcRenderer.invoke('show-onboarding'),
  showWhatsNew: () => ipcRenderer.invoke('show-whats-new'),
  showFeatureTour: () => ipcRenderer.invoke('show-tour'),
  getPermissionStatus: () => ipcRenderer.invoke('get-permission-status'),
  openPermissionSettings: () => ipcRenderer.invoke('open-permission-settings'),
  onPermissionStatus: (callback) => {
    ipcRenderer.removeAllListeners('permission-status');
    ipcRenderer.on('permission-status', (_, status) => callback(status));
  },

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
