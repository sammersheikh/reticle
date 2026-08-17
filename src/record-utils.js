function normalizeRect(x1, y1, x2, y2) {
  const left = Math.min(x1, x2);
  const top = Math.min(y1, y2);
  const right = Math.max(x1, x2);
  const bottom = Math.max(y1, y2);
  return {
    x: Math.round(left),
    y: Math.round(top),
    width: Math.round(right - left),
    height: Math.round(bottom - top),
  };
}

function isValidRect(rect, minSize = 8) {
  return !!(rect && rect.width >= minSize && rect.height >= minSize);
}

function formatScreencaptureRect(rect) {
  return `${rect.x},${rect.y},${rect.width},${rect.height}`;
}

function buildRecordArgs(rect, destPath, options = {}) {
  const args = ['-v', '-x'];
  if (options.showClicks) args.push('-k');
  if (options.recordAudio) args.push('-g');
  args.push('-R', formatScreencaptureRect(rect), destPath);
  return args;
}

function recordingFilename(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `Recording ${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} at ${pad(date.getHours())}.${pad(date.getMinutes())}.${pad(date.getSeconds())}.mov`;
}

function formatTimer(seconds) {
  const total = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(total / 60);
  const remainder = total % 60;
  return `${String(minutes).padStart(2, '0')}:${String(remainder).padStart(2, '0')}`;
}

function rectsOverlap(a, b) {
  return !(
    a.x + a.width <= b.x ||
    a.x >= b.x + b.width ||
    a.y + a.height <= b.y ||
    a.y >= b.y + b.height
  );
}

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

function placeHud(rect, workArea, hud = { width: 176, height: 40 }, gap = 10) {
  const hw = hud.width;
  const hh = hud.height;
  const centerX = rect.x + Math.round((rect.width - hw) / 2);

  const fits = (x, y) =>
    x >= workArea.x &&
    y >= workArea.y &&
    x + hw <= workArea.x + workArea.width &&
    y + hh <= workArea.y + workArea.height;

  const outsideSelection = (x, y) => !rectsOverlap({ x, y, width: hw, height: hh }, rect);

  const candidates = [
    { x: centerX, y: rect.y + rect.height + gap },
    { x: centerX, y: rect.y - hh - gap },
    { x: rect.x + rect.width + gap, y: rect.y },
    { x: rect.x - hw - gap, y: rect.y },
  ];

  for (const candidate of candidates) {
    const x = clamp(candidate.x, workArea.x, workArea.x + workArea.width - hw);
    const y = clamp(candidate.y, workArea.y, workArea.y + workArea.height - hh);
    if (fits(x, y) && outsideSelection(x, y)) {
      return { x, y };
    }
  }

  return {
    x: workArea.x + Math.round((workArea.width - hw) / 2),
    y: workArea.y + workArea.height - hh - 12,
  };
}

function isVideoPath(filePath) {
  return typeof filePath === 'string' && /\.(mov|mp4|webm|m4v)$/i.test(filePath);
}

module.exports = {
  normalizeRect,
  isValidRect,
  formatScreencaptureRect,
  buildRecordArgs,
  recordingFilename,
  formatTimer,
  placeHud,
  isVideoPath,
};
