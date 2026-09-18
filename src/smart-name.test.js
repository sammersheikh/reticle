const { test } = require('node:test');
const assert = require('node:assert/strict');
const { generateSmartFilename } = require('./smart-name');

const FIXED = new Date(2026, 8, 18, 14, 30, 5);

test('generateSmartFilename uses DeepSeek when AI is on and a title comes back', async () => {
  const name = await generateSmartFilename('/tmp/shot.png', {
    now: FIXED,
    useAI: true,
    apiKey: 'sk-test',
    namer: async () => 'Slack Thread',
    ocr: async () => { throw new Error('ocr should not run'); },
  });
  assert.equal(name, 'Slack Thread — 2026-09-18 at 14.30.05.png');
});

test('generateSmartFilename falls back to OCR when DeepSeek returns nothing', async () => {
  const name = await generateSmartFilename('/tmp/shot.png', {
    now: FIXED,
    useAI: true,
    apiKey: 'sk-test',
    namer: async () => null,
    ocr: async () => 'Preferences',
  });
  assert.equal(name, 'Preferences — 2026-09-18 at 14.30.05.png');
});

test('generateSmartFilename skips DeepSeek when AI is off even if a key exists', async () => {
  let named = false;
  const name = await generateSmartFilename('/tmp/shot.png', {
    now: FIXED,
    useAI: false,
    apiKey: 'sk-test',
    namer: async () => {
      named = true;
      return 'Should Not Use';
    },
    ocr: async () => null,
  });
  assert.equal(named, false);
  assert.equal(name, 'Screenshot 2026-09-18 at 14.30.05.png');
});
