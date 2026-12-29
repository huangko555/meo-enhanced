import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { readTestScripts } from './test-workflow-commands';
import { commandIdentity, digest, prepareWorkflow, workflowResource, type TaskResult, type WorkflowReport, type WorkflowStage } from './test-workflow-execution';
import { createTestWorkflowPlan, validateTestWorkflowAuthorization } from './test-workflow-policy';
import { runPreparedWorkflow } from './test-workflow';
import { artifactFingerprint, workflowFingerprint } from './test-workflow-snapshot';
import { findBrowserExecutable } from './browser-test-helpers';

export type EvidenceSource = {
  report: string; reportHash: string; candidate?: string; task: string;
  status: TaskResult['status']; logsVerified: boolean; failureLogsVerified: boolean;
  executionSeconds?: number;
};
type FileEvidence = { file: string; sha256: string };
type FailureReview = {
  reportHash: string; task: string; causeAndResolution: string;
  knownDefect?: { id: string; comparison: FileEvidence };
};
type Blocker = {
  reason: string;
  attempts?: Array<{ action: string; outcome: string }>;
  prerequisite?: string;
  nextAction: string;
  userAction?: string;
};
export type EvidenceItem = {
  id: string; command: { args: string[]; env?: Record<string, string> };
  occurrences: string[]; sources: EvidenceSource[];
  disposition: 'missing' | 'rerun' | 'review' | 'reuse' | 'blocked';
  selectedSource?: { reportHash: string; task: string };
  rationale?: string;
  failures?: FailureReview[];
  blocker?: Blocker;
};
export type ReuseReview = {
  snapshot: string;
  items: Array<{
    ids: string[]; decision: 'reuse' | 'rerun' | 'blocked'; sourceReportHash?: string;
    source?: { reportHash: string; task: string };
    productAndBuild?: string; testAndSharedFixtures?: string;
    argumentsAndScale?: string; dependenciesAndEnvironment?: string;
    failures?: FailureReview[];
    blocker?: Blocker;
  }>;
};

export function verifiedTaskLogs(task: TaskResult): boolean {
  try {
    return !!task.stdout && !!task.stderr && !!task.stdoutHash && !!task.stderrHash
      && digest(fs.readFileSync(task.stdout)) === task.stdoutHash
      && digest(fs.readFileSync(task.stderr)) === task.stderrHash;
  } catch { return false; }
}

/** Full current coverage, with historical results offered for review, never inferred as unaffected. */
export function createEvidenceItems(
  commands: Array<{ id: string; command: EvidenceItem['command'] }>,
  reports: Array<{ file: string; hash: string; report: WorkflowReport }>
): EvidenceItem[] {
  const items = new Map<string, EvidenceItem>();
  for (const task of commands) {
    const key = commandIdentity(task.command);
    const item: EvidenceItem = items.get(key) ?? { id: digest(key), command: task.command, occurrences: [], sources: [], disposition: 'missing' };
    item.occurrences.push(task.id);
    items.set(key, item);
  }
  for (const { file, hash, report } of reports) {
    if (report.schemaVersion !== 1 || !Array.isArray(report.tasks)) throw new Error(`Invalid workflow report: ${file}`);
    for (const task of report.tasks) {
      if (!task.command) continue;
      const item = items.get(commandIdentity(task.command));
      if (!item) continue;
      const logsVerified = ['passed', 'failed'].includes(report.status) && verifiedTaskLogs(task);
      const verifiedPass = task.exitCode === 0 && !task.error && logsVerified;
      const seconds = task.executionSeconds;
      item.sources.push({ report: file, reportHash: hash, candidate: report.candidate,
        ...(verifiedPass && task.status === 'passed' && !task.evidence && seconds !== undefined &&
          Number.isFinite(seconds) && seconds > 0 ? { executionSeconds: seconds } : {}),
        task: task.id, status: task.status, logsVerified: verifiedPass,
        failureLogsVerified: task.status === 'failed' && logsVerified });
    }
  }
  for (const item of items.values()) {
    item.disposition = item.sources.some(source => source.status === 'failed') ? 'rerun'
      : item.sources.some(source => source.logsVerified && ['passed', 'reused'].includes(source.status)) ? 'review' : 'missing';
  }
  return [...items.values()];
}

const hasText = (value: unknown): value is string => typeof value === 'string' && !!value.trim();

function validateBlocker(blocker: Blocker | undefined): asserts blocker is Blocker {
  if (!blocker || !hasText(blocker.reason) || !hasText(blocker.nextAction)
    || (blocker.userAction !== undefined && !hasText(blocker.userAction))
    || (blocker.attempts !== undefined && (!Array.isArray(blocker.attempts)
      || !blocker.attempts.every(attempt => hasText(attempt?.action) && hasText(attempt?.outcome))))
    || (!blocker.attempts?.length && !hasText(blocker.prerequisite))) {
    throw new Error('A formal blocker requires a reason, a next action and repair attempts or an unavailable prerequisite.');
  }
}

function verifyKnownDefect(known: NonNullable<FailureReview['knownDefect']>, failure: EvidenceSource, activeDefects: ReadonlySet<string>): void {
  if (!known || !activeDefects.has(known.id) || !failure.failureLogsVerified) {
    throw new Error(`Known-defect acceptance requires an active registration and verified failure logs: ${failure.task}`);
  }
  const comparison = known.comparison;
  try {
    if (comparison && hasText(comparison.file) && /^[a-f0-9]{64}$/.test(comparison.sha256)
      && digest(fs.readFileSync(comparison.file)) === comparison.sha256) return;
  } catch { /* Missing evidence is reported in the context of its registration. */ }
  throw new Error(`Known-defect comparison evidence is missing or changed: ${known.id}`);
}

export function applyEvidenceReview(items: EvidenceItem[], snapshot: string, review: ReuseReview,
  activeDefects: ReadonlySet<string> = new Set()): void {
  if (review.snapshot !== snapshot || !Array.isArray(review.items)) throw new Error('Evidence review belongs to different inputs or reports.');
  const seen = new Set<string>();
  for (const decision of review.items) {
    if (!Array.isArray(decision.ids) || !decision.ids.length || !['reuse', 'rerun', 'blocked'].includes(decision.decision)) throw new Error('Invalid evidence decision.');
    if (decision.decision === 'blocked') validateBlocker(decision.blocker);
    for (const id of decision.ids) {
      const item = items.find(item => item.id === id);
      if (!item || seen.has(id)) throw new Error('Unknown or duplicate evidence decision.');
      seen.add(id);
      const explanations = [decision.productAndBuild, decision.testAndSharedFixtures,
        decision.argumentsAndScale, decision.dependenciesAndEnvironment];
      let failures: FailureReview[] | undefined;
      let selectedSource: EvidenceItem['selectedSource'];
      if (decision.decision === 'reuse') {
        if (!explanations.every(hasText)) throw new Error(`Incomplete applicability review: ${item.id}`);
        const source = item.sources.find(source => decision.source
          ? source.reportHash === decision.source.reportHash && source.task === decision.source.task
          : source.reportHash === decision.sourceReportHash && source.logsVerified && ['passed', 'reused'].includes(source.status));
        if (!source?.logsVerified || !['passed', 'reused'].includes(source.status)) throw new Error(`Reuse requires verified passing logs: ${item.id}`);
        selectedSource = { reportHash: source.reportHash, task: source.task };
        failures = item.sources.filter(source => source.status === 'failed').map(failure => {
          const resolution = decision.failures?.find(entry => entry.reportHash === failure.reportHash && entry.task === failure.task
            && hasText(entry.causeAndResolution));
          if (!resolution) {
            throw new Error(`Unresolved historical failure: ${failure.reportHash}#${failure.task}`);
          }
          if (resolution.knownDefect !== undefined) verifyKnownDefect(resolution.knownDefect, failure, activeDefects);
          return resolution;
        });
      }
      item.disposition = decision.decision;
      item.selectedSource = selectedSource;
      item.rationale = explanations.filter(Boolean).join('\n');
      item.failures = failures?.length ? failures : undefined;
      item.blocker = decision.decision === 'blocked' ? decision.blocker : undefined;
    }
  }
}

type DiagnosticEvidence = FileEvidence & { environment: string };

export function summarizeEvidence(items: EvidenceItem[], environment: string, diagnostics: readonly DiagnosticEvidence[]) {
  const repair = [], blocked = [], knownDefects = [];
  let pendingEvidence = 0;
  for (const item of items) {
    const entry = { id: item.id, command: item.command, occurrences: item.occurrences };
    const failures = item.sources.filter(source => source.status === 'failed');
    if (item.disposition === 'blocked') blocked.push({ ...entry, failures, ...item.blocker! });
    else if (item.disposition === 'reuse') {
      for (const resolution of item.failures ?? []) {
        if (resolution.knownDefect) {
          knownDefects.push({ ...entry, ...resolution,
            report: failures.find(failure => failure.reportHash === resolution.reportHash && failure.task === resolution.task)!.report });
        }
      }
    } else if (failures.length) repair.push({ ...entry, failures,
      replacements: item.sources.filter(source => source.logsVerified && ['passed', 'reused'].includes(source.status)),
      resolutionTemplate: failures.map(({ reportHash, task }) => ({ reportHash, task, causeAndResolution: '' })) });
    else pendingEvidence++;
  }
  return { environment, repair, blocked, knownDefects, diagnostics, pendingEvidence };
}

export function changedAcceptancePaths(root: string, baseline: string): string[] {
  const git = (args: string[]) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).split('\0').filter(Boolean);
  return [...new Set([...git(['diff', '--name-only', '-z', baseline, '--']),
    ...git(['ls-files', '--others', '--exclude-standard', '-z'])])].sort();
}

export function prepareEvidenceStages(root: string, document?: string, captureBrowser?: string) {
  const plan = createTestWorkflowPlan({ tier: 'release', confirmLongRun: false, dryRun: true,
    ...(document ? { documentPath: path.resolve(document) } : {}) });
  return prepareWorkflow(plan, readTestScripts(root), undefined, captureBrowser ? path.resolve(captureBrowser) : undefined);
}

export const focusedTitle = 'Focused development contract';

// Review candidates only. A development report may describe an uncommitted tree.
export function developmentReports(root: string, since: string): string[] {
  const start = Date.parse(since);
  if (!Number.isFinite(start) || !/T.*(?:Z|[+-]\d\d:\d\d)$/.test(since)) throw new Error('Use an ISO timestamp with timezone for --development-since.');
  const runs = path.join(root, '.local', 'test-runs');
  if (!fs.existsSync(runs)) return [];
  const files: string[] = [];
  for (const id of fs.readdirSync(runs).sort().reverse()) {
    if (!/^\d+-[a-f0-9]+$/.test(id) || Number(id.split('-')[0]) < start) continue;
    const file = path.join(runs, id, 'report.json');
    if (!fs.existsSync(file)) continue;
    const report: WorkflowReport = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (['passed', 'failed'].includes(report.status) && Date.parse(report.startedAt) >= start
      && (report.title === 'Core development checks' || /^Targeted .+ regression$/.test(report.title)
        || report.title === focusedTitle && report.focused)) files.push(file);
  }
  return files;
}

export function planEvidenceGaps(stages: WorkflowStage[], items: EvidenceItem[]) {
  const byId = new Map(items.map(item => [item.id, item]));
  const covered = new Set<string>();
  const pending = new Set<string>();
  const gaps = stages.map(stage => ({ ...stage, groups: stage.groups.map(group => group.filter(task => {
    const id = digest(commandIdentity(task.command));
    const item = byId.get(id);
    if (!item?.occurrences.includes(task.id)) throw new Error(`Missing coverage entry for ${task.id}`);
    if (task.reusable && item.disposition === 'reuse' && item.selectedSource) {
      covered.add(id);
      return false;
    }
    pending.add(id);
    return true;
  })).filter(group => group.length) })).filter(stage => stage.groups.length);
  if (covered.size + pending.size !== items.length) throw new Error('Inconsistent release coverage.');
  return { stages: gaps, reviewed: covered.size, pending: pending.size };
}

/** Historical work, not wall time. Only the reviewed gap plan decides what runs. */
export function summarizeGapWork(stages: WorkflowStage[], items: EvidenceItem[]) {
  const byCommand = new Map(items.map(item => [commandIdentity(item.command), item]));
  const seen = new Set<string>();
  const measured: Array<{ task: string; script: string; disposition: EvidenceItem['disposition']; seconds: number }> = [];
  const totals = stages.map(stage => {
    let sampled = 0, unknown = 0, executionSeconds = 0;
    for (const task of stage.groups.flat()) {
      const key = commandIdentity(task.command);
      if (task.reusable && seen.has(key)) continue;
      if (task.reusable) seen.add(key);
      const item = byCommand.get(key)!;
      const samples = item.sources.flatMap(source => source.executionSeconds === undefined ? [] : [source.executionSeconds])
        .sort((a, b) => a - b);
      if (!samples.length) { unknown++; continue; }
      const middle = Math.floor(samples.length / 2);
      const seconds = (samples[middle]! + samples[Math.floor((samples.length - 1) / 2)]!) / 2;
      executionSeconds += seconds;
      sampled++;
      measured.push({ task: task.id, script: task.command.args[0] === 'run' ? task.command.args[1]! : task.command.args[0]!,
        disposition: item.disposition, seconds });
    }
    return { title: stage.title, sampled, unknown, executionSeconds };
  });
  return { stages: totals, largest: measured.sort((a, b) => b.seconds - a.seconds).slice(0, 10) };
}

export function validateGapRun(reviewFile: string | undefined, confirmed: boolean, reviewed: number, blocked: number) {
  validateTestWorkflowAuthorization(createTestWorkflowPlan({ tier: 'release', confirmLongRun: confirmed, dryRun: false }), confirmed, false);
  if (!reviewFile || !reviewed) throw new Error('No reviewed test coverage. Use the complete test:release entry.');
  if (blocked) throw new Error('Resolve blocked coverage before running the reviewed gaps.');
}

async function main(): Promise<void> {
  const startedAt = new Date().toISOString(), started = performance.now();
  const args = process.argv.slice(2);
  if (!args.length || args.includes('--help')) {
    console.log('bun run acceptance:evidence -- --baseline=<commit> --output=<new.json> [--document=<file>] [--report=<report.json> ...] [--review=<review.json>] [--runtime=<browser-or-Code.exe> ...]');
    console.log('Options for the acceptance summary: --environment=<id> [--diagnostic=<environment>=<evidence-file> ...]');
    console.log('Optional --development-since=<ISO timestamp>. Planning only unless --run-gaps --confirm-long-run and --review=<file> are supplied.');
    console.log('Lists release workflow coverage and repair decisions. Installed/native evidence and release approval follow their existing procedures.');
    return;
  }
  const options = new Map<string, string[]>();
  for (const arg of args) {
    if (arg === '--run-gaps' || arg === '--confirm-long-run') continue;
    const match = /^--(baseline|output|document|report|review|runtime|environment|diagnostic|development-since)=(.+)$/.exec(arg);
    if (!match) throw new Error(`Unknown or incomplete option: ${arg}`);
    const values = options.get(match[1]!) ?? []; values.push(match[2]!); options.set(match[1]!, values);
  }
  const one = (name: string, required = false) => {
    const values = options.get(name) ?? [];
    if (values.length > 1 || required && values.length !== 1) throw new Error(`Expected one --${name}= value`);
    return values[0];
  };
  const execute = args.includes('--run-gaps'), confirmed = args.includes('--confirm-long-run');
  const reviewFile = one('review');
  if (execute && (!confirmed || !reviewFile)) throw new Error('--run-gaps requires --review and --confirm-long-run.');
  if (confirmed && !execute) throw new Error('--confirm-long-run requires --run-gaps.');
  const root = process.cwd(), baseline = execFileSync('git', ['rev-parse', '--verify', `${one('baseline', true)!}^{commit}`], { encoding: 'utf8' }).trim();
  const output = path.resolve(one('output', true)!);
  if (fs.existsSync(output)) throw new Error('Preserve existing evidence; choose a new output file.');
  const document = one('document');
  if (execute && document) fs.readFileSync(path.resolve(document));
  const captureBrowser = process.env.MEO_TEST_CAPTURE_BROWSER?.trim();
  const stages = prepareEvidenceStages(root, document, captureBrowser);
  const since = one('development-since');
  const reportFiles = new Set([...(options.get('report') ?? []).map(file => path.resolve(file)),
    ...(since ? developmentReports(root, since) : [])]);
  const reports = [...reportFiles].map(file => {
    const absolute = path.resolve(file), bytes = fs.readFileSync(absolute);
    return { file: absolute, hash: digest(bytes), report: JSON.parse(bytes.toString()) as WorkflowReport };
  });
  const environment = one('environment') ?? 'release-workflow';
  if (!hasText(environment)) throw new Error('Expected a release environment identifier.');
  const diagnostics = (options.get('diagnostic') ?? []).map(value => {
    const match = /^([\w.-]+)=(.+)$/.exec(value);
    if (!match) throw new Error('Expected --diagnostic=<environment>=<evidence-file>.');
    const file = path.resolve(match[2]!);
    const sha256 = digest(fs.readFileSync(file));
    if (reports.some(report => report.hash === sha256)) throw new Error(`Evidence cannot be both formal and diagnostic: ${file}`);
    return { environment: match[1]!, file, sha256 };
  });
  const items = createEvidenceItems(stages.flatMap(stage => stage.groups.flat()), reports);
  // The original report and both streams are part of the review identity, including files outside Git.
  const evidenceFiles = reports.flatMap(source => [source.file,
    ...source.report.tasks.flatMap(task => [task.stdout, task.stderr].filter((file): file is string => !!file && fs.existsSync(file)))]);
  const runtimes = [...new Set([findBrowserExecutable(), ...(captureBrowser ? [path.resolve(captureBrowser)] : []),
    ...(options.get('runtime') ?? []).map(file => path.resolve(file))])];
  const inputs = () => workflowFingerprint(root, runtimes,
    undefined, [...evidenceFiles, ...(document ? [path.resolve(document)] : [])]);
  const input = inputs(), artifacts = artifactFingerprint(root);
  const snapshot = digest(JSON.stringify({ input, artifacts, items, baseline, environment,
    stages: stages.map(stage => ({ title: stage.title, requiresPassed: stage.requiresPassed, groups: stage.groups })) }));
  if (reviewFile) {
    const register = fs.readFileSync(path.join(root, 'docs/known-defects.md'), 'utf8');
    const activeDefects = new Set([...register.matchAll(/^\| \[(KD-\d+)\]\(#kd-\d+\) \| [^|]+ \| 已知，限定场景接受 \|/gm)].map(match => match[1]!));
    applyEvidenceReview(items, snapshot, JSON.parse(fs.readFileSync(reviewFile, 'utf8')), activeDefects);
  }
  const counts = Object.fromEntries(['missing', 'rerun', 'review', 'reuse', 'blocked'].map(value => [value, items.filter(item => item.disposition === value).length]));
  const summary = summarizeEvidence(items, environment, diagnostics);
  const gaps = planEvidenceGaps(stages, items);
  const historicalWork = summarizeGapWork(gaps.stages, items);
  if (execute) validateGapRun(reviewFile, confirmed, gaps.reviewed, summary.blocked.length);
  const changes = new Map<string, string[]>([[baseline, changedAcceptancePaths(root, baseline)]]);
  const reviewSources = reports.map(({ file, hash, report }) => {
    const candidate = report.candidate;
    if (candidate && /^[0-9a-f]{40}$/.test(candidate) && !changes.has(candidate)) {
      try { changes.set(candidate, changedAcceptancePaths(root, candidate)); }
      catch { /* Unavailable source history cannot support automatic decisions. */ }
    }
    const reviewIds = items.filter(item => item.disposition === 'review' && item.sources.some(source =>
      source.reportHash === hash && source.logsVerified && ['passed', 'reused'].includes(source.status))).map(item => item.id);
    return { file, hash, candidate, title: report.title, startedAt: report.startedAt, reviewIds,
      focused: report.focused, artifactHash: report.artifactHash };
  });
  const reviewTemplate: ReuseReview = { snapshot, items: [{ ids: items.map(item => item.id), decision: 'rerun' }] };
  const result = { schemaVersion: 1, purpose: 'Release coverage planning; not a passing full runner or release approval',
    candidate: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(), baseline,
    changedPaths: changes.get(baseline), changedPathsByCommit: Object.fromEntries(changes), reviewSources,
    snapshot, runtimes, document: document ?? null,
    gapPlan: { reviewed: gaps.reviewed, pending: gaps.pending, historicalWork,
      occurrences: gaps.stages.flatMap(stage => stage.groups.flat().map(task => task.id)) },
    includesDocumentSupplements: !!document, nativeCoverage: 'Separate installed/native receipts are required',
    counts, summary, items, reviewTemplate, independentCoverageReviewRequired: true };
  fs.mkdirSync(path.dirname(output), { recursive: true });
  const coverage = JSON.stringify(result, null, 2) + '\n';
  fs.writeFileSync(output, coverage, { flag: 'wx' });
  console.log(JSON.stringify({ output, snapshot, counts, environment, includesDocumentSupplements: !!document,
    sourceReports: reports.length, reviewedTests: gaps.reviewed, pendingCommands: gaps.pending, historicalWork,
    repair: summary.repair.length, blocked: summary.blocked.length, knownDefects: summary.knownDefects.length,
    diagnostics: summary.diagnostics.length, pendingEvidence: summary.pendingEvidence }));
  if (!execute) return;
  const { checkTestInventory } = await import('./check-test-inventory');
  const resources = await checkTestInventory(root);
  const runnable = gaps.stages.map(stage => ({ ...stage, groups: stage.groups.map(group => group.map(task => ({
    ...task, resource: workflowResource(task.command, resources)
  }))) }));
  const gapPlan = { file: output, sha256: digest(coverage) };
  const verifyInputs = () => {
    const matches = ({ file, sha256 }: FileEvidence) => {
      try { return digest(fs.readFileSync(file)) === sha256; }
      catch { return false; }
    };
    if (!matches(gapPlan) || !summary.knownDefects.every(entry => matches(entry.knownDefect!.comparison))) return '';
    return inputs();
  };
  const report: WorkflowReport = { schemaVersion: 1, pid: process.pid, title: 'Reviewed release gaps only',
    fingerprint: input, planHash: digest(JSON.stringify(runnable)), gapPlan, artifactHash: artifacts,
    candidate: result.candidate, status: 'running', startedAt, preparationSeconds: (performance.now() - started) / 1000,
    tasks: [], stages: [] };
  await runPreparedWorkflow({ root, stages: runnable, report, inputs: verifyInputs, release: true });
  console.log('Gap checks only. Reconcile original failures, full coverage and installed/native receipts independently.');
}

if (import.meta.main) main().catch(error => { console.error(error instanceof Error ? error.message : error); process.exitCode = 1; });
