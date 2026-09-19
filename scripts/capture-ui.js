/* UI preview harness: renders every Reticle surface in a real Electron
   window with mocked IPC, then writes PNGs to a folder so the UI can be
   reviewed without running the full app.

   Usage: npm run preview:ui [-- outDir]
   Output defaults to /tmp/reticle-ui/<timestamp>. */

const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(process.argv[2] || '/tmp/reticle-ui', new Date().toISOString().replace(/[:.]/g, '-'));
fs.mkdirSync(OUT, { recursive: true });

const { TOUR_FEATURES } = require(path.join(ROOT, 'src/tour/tour-data'));
const { entryFor } = require(path.join(ROOT, 'src/updates/whats-new'));

const SAMPLE_IMG = path.join(ROOT, 'build/icon.png');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

app.on('window-all-closed', () => {});

/* ── Mock IPC so the real preload + renderer code paths run ── */

ipcMain.handle('get-preferences', () => ({
  saveFolder: '/Users/sammer/Pictures/Screenshots',
  defaultColor: '#ff0000',
  strokeWidth: 4,
  fontSize: 24,
  defaultTool: 'select',
  rightClickSelect: true,
  autoSave: true,
  smartNaming: true,
  useAIModel: false,
  deepseekApiKey: '',
  screenshotChaining: true,
  chainTimeout: 60,
  shortcutArea: 'CommandOrControl+Shift+4',
  shortcutFullscreen: 'CommandOrControl+Shift+3',
  shortcutWindow: 'CommandOrControl+Shift+5',
  shortcutRecord: 'CommandOrControl+Shift+6',
}));
ipcMain.handle('get-app-info', () => ({ version: '1.7.0', buildDate: new Date().toISOString() }));
ipcMain.handle('get-permission-status', () => ({ status: 'granted', granted: true }));
ipcMain.handle('open-permission-settings', () => {});
ipcMain.handle('onboarding-finish', () => {});
ipcMain.handle('onboarding-replay-seen', () => {});
ipcMain.handle('whats-new-seen', () => {});
ipcMain.handle('close-whats-new', () => {});
ipcMain.handle('close-tour', () => {});
ipcMain.handle('close-onboarding', () => {});
ipcMain.handle('show-onboarding', () => {});
ipcMain.handle('show-whats-new', () => {});
ipcMain.handle('show-tour', () => {});
ipcMain.handle('get-image-path', () => SAMPLE_IMG);
ipcMain.handle('get-queue', () => ({ paths: [SAMPLE_IMG], currentIndex: 0 }));
ipcMain.on('menu-ready', () => {});
ipcMain.on('menu-hide', () => {});
ipcMain.on('menu-action', () => {});
ipcMain.on('thumbnail-image-ready', () => {});
ipcMain.on('thumbnail-hover', () => {});

function makeWindow(file, width, height) {
  const win = new BrowserWindow({
    width,
    height,
    show: false,
    frame: false,
    transparent: true,
    hasShadow: false,
    resizable: false,
    skipTaskbar: true,
    webPreferences: {
      preload: path.join(ROOT, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  win.loadFile(path.join(ROOT, file));
  return win;
}

async function shoot(win, name) {
  await wait(900);
  const image = await win.webContents.capturePage();
  fs.writeFileSync(path.join(OUT, name + '.png'), image.toPNG());
  console.log('captured', name);
}

async function surface(file, width, height, name, init) {
  const win = makeWindow(file, width, height);
  await new Promise((resolve) => win.webContents.once('did-finish-load', resolve));
  win.showInactive();
  if (init) await init(win);
  await shoot(win, name);
  win.destroy();
}

app.whenReady().then(async () => {
  await surface('src/menu/menu.html', 340, 640, 'menu', (win) => {
    win.webContents.send('menu-state', {
      version: '1.7.0',
      lastImage: SAMPLE_IMG,
      queueCount: 3,
      isRecording: false,
      recordingStartedAt: null,
      shortcuts: {
        area: 'CommandOrControl+Shift+4',
        fullscreen: 'CommandOrControl+Shift+3',
        window: 'CommandOrControl+Shift+5',
        record: 'CommandOrControl+Shift+6',
      },
      hasUnseenWhatsNew: true,
    });
  });

  const onboarding = makeWindow('src/onboarding/onboarding.html', 716, 676);
  await new Promise((resolve) => onboarding.webContents.once('did-finish-load', resolve));
  onboarding.showInactive();
  onboarding.webContents.send('onboarding-init', {
    version: '1.7.0',
    preferences: {
      shortcutArea: 'CommandOrControl+Shift+4',
      shortcutFullscreen: 'CommandOrControl+Shift+3',
      shortcutWindow: 'CommandOrControl+Shift+5',
      shortcutRecord: 'CommandOrControl+Shift+6',
    },
    permission: { status: 'not-determined', granted: false },
  });
  await shoot(onboarding, 'onboarding-1');
  for (let i = 2; i <= 6; i++) {
    await onboarding.webContents.executeJavaScript("document.getElementById('btn-next').click()");
    await shoot(onboarding, 'onboarding-' + i);
  }
  onboarding.destroy();

  await surface('src/whats-new/whats-new.html', 536, 620, 'whats-new', (win) => {
    win.webContents.send('whats-new-init', entryFor('1.7.0'));
  });

  await surface('src/editor/editor.html', 1280, 820, 'editor', (win) => {
    win.webContents.send('editor-image', SAMPLE_IMG);
  });

  await surface('src/tour/tour.html', 876, 656, 'tour', (win) => {
    win.webContents.send('tour-init', { features: TOUR_FEATURES, initialId: 'menu-bar-panel' });
  });

  const prefs = makeWindow('src/preferences/preferences.html', 480, 800);
  await new Promise((resolve) => prefs.webContents.once('did-finish-load', resolve));
  prefs.showInactive();
  await shoot(prefs, 'preferences-general');
  for (const pane of ['naming', 'shortcuts', 'about']) {
    await prefs.webContents.executeJavaScript(
      "document.querySelector('.segmented__item[data-value=\"" + pane + "\"]').click()"
    );
    await shoot(prefs, 'preferences-' + pane);
  }
  prefs.destroy();

  await surface('src/thumbnail/thumbnail.html', 280, 200, 'thumbnail', (win) => {
    win.webContents.send('set-image', SAMPLE_IMG, 3);
  });
  await surface('src/recorder/hud.html', 176, 40, 'hud', (win) => {
    win.webContents.send('record-tick', '01:24');
  });

  console.log('output:', OUT);
  app.quit();
});
