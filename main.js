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
} = require('electron');
const path = require('path');
const fs = require('fs');
const { captureArea, captureFullscreen, captureWindow, cleanupAllTempFiles } = require('./src/capture');
const Store = require('electron-store');

const store = new Store({
  defaults: {
    saveFolder: path.join(app.getPath('pictures'), 'Screenshots'),
    defaultColor: '#ff0000',
    strokeWidth: 4,
    fontSize: 24,
    defaultTool: 'select',
    autoSave: false,
    shortcutArea: 'CommandOrControl+Shift+4',
    shortcutFullscreen: 'CommandOrControl+Shift+3',
    shortcutWindow: 'CommandOrControl+Shift+5',
  },
});

let tray = null;
let thumbnailWindow = null;
let editorWindow = null;
let preferencesWindow = null;
let currentImagePath = null;

// Ensure save folder exists
function ensureSaveFolder() {
  const folder = store.get('saveFolder');
  if (!fs.existsSync(folder)) {
    fs.mkdirSync(folder, { recursive: true });
  }
  return folder;
}

function createTray() {
  // Generate a proper PNG buffer for the tray icon (22x22 camera icon)
  const iconSize = 22;
  const rawPixels = Buffer.alloc(iconSize * iconSize * 4, 0);
  for (let y = 0; y < iconSize; y++) {
    for (let x = 0; x < iconSize; x++) {
      const idx = (y * iconSize + x) * 4;
      const inBody = x >= 3 && x <= 18 && y >= 6 && y <= 17;
      const onBodyEdge = inBody && (x === 3 || x === 18 || y === 6 || y === 17);
      const cx = 11, cy = 12, r = 3.5;
      const dist = Math.sqrt((x - cx) ** 2 + (y - cy) ** 2);
      const onLens = Math.abs(dist - r) < 0.8;
      const inBump = x >= 8 && x <= 14 && y >= 4 && y <= 6;
      const onBumpEdge = inBump && (y === 4 || ((x === 8 || x === 14) && y < 6));

      if (onBodyEdge || onLens || onBumpEdge) {
        rawPixels[idx] = 0;       // R
        rawPixels[idx + 1] = 0;   // G
        rawPixels[idx + 2] = 0;   // B
        rawPixels[idx + 3] = 255; // A
      }
    }
  }

  // Encode raw RGBA pixels as a minimal PNG buffer
  const trayIcon = encodePNG(iconSize, iconSize, rawPixels);
  trayIcon.setTemplateImage(true);

  tray = new Tray(trayIcon);
  tray.setToolTip('Screenshot Tool');

  const contextMenu = Menu.buildFromTemplate([
    {
      label: 'Capture Area',
      accelerator: 'CommandOrControl+Shift+4',
      click: () => doCapture('area'),
    },
    {
      label: 'Capture Fullscreen',
      accelerator: 'CommandOrControl+Shift+3',
      click: () => doCapture('fullscreen'),
    },
    {
      label: 'Capture Window',
      accelerator: 'CommandOrControl+Shift+5',
      click: () => doCapture('window'),
    },
    { type: 'separator' },
    {
      label: 'Open Save Folder',
      click: () => {
        const folder = ensureSaveFolder();
        shell.openPath(folder);
      },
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

  tray.setContextMenu(contextMenu);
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

async function doCapture(mode) {
  let imagePath = null;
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
    console.error('Capture failed:', err);
    return;
  }

  if (!imagePath) return; // User cancelled

  currentImagePath = imagePath;

  // Auto-copy to clipboard immediately so the user can paste without interacting with the thumbnail
  // Read file as buffer to avoid stale filesystem cache issues with createFromPath
  try {
    const imageBuffer = fs.readFileSync(imagePath);
    const image = nativeImage.createFromBuffer(imageBuffer);
    if (!image.isEmpty()) {
      clipboard.writeImage(image);
    }
  } catch (err) {
    console.error('Failed to auto-copy screenshot to clipboard:', err);
  }

  // Auto-save to disk if enabled
  if (store.get('autoSave')) {
    try {
      const folder = ensureSaveFolder();
      const filename = generateFilename();
      const savePath = path.join(folder, filename);
      fs.copyFileSync(imagePath, savePath);
    } catch (err) {
      console.error('Auto-save failed:', err);
    }
  }

  showThumbnail(imagePath, true);
}

function showThumbnail(imagePath, autoDismiss) {
  // Destroy old thumbnail if it exists, removing the closed listener first
  // to prevent it from clobbering the new window reference
  if (thumbnailWindow) {
    const old = thumbnailWindow;
    thumbnailWindow = null;
    old.removeAllListeners('closed');
    old.close();
  }

  const cursorPoint = screen.getCursorScreenPoint();
  const activeDisplay = screen.getDisplayNearestPoint(cursorPoint);
  const { x: waX, y: waY, width: waW, height: waH } = activeDisplay.workArea;

  const thumbW = 280;
  const thumbH = 200;
  thumbnailWindow = new BrowserWindow({
    width: thumbW,
    height: thumbH,
    x: waX + waW - thumbW - 20,
    y: waY + waH - thumbH - 20,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    resizable: false,
    skipTaskbar: true,
    hasShadow: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  thumbnailWindow.loadFile('src/thumbnail/thumbnail.html');
  thumbnailWindow.setVisibleOnAllWorkspaces(true);

  thumbnailWindow.webContents.once('did-finish-load', () => {
    if (thumbnailWindow) {
      thumbnailWindow.webContents.send('set-image', imagePath);
    }
  });

  thumbnailWindow.on('closed', () => {
    thumbnailWindow = null;
  });

  // Auto-dismiss after 3 seconds since screenshot is already on the clipboard
  if (autoDismiss) {
    setTimeout(() => {
      if (thumbnailWindow) {
        const old = thumbnailWindow;
        thumbnailWindow = null;
        old.removeAllListeners('closed');
        old.close();
      }
    }, 5000);
  }
}

function openEditor(imagePath) {
  // Destroy old editor, removing closed listener to prevent race
  if (editorWindow) {
    const old = editorWindow;
    editorWindow = null;
    old.removeAllListeners('closed');
    old.close();
  }

  if (thumbnailWindow) {
    const old = thumbnailWindow;
    thumbnailWindow = null;
    old.removeAllListeners('closed');
    old.close();
  }

  const primaryDisplay = screen.getPrimaryDisplay();
  const { width: screenW, height: screenH } = primaryDisplay.workAreaSize;

  editorWindow = new BrowserWindow({
    width: Math.round(screenW * 0.8),
    height: Math.round(screenH * 0.8),
    center: true,
    frame: true,
    titleBarStyle: 'hiddenInset',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  currentImagePath = imagePath;
  editorWindow.loadFile('src/editor/editor.html');

  editorWindow.webContents.once('did-finish-load', () => {
    if (editorWindow) {
      editorWindow.webContents.send('editor-image', imagePath);
    }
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
    height: 620,
    resizable: false,
    center: true,
    titleBarStyle: 'hiddenInset',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  preferencesWindow.loadFile('src/preferences/preferences.html');

  preferencesWindow.on('closed', () => {
    preferencesWindow = null;
  });
}

function registerShortcuts() {
  globalShortcut.unregisterAll();
  const shortcuts = [
    [store.get('shortcutArea'), () => doCapture('area')],
    [store.get('shortcutFullscreen'), () => doCapture('fullscreen')],
    [store.get('shortcutWindow'), () => doCapture('window')],
  ];
  for (const [accel, handler] of shortcuts) {
    if (!accel) continue;
    const ok = globalShortcut.register(accel, handler);
    if (!ok) {
      console.warn(`Failed to register global shortcut: ${accel}`);
    }
  }
  // Rebuild tray menu to show updated accelerators
  if (tray) {
    const contextMenu = Menu.buildFromTemplate([
      { label: 'Capture Area', accelerator: store.get('shortcutArea'), click: () => doCapture('area') },
      { label: 'Capture Fullscreen', accelerator: store.get('shortcutFullscreen'), click: () => doCapture('fullscreen') },
      { label: 'Capture Window', accelerator: store.get('shortcutWindow'), click: () => doCapture('window') },
      { type: 'separator' },
      { label: 'Open Save Folder', click: () => { shell.openPath(ensureSaveFolder()); } },
      { label: 'Preferences...', click: () => openPreferences() },
      { type: 'separator' },
      { label: 'Quit', click: () => app.quit() },
    ]);
    tray.setContextMenu(contextMenu);
  }
}

function generateFilename() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `Screenshot ${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} at ${pad(now.getHours())}.${pad(now.getMinutes())}.${pad(now.getSeconds())}.png`;
}

// IPC Handlers
ipcMain.handle('copy-to-clipboard', (_, filePath) => {
  if (!filePath || !fs.existsSync(filePath)) return;
  const image = nativeImage.createFromPath(filePath);
  if (!image.isEmpty()) {
    clipboard.writeImage(image);
  }
});

ipcMain.handle('open-editor', (_, filePath) => {
  openEditor(filePath);
});

ipcMain.handle('dismiss-thumbnail', () => {
  if (thumbnailWindow) {
    const old = thumbnailWindow;
    thumbnailWindow = null;
    old.removeAllListeners('closed');
    old.close();
  }
});

ipcMain.on('start-drag', (event, filePath) => {
  if (!filePath || !fs.existsSync(filePath)) return;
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

ipcMain.handle('save-to-file', async (_, dataURL) => {
  const folder = ensureSaveFolder();
  const filename = generateFilename();
  const filePath = path.join(folder, filename);
  const base64Data = dataURL.split(',')[1] || dataURL;
  await fs.promises.writeFile(filePath, base64Data, 'base64');
  return filePath;
});

ipcMain.handle('save-as', async (_, dataURL) => {
  const filename = generateFilename();
  const parentWindow = editorWindow || null;
  const result = await dialog.showSaveDialog(parentWindow, {
    defaultPath: filename,
    filters: [{ name: 'PNG Images', extensions: ['png'] }],
  });
  if (result.canceled) return null;
  const base64Data = dataURL.split(',')[1] || dataURL;
  await fs.promises.writeFile(result.filePath, base64Data, 'base64');
  return result.filePath;
});

ipcMain.handle('copy-image-to-clipboard', (_, dataURL) => {
  const image = nativeImage.createFromDataURL(dataURL);
  clipboard.writeImage(image);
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

ipcMain.handle('close-preferences', () => {
  if (preferencesWindow) {
    const old = preferencesWindow;
    preferencesWindow = null;
    old.removeAllListeners('closed');
    old.close();
  }
});

// App lifecycle
app.whenReady().then(() => {
  // Hide dock icon on macOS
  if (process.platform === 'darwin') {
    app.dock.hide();
  }

  createTray();
  registerShortcuts();
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
  cleanupAllTempFiles();
});

app.on('window-all-closed', () => {
  // Don't quit — we're a menu bar app
});
