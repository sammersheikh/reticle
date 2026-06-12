const { execFile } = require('child_process');
const path = require('path');
const fs = require('fs');
const os = require('os');
const crypto = require('crypto');
const log = require('electron-log');

// Track temp files for cleanup
const tempFiles = new Set();

function getTempPath() {
  const id = `${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
  return path.join(os.tmpdir(), `screenshot_${id}.png`);
}

function runCapture(args) {
  return new Promise((resolve, reject) => {
    const tempPath = getTempPath();
    execFile('screencapture', [...args, tempPath], (error, stdout, stderr) => {
      if (error) {
        // User cancel (Esc) exits non-zero with no stderr; anything with
        // stderr is a real failure (permissions, display state, etc.)
        const stderrText = (stderr || '').trim();
        if (stderrText) {
          log.error(`screencapture failed (exit ${error.code}): ${stderrText}`);
          reject(new Error(stderrText));
        } else {
          resolve(null);
        }
        return;
      }
      if (fs.existsSync(tempPath)) {
        tempFiles.add(tempPath);
        resolve(tempPath);
      } else {
        log.error(`screencapture exited 0 but wrote no file: ${tempPath}`);
        resolve(null);
      }
    });
  });
}

function captureArea() {
  return runCapture(['-i', '-x']);
}

function captureFullscreen() {
  return runCapture(['-x']);
}

function captureWindow() {
  return runCapture(['-i', '-w', '-x']);
}

function cleanupTempFile(filePath) {
  try {
    if (filePath && fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  } catch (e) {
    // ignore cleanup errors
  }
  tempFiles.delete(filePath);
}

function cleanupAllTempFiles() {
  for (const f of tempFiles) {
    cleanupTempFile(f);
  }
}

module.exports = { captureArea, captureFullscreen, captureWindow, cleanupTempFile, cleanupAllTempFiles };
