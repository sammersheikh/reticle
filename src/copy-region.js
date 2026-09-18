(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  } else {
    root.CopyRegion = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  function normalizeCopyRect(start, end, bounds, minSize = 10) {
    if (!start || !end || !bounds) return null;
    const canvasW = bounds.width;
    const canvasH = bounds.height;
    if (!(canvasW > 0) || !(canvasH > 0)) return null;

    let left = Math.min(start.x, end.x);
    let top = Math.min(start.y, end.y);
    let right = Math.max(start.x, end.x);
    let bottom = Math.max(start.y, end.y);

    left = Math.max(0, Math.min(left, canvasW));
    top = Math.max(0, Math.min(top, canvasH));
    right = Math.max(0, Math.min(right, canvasW));
    bottom = Math.max(0, Math.min(bottom, canvasH));

    const outLeft = Math.round(left);
    const outTop = Math.round(top);
    const width = Math.round(right - left);
    const height = Math.round(bottom - top);

    if (width < minSize || height < minSize) return null;
    return { left: outLeft, top: outTop, width, height };
  }

  function stampFitSize(srcW, srcH, canvasW, canvasH) {
    if (!(srcW > 0) || !(srcH > 0) || !(canvasW > 0) || !(canvasH > 0)) {
      return { width: 0, height: 0, scale: 1 };
    }
    const scale = Math.min(1, canvasW / srcW, canvasH / srcH);
    return {
      width: Math.round(srcW * scale),
      height: Math.round(srcH * scale),
      scale,
    };
  }

  function stampOrigin(width, height, canvasW, canvasH) {
    return {
      left: Math.round((canvasW - width) / 2),
      top: Math.round((canvasH - height) / 2),
    };
  }

  function makeStampLayout(srcW, srcH, canvasW, canvasH) {
    const fit = stampFitSize(srcW, srcH, canvasW, canvasH);
    const origin = stampOrigin(fit.width, fit.height, canvasW, canvasH);
    return { ...fit, ...origin };
  }

  return {
    normalizeCopyRect,
    stampFitSize,
    stampOrigin,
    makeStampLayout,
  };
});
