const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  sanitizeTitle,
  buildNameRequest,
  parseNameResponse,
  resolveApiKey,
  nameScreenshot,
} = require('./deepseek-name');

test('sanitizeTitle strips quotes, extension, and illegal filename characters', () => {
  assert.equal(sanitizeTitle('"Slack - RadiusXR".png'), 'Slack - RadiusXR');
  assert.equal(sanitizeTitle('Error: cannot save /tmp/file'), 'Error- cannot save -tmp-file');
});

test('sanitizeTitle collapses whitespace and takes the first line', () => {
  assert.equal(sanitizeTitle('  Foo\nBar  '), 'Foo');
});

test('sanitizeTitle returns null for empty or tiny results', () => {
  assert.equal(sanitizeTitle(''), null);
  assert.equal(sanitizeTitle('   '), null);
  assert.equal(sanitizeTitle('ab'), null);
  assert.equal(sanitizeTitle(null), null);
});

test('sanitizeTitle truncates long titles', () => {
  const title = sanitizeTitle('A'.repeat(80));
  assert.equal(title.length, 60);
});

test('buildNameRequest uses deepseek-flash and a PNG data URL', () => {
  const req = buildNameRequest({
    apiKey: 'sk-test',
    dataUrl: 'data:image/png;base64,AAA',
  });
  assert.equal(req.url, 'https://api.deepseek.com/chat/completions');
  assert.equal(req.headers.Authorization, 'Bearer sk-test');
  assert.equal(req.body.model, 'deepseek-flash');
  assert.equal(req.body.max_tokens, 64);
  assert.equal(req.body.messages[0].content[1].type, 'image_url');
  assert.equal(req.body.messages[0].content[1].image_url.url, 'data:image/png;base64,AAA');
  assert.match(req.body.messages[0].content[0].text, /name only/i);
});

test('parseNameResponse reads the first choice and sanitizes it', () => {
  assert.equal(
    parseNameResponse({ choices: [{ message: { content: '  Settings Dialog  ' } }] }),
    'Settings Dialog'
  );
  assert.equal(parseNameResponse({}), null);
  assert.equal(parseNameResponse(null), null);
});

test('resolveApiKey prefers a stored key over the environment', () => {
  assert.equal(resolveApiKey({ stored: ' sk-store ', env: 'sk-env' }), 'sk-store');
  assert.equal(resolveApiKey({ stored: '', env: 'sk-env' }), 'sk-env');
  assert.equal(resolveApiKey({ stored: '  ', env: '  ' }), null);
});

test('nameScreenshot returns a title from a successful API response', async () => {
  const fetchImpl = async () => ({
    ok: true,
    json: async () => ({ choices: [{ message: { content: 'Jira Ticket View' } }] }),
  });
  const title = await nameScreenshot('/tmp/shot.png', {
    apiKey: 'sk-test',
    fetchImpl,
    readFile: () => Buffer.from('png'),
  });
  assert.equal(title, 'Jira Ticket View');
});

test('nameScreenshot returns null when the API fails or the key is missing', async () => {
  assert.equal(await nameScreenshot('/tmp/shot.png', { apiKey: '' }), null);
  const fetchImpl = async () => ({ ok: false, json: async () => ({}) });
  assert.equal(
    await nameScreenshot('/tmp/shot.png', {
      apiKey: 'sk-test',
      fetchImpl,
      readFile: () => Buffer.from('png'),
    }),
    null
  );
});
