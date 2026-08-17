const { execFile } = require('child_process');
const path = require('path');
const fs = require('fs');
const os = require('os');
const crypto = require('crypto');
const log = require('electron-log');
const { buildRecordArgs } = require('./record-utils');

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

let recordChild = null;
let recordExitPromise = null;

function startRegionRecording(rect, destPath) {
  if (recordChild) {
    return Promise.reject(new Error('Already recording'));
  }

  const args = buildRecordArgs(rect, destPath);
  log.info(`Starting region recording: screencapture ${args.join(' ')}`);
  recordExitPromise = new Promise((resolve) => {
    recordChild = execFile('screencapture', args, (error, _stdout, stderr) => {
      recordChild = null;
      recordExitPromise = null;
      const stderrText = (stderr || '').trim();
      if (error && stderrText) {
        log.error(`screencapture video failed (exit ${error.code}): ${stderrText}`);
      }

      if (!fs.existsSync(destPath)) {
        resolve(null);
        return;
      }
      try {
        const stat = fs.statSync(destPath);
        if (stat.size < 100) {
          cleanupTempFile(destPath);
          resolve(null);
          return;
        }
      } catch (err) {
        log.error('Failed to stat recording:', err);
        resolve(null);
        return;
      }
      resolve(destPath);
    });
  });
  return recordExitPromise;
}

function stopRegionRecording() {
  if (recordChild && !recordChild.killed) {
    log.info('Stopping region recording (SIGINT)');
    recordChild.kill('SIGINT');
  }
  return recordExitPromise || Promise.resolve(null);
}

function isRecording() {
  return !!recordChild;
}

module.exports = {
  captureArea,
  captureFullscreen,
  captureWindow,
  cleanupTempFile,
  cleanupAllTempFiles,
  startRegionRecording,
  stopRegionRecording,
  isRecording,
};
