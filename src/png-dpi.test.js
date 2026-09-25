const test = require('node:test');
const assert = require('node:assert/strict');
const zlib = require('zlib');
const { readPngScale, setPngScale, crc32 } = require('./png-dpi');

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

function physData(ppm, unit = 1) {
  const d = Buffer.alloc(9);
  d.writeUInt32BE(ppm, 0);
  d.writeUInt32BE(ppm, 4);
  d[8] = unit;
  return d;
}

function makePng({ phys } = {}) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(1, 0);
  ihdr.writeUInt32BE(1, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const idat = zlib.deflateSync(Buffer.from([0, 0, 0, 0, 255]));
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    ...(phys ? [chunk('pHYs', phys)] : []),
    chunk('IDAT', idat),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function chunkTypes(buf) {
  const types = [];
  let off = 8;
  while (off < buf.length) {
    const len = buf.readUInt32BE(off);
    types.push(buf.toString('ascii', off + 4, off + 8));
    off += 12 + len;
  }
  return types;
}

test('readPngScale: 144 dpi Retina capture reads as 2x', () => {
  assert.equal(readPngScale(makePng({ phys: physData(5669) })), 2);
});

test('readPngScale: 72 dpi reads as 1x', () => {
  assert.equal(readPngScale(makePng({ phys: physData(2835) })), 1);
});

test('readPngScale: missing pHYs, unknown unit, or non-PNG fall back to 1', () => {
  assert.equal(readPngScale(makePng()), 1);
  assert.equal(readPngScale(makePng({ phys: physData(5669, 0) })), 1);
  assert.equal(readPngScale(Buffer.from('not a png')), 1);
  assert.equal(readPngScale(null), 1);
});

test('setPngScale: inserts pHYs right after IHDR and round-trips', () => {
  const out = setPngScale(makePng(), 2);
  assert.deepEqual(chunkTypes(out), ['IHDR', 'pHYs', 'IDAT', 'IEND']);
  assert.equal(readPngScale(out), 2);
});

test('setPngScale: replaces an existing pHYs instead of duplicating it', () => {
  const out = setPngScale(makePng({ phys: physData(2835) }), 2);
  assert.deepEqual(chunkTypes(out), ['IHDR', 'pHYs', 'IDAT', 'IEND']);
  assert.equal(readPngScale(out), 2);
});

test('setPngScale: written chunk has a valid CRC', () => {
  const out = setPngScale(makePng(), 2);
  const off = 8 + 25; // signature + IHDR chunk
  const len = out.readUInt32BE(off);
  const body = out.subarray(off + 4, off + 8 + len);
  assert.equal(out.readUInt32BE(off + 8 + len), crc32(body));
});

test('setPngScale: non-PNG input is returned untouched', () => {
  const junk = Buffer.from('nope');
  assert.equal(setPngScale(junk, 2), junk);
});
