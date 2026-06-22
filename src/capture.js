const { execFile } = require('child_process');
const path = require('path');
const fs = require('fs');
const os = require('os');
const crypto = require('crypto');
const log = require('electron-log');

// Track temp files for cleanup
const tempFiles = new Set();

function getTempPath(ext = 'png') {
  const id = `${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
  return path.join(os.tmpdir(), `screenshot_${id}.${ext}`);
}

function runCapture(args, ext = 'png') {
  return new Promise((resolve, reject) => {
    const tempPath = getTempPath(ext);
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

function videoCaptureArgs(audio) {
  // -v records the screen directly (full screen, stop via the native
  // menu-bar stop button). We deliberately avoid -J video / -i: on macOS 26
  // those route interactive video through the ScreenCaptureKit "share your
  // screen" picker, which shows a live preview and reads as screen sharing.
  // -g adds default mic input. No -x: keep the native start/stop chime as
  // the only "recording" feedback (there is no thumbnail while recording).
  const args = ['-v'];
  if (audio) args.push('-g');
  return args;
}

function captureVideo({ audio } = {}) {
  return runCapture(videoCaptureArgs(audio), 'mov');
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

module.exports = { captureArea, captureFullscreen, captureWindow, captureVideo, videoCaptureArgs, getTempPath, cleanupTempFile, cleanupAllTempFiles };
