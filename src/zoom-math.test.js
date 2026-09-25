const test = require('node:test');
const assert = require('node:assert/strict');
const {
  actualSizeZoom,
  fitZoom,
  zoomPercent,
  stepZoom,
  clampZoom,
  maxCanvasZoom,
  sceneRectToCrop,
} = require('./zoom-math');

test('actualSizeZoom: a 2x Retina capture shows at half a CSS px per image px', () => {
  assert.equal(actualSizeZoom(2), 0.5);
  assert.equal(actualSizeZoom(1), 1);
  assert.equal(actualSizeZoom(0), 1);
});

test('fitZoom: small captures stay at actual size, never upscaled', () => {
  // 724x948 image @2x is 362x474 pt, fits in a 1200x800 area
  assert.equal(fitZoom(724, 948, 1200, 800, 2), 0.5);
});

test('fitZoom: large captures shrink to fit the available area', () => {
  // 3360x720 @2x is 1680 pt wide, area is 1200 wide
  assert.equal(fitZoom(3360, 720, 1200, 800, 2), 1200 / 3360);
});

test('fitZoom: bad input falls back to actual size', () => {
  assert.equal(fitZoom(0, 0, 1200, 800, 2), 0.5);
  assert.equal(fitZoom(100, 100, 0, 0, 1), 1);
});

test('zoomPercent: reports size relative to the real on-screen size', () => {
  assert.equal(zoomPercent(0.5, 2), 100);
  assert.equal(zoomPercent(1, 2), 200);
  assert.equal(zoomPercent(1200 / 3360, 2), 71);
});

test('stepZoom: steps through the preset ladder in both directions', () => {
  assert.equal(zoomPercent(stepZoom(0.5, 1, 2), 2), 125);
  assert.equal(zoomPercent(stepZoom(0.5, -1, 2), 2), 75);
  // From an off-ladder fit value, the next step is the next preset up
  assert.equal(zoomPercent(stepZoom(1200 / 3360, 1, 2), 2), 75);
  assert.equal(zoomPercent(stepZoom(1200 / 3360, -1, 2), 2), 67);
});

test('stepZoom: stops at the ends of the ladder', () => {
  assert.equal(zoomPercent(stepZoom(8, 1, 1), 1), 800);
  assert.equal(zoomPercent(stepZoom(0.1, -1, 1), 1), 10);
});

test('clampZoom: keeps free (pinch) zoom inside 10%..800%', () => {
  assert.equal(clampZoom(100, 2), 4);
  assert.equal(clampZoom(0.001, 2), 0.05);
  assert.equal(clampZoom(0.75, 2), 0.75);
});

test('clampZoom: respects a canvas-size ceiling below the 800% preset', () => {
  assert.equal(clampZoom(4, 2, 1.2), 1.2);
  // The ceiling never pushes the result below the 10% floor
  assert.equal(clampZoom(4, 1, 0.01), 0.1);
});

test('maxCanvasZoom: a full-screen Retina capture cannot reach 800%', () => {
  const max = maxCanvasZoom(2880, 1864, 2);
  assert.ok(max > 1 && max < 4, `got ${max}`);
  const side = 2880 * max * 2;
  const area = 2880 * 1864 * (max * 2) ** 2;
  assert.ok(side <= 16384);
  assert.ok(area <= 40 * 1024 * 1024 + 1);
});

test('maxCanvasZoom: small crops are not limited in practice', () => {
  assert.ok(maxCanvasZoom(200, 100, 2) > 8);
  assert.equal(maxCanvasZoom(0, 0, 2), Infinity);
});

test('sceneRectToCrop: maps a scene rect to Fabric export cropping at full res', () => {
  const crop = sceneRectToCrop({ left: 10, top: 20, width: 300, height: 200 }, 0.5);
  assert.equal(crop.multiplier, 2);
  assert.equal(crop.left, 5);
  assert.equal(crop.top, 10);
  // Fabric truncates width*multiplier to set the canvas size, so the
  // result must land at or just above the whole pixel count
  assert.equal(Math.floor(crop.width * crop.multiplier), 300);
  assert.equal(Math.floor(crop.height * crop.multiplier), 200);
});

test('sceneRectToCrop: survives awkward zoom values without losing a pixel', () => {
  for (const zoom of [1 / 3, 0.357142857, 0.1, 0.7, 2.3]) {
    for (const w of [1, 7, 723, 724, 3359, 3360]) {
      const crop = sceneRectToCrop({ left: 0, top: 0, width: w, height: w }, zoom);
      assert.equal(Math.floor(crop.width * crop.multiplier), w, `zoom ${zoom} width ${w}`);
    }
  }
});
