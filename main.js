const { ignoreEpipe, shouldLogToConsole } = require('./src/stdio-guard');
ignoreEpipe(process.stdout);
ignoreEpipe(process.stderr);

const {
  app,
  BrowserWindow,
  Tray,
  Menu,
  globalShortcut,
  ipcMain,
  nativeImage,
  clipboard,
  dialog,
  screen,
  shell,
  Notification,
  powerMonitor,
  systemPreferences,
} = require('electron');
const path = require('path');
const fs = require('fs');
const log = require('electron-log');
if (!shouldLogToConsole()) {
  log.transports.console.level = false;
}
const { captureArea, captureFullscreen, captureWindow, cleanupAllTempFiles, startRegionRecording, stopRegionRecording, isRecording } = require('./src/capture');
const { generateSmartFilename } = require('./src/smart-name');
const { resolveApiKey } = require('./src/deepseek-name');
const { normalizeRect, isValidRect, recordingFilename, formatTimer, placeHud, isVideoPath } = require('./src/record-utils');
const { readPngScale, setPngScale } = require('./src/png-dpi');
const { entryFor: whatsNewEntryFor } = require('./src/updates/whats-new');
const { TOUR_FEATURES } = require('./src/tour/tour-data');
const Store = require('electron-store');
const { autoUpdater } = require('electron-updater');

const store = new Store({
  defaults: {
    saveFolder: path.join(app.getPath('pictures'), 'Screenshots'),
    defaultColor: '#ff0000',
    strokeWidth: 4,
    fontSize: 24,
    defaultTool: 'select',
    rightClickSelect: true,
    autoSave: false,
    smartNaming: true,
    useAIModel: false,
    deepseekApiKey: '',
    screenshotChaining: true,
    chainTimeout: 60,
    shortcutArea: 'CommandOrControl+Shift+4',
    shortcutFullscreen: 'CommandOrControl+Shift+3',
    shortcutWindow: 'CommandOrControl+Shift+5',
    shortcutRecord: 'CommandOrControl+Shift+6',
    onboardingSeen: false,
    lastSeenWhatsNewVersion: '',
  },
});

// Only one instance may own the global shortcuts. A second launch would
// silently fail every registration and look like dead hotkeys.
if (!app.requestSingleInstanceLock()) {
  app.quit();
  process.exit(0);
}
app.on('second-instance', () => openPreferences());

let tray = null;
let menuWindow = null;
let menuReady = false;
let menuVisible = false;
let onboardingWindow = null;
let whatsNewWindow = null;
let tourWindow = null;
let permissionTimer = null;
let thumbnailWindow = null;
let thumbnailReady = false;
let thumbDismissTimer = null;
let thumbHovered = false;
let thumbAutoDismiss = false;
let thumbShowRequestedAt = 0;
let editorWindow = null;
let preferencesWindow = null;
let overlayWindows = [];
let recordHudWindow = null;
let recordFrameWindow = null;
let recordTickTimer = null;
let recordStartedAt = 0;
let quittingAfterRecord = false;
let currentImagePath = null;
let screenshotQueue = []; // chained screenshots
let queueClearTimer = null;

// Ensure save folder exists
function ensureSaveFolder() {
  const folder = store.get('saveFolder');
  if (!fs.existsSync(folder)) {
    fs.mkdirSync(folder, { recursive: true });
  }
  return folder;
}

function createTray() {
  // Generate a minimalist viewfinder tray icon (22x22)
  const iconSize = 22;
  const rawPixels = Buffer.alloc(iconSize * iconSize * 4, 0);
  const cx = 11, cy = 11;
  const half = 7; // half of viewfinder box
  const cornerLen = 5;

  function setPixel(x, y) {
    if (x < 0 || x >= iconSize || y < 0 || y >= iconSize) return;
    const idx = (y * iconSize + x) * 4;
    rawPixels[idx] = 0;
    rawPixels[idx + 1] = 0;
    rawPixels[idx + 2] = 0;
    rawPixels[idx + 3] = 255;
  }

  function drawLineH(x0, x1, y) { for (let x = x0; x <= x1; x++) { setPixel(x, y); setPixel(x, y + 1); } }
  function drawLineV(x, y0, y1) { for (let y = y0; y <= y1; y++) { setPixel(x, y); setPixel(x + 1, y); } }

  const l = cx - half, r = cx + half, t = cy - half, b = cy + half;
  // Top-left corner
  drawLineH(l, l + cornerLen, t);
  drawLineV(l, t, t + cornerLen);
  // Top-right corner
  drawLineH(r - cornerLen, r, t);
  drawLineV(r - 1, t, t + cornerLen);
  // Bottom-left corner
  drawLineH(l, l + cornerLen, b - 1);
  drawLineV(l, b - cornerLen, b);
  // Bottom-right corner
  drawLineH(r - cornerLen, r, b - 1);
  drawLineV(r - 1, b - cornerLen, b);
  // Center dot
  setPixel(cx, cy);
  setPixel(cx - 1, cy);
  setPixel(cx + 1, cy);
  setPixel(cx, cy - 1);
  setPixel(cx, cy + 1);

  const trayIcon = encodePNG(iconSize, iconSize, rawPixels);
  trayIcon.setTemplateImage(true);

  tray = new Tray(trayIcon);
  tray.setToolTip('Reticle');

  // Left click opens the custom popover panel; right click keeps the native
  // menu as a keyboard-friendly fallback. A native setContextMenu() would
  // swallow the left-click event, so the menu is only popped up on demand.
  // Double clicks must not read as open-then-close.
  tray.setIgnoreDoubleClickEvents(true);
  tray.on('click', () => toggleMenu());
  tray.on('right-click', () => tray.popUpContextMenu(buildTrayMenu()));
}

function buildTrayMenu() {
  return Menu.buildFromTemplate([
    {
      label: 'Capture Area',
      accelerator: store.get('shortcutArea'),
      click: () => doCapture('area'),
    },
    {
      label: 'Capture Fullscreen',
      accelerator: store.get('shortcutFullscreen'),
      click: () => doCapture('fullscreen'),
    },
    {
      label: 'Capture Window',
      accelerator: store.get('shortcutWindow'),
      click: () => doCapture('window'),
    },
    {
      label: isRecording() ? 'Stop Recording' : 'Record Area',
      accelerator: store.get('shortcutRecord'),
      click: () => doRecordArea(),
    },
    { type: 'separator' },
    {
      label: 'Edit Last Screenshot',
      click: () => {
        if (currentImagePath && fs.existsSync(currentImagePath)) {
          openEditor(currentImagePath);
        }
      },
    },
    {
      label: 'Open Save Folder',
      click: () => {
        const folder = ensureSaveFolder();
        shell.openPath(folder);
      },
    },
    { type: 'separator' },
    {
      label: "What's New",
      click: () => openWhatsNew(),
    },
    {
      label: 'Feature Tour',
      click: () => openTour(),
    },
    {
      label: 'Preferences...',
      click: () => openPreferences(),
    },
    { type: 'separator' },
    {
      label: 'Quit',
      click: () => app.quit(),
    },
  ]);
}

// Encode raw RGBA pixels into a valid PNG nativeImage
function encodePNG(width, height, rgbaBuffer) {
  // Minimal PNG encoder — constructs a valid PNG from raw RGBA data
  const SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  function crc32(buf) {
    let crc = 0xFFFFFFFF;
    for (let i = 0; i < buf.length; i++) {
      crc ^= buf[i];
      for (let j = 0; j < 8; j++) {
        crc = (crc >>> 1) ^ (crc & 1 ? 0xEDB88320 : 0);
      }
    }
    return (crc ^ 0xFFFFFFFF) >>> 0;
  }

  function makeChunk(type, data) {
    const typeBuffer = Buffer.from(type, 'ascii');
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const body = Buffer.concat([typeBuffer, data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body));
    return Buffer.concat([len, body, crc]);
  }

  // IHDR chunk
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;  // bit depth
  ihdr[9] = 6;  // color type: RGBA
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace

  // IDAT chunk — raw image data with filter byte 0 (None) per row
  const rawData = Buffer.alloc(height * (1 + width * 4));
  for (let y = 0; y < height; y++) {
    rawData[y * (1 + width * 4)] = 0; // filter: None
    rgbaBuffer.copy(rawData, y * (1 + width * 4) + 1, y * width * 4, (y + 1) * width * 4);
  }

  // Deflate using zlib
  const zlib = require('zlib');
  const compressed = zlib.deflateSync(rawData);

  // IEND chunk
  const iend = Buffer.alloc(0);

  const png = Buffer.concat([
    SIGNATURE,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', iend),
  ]);

  return nativeImage.createFromBuffer(png);
}

// Put PNG bytes on the clipboard as-is. clipboard.writeImage re-encodes
// through a bitmap and drops the 144 dpi tag, so Retina captures would
// paste at double size; public.png keeps the tag intact.
function writePngToClipboard(buffer) {
  try {
    clipboard.writeBuffer('public.png', buffer);
  } catch (err) {
    log.error('public.png clipboard write failed, falling back to writeImage:', err);
    const image = nativeImage.createFromBuffer(buffer);
    if (!image.isEmpty()) clipboard.writeImage(image);
  }
}

function copyImageFileToClipboard(filePath) {
  try {
    const buffer = fs.readFileSync(filePath);
    if (buffer.length) writePngToClipboard(buffer);
  } catch (err) {
    log.error('Failed to copy image to clipboard:', err);
  }
}

function pngFromDataURL(dataURL, scale) {
  const base64Data = dataURL.split(',')[1] || dataURL;
  return setPngScale(Buffer.from(base64Data, 'base64'), scale || 1);
}

let captureInProgress = false;

async function doCapture(mode) {
  let imagePath = null;
  captureInProgress = true;
  try {
    switch (mode) {
      case 'area':
        imagePath = await captureArea();
        break;
      case 'fullscreen':
        imagePath = await captureFullscreen();
        break;
      case 'window':
        imagePath = await captureWindow();
        break;
    }
  } catch (err) {
    log.error('Capture failed:', err);
    new Notification({
      title: 'Reticle',
      body: `Capture failed: ${err.message}. Check Screen Recording permission in System Settings.`,
    }).show();
    return;
  } finally {
    captureInProgress = false;
  }

  if (!imagePath) return; // User cancelled

  currentImagePath = imagePath;
  if (store.get('screenshotChaining')) {
    screenshotQueue.push(imagePath);
  } else {
    screenshotQueue = [imagePath];
  }

  // Auto-clear queue after configured timeout
  if (queueClearTimer) clearTimeout(queueClearTimer);
  const chainTimeoutSec = store.get('chainTimeout') || 60;
  queueClearTimer = setTimeout(() => {
    screenshotQueue = [];
    queueClearTimer = null;
    pushMenuState();
  }, chainTimeoutSec * 1000);
  pushMenuState();

  // Show the thumbnail first; the clipboard write decodes a full-res PNG
  // on the main process and must not sit on the critical path.
  showThumbnail(imagePath, true);

  setImmediate(() => copyImageFileToClipboard(imagePath));

  if (store.get('autoSave')) {
    generateFilenameForImage(imagePath).then((filename) => {
      try {
        const folder = ensureSaveFolder();
        const savePath = path.join(folder, filename);
        fs.copyFileSync(imagePath, savePath);
      } catch (err) {
        log.error('Auto-save failed:', err);
      }
    });
  }
}

function closeOverlayWindows() {
  const windows = overlayWindows;
  overlayWindows = [];
  for (const win of windows) {
    if (win.isDestroyed()) continue;
    win.removeAllListeners('closed');
    win.close();
  }
}

function closeRecordChrome() {
  if (recordTickTimer) {
    clearInterval(recordTickTimer);
    recordTickTimer = null;
  }
  if (recordHudWindow) {
    const hud = recordHudWindow;
    recordHudWindow = null;
    if (!hud.isDestroyed()) {
      hud.removeAllListeners('closed');
      hud.close();
    }
  }
  if (recordFrameWindow) {
    const frame = recordFrameWindow;
    recordFrameWindow = null;
    if (!frame.isDestroyed()) {
      frame.removeAllListeners('closed');
      frame.close();
    }
  }
}

function writeFileToClipboard(filePath) {
  if (!filePath || !fs.existsSync(filePath)) return;
  clipboard.writeBuffer(
    'NSFilenamesPboardType',
    Buffer.from(
      '<?xml version="1.0" encoding="UTF-8"?>\n' +
      '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n' +
      '<plist version="1.0"><array>' +
      `<string>${xmlEscape(filePath)}</string>` +
      '</array></plist>'
    )
  );
}

function showRecordChrome(rect) {
  closeRecordChrome();

  const display = screen.getDisplayNearestPoint({
    x: rect.x + Math.round(rect.width / 2),
    y: rect.y + Math.round(rect.height / 2),
  });
  const hudSize = { width: 176, height: 40 };
  const hudPos = placeHud(rect, display.workArea, hudSize, 10);

  recordFrameWindow = new BrowserWindow({
    x: rect.x - 2,
    y: rect.y - 2,
    width: rect.width + 4,
    height: rect.height + 4,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    resizable: false,
    movable: false,
    skipTaskbar: true,
    hasShadow: false,
    focusable: false,
    fullscreenable: false,
    type: 'panel',
    visibleOnAllWorkspaces: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  recordFrameWindow.setIgnoreMouseEvents(true, { forward: true });
  recordFrameWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  recordFrameWindow.setAlwaysOnTop(true, 'screen-saver');
  recordFrameWindow.loadFile('src/recorder/frame.html');

  recordHudWindow = new BrowserWindow({
    x: hudPos.x,
    y: hudPos.y,
    width: hudSize.width,
    height: hudSize.height,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    resizable: false,
    movable: true,
    skipTaskbar: true,
    hasShadow: false,
    focusable: true,
    fullscreenable: false,
    type: 'panel',
    visibleOnAllWorkspaces: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  recordHudWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  recordHudWindow.setAlwaysOnTop(true, 'screen-saver');
  recordHudWindow.loadFile('src/recorder/hud.html');
  recordHudWindow.showInactive();

  recordStartedAt = Date.now();
  const sendTick = () => {
    if (!recordHudWindow || recordHudWindow.isDestroyed()) return;
    const seconds = (Date.now() - recordStartedAt) / 1000;
    recordHudWindow.webContents.send('record-tick', formatTimer(seconds));
  };
  recordHudWindow.webContents.once('did-finish-load', sendTick);
  recordTickTimer = setInterval(sendTick, 250);
}

function finishRecording() {
  if (!isRecording()) return Promise.resolve(null);
  return stopRegionRecording();
}

function openRecordOverlay() {
  closeOverlayWindows();
  const displays = screen.getAllDisplays();
  overlayWindows = displays.map((display) => {
    const win = new BrowserWindow({
      x: display.bounds.x,
      y: display.bounds.y,
      width: display.bounds.width,
      height: display.bounds.height,
      frame: false,
      transparent: true,
      alwaysOnTop: true,
      resizable: false,
      movable: false,
      skipTaskbar: true,
      hasShadow: false,
      enableLargerThanScreen: true,
      fullscreenable: false,
      type: 'panel',
      visibleOnAllWorkspaces: true,
      webPreferences: {
        preload: path.join(__dirname, 'preload.js'),
        contextIsolation: true,
        nodeIntegration: false,
      },
    });
    win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
    win.setAlwaysOnTop(true, 'screen-saver');
    win.loadFile('src/overlay/overlay.html');
    win.webContents.once('did-finish-load', () => {
      if (!win.isDestroyed()) {
        win.webContents.send('overlay-init', display.bounds);
      }
    });
    win.webContents.on('before-input-event', (event, input) => {
      if (input.type === 'keyDown' && input.key === 'Escape') {
        event.preventDefault();
        closeOverlayWindows();
      }
    });
    win.on('closed', () => {
      overlayWindows = overlayWindows.filter((item) => item !== win);
    });
    return win;
  });

  const cursor = screen.getCursorScreenPoint();
  const nearest = overlayWindows.find((win) => {
    const [x, y] = win.getPosition();
    const [width, height] = win.getSize();
    return cursor.x >= x && cursor.x <= x + width && cursor.y >= y && cursor.y <= y + height;
  });
  (nearest || overlayWindows[0]).focus();
}

async function beginRegionRecording(rect) {
  closeOverlayWindows();
  await new Promise((resolve) => setTimeout(resolve, 160));

  const destPath = path.join(ensureSaveFolder(), recordingFilename());
  try {
    const pending = startRegionRecording(rect, destPath);
    showRecordChrome(rect);
    registerShortcuts();
    if (tray) tray.setToolTip('Reticle - Recording');
    pushMenuState();
    const filePath = await pending;
    closeRecordChrome();
    registerShortcuts();
    if (tray) tray.setToolTip('Reticle');
    pushMenuState();
    if (!filePath) return;
    writeFileToClipboard(filePath);
    showThumbnail(filePath, true);
  } catch (err) {
    log.error('Recording failed:', err);
    closeRecordChrome();
    registerShortcuts();
    if (tray) tray.setToolTip('Reticle');
    new Notification({
      title: 'Reticle',
      body: `Recording failed: ${err.message}. Check Screen Recording permission in System Settings.`,
    }).show();
  }
}

function doRecordArea() {
  if (isRecording()) {
    finishRecording();
    return;
  }
  if (overlayWindows.length > 0) {
    closeOverlayWindows();
    return;
  }
  openRecordOverlay();
}

const THUMB_W = 280;
const THUMB_H = 200;

// The thumbnail window is created once and reused; spawning a fresh
// renderer per capture cost ~1-2s before the thumbnail could appear.
function ensureThumbnailWindow() {
  if (thumbnailWindow && !thumbnailWindow.isDestroyed()) return thumbnailWindow;
  thumbnailReady = false;
  thumbnailWindow = new BrowserWindow({
    width: THUMB_W,
    height: THUMB_H,
    show: false,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    resizable: false,
    skipTaskbar: true,
    hasShadow: true,
    type: 'panel',
    focusable: false,
    visibleOnAllWorkspaces: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  thumbnailWindow.loadFile('src/thumbnail/thumbnail.html');
  thumbnailWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });

  thumbnailWindow.webContents.on('did-fail-load', (_, code, desc) => log.error(`Thumbnail did-fail-load: ${code} ${desc}`));
  thumbnailWindow.webContents.on('render-process-gone', (_, details) => {
    log.error(`Thumbnail renderer gone: ${JSON.stringify(details)}`);
    const dead = thumbnailWindow;
    thumbnailWindow = null;
    if (dead && !dead.isDestroyed()) dead.destroy();
  });
  thumbnailWindow.webContents.once('did-finish-load', () => {
    thumbnailReady = true;
  });
  thumbnailWindow.on('closed', () => {
    thumbnailWindow = null;
    thumbnailReady = false;
  });
  return thumbnailWindow;
}

function hideThumbnail() {
  if (thumbDismissTimer) {
    clearTimeout(thumbDismissTimer);
    thumbDismissTimer = null;
  }
  thumbAutoDismiss = false;
  if (thumbnailWindow && !thumbnailWindow.isDestroyed() && thumbnailWindow.isVisible()) {
    thumbnailWindow.hide();
  }
}

function armThumbnailDismiss() {
  if (thumbDismissTimer) clearTimeout(thumbDismissTimer);
  thumbDismissTimer = setTimeout(() => {
    thumbDismissTimer = null;
    if (thumbHovered) return;
    if (thumbnailWindow && !thumbnailWindow.isDestroyed() && thumbnailWindow.isVisible()) {
      thumbnailWindow.webContents.send('auto-dismiss');
      setTimeout(() => hideThumbnail(), 250);
    }
  }, 5000);
}

// Window becomes visible only after the renderer reports the new image
// decoded, so a stale previous screenshot never flashes.
function showThumbnail(imagePath, autoDismiss) {
  const win = ensureThumbnailWindow();
  const cursorPoint = screen.getCursorScreenPoint();
  const activeDisplay = screen.getDisplayNearestPoint(cursorPoint);
  const { x: waX, y: waY, width: waW, height: waH } = activeDisplay.workArea;
  win.setPosition(waX + waW - THUMB_W - 20, waY + waH - THUMB_H - 20);

  thumbAutoDismiss = autoDismiss;
  thumbShowRequestedAt = Date.now();
  const deliver = () => {
    if (!thumbnailWindow || thumbnailWindow.isDestroyed()) return;
    thumbnailWindow.webContents.send('set-image', imagePath, screenshotQueue.length);
  };
  if (thumbnailReady) {
    deliver();
  } else {
    win.webContents.once('did-finish-load', deliver);
  }
}

ipcMain.on('thumbnail-image-ready', () => {
  if (!thumbnailWindow || thumbnailWindow.isDestroyed()) return;
  thumbnailWindow.showInactive();
  log.info(`Thumbnail visible ${Date.now() - thumbShowRequestedAt}ms after capture completed`);
  if (thumbAutoDismiss) armThumbnailDismiss();
});

ipcMain.on('thumbnail-hover', (_, hovering) => {
  thumbHovered = hovering;
  if (hovering && thumbDismissTimer) {
    clearTimeout(thumbDismissTimer);
    thumbDismissTimer = null;
  } else if (!hovering && thumbAutoDismiss && thumbnailWindow && !thumbnailWindow.isDestroyed() && thumbnailWindow.isVisible()) {
    armThumbnailDismiss();
  }
});

function openEditor(imagePath) {
  // Destroy old editor, removing closed listener to prevent race
  if (editorWindow) {
    const old = editorWindow;
    editorWindow = null;
    old.removeAllListeners('closed');
    old.close();
  }

  const primaryDisplay = screen.getPrimaryDisplay();
  const { width: screenW, height: screenH } = primaryDisplay.workAreaSize;

  editorWindow = new BrowserWindow({
    width: Math.round(screenW * 0.8),
    height: Math.round(screenH * 0.8),
    center: true,
    show: false, // Start hidden to avoid flash
    frame: true,
    titleBarStyle: 'hiddenInset',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  // Open first queued image if queue exists, otherwise use the passed path
  const firstImage = screenshotQueue.length > 0 ? screenshotQueue[0] : imagePath;
  currentImagePath = firstImage;
  editorWindow.loadFile('src/editor/editor.html');

  // Cmd +/-/0/9 zoom the image, not the page. Without this the default
  // app menu's View > Zoom scales the whole editor UI instead.
  editorWindow.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown' || !(input.meta || input.control) || input.alt) return;
    const actions = { '=': 'in', '+': 'in', '-': 'out', _: 'out', 0: 'actual', 9: 'fit' };
    const action = actions[input.key];
    if (!action) return;
    event.preventDefault();
    editorWindow.webContents.send('editor-zoom', action);
  });

  editorWindow.webContents.once('did-finish-load', () => {
    // Show editor and dismiss thumbnail only after content is ready
    if (editorWindow) {
      editorWindow.show();
      editorWindow.webContents.send('editor-image', firstImage);
    }
    hideThumbnail();
  });

  editorWindow.on('closed', () => {
    editorWindow = null;
  });
}

function openPreferences() {
  if (preferencesWindow) {
    preferencesWindow.focus();
    return;
  }

  preferencesWindow = new BrowserWindow({
    width: 480,
    height: 800,
    resizable: false,
    center: true,
    show: false,
    opacity: 0,
    titleBarStyle: 'hiddenInset',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  preferencesWindow.loadFile('src/preferences/preferences.html');

  preferencesWindow.webContents.once('did-finish-load', () => {
    if (!preferencesWindow) return;
    preferencesWindow.show();
    // Fade in
    let opacity = 0;
    const fadeIn = setInterval(() => {
      opacity += 0.1;
      if (opacity >= 1) {
        opacity = 1;
        clearInterval(fadeIn);
      }
      if (preferencesWindow) preferencesWindow.setOpacity(opacity);
    }, 15);
  });

  preferencesWindow.on('closed', () => {
    preferencesWindow = null;
  });
}

let lastNotifiedShortcutFailures = '';

function registerShortcuts() {
  globalShortcut.unregisterAll();
  const shortcuts = [
    [store.get('shortcutArea'), () => doCapture('area')],
    [store.get('shortcutFullscreen'), () => doCapture('fullscreen')],
    [store.get('shortcutWindow'), () => doCapture('window')],
    [store.get('shortcutRecord'), () => doRecordArea()],
  ];
  const failed = [];
  for (const [accel, handler] of shortcuts) {
    if (!accel) continue;
    let ok = false;
    try {
      ok = globalShortcut.register(accel, handler);
    } catch (err) {
      log.error(`Error registering shortcut ${accel}:`, err);
    }
    if (!ok) failed.push(accel);
  }
  if (failed.length > 0) {
    log.error(`Failed to register global shortcuts: ${failed.join(', ')}`);
    const failureKey = failed.join(',');
    if (failureKey !== lastNotifiedShortcutFailures) {
      lastNotifiedShortcutFailures = failureKey;
      new Notification({
        title: 'Reticle',
        body: `Could not register ${failed.join(', ')}. Another app may be using this shortcut.`,
      }).show();
    }
  } else {
    lastNotifiedShortcutFailures = '';
  }
}

// OCR-derived filenames can contain XML-special characters that would
// corrupt the NSFilenamesPboardType plist and make paste fail silently
function xmlEscape(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function generateFilename() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `Screenshot ${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} at ${pad(now.getHours())}.${pad(now.getMinutes())}.${pad(now.getSeconds())}.png`;
}

async function generateFilenameForImage(imagePath) {
  if (store.get('smartNaming')) {
    try {
      return await generateSmartFilename(imagePath, {
        useAI: store.get('useAIModel'),
        apiKey: resolveApiKey({
          stored: store.get('deepseekApiKey'),
          env: process.env.DEEPSEEK_API_KEY,
        }),
      });
    } catch (err) {
      console.error('Smart naming error:', err);
    }
  }
  return generateFilename();
}

// IPC Handlers
ipcMain.handle('copy-to-clipboard', (_, filePath) => {
  if (!filePath || !fs.existsSync(filePath)) return;
  if (isVideoPath(filePath)) {
    writeFileToClipboard(filePath);
    return;
  }
  copyImageFileToClipboard(filePath);
});

ipcMain.on('overlay-complete', (_, points) => {
  const rect = normalizeRect(points.x1, points.y1, points.x2, points.y2);
  if (!isValidRect(rect)) {
    closeOverlayWindows();
    return;
  }
  beginRegionRecording(rect);
});

ipcMain.on('overlay-cancel', () => {
  closeOverlayWindows();
});

ipcMain.on('stop-recording', () => {
  finishRecording();
});

ipcMain.handle('open-path', (_, filePath) => {
  if (filePath && fs.existsSync(filePath)) {
    return shell.openPath(filePath);
  }
});

ipcMain.handle('open-editor', (_, filePath) => {
  openEditor(filePath);
});

ipcMain.handle('get-queue-count', () => {
  return screenshotQueue.length;
});

// Copy the most recent screenshot to clipboard (macOS clipboard only holds one image)
// but write all paths so they can be pasted as files.
function copyAllToClipboard() {
  if (screenshotQueue.length === 0) return;
  if (screenshotQueue.length === 1) {
    copyImageFileToClipboard(screenshotQueue[0]);
  } else {
    // Write as file list — pasteable into Finder, Slack, etc.
    clipboard.writeBuffer('NSFilenamesPboardType',
      Buffer.from(
        '<?xml version="1.0" encoding="UTF-8"?>\n' +
        '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n' +
        '<plist version="1.0"><array>' +
        screenshotQueue.map((p) => `<string>${xmlEscape(p)}</string>`).join('') +
        '</array></plist>'
      )
    );
  }
  screenshotQueue = [];
  pushMenuState();
}

ipcMain.handle('copy-all-to-clipboard', () => {
  copyAllToClipboard();
});

ipcMain.handle('clear-queue', () => {
  screenshotQueue = [];
  pushMenuState();
});

ipcMain.handle('dismiss-thumbnail', () => {
  hideThumbnail();
});

ipcMain.on('start-drag', (event, filePath) => {
  if (!filePath || !fs.existsSync(filePath)) return;
  if (isVideoPath(filePath)) {
    const icon = nativeImage.createFromPath(path.join(__dirname, 'build/icon.png')).resize({ width: 64 });
    event.sender.startDrag({
      file: filePath,
      icon: icon.isEmpty() ? nativeImage.createEmpty() : icon,
    });
    return;
  }
  const image = nativeImage.createFromPath(filePath);
  if (image.isEmpty()) return;
  event.sender.startDrag({
    file: filePath,
    icon: image.resize({ width: 100 }),
  });
});

ipcMain.handle('get-image-path', () => {
  return currentImagePath;
});

ipcMain.handle('get-queue', () => {
  return { paths: screenshotQueue, currentIndex: screenshotQueue.indexOf(currentImagePath) };
});

ipcMain.handle('set-editor-image', (_, imagePath) => {
  currentImagePath = imagePath;
  if (editorWindow) {
    editorWindow.webContents.send('editor-image', imagePath);
  }
});

ipcMain.handle('save-to-file', async (_, dataURL, scale) => {
  const folder = ensureSaveFolder();
  // Write to temp file first for OCR, then rename
  const tempName = `_temp_${Date.now()}.png`;
  const tempPath = path.join(folder, tempName);
  await fs.promises.writeFile(tempPath, pngFromDataURL(dataURL, scale));
  const filename = await generateFilenameForImage(tempPath);
  const filePath = path.join(folder, filename);
  await fs.promises.rename(tempPath, filePath);
  return filePath;
});

ipcMain.handle('save-as', async (_, dataURL, scale) => {
  const filename = generateFilename();
  const parentWindow = editorWindow || null;
  const result = await dialog.showSaveDialog(parentWindow, {
    defaultPath: filename,
    filters: [{ name: 'PNG Images', extensions: ['png'] }],
  });
  if (result.canceled) return null;
  await fs.promises.writeFile(result.filePath, pngFromDataURL(dataURL, scale));
  return result.filePath;
});

ipcMain.handle('copy-image-to-clipboard', (_, dataURL, scale) => {
  writePngToClipboard(pngFromDataURL(dataURL, scale));
});

// Pixel density of a capture on disk (2 for Retina), so the editor can
// show it at real size and export at full resolution
ipcMain.handle('get-image-scale', async (_, filePath) => {
  try {
    const handle = await fs.promises.open(filePath, 'r');
    try {
      const { buffer, bytesRead } = await handle.read(Buffer.alloc(4096), 0, 4096, 0);
      return readPngScale(buffer.subarray(0, bytesRead));
    } finally {
      await handle.close();
    }
  } catch (err) {
    return 1;
  }
});

ipcMain.handle('copy-files-to-clipboard', (_, paths) => {
  if (!paths || paths.length === 0) return;
  if (paths.length === 1) {
    copyImageFileToClipboard(paths[0]);
  } else {
    clipboard.writeBuffer('NSFilenamesPboardType',
      Buffer.from(
        '<?xml version="1.0" encoding="UTF-8"?>\n' +
        '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n' +
        '<plist version="1.0"><array>' +
        paths.map((p) => `<string>${xmlEscape(p)}</string>`).join('') +
        '</array></plist>'
      )
    );
  }
});

ipcMain.handle('copy-text-to-clipboard', (_, text) => {
  clipboard.writeText(text);
});

ipcMain.handle('close-editor', () => {
  if (editorWindow) {
    const old = editorWindow;
    editorWindow = null;
    old.removeAllListeners('closed');
    old.close();
  }
});

ipcMain.handle('get-preferences', () => {
  return store.store;
});

ipcMain.handle('set-preference', (_, key, value) => {
  store.set(key, value);
  if (key.startsWith('shortcut')) {
    registerShortcuts();
  }
  pushMenuState();
});

ipcMain.handle('select-folder', async () => {
  const parentWindow = preferencesWindow || null;
  const result = await dialog.showOpenDialog(parentWindow, {
    properties: ['openDirectory', 'createDirectory'],
  });
  if (result.canceled) return null;
  return result.filePaths[0];
});

ipcMain.handle('validate-shortcut', (_, accelerator) => {
  try {
    // Test by temporarily registering — if it throws, invalid
    globalShortcut.unregisterAll();
    const ok = globalShortcut.register(accelerator, () => {});
    globalShortcut.unregisterAll();
    registerShortcuts(); // re-register real shortcuts
    return ok;
  } catch {
    registerShortcuts();
    return false;
  }
});

ipcMain.handle('get-app-info', () => {
  return {
    version: app.getVersion(),
    buildDate: fs.statSync(app.getAppPath() + '/main.js').mtime.toISOString(),
  };
});

ipcMain.handle('close-preferences', () => {
  if (preferencesWindow) {
    const win = preferencesWindow;
    let opacity = 1;
    const fadeOut = setInterval(() => {
      opacity -= 0.1;
      if (opacity <= 0) {
        clearInterval(fadeOut);
        preferencesWindow = null;
        win.removeAllListeners('closed');
        win.close();
      } else {
        win.setOpacity(opacity);
      }
    }, 15);
  }
});

// Menu bar panel
ipcMain.on('menu-ready', (_, height) => {
  if (!menuWindow || menuWindow.isDestroyed() || !menuVisible) return;
  const anchor = tray ? tray.getBounds() : screen.getCursorScreenPoint();
  const display = screen.getDisplayNearestPoint({ x: anchor.x, y: anchor.y });
  const h = Math.min(Math.max(140, Math.round(height)), display.workArea.height - 40);
  const [, currentH] = menuWindow.getSize();
  if (Math.abs(currentH - h) > 1) menuWindow.setSize(MENU_WIDTH, h, false);
  positionMenu();
  if (!menuWindow.isVisible()) {
    menuWindow.show();
    menuWindow.focus();
  }
});
ipcMain.on('menu-hide', () => hideMenu());
ipcMain.on('menu-action', (_, action) => handleMenuAction(action));

// Onboarding / What's New / Feature tour
ipcMain.handle('onboarding-finish', (_, seeTour) => {
  store.set('onboardingSeen', true);
  // Onboarding covers the current release end to end, so the What's New
  // card for this version would only repeat it. Future releases announce
  // themselves normally.
  store.set('lastSeenWhatsNewVersion', app.getVersion());
  closeAuxWindow('onboarding');
  pushMenuState();
  if (seeTour) setTimeout(() => openTour(), 350);
});

ipcMain.handle('close-onboarding', () => {
  closeAuxWindow('onboarding');
});

ipcMain.handle('whats-new-seen', (_, seeTour) => {
  store.set('lastSeenWhatsNewVersion', app.getVersion());
  closeAuxWindow('whats-new');
  pushMenuState();
  if (seeTour) setTimeout(() => openTour(), 350);
});

ipcMain.handle('close-whats-new', () => {
  closeAuxWindow('whats-new');
});

ipcMain.handle('close-tour', () => {
  closeAuxWindow('tour');
});

// Preferences entry points
ipcMain.handle('show-onboarding', () => openOnboarding());
ipcMain.handle('show-whats-new', () => openWhatsNew());
ipcMain.handle('show-tour', () => openTour());

ipcMain.handle('get-permission-status', () => getScreenPermission());
ipcMain.handle('open-permission-settings', () => {
  return shell.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture');
});

// ─── Menu bar panel ─────────────────────────────────────────────

const MENU_WIDTH = 340;

function getMenuState() {
  const last = currentImagePath && fs.existsSync(currentImagePath) ? currentImagePath : null;
  return {
    version: app.getVersion(),
    lastImage: last,
    queueCount: screenshotQueue.length,
    isRecording: isRecording(),
    recordingStartedAt: isRecording() ? recordStartedAt : null,
    shortcuts: {
      area: store.get('shortcutArea'),
      fullscreen: store.get('shortcutFullscreen'),
      window: store.get('shortcutWindow'),
      record: store.get('shortcutRecord'),
    },
    hasUnseenWhatsNew: hasUnseenWhatsNew(),
  };
}

function pushMenuState() {
  if (!menuVisible) return;
  if (!menuWindow || menuWindow.isDestroyed()) return;
  menuWindow.webContents.send('menu-state', getMenuState());
}

function ensureMenuWindow() {
  if (menuWindow && !menuWindow.isDestroyed()) return menuWindow;
  menuReady = false;
  menuWindow = new BrowserWindow({
    width: MENU_WIDTH,
    height: 480,
    show: false,
    frame: false,
    transparent: true,
    hasShadow: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    type: 'panel',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  menuWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  menuWindow.setAlwaysOnTop(true, 'screen-saver');
  menuWindow.loadFile('src/menu/menu.html');
  menuWindow.webContents.once('did-finish-load', () => { menuReady = true; });
  menuWindow.on('blur', () => {
    if (menuVisible && menuWindow && !menuWindow.isDestroyed()) {
      menuWindow.webContents.send('menu-close');
    }
  });
  menuWindow.on('closed', () => {
    menuWindow = null;
    menuReady = false;
    menuVisible = false;
  });
  return menuWindow;
}

function positionMenu() {
  if (!tray || !menuWindow || menuWindow.isDestroyed()) return;
  const bounds = tray.getBounds();
  const [w, h] = menuWindow.getSize();
  const display = screen.getDisplayNearestPoint({ x: bounds.x, y: bounds.y });
  const wa = display.workArea;
  let x = Math.round(bounds.x + bounds.width / 2 - w / 2);
  let y = Math.round(bounds.y + bounds.height) - 8;
  x = Math.min(Math.max(x, wa.x + 8), wa.x + wa.width - w - 8);
  y = Math.min(Math.max(y, wa.y + 8), wa.y + wa.height - h - 8);
  menuWindow.setPosition(x, y, false);
}

function showMenu() {
  if (!tray) return;
  const win = ensureMenuWindow();
  positionMenu();
  menuVisible = true;
  const deliver = () => {
    if (!menuWindow || menuWindow.isDestroyed()) return;
    menuWindow.webContents.send('menu-state', getMenuState());
  };
  if (menuReady) deliver();
  else win.webContents.once('did-finish-load', deliver);
}

function hideMenu() {
  menuVisible = false;
  if (menuWindow && !menuWindow.isDestroyed() && menuWindow.isVisible()) {
    menuWindow.hide();
  }
}

function toggleMenu() {
  if (menuVisible) {
    if (menuWindow && !menuWindow.isDestroyed()) menuWindow.webContents.send('menu-close');
  } else {
    showMenu();
  }
}

function handleMenuAction(action) {
  hideMenu();
  switch (action) {
    case 'capture:area':
      doCapture('area');
      break;
    case 'capture:fullscreen':
      doCapture('fullscreen');
      break;
    case 'capture:window':
      doCapture('window');
      break;
    case 'record':
      doRecordArea();
      break;
    case 'edit-last':
      if (currentImagePath && fs.existsSync(currentImagePath)) openEditor(currentImagePath);
      break;
    case 'copy-last':
      if (currentImagePath && fs.existsSync(currentImagePath)) {
        if (isVideoPath(currentImagePath)) {
          writeFileToClipboard(currentImagePath);
        } else {
          copyImageFileToClipboard(currentImagePath);
        }
      }
      break;
    case 'reveal-last':
      if (currentImagePath && fs.existsSync(currentImagePath)) shell.showItemInFolder(currentImagePath);
      break;
    case 'copy-all':
      copyAllToClipboard();
      break;
    case 'preferences':
      openPreferences();
      break;
    case 'open-folder':
      shell.openPath(ensureSaveFolder());
      break;
    case 'whats-new':
      openWhatsNew();
      break;
    case 'tour':
      openTour();
      break;
    case 'quit':
      app.quit();
      break;
    default:
      log.warn('Unknown menu action:', action);
  }
}

// ─── Onboarding / What's New / Feature tour ─────────────────────

function hasUnseenWhatsNew() {
  if (!store.get('onboardingSeen')) return false;
  return !!whatsNewEntryFor(app.getVersion()) && store.get('lastSeenWhatsNewVersion') !== app.getVersion();
}

function maybeShowWhatsNew() {
  if (whatsNewWindow || onboardingWindow || tourWindow) return;
  if (!hasUnseenWhatsNew()) return;
  openWhatsNew();
}

function createAuxWindow(fileName, width, height) {
  const win = new BrowserWindow({
    width,
    height,
    center: true,
    show: false,
    frame: false,
    transparent: true,
    hasShadow: false,
    resizable: false,
    fullscreenable: false,
    minimizable: false,
    maximizable: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  win.loadFile(fileName);
  win.once('ready-to-show', () => win.show());
  return win;
}

function getScreenPermission() {
  try {
    const status = systemPreferences.getMediaAccessStatus('screen');
    return { status, granted: status === 'granted' };
  } catch (err) {
    log.error('Screen permission check failed:', err);
    return { status: 'unknown', granted: false };
  }
}

function stopPermissionPolling() {
  if (permissionTimer) clearInterval(permissionTimer);
  permissionTimer = null;
}

function startPermissionPolling() {
  stopPermissionPolling();
  permissionTimer = setInterval(() => {
    if (!onboardingWindow || onboardingWindow.isDestroyed()) {
      stopPermissionPolling();
      return;
    }
    onboardingWindow.webContents.send('permission-status', getScreenPermission().status);
  }, 1200);
}

function openOnboarding() {
  if (onboardingWindow && !onboardingWindow.isDestroyed()) {
    onboardingWindow.focus();
    return;
  }
  onboardingWindow = createAuxWindow('src/onboarding/onboarding.html', 716, 676);
  onboardingWindow.on('closed', () => {
    onboardingWindow = null;
    stopPermissionPolling();
  });
  onboardingWindow.webContents.once('did-finish-load', () => {
    if (!onboardingWindow || onboardingWindow.isDestroyed()) return;
    onboardingWindow.webContents.send('onboarding-init', {
      version: app.getVersion(),
      preferences: {
        shortcutArea: store.get('shortcutArea'),
        shortcutFullscreen: store.get('shortcutFullscreen'),
        shortcutWindow: store.get('shortcutWindow'),
        shortcutRecord: store.get('shortcutRecord'),
      },
      permission: getScreenPermission(),
    });
  });
  startPermissionPolling();
}

function openWhatsNew() {
  if (whatsNewWindow && !whatsNewWindow.isDestroyed()) {
    whatsNewWindow.focus();
    return;
  }
  const entry = whatsNewEntryFor(app.getVersion());
  if (!entry) return;
  whatsNewWindow = createAuxWindow('src/whats-new/whats-new.html', 536, 620);
  whatsNewWindow.on('closed', () => { whatsNewWindow = null; });
  whatsNewWindow.webContents.once('did-finish-load', () => {
    if (!whatsNewWindow || whatsNewWindow.isDestroyed()) return;
    whatsNewWindow.webContents.send('whats-new-init', entry);
  });
}

function openTour(initialId) {
  if (tourWindow && !tourWindow.isDestroyed()) {
    tourWindow.focus();
    return;
  }
  if (!TOUR_FEATURES || TOUR_FEATURES.length === 0) return;
  tourWindow = createAuxWindow('src/tour/tour.html', 876, 656);
  tourWindow.on('closed', () => { tourWindow = null; });
  tourWindow.webContents.once('did-finish-load', () => {
    if (!tourWindow || tourWindow.isDestroyed()) return;
    tourWindow.webContents.send('tour-init', { features: TOUR_FEATURES, initialId: initialId || null });
  });
}

function closeAuxWindow(which) {
  const win = which === 'onboarding' ? onboardingWindow : which === 'whats-new' ? whatsNewWindow : tourWindow;
  if (win && !win.isDestroyed()) win.close();
}

// A menu bar app almost never quits, so install-on-quit alone leaves
// downloaded updates pending forever. Restart into the update as soon
// as nothing is in use: no capture, recording, queue, or open window.
let updateInstallTimer = null;

function isAppIdle() {
  if (captureInProgress || isRecording() || screenshotQueue.length > 0) return false;
  if (overlayWindows.some((win) => win && !win.isDestroyed())) return false;
  const windows = [
    menuWindow,
    onboardingWindow,
    whatsNewWindow,
    tourWindow,
    thumbnailWindow,
    editorWindow,
    preferencesWindow,
    recordHudWindow,
  ];
  return windows.every((win) => !win || win.isDestroyed() || !win.isVisible());
}

function installUpdateWhenIdle() {
  if (updateInstallTimer) return;
  const tryInstall = () => {
    if (!isAppIdle()) return;
    clearInterval(updateInstallTimer);
    log.info('Updater: app idle, restarting to install update');
    autoUpdater.quitAndInstall(true, true);
  };
  updateInstallTimer = setInterval(tryInstall, 60 * 1000);
  tryInstall();
}

// Every window's UI renders at 100%. Chromium saves page zoom per page,
// and the default View menu (Cmd +) used to zoom the editor chrome; that
// saved level survived updates. Reset it on every load.
app.on('web-contents-created', (_, contents) => {
  contents.on('did-finish-load', () => {
    contents.setZoomLevel(0);
    contents.setVisualZoomLevelLimits(1, 1).catch(() => {});
  });
});

// App lifecycle
app.whenReady().then(() => {
  // Hide dock icon on macOS
  if (process.platform === 'darwin') {
    app.dock.hide();
  }

  // Same as the default menu minus View, so nothing can page-zoom the UI.
  // Edit stays for copy/paste in text fields.
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'editMenu' }, { role: 'windowMenu' }])
  );

  createTray();
  registerShortcuts();
  ensureThumbnailWindow(); // pre-warm so the first capture is instant too

  // First run gets the welcome tour; everyone else gets this release's
  // What's New card when the registry has one they have not seen.
  if (!store.get('onboardingSeen')) {
    setTimeout(() => openOnboarding(), 700);
  } else {
    setTimeout(() => maybeShowWhatsNew(), 900);
  }

  // Global shortcuts can silently die after sleep/wake (long-standing
  // Electron issue): re-assert them on resume, unlock, and display changes.
  powerMonitor.on('resume', () => {
    log.info('System resumed — re-registering shortcuts');
    registerShortcuts();
  });
  powerMonitor.on('unlock-screen', () => {
    registerShortcuts();
  });
  screen.on('display-added', () => registerShortcuts());
  screen.on('display-removed', () => registerShortcuts());

  // Watchdog: registrations can go alive-but-deaf (e.g. registered while the
  // session was locked) and isRegistered() still reports true, so a blind
  // re-register every few minutes is the only reliable recovery.
  let watchdogTick = 0;
  setInterval(() => {
    watchdogTick++;
    const accels = [
      store.get('shortcutArea'),
      store.get('shortcutFullscreen'),
      store.get('shortcutWindow'),
      store.get('shortcutRecord'),
    ].filter(Boolean);
    const missing = accels.filter((a) => {
      try {
        return !globalShortcut.isRegistered(a);
      } catch {
        return false;
      }
    });
    if (missing.length > 0) {
      log.warn(`Shortcut watchdog: re-registering lost shortcuts: ${missing.join(', ')}`);
      registerShortcuts();
    } else if (watchdogTick % 5 === 0) {
      registerShortcuts();
    }
  }, 60 * 1000);

  // Auto-updater — checks GitHub Releases for new versions
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.logger = log;
  autoUpdater.logger.transports.file.level = 'info';

  autoUpdater.on('checking-for-update', () => console.log('Updater: checking...'));
  autoUpdater.on('update-available', (info) => console.log('Updater: update available', info.version));
  autoUpdater.on('update-not-available', () => console.log('Updater: no update available'));
  autoUpdater.on('download-progress', (p) => console.log('Updater: downloading', Math.round(p.percent) + '%'));
  autoUpdater.on('update-downloaded', (info) => {
    log.info(`Updater: ${info.version} downloaded, installing when idle`);
    installUpdateWhenIdle();
  });
  autoUpdater.on('error', (err) => console.error('Updater error:', err));

  autoUpdater.checkForUpdatesAndNotify();

  // Check for updates every hour, and right after the Mac wakes
  setInterval(() => {
    autoUpdater.checkForUpdatesAndNotify();
  }, 60 * 60 * 1000);
  powerMonitor.on('resume', () => autoUpdater.checkForUpdatesAndNotify());
});

app.on('will-quit', (event) => {
  globalShortcut.unregisterAll();
  if (!quittingAfterRecord && isRecording()) {
    event.preventDefault();
    quittingAfterRecord = true;
    finishRecording().finally(() => {
      closeOverlayWindows();
      closeRecordChrome();
      cleanupAllTempFiles();
      app.quit();
    });
    return;
  }
  closeOverlayWindows();
  closeRecordChrome();
  cleanupAllTempFiles();
});

app.on('window-all-closed', () => {
  // Don't quit — we're a menu bar app
});
