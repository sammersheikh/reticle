// Generates minimal app icon using only Node built-ins (no canvas dependency)
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { execSync } = require('child_process');

function createPNG(size) {
  const pixels = Buffer.alloc(size * size * 4, 0);

  const cx = size / 2;
  const cy = size / 2;
  const radius = size * 0.22;
  const boxSize = size * 0.44;
  const half = boxSize / 2;
  const cornerLen = boxSize * 0.35;
  const lw = Math.max(2, size * 0.04);
  const dotR = size * 0.035;

  function setPixel(x, y, r, g, b, a) {
    if (x < 0 || x >= size || y < 0 || y >= size) return;
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const idx = (iy * size + ix) * 4;
    // Alpha blend
    const srcA = a / 255;
    const dstA = pixels[idx + 3] / 255;
    const outA = srcA + dstA * (1 - srcA);
    if (outA > 0) {
      pixels[idx] = Math.round((r * srcA + pixels[idx] * dstA * (1 - srcA)) / outA);
      pixels[idx + 1] = Math.round((g * srcA + pixels[idx + 1] * dstA * (1 - srcA)) / outA);
      pixels[idx + 2] = Math.round((b * srcA + pixels[idx + 2] * dstA * (1 - srcA)) / outA);
      pixels[idx + 3] = Math.round(outA * 255);
    }
  }

  // Rounded rect background
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // Check if inside rounded rect
      let inside = true;
      // Check corners
      const corners = [
        [radius, radius],
        [size - radius, radius],
        [radius, size - radius],
        [size - radius, size - radius],
      ];
      if (x < radius && y < radius) {
        inside = Math.hypot(x - radius, y - radius) <= radius;
      } else if (x >= size - radius && y < radius) {
        inside = Math.hypot(x - (size - radius), y - radius) <= radius;
      } else if (x < radius && y >= size - radius) {
        inside = Math.hypot(x - radius, y - (size - radius)) <= radius;
      } else if (x >= size - radius && y >= size - radius) {
        inside = Math.hypot(x - (size - radius), y - (size - radius)) <= radius;
      }

      if (inside) {
        const idx = (y * size + x) * 4;
        pixels[idx] = 26;     // R
        pixels[idx + 1] = 26; // G
        pixels[idx + 2] = 26; // B
        pixels[idx + 3] = 255;
      }
    }
  }

  // Draw anti-aliased line
  function drawLine(x0, y0, x1, y1, thickness) {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const len = Math.hypot(dx, dy);
    if (len === 0) return;
    const nx = -dy / len;
    const ny = dx / len;
    const minX = Math.max(0, Math.floor(Math.min(x0, x1) - thickness));
    const maxX = Math.min(size - 1, Math.ceil(Math.max(x0, x1) + thickness));
    const minY = Math.max(0, Math.floor(Math.min(y0, y1) - thickness));
    const maxY = Math.min(size - 1, Math.ceil(Math.max(y0, y1) + thickness));

    for (let py = minY; py <= maxY; py++) {
      for (let px = minX; px <= maxX; px++) {
        // Distance from point to line segment
        const t = Math.max(0, Math.min(1, ((px - x0) * dx + (py - y0) * dy) / (len * len)));
        const closestX = x0 + t * dx;
        const closestY = y0 + t * dy;
        const dist = Math.hypot(px - closestX, py - closestY);
        const halfW = thickness / 2;
        if (dist <= halfW + 1) {
          const alpha = Math.min(1, Math.max(0, halfW + 1 - dist));
          setPixel(px, py, 255, 255, 255, Math.round(alpha * 255));
        }
      }
    }
  }

  // Draw viewfinder corners
  const l = cx - half, r = cx + half, t = cy - half, b = cy + half;

  // Top-left
  drawLine(l, t + cornerLen, l, t, lw);
  drawLine(l, t, l + cornerLen, t, lw);
  // Top-right
  drawLine(r - cornerLen, t, r, t, lw);
  drawLine(r, t, r, t + cornerLen, lw);
  // Bottom-right
  drawLine(r, b - cornerLen, r, b, lw);
  drawLine(r, b, r - cornerLen, b, lw);
  // Bottom-left
  drawLine(l + cornerLen, b, l, b, lw);
  drawLine(l, b, l, b - cornerLen, lw);

  // Center dot
  for (let y = Math.floor(cy - dotR - 1); y <= Math.ceil(cy + dotR + 1); y++) {
    for (let x = Math.floor(cx - dotR - 1); x <= Math.ceil(cx + dotR + 1); x++) {
      const dist = Math.hypot(x - cx, y - cy);
      if (dist <= dotR + 1) {
        const alpha = Math.min(1, Math.max(0, dotR + 1 - dist));
        setPixel(x, y, 255, 255, 255, Math.round(alpha * 255));
      }
    }
  }

  return encodePNG(size, size, pixels);
}

function encodePNG(width, height, rgbaBuffer) {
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

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;

  const rawData = Buffer.alloc(height * (1 + width * 4));
  for (let y = 0; y < height; y++) {
    rawData[y * (1 + width * 4)] = 0;
    rgbaBuffer.copy(rawData, y * (1 + width * 4) + 1, y * width * 4, (y + 1) * width * 4);
  }

  const compressed = zlib.deflateSync(rawData);

  return Buffer.concat([
    SIGNATURE,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

// Generate iconset
const iconsetDir = path.join(__dirname, 'icon.iconset');
if (!fs.existsSync(iconsetDir)) fs.mkdirSync(iconsetDir);

const sizes = [16, 32, 64, 128, 256, 512, 1024];
for (const size of sizes) {
  const png = createPNG(size);
  fs.writeFileSync(path.join(iconsetDir, `icon_${size}x${size}.png`), png);
  if (size <= 512) {
    fs.writeFileSync(path.join(iconsetDir, `icon_${size/2}x${size/2}@2x.png`), png);
  }
}

execSync(`iconutil -c icns "${iconsetDir}" -o "${path.join(__dirname, 'icon.icns')}"`);
fs.copyFileSync(path.join(iconsetDir, 'icon_1024x1024.png'), path.join(__dirname, 'icon.png'));
console.log('Generated build/icon.icns and build/icon.png');
