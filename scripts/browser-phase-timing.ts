import { writeSync } from 'node:fs';

// A single diagnostic line per child, after all page and frame observations.
// Never install timers, trace the compositor or intercept Puppeteer methods.
type Phase = 'launch' | 'cleanup' | 'inlineBundle' | 'navigation' | 'ready' | 'frames';
const totals: Partial<Record<Phase, { calls: number; ms: number; maxMs: number }>> = {};
const enabled = process.env.MEO_TEST_BROWSER_TIMING === '1';
let registered = false;

export function startBrowserPhase(phase: Phase) {
  if (!enabled) return () => {};
  if (!registered) {
    registered = true;
    process.once('exit', () => writeSync(2, `\n[meo-browser-timing] ${JSON.stringify(totals)}\n`));
  }
  const start = performance.now();
  return () => {
    const duration = performance.now() - start;
    const entry = totals[phase] ??= { calls: 0, ms: 0, maxMs: 0 };
    entry.calls++;
    entry.ms += duration;
    entry.maxMs = Math.max(entry.maxMs, duration);
  };
}
