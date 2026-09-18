const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('events');
const { ignoreEpipe, shouldLogToConsole } = require('./stdio-guard');

test('ignoreEpipe swallows EPIPE so a broken stdout cannot crash the app', () => {
  const stream = new EventEmitter();
  ignoreEpipe(stream);
  assert.doesNotThrow(() => {
    stream.emit('error', Object.assign(new Error('write EPIPE'), { code: 'EPIPE' }));
  });
});

test('ignoreEpipe swallows thrown EPIPE from stream.write', () => {
  const stream = new EventEmitter();
  stream.write = () => {
    throw Object.assign(new Error('write EPIPE'), { code: 'EPIPE' });
  };
  ignoreEpipe(stream);
  assert.equal(stream.write('x'), true);
});

test('ignoreEpipe still throws non-EPIPE stream errors', () => {
  const stream = new EventEmitter();
  ignoreEpipe(stream);
  assert.throws(
    () => stream.emit('error', Object.assign(new Error('boom'), { code: 'EIO' })),
    { message: 'boom' }
  );
});

test('shouldLogToConsole is false when stdout is not a TTY', () => {
  assert.equal(shouldLogToConsole({ isTTY: false }), false);
  assert.equal(shouldLogToConsole({ isTTY: true }), true);
  assert.equal(shouldLogToConsole(null), false);
});
