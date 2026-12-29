import { writeSync } from 'node:fs';

// A single diagnostic line per child, after all page and frame observations.
// Never install timers, trace the compositor or intercept Puppeteer methods.
const phases = ['launch', 'cleanup', 'profileRemoval', 'inlineBundle', 'navigation', 'ready', 'frames'] as const;
type Phase = typeof phases[number];
export type BrowserTimings = Partial<Record<Phase, { calls: number; ms: number; maxMs: number }>>;
const totals: BrowserTimings = {};
const enabled = process.env.MEO_TEST_BROWSER_TIMING === '1';
let registered = false;

// Mode-specific child processes can each emit a record. Diagnostics must
// never change the status of the command whose stderr we are reading.
export function mergeBrowserTimings(target: BrowserTimings, stderr: string, script: string) {
  // These two harness self-tests deliberately emit synthetic lifecycle records.
  if (script === 'scripts/test-test-workflow.ts' || script === 'scripts/test-browser-launch.ts') return;
  for (const match of stderr.matchAll(/^\[meo-browser-timing\] (.+)$/gm)) {
    let record: BrowserTimings;
    try { record = JSON.parse(match[1]!); } catch { continue; }
    for (const phase of phases) {
      const entry = record?.[phase];
      if (!entry || !Number.isSafeInteger(entry.calls) || entry.calls <= 0 ||
        !Number.isFinite(entry.ms) || !Number.isFinite(entry.maxMs) || entry.maxMs < 0 || entry.ms < entry.maxMs) continue;
      const total = target[phase] ??= { calls: 0, ms: 0, maxMs: 0 };
      total.calls += entry.calls;
      total.ms += entry.ms;
      total.maxMs = Math.max(total.maxMs, entry.maxMs);
    }
  }
}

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
