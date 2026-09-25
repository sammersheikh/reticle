// Read and write the PNG pHYs chunk so Retina captures keep their pixel
// density. macOS screencapture tags 2x captures as 144 dpi; apps use that
// tag to show the image at its real point size instead of doubled.

const SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const METERS_PER_INCH = 0.0254;
const BASE_DPI = 72;

let crcTable = null;

function crc32(buf) {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[n] = c >>> 0;
    }
  }
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) crc = crcTable[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function isPng(buf) {
  return Buffer.isBuffer(buf) && buf.length >= 33 && buf.subarray(0, 8).equals(SIGNATURE);
}

// Returns [{ type, start, end }] for each chunk (end is exclusive, CRC included)
function listChunks(buf) {
  const chunks = [];
  let off = 8;
  while (off + 12 <= buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.toString('ascii', off + 4, off + 8);
    const end = off + 12 + len;
    if (end > buf.length) break;
    chunks.push({ type, start: off, end });
    if (type === 'IDAT' || type === 'IEND') break; // pHYs must precede IDAT
    off = end;
  }
  return chunks;
}

// Pixel density as a scale factor (2 for a 144 dpi Retina capture).
// Anything missing or unreadable is treated as 1x.
function readPngScale(buf) {
  if (!isPng(buf)) return 1;
  const phys = listChunks(buf).find((c) => c.type === 'pHYs');
  if (!phys || phys.end - phys.start !== 21) return 1;
  const ppmX = buf.readUInt32BE(phys.start + 8);
  const unit = buf[phys.start + 16];
  if (unit !== 1 || !ppmX) return 1;
  const scale = Math.round(((ppmX * METERS_PER_INCH) / BASE_DPI) * 100) / 100;
  if (!(scale >= 1) || scale > 8) return 1;
  return scale;
}

function setPngScale(buf, scale) {
  if (!isPng(buf)) return buf;
  const chunks = listChunks(buf);
  if (!chunks.length || chunks[0].type !== 'IHDR') return buf;

  const ppm = Math.round(((scale || 1) * BASE_DPI) / METERS_PER_INCH);
  const data = Buffer.alloc(9);
  data.writeUInt32BE(ppm, 0);
  data.writeUInt32BE(ppm, 4);
  data[8] = 1; // unit: meters
  const body = Buffer.concat([Buffer.from('pHYs', 'ascii'), data]);
  const len = Buffer.alloc(4);
  len.writeUInt32BE(9);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  const physChunk = Buffer.concat([len, body, crc]);

  const ihdrEnd = chunks[0].end;
  const old = chunks.find((c) => c.type === 'pHYs');
  const parts = [buf.subarray(0, ihdrEnd), physChunk];
  if (old) {
    parts.push(buf.subarray(ihdrEnd, old.start), buf.subarray(old.end));
  } else {
    parts.push(buf.subarray(ihdrEnd));
  }
  return Buffer.concat(parts);
}

module.exports = { readPngScale, setPngScale, crc32 };
