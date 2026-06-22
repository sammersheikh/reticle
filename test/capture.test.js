const assert = require('assert');
const { videoCaptureArgs, captureVideo, getTempPath } = require('../src/capture');

// videoCaptureArgs builds the right screencapture flags.
// -v records directly (full screen) without the macOS 26 "share your screen"
// picker that -J video triggers. -g adds mic audio.
assert.deepStrictEqual(videoCaptureArgs(false), ['-v'], 'no audio -> -v only');
assert.deepStrictEqual(videoCaptureArgs(true), ['-v', '-g'], 'audio -> adds -g');
assert.ok(!videoCaptureArgs(false).includes('-J'), 'no -J video (avoids the share-screen picker)');
assert.ok(!videoCaptureArgs(false).includes('-x'), 'video keeps the start/stop chime (no -x)');

// getTempPath generalization: default stays .png, video is .mov
assert.ok(getTempPath().endsWith('.png'), 'default temp path is .png');
assert.ok(getTempPath('mov').endsWith('.mov'), 'video temp path is .mov');

// captureVideo is exported and callable (not invoked here: it would launch the recorder)
assert.strictEqual(typeof captureVideo, 'function', 'captureVideo is exported as a function');

console.log('capture.test.js: all assertions passed');
