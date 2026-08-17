const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  normalizeRect,
  isValidRect,
  formatScreencaptureRect,
  buildRecordArgs,
  recordingFilename,
  formatTimer,
  placeHud,
  isVideoPath,
} = require('./record-utils');

test('normalizeRect orders any two corners into a positive rect', () => {
  assert.deepEqual(normalizeRect(120, 80, 20, 10), { x: 20, y: 10, width: 100, height: 70 });
});

test('normalizeRect rounds fractional screen coordinates', () => {
  assert.deepEqual(normalizeRect(10.4, 20.6, 30.9, 40.2), { x: 10, y: 21, width: 21, height: 20 });
});

test('isValidRect rejects tiny or missing selections', () => {
  assert.equal(isValidRect({ x: 0, y: 0, width: 7, height: 40 }), false);
  assert.equal(isValidRect({ x: 0, y: 0, width: 40, height: 8 }), true);
  assert.equal(isValidRect(null), false);
});

test('formatScreencaptureRect matches screencapture -R syntax', () => {
  assert.equal(formatScreencaptureRect({ x: -200, y: 100, width: 640, height: 360 }), '-200,100,640,360');
});

test('buildRecordArgs records the selected rect silently to a mov path', () => {
  assert.deepEqual(
    buildRecordArgs({ x: 10, y: 20, width: 300, height: 200 }, '/tmp/clip.mov'),
    ['-v', '-x', '-R', '10,20,300,200', '/tmp/clip.mov']
  );
});

test('buildRecordArgs can include clicks and microphone audio', () => {
  assert.deepEqual(
    buildRecordArgs({ x: 0, y: 0, width: 100, height: 100 }, '/tmp/a.mov', {
      showClicks: true,
      recordAudio: true,
    }),
    ['-v', '-x', '-k', '-g', '-R', '0,0,100,100', '/tmp/a.mov']
  );
});

test('recordingFilename uses a stable timestamped mov name', () => {
  const date = new Date(2026, 7, 14, 9, 5, 7);
  assert.equal(recordingFilename(date), 'Recording 2026-08-14 at 09.05.07.mov');
});

test('formatTimer pads minutes and seconds', () => {
  assert.equal(formatTimer(0), '00:00');
  assert.equal(formatTimer(75), '01:15');
  assert.equal(formatTimer(5.9), '00:05');
});

test('placeHud prefers a slot below the selection and outside the recorded rect', () => {
  const rect = { x: 100, y: 100, width: 400, height: 200 };
  const workArea = { x: 0, y: 25, width: 1440, height: 875 };
  const hud = { width: 176, height: 40 };
  const pos = placeHud(rect, workArea, hud, 10);
  assert.equal(pos.y, 310);
  assert.ok(pos.x >= workArea.x);
  assert.ok(pos.x + hud.width <= workArea.x + workArea.width);
  const overlaps =
    !(pos.x + hud.width <= rect.x ||
      pos.x >= rect.x + rect.width ||
      pos.y + hud.height <= rect.y ||
      pos.y >= rect.y + rect.height);
  assert.equal(overlaps, false);
});

test('placeHud moves above when there is no room below', () => {
  const rect = { x: 100, y: 700, width: 400, height: 180 };
  const workArea = { x: 0, y: 25, width: 1440, height: 875 };
  const pos = placeHud(rect, workArea, { width: 176, height: 40 }, 10);
  assert.equal(pos.y, 650);
});

test('isVideoPath detects recording files', () => {
  assert.equal(isVideoPath('/tmp/Recording 2026-08-14 at 09.05.07.mov'), true);
  assert.equal(isVideoPath('/tmp/shot.png'), false);
});
