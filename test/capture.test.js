const assert = require('assert');
const { videoCaptureArgs, captureVideo, getTempPath } = require('../src/capture');

// videoCaptureArgs builds the right screencapture flags
assert.deepStrictEqual(videoCaptureArgs(false), ['-J', 'video'], 'no audio -> -J video only');
assert.deepStrictEqual(videoCaptureArgs(true), ['-J', 'video', '-g'], 'audio -> adds -g');
assert.ok(!videoCaptureArgs(false).includes('-x'), 'video keeps the start/stop chime (no -x)');

// getTempPath generalization: default stays .png, video is .mov
assert.ok(getTempPath().endsWith('.png'), 'default temp path is .png');
assert.ok(getTempPath('mov').endsWith('.mov'), 'video temp path is .mov');

// captureVideo is exported and callable (not invoked here: it would launch the recorder)
assert.strictEqual(typeof captureVideo, 'function', 'captureVideo is exported as a function');

console.log('capture.test.js: all assertions passed');
