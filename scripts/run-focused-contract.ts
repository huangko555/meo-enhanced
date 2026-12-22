import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { changedAcceptancePaths, focusedTitle, prepareEvidenceStages } from './release-acceptance-evidence';
import { commandIdentity, digest, workflowResource, type WorkflowReport, type WorkflowStage } from './test-workflow-execution';
import { artifactFingerprint, hashPaths } from './test-workflow-snapshot';
import { runPreparedWorkflow } from './test-workflow';

// Select one registered leaf, never a shell command or a guarded supplement.
export function focusedStage(stages: WorkflowStage[], args: string[]): WorkflowStage {
  const matches = stages.filter(stage => !stage.requiresPassed && !stage.prerequisite)
    .flatMap(stage => stage.groups.flat()).filter(task => task.reusable
      && !task.command.args.includes('--confirm-long-run') && JSON.stringify(task.command.args) === JSON.stringify(args));
  if (new Set(matches.map(task => commandIdentity(task.command))).size !== 1) {
    throw new Error('Expected one exact registered base test with its original arguments.');
  }
  return { title: focusedTitle, prerequisite: false, maxConcurrency: 1, groups: [[matches[0]!]] };
}

async function runFocused(args: string[]) {
  const started = performance.now(), startedAt = new Date().toISOString(), root = process.cwd();
  const stage = focusedStage(prepareEvidenceStages(root, undefined, process.env.MEO_TEST_CAPTURE_BROWSER?.trim()), args);
  const { checkTestInventory } = await import('./check-test-inventory');
  const task = stage.groups[0]![0]!;
  task.resource = workflowResource(task.command, await checkTestInventory(root));
  // Review material only. Bind local edits, build and environment without
  // running the release dependency scan for each development check.
  const snapshot = () => {
    const candidate = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
    const paths = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z'],
      { encoding: 'utf8' }).split('\0').filter(Boolean);
    const focused = { changedPaths: changedAcceptancePaths(root, candidate),
      sourceHash: hashPaths([...new Set(paths)].map(file => path.resolve(file))),
      environmentHash: digest(JSON.stringify([process.platform, process.arch, Bun.version, process.execPath,
        Object.entries(process.env).sort(([a], [b]) => a.localeCompare(b))])) };
    return { candidate, focused };
  };
  const initial = snapshot();
  const report: WorkflowReport = { schemaVersion: 1, pid: process.pid, title: focusedTitle, ...initial,
    fingerprint: digest(JSON.stringify(initial)), planHash: digest(JSON.stringify([stage])), artifactHash: artifactFingerprint(root),
    status: 'running', startedAt, preparationSeconds: (performance.now() - started) / 1000, tasks: [], stages: [] };
  await runPreparedWorkflow({ root, stages: [stage], report, inputs: () => digest(JSON.stringify(snapshot())), release: false });
}

if (import.meta.main) runFocused(process.argv.slice(2)).catch(error => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
