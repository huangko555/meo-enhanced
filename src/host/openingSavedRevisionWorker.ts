import { closeSync, fstatSync, openSync, readSync, statSync } from 'node:fs';
import { parentPort, workerData } from 'node:worker_threads';

// The extension host may be busy activating language services between
// consecutive filesystem callbacks. Finish this one bounded read off-thread.
function readOpeningFile(path: string, limit: number) {
  if (!statSync(path).isFile()) return;
  const fd = openSync(path, 'r');
  try {
    const { size } = fstatSync(fd);
    if (size > limit) return 'too-large';
    // Never allocate an unbounded buffer if the file grows after stat.
    // A short or changed file goes back through the regular provider.
    const bytes = new Uint8Array(size + 1);
    const length = readSync(fd, bytes);
    if (length === size) return bytes.subarray(0, size);
  } finally {
    closeSync(fd);
  }
}

const result = readOpeningFile(workerData.path, workerData.limit);
if (result !== undefined) parentPort!.postMessage(result);
