const fs = require('fs');

const DEEPSEEK_URL = 'https://api.deepseek.com/chat/completions';
const DEEPSEEK_MODEL = 'deepseek-flash';
const NAME_PROMPT = [
  'Name this screenshot in 3 to 8 words.',
  'Prefer the window title, dialog heading, or main error.',
  'No quotes, no file extension, no date.',
  'Reply with the name only.',
].join(' ');

function sanitizeTitle(raw) {
  if (raw == null) return null;
  let title = String(raw).split('\n')[0].trim();
  title = title.replace(/^["'`]+|["'`]+$/g, '');
  title = title.replace(/\.png$/i, '');
  title = title.replace(/["'`]/g, '');
  title = title.replace(/[<>:"/\\|?*]/g, '-');
  title = title.replace(/-+/g, '-');
  title = title.replace(/^[-\s]+|[-\s]+$/g, '');
  title = title.replace(/\s+/g, ' ').trim();
  if (title.length > 60) title = title.slice(0, 60).trim();
  if (title.length < 3) return null;
  return title;
}

function buildNameRequest({ apiKey, dataUrl }) {
  return {
    url: DEEPSEEK_URL,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: {
      model: DEEPSEEK_MODEL,
      max_tokens: 64,
      messages: [
        {
          role: 'user',
          content: [
            { type: 'text', text: NAME_PROMPT },
            { type: 'image_url', image_url: { url: dataUrl } },
          ],
        },
      ],
    },
  };
}

function parseNameResponse(json) {
  if (!json || !json.choices || !json.choices[0]) return null;
  const content = json.choices[0].message && json.choices[0].message.content;
  return sanitizeTitle(content);
}

function resolveApiKey({ stored, env } = {}) {
  const fromStore = String(stored || '').trim();
  if (fromStore) return fromStore;
  const fromEnv = String(env || '').trim();
  return fromEnv || null;
}

async function nameScreenshot(imagePath, options = {}) {
  const apiKey = options.apiKey;
  if (!apiKey) return null;

  const fetchImpl = options.fetchImpl || fetch;
  const readFile = options.readFile || fs.readFileSync;
  const timeoutMs = options.timeoutMs || 6000;

  try {
    const buf = readFile(imagePath);
    const dataUrl = `data:image/png;base64,${Buffer.from(buf).toString('base64')}`;
    const req = buildNameRequest({ apiKey, dataUrl });
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    let res;
    try {
      res = await fetchImpl(req.url, {
        method: 'POST',
        headers: req.headers,
        body: JSON.stringify(req.body),
        signal: ctrl.signal,
      });
    } finally {
      clearTimeout(timer);
    }
    if (!res || !res.ok) return null;
    const json = await res.json();
    return parseNameResponse(json);
  } catch {
    return null;
  }
}

module.exports = {
  DEEPSEEK_MODEL,
  NAME_PROMPT,
  sanitizeTitle,
  buildNameRequest,
  parseNameResponse,
  resolveApiKey,
  nameScreenshot,
};
