const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  normalizeCopyRect,
  stampFitSize,
  stampOrigin,
  makeStampLayout,
} = require('./copy-region');

test('normalizeCopyRect orders any two corners into a positive rect', () => {
  assert.deepEqual(
    normalizeCopyRect({ x: 120, y: 80 }, { x: 20, y: 10 }, { width: 800, height: 600 }),
    { left: 20, top: 10, width: 100, height: 70 }
  );
});

test('normalizeCopyRect rounds fractional canvas coordinates', () => {
  assert.deepEqual(
    normalizeCopyRect({ x: 10.4, y: 20.6 }, { x: 30.9, y: 40.2 }, { width: 800, height: 600 }),
    { left: 10, top: 21, width: 21, height: 20 }
  );
});

test('normalizeCopyRect clamps the selection to the canvas', () => {
  assert.deepEqual(
    normalizeCopyRect({ x: -20, y: 10 }, { x: 900, y: 700 }, { width: 800, height: 600 }),
    { left: 0, top: 10, width: 800, height: 590 }
  );
});

test('normalizeCopyRect rejects selections smaller than 10px', () => {
  assert.equal(
    normalizeCopyRect({ x: 0, y: 0 }, { x: 9, y: 40 }, { width: 800, height: 600 }),
    null
  );
  assert.equal(
    normalizeCopyRect({ x: 0, y: 0 }, { x: 40, y: 9 }, { width: 800, height: 600 }),
    null
  );
});

test('normalizeCopyRect rejects a selection that clamps to nothing', () => {
  assert.equal(
    normalizeCopyRect({ x: -40, y: -40 }, { x: -10, y: -10 }, { width: 800, height: 600 }),
    null
  );
});

test('normalizeCopyRect returns null for missing points or bounds', () => {
  assert.equal(normalizeCopyRect(null, { x: 10, y: 10 }, { width: 800, height: 600 }), null);
  assert.equal(normalizeCopyRect({ x: 0, y: 0 }, { x: 40, y: 40 }, null), null);
});

test('stampFitSize does not upscale a stamp that already fits', () => {
  assert.deepEqual(stampFitSize(100, 50, 800, 600), { width: 100, height: 50, scale: 1 });
});

test('stampFitSize scales down to the tighter canvas axis', () => {
  assert.deepEqual(stampFitSize(2000, 1000, 800, 600), { width: 800, height: 400, scale: 0.4 });
  assert.deepEqual(stampFitSize(100, 2000, 800, 600), { width: 30, height: 600, scale: 0.3 });
});

test('stampOrigin centers the stamp on the canvas', () => {
  assert.deepEqual(stampOrigin(100, 50, 800, 600), { left: 350, top: 275 });
  assert.deepEqual(stampOrigin(800, 600, 800, 600), { left: 0, top: 0 });
});

test('makeStampLayout fits and centers in one step', () => {
  assert.deepEqual(makeStampLayout(2000, 1000, 800, 600), {
    width: 800,
    height: 400,
    scale: 0.4,
    left: 0,
    top: 100,
  });
});
