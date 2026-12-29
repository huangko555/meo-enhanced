# Release acceptance preparation and continuation

These tools support the existing [release acceptance sequence](testing-workflow.md#release-acceptance-sequence).
They do not change release coverage, thresholds, long-run authorization or the
release runner's conservative resume rules. Use them to avoid repeated setup,
unnecessary whole-gate reruns and hand-maintained continuation scripts.

## Record a focused check

For a single base regression **already needed** during development or repair,
run its exact release arguments through the workflow logger. For example:

```shell
bun run acceptance:focused -- scripts/test-document-session.ts
```

Build first for tests that use production assets. The entry selects one
registered base command, including its runtime, environment and resource class.
It rejects extra flags, ambiguous matches, aliases and document supplements.
Keep diagnostic variants separate. Do not run a second copy for the log.

The resulting report under `.local/test-runs` records the starting commit,
local changes, source and environment hashes, artifact hash, both log hashes
and exit status. A passing execution requires unchanged inputs and assets.
This is development evidence only. Verify the actual build provenance, local
edits, installed dependencies, runtimes and external conditions during review.
Continue using the protected entries for long runs and broad regressions.

## Prepare the coverage checklist

```shell
bun run acceptance:evidence -- --baseline=<accepted-commit> --environment=<required-environment> --document=<disposable-rich-document> --report=<previous-report.json> --output=.local/acceptance/coverage.json
```

The planning command does not execute tests. It expands the **current complete release
plan**, retaining every logical occurrence and exact arguments/environment while
grouping identical executions. Choose the formal environment before running its
checks and reuse that identifier with the review. Supply additional `--report=`
arguments for focused formal workflow reports. The output carries changed paths,
historical source candidates, verified log references and coverage dispositions.
Omitting `--document` explicitly omits font/endurance supplements; it cannot
establish full-document or native coverage. Supplemental ad-hoc logs still need
the existing manual evidence review; they are not silently imported as passes.

Add `--development-since=<ISO timestamp with timezone>` to include already
completed quick, targeted and focused reports from this checkout, including failures.
Choose the start of development for this release. Include prior release and
repair reports explicitly with `--report`. Check `reviewSources` for each
report's candidate IDs and `changedPathsByCommit` for the changes since its
own commit. Groups can overlap. Select just one verified source per reused
command. Missing history, local edits at test time and shared dependencies
require separate inspection. Commit identity alone cannot prove what was tested.
No discovery or extra testing runs during development.

Passing logs initially require review. Failed cases require rerun or an explicit
cause/resolution and a verified passing replacement. A changed file list is an
aid to impact review, never automatic unaffected-test inference. Check source
changes since each source report's own candidate, including any intermediate
repair/evidence bridge, rather than assuming every report covers the baseline.

To record reuse, copy the output's `reviewTemplate` to a separate review JSON.
Group case IDs that share the same applicability argument instead of repeating
identical paperwork. A reuse group has this shape:

```json
{
  "snapshot": "<snapshot from coverage.json>",
  "items": [{
    "ids": ["<case-id>", "<another-case-id>"],
    "decision": "reuse",
    "sourceReportHash": "<verified source report hash>",
    "productAndBuild": "Owning code and relevant build inputs checked; describe why applicable",
    "testAndSharedFixtures": "Test and shared driver differences checked",
    "argumentsAndScale": "Document identity, scale and arguments checked",
    "dependenciesAndEnvironment": "Relevant runtime, OS, display and input conditions checked"
  }]
}
```

Use `source: {reportHash, task}` when selecting one exact source task. A group
containing historical failures also needs `failures: [{reportHash, task,
causeAndResolution}]` for each recorded failure. Rerun groups need only IDs and
`decision: "rerun"`; they need no applicability essay.

### Resolve failures and read the summary

The acceptance executor works through `summary.repair` first. Diagnose, repair
and run the affected checks, then supply the new report and record the resolution
alongside the original failure. Continue independent required checks as evidence
becomes available.

Each repair entry lists verified passing candidates in `replacements` and
provides the original failure identifiers in `resolutionTemplate`. A passing
candidate can predate the failure. Check the actual correction and its coverage,
then fill each cause and resolution in the review's `failures` array. Neither
the template nor a later green result resolves a failure automatically.

Use `decision: "blocked"` only when repair attempts have failed to resolve a
formal gate or an actual prerequisite prevents an attempt. Record
`blocker: {reason, attempts: [{action, outcome}], nextAction}`, or use
`prerequisite` in place of attempts when appropriate. Supply `userAction` only
for a concrete operation, authorization or decision that requires the user.
Routine repairs, retries and environment recovery stay with the executor.

For a failure accepted under the [known-defect register](known-defects.md), add
`knownDefect: {id, comparison: {file, sha256}}` to that failure's review entry.
In `causeAndResolution` record how the candidate, scenario, environment, behavior
checks and measurements match the registered limits. The tool verifies the active
registration, original failure logs and comparison file identity. The executor
reviews the contents of the comparison and verifies a passing source for the
other required behavior in that command. Each failure needs its own disposition.

Use `--diagnostic=<environment>=<evidence-file>` for supplemental environmental
probes, including standalone logs and receipts. They appear in
`summary.diagnostics` with hashes and have no effect on required workflow coverage.
The same report may only enter one evidence stream. The summary also carries
`blocked`, `knownDefects` and the count of other required cases awaiting evidence
or review. Resolve those cases and the existing installed/native checks before
concluding coverage is complete.

Repeat the command with `--review=<review.json>` and a **new** output path.
The review binds source, configuration, selected document, actual dependencies,
runtime files, built output, original reports and their logs. The selected test
browser and capture browser are included automatically. Use repeatable
`--runtime=<Code-or-other-executable>` arguments to include native executables.
Changed or missing evidence prevents reuse. This checklist is not a passing
complete-run report or release approval: retain independent completeness review,
installed/native evidence and the final archive identity checks.

### Run reviewed gaps

Build the candidate before planning. Keep the environment and all source
options unchanged. With `--review` and a fresh output path, inspect
`gapPlan` first. It lists all remaining logical positions, including duplicates,
and the distinct command count. Only explicitly reviewed test results leave
the execution plan. Missing and undecided items run. A blocked item prevents
launch. Build, type, architecture and package checks always run.

Use `gapPlan.historicalWork` to prioritize evidence review. It lists the ten
costliest remaining commands with timing evidence and each stage's sampled and
unknown counts. Each sample is the median execution time for an exact command
across verified passing executions in the supplied reports. Queue time, failed
attempts, evidence references and missing timings do not contribute. Repeated
reusable commands count once. Stage sums describe work, not elapsed time or a
deadline. Review product behavior, shared fixtures, dependencies and environment
even for slow commands. Timing cannot authorize reuse.

For authorized release work, repeat with a new output file and both flags:

```shell
bun run acceptance:evidence -- --baseline=<accepted-commit> --environment=<required-environment> --document=<disposable-rich-document> --report=<previous-report.json> --review=<review.json> --output=.local/acceptance/gaps.json --run-gaps --confirm-long-run
```

Use the same development window, extra reports and runtimes as in planning.
The command regenerates the plan from this checkout and checks the review
snapshot. The production build must reproduce the reviewed assets before
dependent tests start. Existing failure collection, resource leases, supplement
prerequisites and final input checks apply. A changed candidate requires a
fresh review. When reuse cannot be established or integration risk requires
full execution, use the [full release entry](testing-workflow.md#long-running-gates).

Keep the same disposable document in planning and execution when supplements
are required. A verified, reviewed workflow font result allows the remaining
endurance checks to share identical base preflights within that gap run.
An old standalone font log still requires separate review. Never convert an
ad-hoc log into a workflow report to obtain deduplication.

Keep the generated checklist and the separate gap report together. The report
links the checklist by hash and covers only executed gaps. Match its task IDs
and commands to the planned positions and verify each remaining position via
its reviewed `selectedSource`. Include the gap report as an additional
`--report` when reviewing repairs. A green gap run cannot close a historical
failure without a cause and verified resolution, resume a full run, or serve
as release approval. Complete the independent coverage and installed-package
review as usual.

## Preflight the existing drivers

```shell
bun run acceptance:preflight
bun run acceptance:native -- --plan=.local/acceptance/native-plan.json --output=.local/acceptance/native-1 --dry-run
```

The first entry runs the existing pointer delivery and mode-readiness contracts,
including negative controls. It does not establish physical Windows input or
delivery in a particular installed Workbench. The native dry run validates the
plan and parses every configured Bun/Node/PowerShell owner before any owner runs.
Prove the actual capabilities needed by the selected native cases separately.

## One native plan and one continuation entry

A plan binds one VSIX and one explicitly selected environment. Keep it under
`.local/`; reuse the already verified native owners instead of cloning another
controller. All paths in the plan are relative to its directory. Example shape:

```json
{
  "schemaVersion": 1,
  "environment": {
    "id": "isolated-current-vscode",
    "launch": "normal",
    "description": "Record actual OS, VS Code, display, language and input method",
    "runtimes": ["<absolute Code.exe path>", "<absolute browser executable>"]
  },
  "artifact": {"file": "<verified.vsix>", "sha256": "<64 lowercase hex characters>"},
  "inputs": ["<disposable document>", "<shared native driver or stable input directory>"],
  "steps": [
    {"id":"install", "kind":"setup", "command":{"runtime":"pwsh", "script":"<existing install owner.ps1>"}, "timeoutSeconds":300, "provides":["installed-vsix"], "receipt":{"file":"result.json"}},
    {"id":"pointer", "kind":"preflight", "command":{"runtime":"bun", "script":"../../scripts/test-native-input-delivery.ts", "args":["--browser-url=http://127.0.0.1:9337", "--heading=<unique disposable heading>", "--selector=<visible target>", "--output={output}/result.json"]}, "timeoutSeconds":30, "dependsOn":["install"], "provides":["target","pointer","observation"], "receipt":{"file":"result.json"}},
    {"id":"resources", "kind":"check", "command":{"runtime":"pwsh", "script":"<existing installed resource owner.ps1>"}, "timeoutSeconds":300, "requires":["target","pointer","observation"], "receipt":{"file":"result.json", "expect":{"documentUnchanged":true}}},
    {"id":"finish", "kind":"cleanup", "command":{"runtime":"pwsh", "script":"<existing owned cleanup.ps1>"}, "timeoutSeconds":120, "receipt":{"file":"result.json", "expect":{"ownedProcessesExited":true}}}
  ]
}
```

Adapt existing wrappers to write their **actual assertion result** below
`MEO_ACCEPTANCE_OUTPUT`, or pass `{output}` to their output argument. The owner
receipt must contain `passed: true`; capability providers also expose
`capabilities: {"<provided-capability>": true}` after proving each capability.
The install owner must verify the installed archive boundary, not merely CLI
exit success. Preserve source, event, geometry, history and OS assertions in
their owning tests. `receipt.expect` checks additional dot-separated fields.
No exit code alone, old receipt or driver fixture establishes native acceptance.

When an owner reuses a disposable workspace, give each command a run-specific
request ID and a fresh nonce. The observer must echo that ID, and the controller
must verify it before accepting the reply. An existing reply file must never
complete a new command. Collect failure diagnostics before cleanup, and resolve
the current document again before an independent owner uses a retained Frame.

`{session}` shares one invocation's setup directory; `{artifact}` supplies the
verified VSIX. `MEO_ACCEPTANCE_RUN_ID` identifies the invocation. Include all
external/shared helper and fixture inputs in `inputs`. Setup and cleanup can
own one VM boot for the whole batch; the coordinator does not manage another VM
or require repeating the full matrix in a VM. Cleanup owners must scope their
processes and files and tolerate partially completed setup.

Select requirements by actual risk. Keyboard scan codes, IME, physical Windows
input, file dialogs and Word need their own proven capabilities when relevant;
pointer CDP evidence cannot satisfy them. Use stable dialog control IDs rather
than English-only captions. Normal and forced-accessibility launches belong to
separate plans/evidence. Performance comparison uses the existing production
shell/readiness helper and the original complete samples, in exclusive time.

After current-task authorization:

```shell
bun run acceptance:native -- --plan=.local/acceptance/native-plan.json --output=.local/acceptance/native-1 --confirm-long-run
```

Execution is serial. Failure blocks only declared dependents/capabilities;
independent owners continue. Cleanup always runs. The single authoritative
`state.json` records run ID, per-owner status, exact log/receipt hashes and input
identity; read it instead of interpreting delayed notifications from old runs.
Keep other browser, performance and native jobs idle during this invocation.
The native lock prevents two instances of this entry; it does not lock arbitrary
commands or other terminal sessions.

During authorized unattended acceptance, a native batch's exit is a stage result,
not the end of the overall task. The acceptance executor reads this checkpoint,
resolves ordinary failures and continues to complete coverage and a verified final
package. Reserve final handoff for completion or a genuine remaining human dependency,
after finishing independent work; see the workflow's continuous-execution contract.

Use a new output directory for continuation:

```shell
bun run acceptance:native -- --plan=.local/acceptance/native-plan.json --output=.local/acceptance/native-2 --resume=.local/acceptance/native-1/state.json --same-environment --dispositions=.local/acceptance/dispositions.json --confirm-long-run
```

Only complete passing check owners with unchanged inputs and verified streams/
receipts are reused. Setup and actual capability probes run again. Interrupted
owners restart from their beginning. Recorded failures require a disposition
file bound to the SHA-256 of the previous `state.json`:

```json
{"reportHash":"<state.json SHA-256>", "failures":[{"id":"<failed-step>", "classification":"driver", "cause":"Observed cause", "correction":"Specific correction and verification"}]}
```

A source/driver/plan/environment change rejects automatic continuation; start
a new session and review old results through the evidence checklist. Preserve
all earlier failed reports. This is separate native checkpointing; it does not
relax `test:release --resume` or retry unexplained failures to green. If an
executor was terminated, verify its recorded process/children and perform owned
cleanup before removing a stale `.local/native-acceptance.lock`.
