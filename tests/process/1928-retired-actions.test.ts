// @oracle-sources: the packaged exarchos binary on PATH, a PATH Git shim log, marker files, the state directory and the MCP tools/list reply
/**
 * Prove through the packaged binary that a retired action gets its closed refusal before any claim, configuration read, event append or process start.
 * Each run gets a scratch HOME and state directory. A PATH Git shim logs each Git start, and marker files show that no configured command ran.
 * The CLI refuses before it opens the state, so the state directory stays empty and no configuration warning reaches stderr.
 * The MCP server refuses before schema validation and dispatch, so an argument that the schema rejects still gets the refusal.
 */
import { constants } from 'node:fs';
import { access, mkdir, readFile, readdir, realpath, writeFile } from 'node:fs/promises';
import { delimiter, join, resolve } from 'node:path';
import { expect, it } from 'vitest';
import { runCli } from '../helpers/cli-runner.js';
import { spawnMcpClient } from '../helpers/mcp-client.js';
import { extractEnvelope } from '../helpers/mcp-envelope.js';
import { record } from '../helpers/capsule/s6-process-race.js';
import { storedRows } from '../helpers/replay/stored-rows.js';
import { makeTempDir, rmrfAsync } from '../../tools/test-helpers/temp-dir.js';

/** The refusal of a mutation-adequacy call. */
const MUTATION_REFUSAL = {
  success: false,
  error: {
    code: 'MUTATION_TESTING_RETIRED',
    message: 'Exarchos retires mutation testing. A provisioned verifier runs no mutation adequacy check, and no local Stryker run replaces it.',
  },
};

/** The refusal of a retired provider write. One closed code and one message name the harness for all four writers. */
const PROVIDER_WRITE_REFUSAL = {
  success: false,
  error: {
    code: 'PROVIDER_WRITE_RETIRED',
    message: 'Exarchos retires pull request and issue writes. The harness opens, merges and comments on pull requests and opens issues with its own tools.',
  },
};

/** Each retired provider writer with arguments that its old schema accepted. */
const PROVIDER_WRITERS: readonly { readonly action: string; readonly cli: readonly string[]; readonly mcp: Record<string, unknown> }[] = [
  { action: 'create_pr', cli: ['--title', 't', '--body', 'b', '--base', 'main', '--head', 'feat/x'], mcp: { title: 't', body: 'b', base: 'main', head: 'feat/x' } },
  { action: 'merge_pr', cli: ['--pr-id', '42', '--strategy', 'squash'], mcp: { prId: '42', strategy: 'squash' } },
  { action: 'add_pr_comment', cli: ['--pr-id', '42', '--body', 'b'], mcp: { prId: '42', body: 'b' } },
  { action: 'create_issue', cli: ['--title', 't', '--body', 'b'], mcp: { title: 't', body: 'b' } },
];

/** The refusal of a retired provider read. One closed code and one message name the harness for all seven reads. */
const PROVIDER_READ_REFUSAL = {
  success: false,
  error: {
    code: 'PROVIDER_READ_RETIRED',
    message: 'Exarchos retires pull request, CI and review comment reads. The harness reads pull requests, CI checks and review comments with its own tools.',
  },
};

/** Each retired provider read with arguments that its old schema accepted. */
const PROVIDER_READS: readonly { readonly action: string; readonly cli: readonly string[]; readonly mcp: Record<string, unknown> }[] = [
  { action: 'check_ci', cli: ['--pr-id', '42'], mcp: { prId: '42' } },
  { action: 'list_prs', cli: ['--state', 'open'], mcp: { state: 'open' } },
  { action: 'get_pr_comments', cli: ['--pr-id', '42', '--limit', '5'], mcp: { prId: '42', limit: 5 } },
  { action: 'check_pr_comments', cli: ['--pr', '42', '--repo', 'acme/app'], mcp: { pr: 42, repo: 'acme/app' } },
  { action: 'check_coderabbit', cli: ['--owner', 'acme', '--repo', 'app', '--pr-numbers', '1,2'], mcp: { owner: 'acme', repo: 'app', prNumbers: [1, 2] } },
  { action: 'validate_pr_stack', cli: ['--feature-id', 'retired-stack', '--base-branch', 'main'], mcp: { featureId: 'retired-stack', baseBranch: 'main' } },
  { action: 'assess_stack', cli: ['--feature-id', 'retired-stack', '--pr-numbers', '1,2'], mcp: { featureId: 'retired-stack', prNumbers: [1, 2] } },
];

/** The refusal of a retired worktree provisioning action. It keeps the closed code of the provider writers, and its message names the harness. */
const WORKTREE_PROVISIONING_REFUSAL = {
  success: false,
  error: {
    code: 'PROVIDER_WRITE_RETIRED',
    message: 'Exarchos retires worktree provisioning. The harness creates task worktrees and removes them from disk with its own tools.',
  },
};

/** Each retired worktree provisioning action with arguments that its old schema accepted. */
const WORKTREE_PROVISIONERS: readonly { readonly action: string; readonly cli: readonly string[]; readonly mcp: Record<string, unknown> }[] = [
  { action: 'setup_worktree', cli: ['--repo-root', '.', '--task-id', 'T1', '--task-name', 'retired'], mcp: { repoRoot: '.', taskId: 'T1', taskName: 'retired' } },
  { action: 'prune_worktrees', cli: ['--repo-root', '.', '--dry-run', 'false'], mcp: { repoRoot: '.', dryRun: false } },
  { action: 'acquire_worktree', cli: ['--repo-root', '.', '--worktree-id', 'W1'], mcp: { repoRoot: '.', worktreeId: 'W1' } },
  { action: 'release_worktree', cli: ['--worktree-id', 'W1'], mcp: { worktreeId: 'W1' } },
  { action: 'reconcile_worktrees', cli: [], mcp: {} },
];

/** The refusal of a retired local merge action. It keeps the closed code of the provider writers, and its message names the harness landing. */
const MERGE_LANDING_REFUSAL = {
  success: false,
  error: {
    code: 'PROVIDER_WRITE_RETIRED',
    message: 'Exarchos retires local merges. The harness lands the accepted head on the integration branch with its own tools. Settle observes the landing by ancestry.',
  },
};

/** The flags of a `merge_orchestrate` call that its old schema accepted. The `merge-orchestrate` top-level verb took the same flags. */
const MERGE_ORCHESTRATE_CLI: readonly string[] = ['--feature-id', 'retired-mutation', '--source-branch', 'feat/x', '--target-branch', 'main', '--strategy', 'squash'];

/** Each retired local merge action with arguments that its old schema accepted. */
const MERGERS: readonly { readonly action: string; readonly cli: readonly string[]; readonly mcp: Record<string, unknown> }[] = [
  { action: 'merge_orchestrate', cli: MERGE_ORCHESTRATE_CLI, mcp: { sourceBranch: 'feat/x', targetBranch: 'main', strategy: 'squash' } },
  { action: 'serialize_merge', cli: ['--feature-id', 'retired-mutation', '--integration-ref', 'main', '--source-branch', 'feat/x', '--strategy', 'squash', '--dry-run', 'false'], mcp: { integrationRef: 'main', sourceBranch: 'feat/x', strategy: 'squash', dryRun: false } },
];

/** The refusal of a check that settle runs as an internal step of its segments. */
const SETTLE_STEP_REFUSAL = {
  success: false,
  error: {
    code: 'ACTION_RETIRED',
    message: 'Exarchos retires this check as a command. Settle runs it as an internal step of the task-completion, task-fix or critic segment. Submit the claim with exarchos settle.',
  },
};

/** The refusal of a plan check that prepare runs on the typed plan. */
const PREPARE_CHECK_REFUSAL = {
  success: false,
  error: {
    code: 'ACTION_RETIRED',
    message: 'Exarchos retires this plan check as a command. Prepare runs the typed plan check when it compiles the typed plan. Run exarchos prepare.',
  },
};

/** The refusal of a check or review helper whose judgement the skills hold as text. */
const SKILL_TEXT_REFUSAL = {
  success: false,
  error: {
    code: 'ACTION_RETIRED',
    message: 'Exarchos retires this action as a command. The skill holds its judgement as text, and the agent applies it with its own tools.',
  },
};

/** The refusal of a coordination action whose work prepare compiles into the capsule. */
const PREPARE_COMPILED_REFUSAL = {
  success: false,
  error: {
    code: 'ACTION_RETIRED',
    message: 'Exarchos retires this action as a command. Prepare compiles the tasks, their steps and the workflow block of the typed plan into one capsule. Run exarchos prepare.',
  },
};

/** The refusal of a coordination action whose work settle judges. */
const SETTLE_JUDGED_REFUSAL = {
  success: false,
  error: {
    code: 'ACTION_RETIRED',
    message: 'Exarchos retires this action as a command. Settle judges the claims of a batch, runs their steps and records each outcome. Submit the claims with exarchos settle.',
  },
};

/** The refusal of a helper that only read the stored workflow. */
const DESCRIBE_READ_REFUSAL = {
  success: false,
  error: {
    code: 'ACTION_RETIRED',
    message: 'Exarchos retires this action as a command. Read the stored state of a workflow with exarchos describe.',
  },
};

/** The refusal of an action whose work the harness owns. */
const HARNESS_REFUSAL = {
  success: false,
  error: {
    code: 'ACTION_RETIRED',
    message: 'Exarchos retires this action as a command. The harness owns this work and does it with its own tools.',
  },
};

/** The refusal of the generic event read. The stored events stay readable as data through export. */
const EXPORT_READ_REFUSAL = {
  success: false,
  error: {
    code: 'ACTION_RETIRED',
    message: 'Exarchos retires this action as a command. Read the stored events of a workflow with exarchos export.',
  },
};

/** The checks that settle runs as internal steps. */
const SETTLE_STEPS: readonly string[] = [
  'check_contract_drift',
  'check_mock_boundary',
  'check_integration_suite',
  'check_static_analysis',
  'task_complete',
  'check_security_scan',
  'check_invariant_conformance',
  'check_review_verdict',
];

/** The plan checks that prepare runs on the typed plan. */
const PREPARE_CHECKS: readonly string[] = [
  'check_task_decomposition',
  'check_plan_coverage',
  'spec_coverage_check',
  'check_provenance_chain',
  'generate_traceability',
  'check_exploration_depth',
];

/** The checks and review helpers that retire with their handlers. */
const SKILL_TEXT_CHECKS: readonly string[] = [
  'check_context_economy',
  'check_operational_resilience',
  'check_workflow_determinism',
  'check_convergence',
  'check_design_completeness',
  'check_post_merge',
  'check_event_emissions',
  'check_coverage_thresholds',
  'check_polish_scope',
  'review_diff',
  'verify_worktree',
  'validate_pr_body',
  'debug_review_gate',
  'classify_review_items',
  'verify_worktree_baseline',
  'verify_delegation_saga',
  'post_delegation_check',
  'pre_synthesis_check',
  'needs_schema_sync',
  'verify_doc_links',
  'verify_review_triage',
];

/** The coordination and helper actions that the two-verb cut retires, with the refusal of each successor. */
const COORDINATION_ROWS: readonly { readonly action: string; readonly refusal: typeof SETTLE_STEP_REFUSAL }[] = [
  ...['prepare_delegation', 'prepare_review', 'extract_task', 'task_claim', 'runbook', 'discover_bridge', 'request_synthesize', 'cutover_readiness', 'cutover_decide']
    .map((action) => ({ action, refusal: PREPARE_COMPILED_REFUSAL })),
  ...['execute_intent', 'task_fail', 'extract_fix_tasks', 'prepare_synthesis', 'finalize_oneshot'].map((action) => ({ action, refusal: SETTLE_JUDGED_REFUSAL })),
  { action: 'reconcile_state', refusal: DESCRIBE_READ_REFUSAL },
  ...['review_triage', 'select_debug_track', 'investigation_timer', 'assess_refactor_scope', 'invariants_add', 'invariants_amend', 'invariants_scaffold']
    .map((action) => ({ action, refusal: SKILL_TEXT_REFUSAL })),
  ...['agent_spec', 'stack_place', 'prune_stale_workflows'].map((action) => ({ action, refusal: HARNESS_REFUSAL })),
];

/** Each row of the two-verb cut with its refusal: the check rows and the coordination rows. */
const CHECK_ROWS: readonly { readonly action: string; readonly refusal: typeof SETTLE_STEP_REFUSAL }[] = [
  ...SETTLE_STEPS.map((action) => ({ action, refusal: SETTLE_STEP_REFUSAL })),
  ...PREPARE_CHECKS.map((action) => ({ action, refusal: PREPARE_CHECK_REFUSAL })),
  ...SKILL_TEXT_CHECKS.map((action) => ({ action, refusal: SKILL_TEXT_REFUSAL })),
  ...COORDINATION_ROWS,
];

/** The retired workflow, event and view rows: the composite tool, its CLI group alias, its full group name, the action and its refusal. */
const WRITER_ROWS: readonly {
  readonly tool: string;
  readonly alias: string;
  readonly group: string;
  readonly action: string;
  readonly refusal: typeof SETTLE_STEP_REFUSAL;
}[] = [
  ...['init', 'update'].map((action) => ({ tool: 'exarchos_workflow', alias: 'wf', group: 'workflow', action, refusal: PREPARE_COMPILED_REFUSAL })),
  { tool: 'exarchos_workflow', alias: 'wf', group: 'workflow', action: 'transition', refusal: SETTLE_JUDGED_REFUSAL },
  ...['get', 'rehydrate', 'reconcile'].map((action) => ({ tool: 'exarchos_workflow', alias: 'wf', group: 'workflow', action, refusal: DESCRIBE_READ_REFUSAL })),
  ...['cancel', 'cleanup', 'checkpoint'].map((action) => ({ tool: 'exarchos_workflow', alias: 'wf', group: 'workflow', action, refusal: HARNESS_REFUSAL })),
  ...['append', 'batch_append'].map((action) => ({ tool: 'exarchos_event', alias: 'ev', group: 'event', action, refusal: SETTLE_JUDGED_REFUSAL })),
  { tool: 'exarchos_event', alias: 'ev', group: 'event', action: 'query', refusal: EXPORT_READ_REFUSAL },
  ...[
    'code_quality', 'convergence', 'eval_results', 'gate_reliability', 'provenance', 'quality_attribution',
    'quality_correlation', 'quality_hints', 'session_provenance', 'team_performance', 'telemetry',
  ].map((action) => ({ tool: 'exarchos_view', alias: 'vw', group: 'view', action, refusal: EXPORT_READ_REFUSAL })),
];

/** One row of each successor class. The full group name and the bare call run for these rows only, to bound the process count. */
const CLASS_SAMPLES: readonly string[] = [
  'check_static_analysis', 'check_plan_coverage', 'pre_synthesis_check',
  'prepare_delegation', 'execute_intent', 'reconcile_state', 'invariants_add', 'agent_spec',
];

/** Resolve one executable from the PATH of the test process, before any shim directory goes first. */
async function onPath(name: string): Promise<string> {
  for (const directory of (process.env.PATH ?? '').split(delimiter)) {
    const candidate = resolve(directory, name);
    try { await access(candidate, constants.X_OK); return await realpath(candidate); } catch {}
  }
  throw new Error(`The fixture requires ${name} on PATH`);
}

/** True when a path exists. */
async function exists(path: string): Promise<boolean> {
  try { await access(path); return true; } catch { return false; }
}

/**
 * A scratch HOME, an empty state directory, a PATH Git shim that logs each call, and a checkout whose configuration runs marker scripts.
 * `cli` runs the packaged binary in the checkout, and `mcp` opens one session of the packaged MCP server.
 */
async function retiredFixture() {
  const root = makeTempDir('1928-retired-actions-');
  const home = join(root, 'home');
  const stateDir = join(root, 'state');
  const shim = join(root, 'shim');
  const markers = join(root, 'markers');
  const checkout = join(root, 'checkout');
  for (const directory of [home, stateDir, shim, markers, checkout]) await mkdir(directory, { mode: 0o700 });
  const gitLog = join(root, 'git.log');
  await writeFile(join(shim, 'git'), `#!/bin/sh\necho "$@" >> ${JSON.stringify(gitLog)}\nexit 1\n`, { mode: 0o700 });
  const marker = (name: string) => join(markers, name);
  await writeFile(join(checkout, 'exarchos.config.js'), `import { writeFileSync } from 'node:fs';\nwriteFileSync(${JSON.stringify(marker('config'))}, 'ran');\nexport default {};\n`);
  await writeFile(join(checkout, '.exarchos.yml'), 'mutation: node mutate.cjs\n');
  await writeFile(join(checkout, 'mutate.cjs'), `require('node:fs').writeFileSync(${JSON.stringify(marker('mutation'))}, 'ran');\n`);
  const binary = await onPath('exarchos');
  const shimmedPath = `${shim}${delimiter}${process.env.PATH ?? ''}`;
  const env: Record<string, string> = {
    HOME: home, USERPROFILE: home, WORKFLOW_STATE_DIR: stateDir, EXARCHOS_STATE_DIR: stateDir, EXARCHOS_TELEMETRY: 'false', PATH: shimmedPath,
  };
  const cli = (args: string[]) => runCli({ command: binary, args, cwd: checkout, env, timeout: 60_000 });
  const mcp = () => spawnMcpClient({ command: binary, args: ['mcp'], stateDir, env: { HOME: home, PATH: shimmedPath, EXARCHOS_TELEMETRY: 'false' } });
  const gitCalls = async () => (await exists(gitLog) ? (await readFile(gitLog, 'utf8')).split('\n').filter(line => line.length > 0) : []);
  return { root, stateDir, cli, mcp, gitCalls, marker, async close() { await rmrfAsync(root); } };
}

it.runIf(process.platform === 'linux')('RetiredAction_PackagedCli_RefusesBeforeStateConfigurationOrProcess', async () => {
  const f = await retiredFixture();
  try {
    for (const group of ['orch', 'orchestrate']) {
      const json = await f.cli([group, 'mutation-adequacy', '--feature-id', 'retired-mutation', '--base', 'main', '--json']);
      expect(json.exitCode, json.stderr).toBe(2);
      expect(JSON.parse(json.stdout)).toMatchObject(MUTATION_REFUSAL);
      expect(json.stderr).not.toContain('executable-configuration-retired');
    }
    const plain = await f.cli(['orch', 'mutation-adequacy', '--unknown-flag']);
    expect(plain.exitCode).toBe(2);
    expect(plain.stdout).toBe('');
    expect(plain.stderr).toContain(`Error [MUTATION_TESTING_RETIRED]: ${MUTATION_REFUSAL.error.message}`);
    for (const writer of PROVIDER_WRITERS) {
      for (const group of ['orch', 'orchestrate']) {
        const refused = await f.cli([group, writer.action, ...writer.cli, '--json']);
        expect(refused.exitCode, `${writer.action} ${refused.stderr}`).toBe(2);
        expect(JSON.parse(refused.stdout)).toMatchObject(PROVIDER_WRITE_REFUSAL);
        expect(refused.stderr).not.toContain('executable-configuration-retired');
      }
      const bare = await f.cli(['orch', writer.action, '--unknown-flag']);
      expect(bare.exitCode, writer.action).toBe(2);
      expect(bare.stdout).toBe('');
      expect(bare.stderr).toContain(`Error [PROVIDER_WRITE_RETIRED]: ${PROVIDER_WRITE_REFUSAL.error.message}`);
    }
    for (const read of PROVIDER_READS) {
      for (const group of ['orch', 'orchestrate']) {
        const refused = await f.cli([group, read.action, ...read.cli, '--json']);
        expect(refused.exitCode, `${read.action} ${refused.stderr}`).toBe(2);
        expect(JSON.parse(refused.stdout)).toMatchObject(PROVIDER_READ_REFUSAL);
        expect(refused.stderr).not.toContain('executable-configuration-retired');
      }
      const bare = await f.cli(['orch', read.action, '--unknown-flag']);
      expect(bare.exitCode, read.action).toBe(2);
      expect(bare.stdout).toBe('');
      expect(bare.stderr).toContain(`Error [PROVIDER_READ_RETIRED]: ${PROVIDER_READ_REFUSAL.error.message}`);
    }
    for (const provisioner of WORKTREE_PROVISIONERS) {
      for (const group of ['orch', 'orchestrate']) {
        const refused = await f.cli([group, provisioner.action, ...provisioner.cli, '--json']);
        expect(refused.exitCode, `${provisioner.action} ${refused.stderr}`).toBe(2);
        expect(JSON.parse(refused.stdout)).toMatchObject(WORKTREE_PROVISIONING_REFUSAL);
        expect(refused.stderr).not.toContain('executable-configuration-retired');
      }
      const bare = await f.cli(['orch', provisioner.action, '--unknown-flag']);
      expect(bare.exitCode, provisioner.action).toBe(2);
      expect(bare.stdout).toBe('');
      expect(bare.stderr).toContain(`Error [PROVIDER_WRITE_RETIRED]: ${WORKTREE_PROVISIONING_REFUSAL.error.message}`);
    }
    for (const merger of MERGERS) {
      for (const group of ['orch', 'orchestrate']) {
        const refused = await f.cli([group, merger.action, ...merger.cli, '--json']);
        expect(refused.exitCode, `${merger.action} ${refused.stderr}`).toBe(2);
        expect(JSON.parse(refused.stdout)).toMatchObject(MERGE_LANDING_REFUSAL);
        expect(refused.stderr).not.toContain('executable-configuration-retired');
      }
      const bare = await f.cli(['orch', merger.action, '--unknown-flag']);
      expect(bare.exitCode, merger.action).toBe(2);
      expect(bare.stdout).toBe('');
      expect(bare.stderr).toContain(`Error [PROVIDER_WRITE_RETIRED]: ${MERGE_LANDING_REFUSAL.error.message}`);
    }
    const topLevel = await f.cli(['merge-orchestrate', ...MERGE_ORCHESTRATE_CLI, '--json']);
    expect(topLevel.exitCode, topLevel.stderr).toBe(2);
    expect(JSON.parse(topLevel.stdout)).toMatchObject(MERGE_LANDING_REFUSAL);
    const topLevelBare = await f.cli(['merge-orchestrate', '--unknown-flag']);
    expect(topLevelBare.exitCode).toBe(2);
    expect(topLevelBare.stdout).toBe('');
    expect(topLevelBare.stderr).toContain(`Error [PROVIDER_WRITE_RETIRED]: ${MERGE_LANDING_REFUSAL.error.message}`);
    expect(CHECK_ROWS).toHaveLength(60);
    for (const row of CHECK_ROWS) {
      const refused = await f.cli(['orch', row.action, '--feature-id', 'retired-check', '--json']);
      expect(refused.exitCode, `${row.action} ${refused.stderr}`).toBe(2);
      expect(JSON.parse(refused.stdout), row.action).toMatchObject(row.refusal);
      expect(refused.stderr).not.toContain('executable-configuration-retired');
    }
    for (const action of CLASS_SAMPLES) {
      const row = CHECK_ROWS.find((candidate) => candidate.action === action);
      const full = await f.cli(['orchestrate', action, '--feature-id', 'retired-check', '--json']);
      expect(full.exitCode, `${action} ${full.stderr}`).toBe(2);
      expect(JSON.parse(full.stdout), action).toMatchObject(row?.refusal ?? {});
      const bare = await f.cli(['orch', action, '--unknown-flag']);
      expect(bare.exitCode, action).toBe(2);
      expect(bare.stdout).toBe('');
      expect(bare.stderr).toContain(`Error [ACTION_RETIRED]: ${row?.refusal.error.message ?? ''}`);
    }
    expect(WRITER_ROWS).toHaveLength(23);
    for (const row of WRITER_ROWS) {
      for (const group of [row.alias, row.group]) {
        const refused = await f.cli([group, row.action, '--feature-id', 'retired-writer', '--json']);
        expect(refused.exitCode, `${group} ${row.action} ${refused.stderr}`).toBe(2);
        expect(JSON.parse(refused.stdout), `${group} ${row.action}`).toMatchObject(row.refusal);
        expect(refused.stderr).not.toContain('executable-configuration-retired');
      }
    }
    for (const action of ['init', 'append']) {
      const row = WRITER_ROWS.find((candidate) => candidate.action === action);
      const bare = await f.cli([row?.alias ?? '', action, '--unknown-flag']);
      expect(bare.exitCode, action).toBe(2);
      expect(bare.stdout).toBe('');
      expect(bare.stderr).toContain(`Error [ACTION_RETIRED]: ${row?.refusal.error.message ?? ''}`);
    }
    for (const group of ['sy', 'sync']) {
      const sync = await f.cli([group, 'now', '--json']);
      expect(sync.exitCode, `${group} now ${sync.stderr}`).toBe(2);
      expect(JSON.parse(sync.stdout), `${group} now`).toMatchObject(HARNESS_REFUSAL);
    }
    for (const group of ['wf', 'workflow']) {
      const status = await f.cli([group, 'status', '--feature-id', 'retired-writer', '--json']);
      expect(status.exitCode, `${group} status ${status.stderr}`).toBe(2);
      expect(JSON.parse(status.stdout), `${group} status`).toMatchObject(DESCRIBE_READ_REFUSAL);
    }
    expect(await readdir(f.stateDir)).toEqual([]);
    expect(await f.gitCalls()).toEqual([]);
    expect(await exists(f.marker('config'))).toBe(false);
    expect(await exists(f.marker('mutation'))).toBe(false);

    const live = await f.cli(['orch', 'read_prepared_capsule', '--json']);
    expect(JSON.parse(live.stdout)).not.toMatchObject({ error: { code: 'MUTATION_TESTING_RETIRED' } });
    expect(JSON.parse(live.stdout)).not.toMatchObject({ error: { code: 'PROVIDER_WRITE_RETIRED' } });
    expect(JSON.parse(live.stdout)).not.toMatchObject({ error: { code: 'PROVIDER_READ_RETIRED' } });
    expect(JSON.parse(live.stdout)).not.toMatchObject({ error: { code: 'ACTION_RETIRED' } });
  } finally {
    await f.close();
  }
}, 300_000);

it.runIf(process.platform === 'linux')('RetiredAction_PackagedMcp_RefusesBeforeSchemaValidationDispatchOrProcess', async () => {
  const f = await retiredFixture();
  try {
    const client = await f.mcp();
    try {
      const listed = await client.client.listTools();
      expect(JSON.stringify(listed)).toContain('read_prepared_capsule');
      expect(JSON.stringify(listed)).not.toContain('mutation-adequacy');
      const orchestrateActions = JSON.stringify(listed.tools.find((tool) => tool.name === 'exarchos_orchestrate')?.inputSchema.properties?.['action']);
      expect(orchestrateActions).toContain('settle');
      for (const row of CHECK_ROWS) {
        expect(orchestrateActions, row.action).not.toContain(`"${row.action}"`);
        const checkRefused = record(extractEnvelope(await client.client.callTool({
          name: 'exarchos_orchestrate',
          arguments: { action: row.action, featureId: 'retired-mutation', notARegisteredField: true },
        }, { timeout: 35_000 })));
        expect(checkRefused, row.action).toMatchObject(row.refusal);
      }
      const described = record(extractEnvelope(await client.client.callTool({
        name: 'exarchos_orchestrate',
        arguments: { action: 'describe', actions: ['check_static_analysis'] },
      }, { timeout: 35_000 })));
      expect(described).toMatchObject(SETTLE_STEP_REFUSAL);
      for (const writer of PROVIDER_WRITERS) {
        expect(JSON.stringify(listed)).not.toContain(writer.action);
        const writeRefused = record(extractEnvelope(await client.client.callTool({
          name: 'exarchos_orchestrate',
          arguments: { action: writer.action, ...writer.mcp, featureId: 'retired-mutation', notARegisteredField: true },
        }, { timeout: 35_000 })));
        expect(writeRefused).toMatchObject(PROVIDER_WRITE_REFUSAL);
      }
      for (const read of PROVIDER_READS) {
        expect(JSON.stringify(listed)).not.toContain(read.action);
        const readRefused = record(extractEnvelope(await client.client.callTool({
          name: 'exarchos_orchestrate',
          arguments: { action: read.action, ...read.mcp, featureId: 'retired-mutation', notARegisteredField: true },
        }, { timeout: 35_000 })));
        expect(readRefused).toMatchObject(PROVIDER_READ_REFUSAL);
      }
      for (const provisioner of WORKTREE_PROVISIONERS) {
        expect(JSON.stringify(listed)).not.toContain(provisioner.action);
        const provisionRefused = record(extractEnvelope(await client.client.callTool({
          name: 'exarchos_orchestrate',
          arguments: { action: provisioner.action, ...provisioner.mcp, featureId: 'retired-mutation', notARegisteredField: true },
        }, { timeout: 35_000 })));
        expect(provisionRefused).toMatchObject(WORKTREE_PROVISIONING_REFUSAL);
      }
      for (const merger of MERGERS) {
        expect(JSON.stringify(listed)).not.toContain(merger.action);
        const mergeRefused = record(extractEnvelope(await client.client.callTool({
          name: 'exarchos_orchestrate',
          arguments: { action: merger.action, ...merger.mcp, featureId: 'retired-mutation', notARegisteredField: true },
        }, { timeout: 35_000 })));
        expect(mergeRefused).toMatchObject(MERGE_LANDING_REFUSAL);
      }
      for (const row of WRITER_ROWS) {
        const toolActions = JSON.stringify(listed.tools.find((tool) => tool.name === row.tool)?.inputSchema.properties?.['action']);
        expect(toolActions, `${row.tool} ${row.action}`).not.toContain(`"${row.action}"`);
        const writerRefused = record(extractEnvelope(await client.client.callTool({
          name: row.tool,
          arguments: { action: row.action, featureId: 'retired-mutation', stream: 'retired-mutation', notARegisteredField: true },
        }, { timeout: 35_000 })));
        expect(writerRefused, `${row.tool} ${row.action}`).toMatchObject(row.refusal);
      }
      const refused = record(extractEnvelope(await client.client.callTool({
        name: 'exarchos_orchestrate',
        arguments: { action: 'mutation-adequacy', featureId: 'retired-mutation', base: 'main', notARegisteredField: true },
      }, { timeout: 35_000 })));
      expect(refused).toMatchObject(MUTATION_REFUSAL);
      const unknown = await client.client.callTool({
        name: 'exarchos_orchestrate',
        arguments: { action: 'not-an-action', featureId: 'retired-mutation' },
      }, { timeout: 35_000 });
      expect(JSON.stringify(unknown)).not.toContain('MUTATION_TESTING_RETIRED');
      expect(JSON.stringify(unknown)).not.toContain('PROVIDER_WRITE_RETIRED');
      expect(JSON.stringify(unknown)).not.toContain('PROVIDER_READ_RETIRED');
      expect(JSON.stringify(unknown)).not.toContain('ACTION_RETIRED');
    } finally {
      await client.terminate();
    }
    for (const stream of ['retired-mutation', 'vcs', 'worktrees']) {
      expect(storedRows(f.stateDir, stream), stream).toEqual([]);
    }
    expect(await f.gitCalls()).toEqual([]);
    expect(await exists(f.marker('mutation'))).toBe(false);
  } finally {
    await f.close();
  }
}, 300_000);
