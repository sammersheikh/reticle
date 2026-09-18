const { execFile } = require('child_process');
const { nameScreenshot } = require('./deepseek-name');

// ── macOS Vision OCR ──
function extractTextOCR(imagePath) {
  return new Promise((resolve) => {
    const script = `
import Vision
import AppKit

let url = URL(fileURLWithPath: "${imagePath.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}")
guard let image = NSImage(contentsOf: url),
      let cgImage = image.cgImage(forProposedRect: nil, context: nil, hints: nil) else {
    exit(1)
}

let request = VNRecognizeTextRequest { request, error in
    guard let observations = request.results as? [VNRecognizedTextObservation] else { exit(1) }
    let lines = observations
        .compactMap { $0.topCandidates(1).first?.string }
        .prefix(10)
    print(lines.joined(separator: "\\n"))
}
request.recognitionLevel = .accurate
request.usesLanguageCorrection = true

let handler = VNImageRequestHandler(cgImage: cgImage, options: [:])
try? handler.perform([request])
`;

    execFile('/usr/bin/swift', ['-e', script], { timeout: 8000 }, (err, stdout) => {
      if (err || !stdout.trim()) {
        resolve(null);
        return;
      }
      resolve(stdout.trim());
    });
  });
}

// Generate a title from OCR text
function titleFromOCR(ocrText) {
  if (!ocrText) return null;

  const lines = ocrText.split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 2);
  if (lines.length === 0) return null;

  // Noise patterns to skip — UI chrome, timestamps, generic labels
  const noise = [
    /^\d{1,2}:\d{2}/, // timestamps like 5:57 PM
    /^\d{1,2}\/\d{1,2}\/\d{2,4}/, // dates
    /^(File|Edit|View|Window|Help|Insert|Format|Tools)$/i, // menu bar items
    /^(Recents|Shared|Favorites|Locations|Desktop|Documents|Downloads)$/i, // Finder sidebar
    /^(OK|Cancel|Save|Close|Done|Apply|Submit|Delete|Back|Next)$/i, // buttons
    /^\d+\s*(KB|MB|GB|bytes?)\s*$/i, // file sizes
    /^(Today|Yesterday)\s+at/i, // relative dates
    /^[•·▸▹►▶→←↓↑\-\*\s]+$/, // bullet chars only
    /^[\d\s.,:;]+$/, // numbers/punctuation only
    /^\w{1,2}$/, // single/double chars
  ];

  function isNoise(line) {
    return noise.some((re) => re.test(line));
  }

  function cleanLine(line) {
    let cleaned = line;
    cleaned = cleaned.replace(/^[•·▸▹►▶→←↓↑\-\*\s]+/, '');
    cleaned = cleaned.replace(/[<>:"/\\|?*]/g, '-');
    cleaned = cleaned.trim();
    return cleaned;
  }

  // Scoring: prefer lines that look like titles/headings
  function scoreLine(line, index) {
    let score = 0;
    const len = line.length;

    // Ideal title length (10-50 chars)
    if (len >= 10 && len <= 50) score += 3;
    else if (len >= 5 && len <= 60) score += 1;
    else if (len > 80) score -= 2;

    // Contains a dash or pipe — likely "App - Page Title" pattern
    if (/\s[-–—|]\s/.test(line)) score += 5;

    // Contains common title patterns
    if (/\.(com|org|net|io|dev|app)\b/i.test(line)) score += 3; // URL-like
    if (/^[A-Z]/.test(line)) score += 1; // Starts with capital

    // Penalize lines that look like code or terminal output
    if (/^\s*(const|let|var|function|import|export|if|for|return)\b/.test(line)) score -= 3;
    if (/[{}();=]/.test(line)) score -= 2;
    if (/^\$\s/.test(line) || /^>\s/.test(line)) score -= 2; // shell prompts
    if (/^\d+[→|]/.test(line)) score -= 3; // line numbers

    // Prefer earlier lines (title bars are usually at top)
    if (index < 3) score += 2;
    else if (index < 6) score += 1;

    return score;
  }

  // Filter, clean, score, and pick the best line
  const candidates = lines
    .map((line, i) => ({ raw: line, cleaned: cleanLine(line), index: i }))
    .filter((c) => c.cleaned.length >= 3 && !isNoise(c.raw))
    .map((c) => ({ ...c, score: scoreLine(c.raw, c.index) }))
    .sort((a, b) => b.score - a.score);

  if (candidates.length === 0) return null;

  let title = candidates[0].cleaned;
  if (title.length > 60) title = title.substring(0, 57) + '...';

  return title;
}

// ── Smart filename generation ──
async function generateSmartFilename(imagePath, options = {}) {
  const now = options.now instanceof Date ? options.now : new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const timestamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} at ${pad(now.getHours())}.${pad(now.getMinutes())}.${pad(now.getSeconds())}`;
  const fallback = `Screenshot ${timestamp}.png`;

  const namer = options.namer || nameScreenshot;
  if (options.useAI && options.apiKey) {
    try {
      const aiTitle = await namer(imagePath, { apiKey: options.apiKey });
      if (aiTitle) return `${aiTitle} — ${timestamp}.png`;
    } catch (err) {
      console.error('DeepSeek naming failed:', err);
    }
  }

  try {
    const ocrFn = options.ocr || extractTextOCR;
    const ocrText = await ocrFn(imagePath);
    const title = titleFromOCR(ocrText);
    if (title) {
      return `${title} — ${timestamp}.png`;
    }
  } catch (err) {
    console.error('Smart naming failed:', err);
  }

  return fallback;
}

module.exports = {
  generateSmartFilename,
  extractTextOCR,
};
