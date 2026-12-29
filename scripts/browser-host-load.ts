import { cpus, freemem } from 'node:os';

export function sampleHost() {
  let idle = 0, total = 0;
  for (const { times } of cpus()) {
    idle += times.idle;
    total += times.user + times.nice + times.sys + times.irq + times.idle;
  }
  return { idle, total, freeMiB: Math.round(freemem() / 1048576) };
}

type Sample = ReturnType<typeof sampleHost>;

export function hostLoad(before: Sample, after: Sample) {
  const total = after.total - before.total, idle = after.idle - before.idle;
  return { freeMiBBefore: before.freeMiB, freeMiBAfter: after.freeMiB,
    ...(total > 0 && idle >= 0 && idle <= total ? { busyPercent: Math.round(100 * (total - idle) / total) } : {}) };
}

async function probeHost() {
  const before = sampleHost();
  await new Promise(resolve => setTimeout(resolve, 1000));
  return hostLoad(before, sampleHost());
}

// Only before the entire cold matrix. Once measurement begins, never wait
// for better conditions, discard an outlier, or substitute another sample.
export async function waitForColdStartCapacity(probe = probeHost, log: (message: string) => void = console.log) {
  for (let attempt = 1; attempt <= 15; attempt++) {
    const load = await probe();
    const busy = (load.busyPercent !== undefined && load.busyPercent >= 90) || load.freeMiBAfter < 512;
    log(`[cold-start preflight ${attempt}] ${JSON.stringify(load)} ${busy ? 'waiting' : 'proceeding'}`);
    if (!busy) return;
  }
  throw new Error('Cold-start matrix not started: sustained host pressure. Check competing workloads before reassessment.');
}
