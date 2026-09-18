function ignoreEpipe(stream) {
  if (!stream || typeof stream.on !== 'function') return;
  stream.on('error', (err) => {
    if (err && err.code === 'EPIPE') return;
    throw err;
  });
  if (typeof stream.write === 'function') {
    const originalWrite = stream.write.bind(stream);
    stream.write = function guardedWrite(...args) {
      try {
        return originalWrite(...args);
      } catch (err) {
        if (err && err.code === 'EPIPE') return true;
        throw err;
      }
    };
  }
}

function shouldLogToConsole(stdout = process.stdout) {
  return !!(stdout && stdout.isTTY);
}

module.exports = { ignoreEpipe, shouldLogToConsole };
