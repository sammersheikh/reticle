// Editor zoom math. Scene coordinates are image pixels (full resolution).
// zoom is CSS px per image px. A 2x Retina capture is at its real size
// at zoom 0.5, which the UI reports as 100%.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  } else {
    root.ZoomMath = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const PRESETS = [10, 25, 33, 50, 67, 75, 100, 125, 150, 200, 300, 400, 600, 800];
  const MIN_PERCENT = PRESETS[0];
  const MAX_PERCENT = PRESETS[PRESETS.length - 1];

  function density(imageScale) {
    return imageScale > 0 ? imageScale : 1;
  }

  function actualSizeZoom(imageScale) {
    return 1 / density(imageScale);
  }

  function zoomFromPercent(percent, imageScale) {
    return percent / 100 / density(imageScale);
  }

  function zoomPercent(zoom, imageScale) {
    return Math.round(zoom * density(imageScale) * 100);
  }

  // Fit the whole image in the area, but never above its real size
  function fitZoom(sceneW, sceneH, availW, availH, imageScale) {
    const actual = actualSizeZoom(imageScale);
    if (!(sceneW > 0) || !(sceneH > 0) || !(availW > 0) || !(availH > 0)) return actual;
    return Math.min(actual, availW / sceneW, availH / sceneH);
  }

  // Chromium caps a canvas at 16384 px per side (and fails silently past
  // a total area budget), and the editor keeps two canvases this size.
  const MAX_CANVAS_SIDE = 16384;
  const MAX_CANVAS_AREA = 40 * 1024 * 1024;

  function maxCanvasZoom(sceneW, sceneH, devicePixelRatio) {
    const dpr = devicePixelRatio > 0 ? devicePixelRatio : 1;
    if (!(sceneW > 0) || !(sceneH > 0)) return Infinity;
    return Math.min(
      MAX_CANVAS_SIDE / (sceneW * dpr),
      MAX_CANVAS_SIDE / (sceneH * dpr),
      Math.sqrt(MAX_CANVAS_AREA / (sceneW * sceneH)) / dpr
    );
  }

  function clampZoom(zoom, imageScale, maxZoom = Infinity) {
    const min = zoomFromPercent(MIN_PERCENT, imageScale);
    const max = Math.max(min, Math.min(zoomFromPercent(MAX_PERCENT, imageScale), maxZoom));
    return Math.min(max, Math.max(min, zoom));
  }

  // Next preset strictly above (dir > 0) or below (dir < 0) the current zoom
  function stepZoom(zoom, dir, imageScale) {
    const current = zoom * density(imageScale) * 100;
    const epsilon = 0.5;
    let target;
    if (dir > 0) {
      target = PRESETS.find((p) => p > current + epsilon) || MAX_PERCENT;
    } else {
      target = [...PRESETS].reverse().find((p) => p < current - epsilon) || MIN_PERCENT;
    }
    return zoomFromPercent(target, imageScale);
  }

  // Fabric's toDataURL crops in viewport (CSS) px and truncates
  // width * multiplier when sizing the output, so nudge the size up by
  // a hair to always land on the exact image pixel count.
  function sceneRectToCrop(rect, zoom) {
    const pad = 0.01;
    return {
      multiplier: 1 / zoom,
      left: rect.left * zoom,
      top: rect.top * zoom,
      width: (rect.width + pad) * zoom,
      height: (rect.height + pad) * zoom,
    };
  }

  return {
    PRESETS,
    actualSizeZoom,
    zoomFromPercent,
    zoomPercent,
    fitZoom,
    clampZoom,
    maxCanvasZoom,
    stepZoom,
    sceneRectToCrop,
  };
});
