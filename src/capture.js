const { execFile } = require('child_process');
const path = require('path');
const fs = require('fs');
const os = require('os');
const crypto = require('crypto');

// Track temp files for cleanup
const tempFiles = new Set();

function getTempPath() {
  const id = `${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
  return path.join(os.tmpdir(), `screenshot_${id}.png`);
}

function runCapture(args) {
  return new Promise((resolve, reject) => {
    const tempPath = getTempPath();
    execFile('screencapture', [...args, tempPath], (error) => {
      if (error) {
        // Non-zero exit code means user cancelled or error
        resolve(null);
        return;
      }
      if (fs.existsSync(tempPath)) {
        tempFiles.add(tempPath);
        resolve(tempPath);
      } else {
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
