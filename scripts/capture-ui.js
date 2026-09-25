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
const { readPngScale, setPngScale } = require(path.join(ROOT, 'src/png-dpi'));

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
let editorImage = SAMPLE_IMG;
ipcMain.handle('get-image-path', () => editorImage);
ipcMain.handle('get-queue', () => ({ paths: [SAMPLE_IMG], currentIndex: 0 }));
ipcMain.handle('get-image-scale', (_, p) => readPngScale(fs.readFileSync(p)));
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
  const png = image.toPNG();
  fs.writeFileSync(path.join(OUT, name + '.png'), png);
  console.log('captured', name);
  // Pixel density of the capture (2 on Retina), for reuse as editor samples
  const scale = Math.round((png.readUInt32BE(16) / win.getContentSize()[0]) * 100) / 100;
  return { png, scale };
}

// Save a surface capture tagged with its density, like screencapture does
function saveSample(shot, name) {
  const file = path.join(OUT, '_sample-' + name + '.png');
  fs.writeFileSync(file, setPngScale(shot.png, shot.scale));
  return file;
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

  const tour = makeWindow('src/tour/tour.html', 876, 656);
  await new Promise((resolve) => tour.webContents.once('did-finish-load', resolve));
  tour.showInactive();
  tour.webContents.send('tour-init', { features: TOUR_FEATURES, initialId: 'menu-bar-panel' });
  const tourSample = saveSample(await shoot(tour, 'tour'), 'tour');
  tour.destroy();

  const prefs = makeWindow('src/preferences/preferences.html', 480, 800);
  await new Promise((resolve) => prefs.webContents.once('did-finish-load', resolve));
  prefs.showInactive();
  const prefsSample = saveSample(await shoot(prefs, 'preferences-general'), 'preferences');
  for (const pane of ['naming', 'shortcuts', 'about']) {
    await prefs.webContents.executeJavaScript(
      "document.querySelector('.segmented__item[data-value=\"" + pane + "\"]').click()"
    );
    await shoot(prefs, 'preferences-' + pane);
  }
  prefs.destroy();

  // Editor with real Retina captures: a small one opens at 100%, then
  // zoom in, back to fit; a larger-than-window one opens fit-to-window
  editorImage = prefsSample;
  const editor = makeWindow('src/editor/editor.html', 1280, 820);
  await new Promise((resolve) => editor.webContents.once('did-finish-load', resolve));
  editor.showInactive();
  editor.webContents.send('editor-image', prefsSample);
  await shoot(editor, 'editor');
  for (let i = 0; i < 3; i++) editor.webContents.send('editor-zoom', 'in');
  await shoot(editor, 'editor-zoomed-in');
  editor.webContents.send('editor-zoom', 'fit');
  await shoot(editor, 'editor-fit');
  editor.destroy();

  editorImage = tourSample;
  await surface('src/editor/editor.html', 1280, 820, 'editor-large', (win) => {
    win.webContents.send('editor-image', tourSample);
  });

  await surface('src/thumbnail/thumbnail.html', 280, 200, 'thumbnail', (win) => {
    win.webContents.send('set-image', SAMPLE_IMG, 3);
  });
  await surface('src/recorder/hud.html', 176, 40, 'hud', (win) => {
    win.webContents.send('record-tick', '01:24');
  });

  console.log('output:', OUT);
  app.quit();
});
