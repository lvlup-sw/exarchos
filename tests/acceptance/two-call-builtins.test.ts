// @oracle-sources: real Git merges on the integration branch observed by the constrained observer, the local check executor that runs the suite at the observed tip, the trees of the claimed document heads, and the stored stream rows folded by the workflow-state projection
/**
 * Every built-in workflow runs with two Exarchos calls: prepare, then settle. Prepare compiles compiler 10 by default.
 * The typed plan states the track and the synthesis policy in its workflow block, and bootstrap walks the prefix to the first stage.
 * The harness lands each task on the integration ref and commits each document. One settle judges every stage and walks to completed.
 * The refusal cases show a plan that prepare refuses: the synthesis policy on-request and a missing prefix fact.
 */
import { createHash } from 'node:crypto';
import { realpathSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ExarchosCapsuleV1Schema, type ExarchosCapsuleV1 } from '../../src/contract/capsule/exarchos-capsule.js';
import { EventStore } from '../../src/events/store.js';
import { WorkflowPreparedData } from '../../src/events/schemas.js';
import { foldWorkflowState } from '../../src/projections/guard-input/fold.js';
import { ACTION_HANDLERS } from '../../src/verbs/composite.js';
import { productionExecuteDeps } from '../../src/verbs/execute/executor.js';
import { handlePrepare } from '../../src/verbs/prepare/handler.js';
import { PreparedCapsuleReceiptData } from '../../src/verbs/prepare/schemas.js';
import { handleSettle } from '../../src/verbs/settle/handler.js';
import { BUILT_IN_WORKFLOW_TYPES } from '../../src/workflow/definitions/built-in.js';
import { makeTempDir, rmrfAsync } from '../../tools/test-helpers/temp-dir.js';
import { execFileAsync } from '../../tools/test-helpers/spawn.js';
import { runAsTrustedCaller } from '../../tools/test-helpers/trusted-context.js';
import { scopedRepository } from '../helpers/scoped-repository.js';
import { approvedProfileDigest, task } from '../helpers/capsule/prepared-authority.js';
import { releaseCheckDefinition } from '../helpers/definitions/user-definition.js';
import type { DispatchContext } from '../../src/dispatch/core/dispatch.js';
import { deriveMcpCallerIdentity } from '../../src/dispatch/caller-identity.js';
import { createInMemoryResolver } from '../../src/workflow/capabilities/resolver.js';

const cleanup: (() => Promise<void> | void)[] = [];

afterEach(async () => {
  for (const close of cleanup.splice(0).reverse()) await close();
});

/** The dispatch context of the fixture: a trusted caller with the capabilities that prepare, settle and the segment leaves need. */
function fixtureWiring(stateDir: string, eventStore: EventStore): DispatchContext {
  return { stateDir, eventStore, enableTelemetry: true, callerIdentity: deriveMcpCallerIdentity({ sessionId: 'two-call-builtins' }),
    capabilityResolver: createInMemoryResolver(['fs:read', 'fs:write', 'shell:exec', 'isolation:worktree', 'mcp:exarchos', 'admission:issue-gate-evidence']) };
}

/** The canonical path of the Git executable of the fixture. */
const GIT = realpathSync((await execFileAsync('which', ['git'])).trim());

/** The Git identity of each fixture commit. */
const IDENTITY = { GIT_AUTHOR_NAME: 'Fixture', GIT_AUTHOR_EMAIL: 'fixture@example.invalid', GIT_COMMITTER_NAME: 'Fixture', GIT_COMMITTER_EMAIL: 'fixture@example.invalid' };

/** Run one Git command in a tree and return its trimmed output. */
async function git(tree: string, ...args: string[]): Promise<string> {
  return (await execFileAsync(GIT, ['-C', tree, ...args], { env: { ...process.env, ...IDENTITY } })).trim();
}

/**
 * The checkout config of the fixture: a static-analysis command, a test probe and a resolved integration suite.
 * It sets no gate severity, so every case prepares under the shipped severity defaults.
 */
const CONFIG = JSON.stringify({
  verification: { staticAnalysis: { lint: 'node command.cjs static' },
  tests: { globs: ['tests/**/*.test.cjs'], probe: { command: 'node command.cjs probe', files: 'as-arguments', failureExitCodes: [1] } },
  integration: { command: 'node command.cjs integration' } } });

/** The command of the fixture. Every check passes. */
const COMMAND = "process.exit(0);\n";

/** One case of the table: the workflow type, the workflow block, the task ids, and the claims that one settle carries. */
interface BuiltInCase {
  readonly name: string;
  readonly workflowType: string;
  readonly workflow?: Record<string, unknown>;
  /** The refactor terms of the bootstrap intent. They supply the track when the plan has no workflow block. */
  readonly refactor?: { readonly track: 'overhaul'; readonly scopeAssessment: string };
  readonly tasks: readonly string[];
  readonly entry: string;
  readonly stages: readonly string[];
  readonly critic?: string;
  readonly documents?: readonly { readonly stageId: string; readonly paths: readonly string[] }[];
  readonly path: readonly string[];
  readonly facts: Readonly<Record<string, unknown>>;
}

/** The unified design record of a case: one requirement, the tasks and the optional workflow block. */
function recordText(tasks: readonly string[], workflow?: Record<string, unknown>): string {
  const plan = { version: 1, ...(workflow === undefined ? {} : { workflow }), requirements: ['DR-1'],
    tasks: tasks.map(id => task(id, { files: [`src/${id}.cjs`], testFiles: [`tests/${id}.test.cjs`] })) };
  return `## Design & Rationale\n### DR-1: Requirement\nKeep all work.\n## Tasks\n\`\`\`exarchos-plan-v1\n${JSON.stringify(plan)}\n\`\`\`\n`;
}

/** Prepare one typed plan of a case with the default compiler, in a fresh repository and store. */
async function preparedCase(workflowType: string, tasks: readonly string[], workflow?: Record<string, unknown>, refactor?: BuiltInCase['refactor'],
  files: Readonly<Record<string, string>> = {}) {
  const text = recordText(tasks, workflow);
  const repo = await scopedRepository({ integrationBranch: 'integration', files: { 'design.md': text, 'command.cjs': COMMAND, '.exarchos.yml': CONFIG, ...files } });
  cleanup.push(() => rmrfAsync(repo.root));
  const stateDir = makeTempDir('two-call-builtins-');
  const events = new EventStore(stateDir); await events.initialize();
  cleanup.push(async () => { events.close(); await rmrfAsync(stateDir); });
  const stream = `two-call-${workflowType}`;
  const args = { featureId: stream, repoRoot: repo.checkout, intent: { mode: 'bootstrap', workflowType, baseRef: 'integration', designRef: 'design.md',
    ...(refactor === undefined ? {} : { refactor }),
    approval: { decision: 'approved', verificationProfileDigest: approvedProfileDigest(repo.checkout), designDigest: createHash('sha256').update(text).digest('hex') } } };
  const call = () => runAsTrustedCaller(stateDir, () => handlePrepare(args, stateDir, fixtureWiring(stateDir, events), { catalogInvariants: () => [] }));
  const prepared = await call();
  return { repo, stateDir, events, stream, prepared, replay: call };
}

/**
 * Prepares a typed plan in compile mode on a stream that a start row and a state patch recorded, with the default compiler.
 * The patch holds the stream facts of the case, and the integration branch unless the case leaves it out.
 */
async function compiledCase(
  workflowType: string, initialPhase: string, workflow: Record<string, unknown>, patch: Record<string, unknown>,
  options: { readonly recordedBranch?: boolean; readonly replay?: boolean } = {},
) {
  const text = recordText(['change'], workflow);
  const repo = await scopedRepository({ integrationBranch: 'integration', files: { 'design.md': text, 'command.cjs': COMMAND, '.exarchos.yml': CONFIG } });
  cleanup.push(() => rmrfAsync(repo.root));
  const stateDir = makeTempDir('two-call-builtins-');
  const events = new EventStore(stateDir); await events.initialize();
  cleanup.push(async () => { events.close(); await rmrfAsync(stateDir); });
  const stream = `compiled-${workflowType}`;
  await events.append(stream, { type: 'workflow.started', schemaVersion: '1.1', data: { featureId: stream, workflowType, initialPhase } });
  const recorded = { ...(options.recordedBranch !== false ? { 'synthesis.integrationBranch': 'integration' } : {}), ...patch };
  if (Object.keys(recorded).length > 0) await events.append(stream, { type: 'state.patched', data: { patch: recorded } });
  const args = { featureId: stream, repoRoot: repo.checkout, intent: { mode: 'compile', designRef: 'design.md', baseRef: 'integration',
    approval: { decision: 'approved', verificationProfileDigest: approvedProfileDigest(repo.checkout), designDigest: createHash('sha256').update(text).digest('hex') } } };
  const prepare = () => runAsTrustedCaller(stateDir,
    () => handlePrepare(args, stateDir, fixtureWiring(stateDir, events), { catalogInvariants: () => [] }));
  const prepared = await prepare();
  if (options.replay === true) {
    expect(prepared.success, JSON.stringify(prepared)).toBe(true);
    expect(await prepare()).toEqual(prepared);
    expect(await events.query(stream, { type: 'workflow.prepared' })).toHaveLength(1);
  }
  return prepared;
}

/** The settle hops of a stream, in order, as `from->to`. */
function settleHops(rows: readonly { readonly type: string; readonly data?: unknown }[]): string[] {
  return rows.flatMap(row => {
    if (row.type !== 'workflow.transition' || typeof row.data !== 'object' || row.data === null) return [];
    const data: Record<string, unknown> = { ...row.data };
    return data.trigger === 'settle' ? [`${String(data.from)}->${String(data.to)}`] : [];
  });
}

/** The value of a dotted path of a folded state. */
function valueAt(state: unknown, path: string): unknown {
  return path.split('.').reduce<unknown>((value, key) => typeof value === 'object' && value !== null ? (value as Record<string, unknown>)[key] : undefined, state);
}

/** The capsule that the bootstrap prepare of a case recorded. The capsule is of compiler 10. */
async function preparedCapsuleOf(prepared: Awaited<ReturnType<typeof preparedCase>>): Promise<ExarchosCapsuleV1> {
  expect(prepared.prepared.success, JSON.stringify(prepared.prepared)).toBe(true);
  const { events, stream } = prepared;
  const record = WorkflowPreparedData.parse((await events.query(stream)).find(row => row.type === 'workflow.prepared')?.data);
  const receipt = PreparedCapsuleReceiptData.parse(events.getAppender().ensureSqliteBackendSync().lookupOperationClaim(record.operationId)?.result);
  const capsule = ExarchosCapsuleV1Schema.parse(receipt.capsule);
  expect(capsule.provenance.compilerVersion).toBe('exarchos-prepare-10');
  return capsule;
}

/** A completed review reports every audit invariant of its critic stage. */
function approvedCritic(capsule: ExarchosCapsuleV1, stageId: string, reviewedTip: string) {
  const stage = capsule.graph.stages?.find(candidate => candidate.kind === 'critic' && candidate.stageId === stageId);
  const auditIds = stage?.kind === 'critic' ? stage.reviewContext.auditInvariantIds ?? [] : [];
  const dimensionResults = Object.fromEntries(auditIds.map(id => [id, { passed: true, findingCount: 0 }]));
  return { stageId, reviewedTip, high: 0, medium: 0, low: 0, dimensionResults };
}

/**
 * Lands each task of the capsule on the integration ref, commits each document of the case, and settles every claim in one batch.
 * The critic claim and the document claims name the tip after the last commit.
 */
async function settleEveryClaim(prepared: Awaited<ReturnType<typeof preparedCase>>, capsule: ExarchosCapsuleV1, entry: BuiltInCase) {
  const { repo, stateDir, events, stream } = prepared;
  const scope = capsule.settlementContract.scope;
  if (scope === undefined) throw new Error('The prepared capsule lacks its scope');
  const trees = new Map<string, string>();
  for (const id of capsule.graph.tasks.map(item => item.taskId)) {
    trees.set(id, await repo.worktreeFor(id));
    await repo.commitIn(id, { [`src/${id}.cjs`]: 'module.exports = 1;\n', [`tests/${id}.test.cjs`]: `require('../src/${id}.cjs');\n` });
    await git(scope.checkout, 'merge', '--no-edit', `task/${id}`);
  }
  for (const document of entry.documents ?? []) {
    for (const file of document.paths) {
      await mkdir(dirname(join(scope.checkout, file)), { recursive: true });
      await writeFile(join(scope.checkout, file), `${file}\n`);
      await git(scope.checkout, 'add', file);
    }
  }
  if ((entry.documents ?? []).length > 0) await git(scope.checkout, 'commit', '-q', '-m', 'add the documents');
  const tip = await git(scope.checkout, 'rev-parse', 'HEAD');
  const record = WorkflowPreparedData.parse((await events.query(stream)).find(row => row.type === 'workflow.prepared')?.data);
  return runAsTrustedCaller(stateDir, () => handleSettle({ featureId: stream, capsuleVersion: record.capsuleVersion, batchId: 'all',
    ...([...trees.keys()].length === 0 ? {} : { claims: [...trees.keys()].map(taskId => ({ taskId,
      fields: { worktreePath: trees.get(taskId), branch: `task/${taskId}` }, evidence: [] })) }),
    ...(entry.critic === undefined ? {} : { critic: approvedCritic(capsule, entry.critic, tip) }),
    ...(entry.documents === undefined ? {} : { documents: entry.documents.map(document => ({ ...document, head: tip })) }) },
  stateDir, fixtureWiring(stateDir, events), { execute: productionExecuteDeps(ACTION_HANDLERS, 'exarchos_orchestrate') }));
}

const CASES: readonly BuiltInCase[] = [
  { name: 'feature', workflowType: 'feature', tasks: ['alpha', 'beta'], entry: 'delegate',
    stages: ['task-batch:delegate', 'critic:review', 'boundary:synthesize'], critic: 'review',
    path: ['delegate->review', 'review->synthesize', 'synthesize->completed'], facts: { 'synthesis.boundaryReached': true } },
  { name: 'debug thorough', workflowType: 'debug', tasks: ['fix'],
    workflow: { track: 'thorough', symptom: 'The parser drops a line.', rcaPath: 'docs/rca.md', fixDesignPath: 'docs/fix.md' },
    entry: 'debug-implement', stages: ['single-agent:debug-implement', 'verify:debug-validate', 'critic:debug-review', 'boundary:synthesize'],
    critic: 'debug-review', path: ['debug-implement->debug-validate', 'debug-validate->debug-review', 'debug-review->synthesize', 'synthesize->completed'],
    facts: { 'implementation.complete': true, 'validation.testsPass': true, 'synthesis.boundaryReached': true } },
  { name: 'debug hotfix never', workflowType: 'debug', tasks: ['fix'],
    workflow: { track: 'hotfix', symptom: 'The parser drops a line.', synthesisPolicy: 'never' },
    entry: 'hotfix-implement', stages: ['single-agent:hotfix-implement', 'verify:hotfix-validate'],
    path: ['hotfix-implement->hotfix-validate', 'hotfix-validate->completed'], facts: { 'validation.testsPass': true } },
  { name: 'debug hotfix always', workflowType: 'debug', tasks: ['fix'],
    workflow: { track: 'hotfix', symptom: 'The parser drops a line.', synthesisPolicy: 'always' },
    entry: 'hotfix-implement', stages: ['single-agent:hotfix-implement', 'verify:hotfix-validate', 'boundary:synthesize'],
    path: ['hotfix-implement->hotfix-validate', 'hotfix-validate->synthesize', 'synthesize->completed'], facts: { 'synthesis.boundaryReached': true } },
  { name: 'refactor polish', workflowType: 'refactor', tasks: ['tidy'], workflow: { track: 'polish', scopeAssessment: 'One module.' },
    entry: 'polish-implement', stages: ['single-agent:polish-implement', 'verify:polish-validate', 'document:polish-update-docs'],
    documents: [{ stageId: 'polish-update-docs', paths: ['docs/notes.md'] }],
    path: ['polish-implement->polish-validate', 'polish-validate->polish-update-docs', 'polish-update-docs->completed'],
    facts: { 'validation.docsUpdated': true } },
  { name: 'refactor overhaul', workflowType: 'refactor', tasks: ['split', 'move'], workflow: { track: 'overhaul', scopeAssessment: 'Three modules.' },
    entry: 'overhaul-delegate', stages: ['task-batch:overhaul-delegate', 'critic:overhaul-review', 'document:overhaul-update-docs', 'boundary:synthesize'],
    critic: 'overhaul-review', documents: [{ stageId: 'overhaul-update-docs', paths: ['docs/notes.md'] }],
    path: ['overhaul-delegate->overhaul-review', 'overhaul-review->overhaul-update-docs', 'overhaul-update-docs->synthesize', 'synthesize->completed'],
    facts: { 'validation.docsUpdated': true, 'synthesis.boundaryReached': true } },
  { name: 'refactor overhaul from intent terms', workflowType: 'refactor', tasks: ['split', 'move'],
    refactor: { track: 'overhaul', scopeAssessment: 'Three modules.' },
    entry: 'overhaul-delegate', stages: ['task-batch:overhaul-delegate', 'critic:overhaul-review', 'document:overhaul-update-docs', 'boundary:synthesize'],
    critic: 'overhaul-review', documents: [{ stageId: 'overhaul-update-docs', paths: ['docs/notes.md'] }],
    path: ['overhaul-delegate->overhaul-review', 'overhaul-review->overhaul-update-docs', 'overhaul-update-docs->synthesize', 'synthesize->completed'],
    facts: { track: 'overhaul', 'validation.docsUpdated': true, 'synthesis.boundaryReached': true } },
  { name: 'oneshot never', workflowType: 'oneshot', tasks: ['change'], workflow: { synthesisPolicy: 'never' },
    entry: 'implementing', stages: ['single-agent:implementing'], path: ['implementing->completed'], facts: { 'implementation.complete': true } },
  { name: 'oneshot always', workflowType: 'oneshot', tasks: ['change'], workflow: { synthesisPolicy: 'always' },
    entry: 'implementing', stages: ['single-agent:implementing', 'boundary:synthesize'],
    path: ['implementing->synthesize', 'synthesize->completed'], facts: { 'synthesis.boundaryReached': true } },
  { name: 'discovery', workflowType: 'discovery', tasks: ['research'], entry: 'gathering',
    stages: ['document:gathering', 'document:synthesizing'],
    documents: [{ stageId: 'gathering', paths: ['docs/sources/a.md', 'docs/sources/b.md'] }, { stageId: 'synthesizing', paths: ['docs/report.md'] }],
    path: ['gathering->synthesizing', 'synthesizing->completed'], facts: { 'artifacts.report': 'docs/report.md' } },
];

describe('the two-call built-in workflows', () => {
  /** Prepare refuses no built-in workflow type: each type has a case that prepares, and the cases cover every type. */
  it('TwoCallBuiltins_PrepareRefusesNoBuiltInType', () => {
    expect(new Set(CASES.map(entry => entry.workflowType))).toEqual(new Set(BUILT_IN_WORKFLOW_TYPES));
  });

  /** Each case prepares at its first stage, then one settle of every claim walks the stage path to completed. */
  it.each(CASES)('TwoCallBuiltins_PrepareThenSettle_ReachesCompleted ($name)', async (entry) => {
    const calls = { prepare: 1, settle: 0 };
    const prepared = await preparedCase(entry.workflowType, entry.tasks, entry.workflow, entry.refactor);
    const { events, stream } = prepared;
    const capsule = await preparedCapsuleOf(prepared);
    expect(capsule.graph.stages?.map(stage => `${stage.kind}:${stage.stepId}`)).toEqual(entry.stages);
    expect(foldWorkflowState(await events.query(stream)).phase).toBe(entry.entry);

    calls.settle += 1;
    const result = await settleEveryClaim(prepared, capsule, entry);
    expect(result.success, JSON.stringify(result)).toBe(true);
    expect(result.data).toMatchObject({ outcome: 'settled', findings: [], phaseMove: { kind: 'moved', from: entry.entry, to: 'completed' } });
    expect(calls).toEqual({ prepare: 1, settle: 1 });
    const rows = await events.query(stream);
    expect(settleHops(rows)).toEqual(entry.path);
    const state = foldWorkflowState(rows);
    expect(state.phase).toBe('completed');
    for (const [fact, value] of Object.entries(entry.facts)) expect(valueAt(state, fact), fact).toEqual(value);
  }, 240000);

  /**
   * A stream fact that changes after prepare can admit one edge off the pinned stage path.
   * The walk does not take it: the phase stays at the single-agent step, and no settle hop is stored.
   */
  it('TwoCallBuiltins_StreamFactOffThePinnedPath_Stays', async () => {
    const entry = CASES.find(item => item.name === 'oneshot never');
    if (entry === undefined) throw new Error('The table lacks the oneshot never case');
    const prepared = await preparedCase(entry.workflowType, entry.tasks, entry.workflow);
    const capsule = await preparedCapsuleOf(prepared);
    await prepared.events.append(prepared.stream, { type: 'state.patched', data: { patch: { 'oneshot.synthesisPolicy': 'always' } } });
    const result = await settleEveryClaim(prepared, capsule, entry);
    expect(result.success, JSON.stringify(result)).toBe(true);
    expect(result.data).toMatchObject({ outcome: 'settled', phaseMove: { kind: 'stayed', phase: 'implementing', reason: 'edge-not-plain' } });
    const rows = await prepared.events.query(prepared.stream);
    expect(settleHops(rows)).toEqual([]);
    expect(foldWorkflowState(rows).phase).toBe('implementing');
  }, 240000);

  /**
   * The same bootstrap request replays its original claim. The replay checks that the stored workflow block facts are a patch that bootstrap writes.
   * The cases cover the synthesis request of a debug hotfix, the default oneshot policy and the track of refactor intent terms.
   */
  it.each([
    { name: 'debug hotfix always', workflowType: 'debug', workflow: { track: 'hotfix', symptom: 'The parser drops a line.', synthesisPolicy: 'always' } },
    { name: 'oneshot with no policy', workflowType: 'oneshot', workflow: undefined },
    { name: 'refactor intent terms', workflowType: 'refactor', workflow: undefined, refactor: { track: 'overhaul' as const, scopeAssessment: 'Three modules.' } },
  ])('TwoCallBuiltins_BootstrapReplay_ReturnsTheOriginalClaim ($name)', async (entry) => {
    const prepared = await preparedCase(entry.workflowType, ['change'], entry.workflow, entry.refactor);
    expect(prepared.prepared.success, JSON.stringify(prepared.prepared)).toBe(true);
    const before = await prepared.events.query(prepared.stream);
    const replayed = await prepared.replay();
    expect(replayed.success, JSON.stringify(replayed)).toBe(true);
    expect(await prepared.events.query(prepared.stream)).toHaveLength(before.length);
  }, 120000);

  /**
   * An overhaul settle that fails its document claim leaves the phase at the document step. A document capsule pins no integration ref,
   * so prepare refuses that phase. The recovery settles the first capsule again with the document and critic claims, and reaches completed.
   */
  it('TwoCallBuiltins_OverhaulFailedDocumentClaim_SettlesTheFirstCapsuleAgain', async () => {
    const text = recordText(['split', 'move'], { track: 'overhaul', scopeAssessment: 'Three modules.' });
    const prepared = await preparedCase('refactor', ['split', 'move'], { track: 'overhaul', scopeAssessment: 'Three modules.' });
    const { repo, stateDir, events, stream } = prepared;
    const capsule = await preparedCapsuleOf(prepared);
    const scope = capsule.settlementContract.scope;
    if (scope === undefined) throw new Error('The prepared capsule lacks its scope');
    const trees = new Map<string, string>();
    for (const id of ['split', 'move']) {
      trees.set(id, await repo.worktreeFor(id));
      await repo.commitIn(id, { [`src/${id}.cjs`]: 'module.exports = 1;\n', [`tests/${id}.test.cjs`]: `require('../src/${id}.cjs');\n` });
      await git(scope.checkout, 'merge', '--no-edit', `task/${id}`);
    }
    const record = WorkflowPreparedData.parse((await events.query(stream)).find(row => row.type === 'workflow.prepared')?.data);
    const settle = (batchId: string, tip: string, claims: boolean) => runAsTrustedCaller(stateDir, () => handleSettle({
      featureId: stream, capsuleVersion: record.capsuleVersion, batchId,
      ...(claims ? { claims: [...trees.keys()].map(taskId => ({ taskId, fields: { worktreePath: trees.get(taskId), branch: `task/${taskId}` }, evidence: [] })) } : {}),
      critic: approvedCritic(capsule, 'overhaul-review', tip),
      documents: [{ stageId: 'overhaul-update-docs', paths: ['docs/notes.md'], head: tip }] },
    stateDir, fixtureWiring(stateDir, events), { execute: productionExecuteDeps(ACTION_HANDLERS, 'exarchos_orchestrate') }));

    const first = await settle('all', await git(scope.checkout, 'rev-parse', 'HEAD'), true);
    expect(first.success, JSON.stringify(first)).toBe(true);
    expect(foldWorkflowState(await events.query(stream)).phase).toBe('overhaul-update-docs');

    const again = await runAsTrustedCaller(stateDir, () => handlePrepare({ featureId: stream, repoRoot: repo.checkout,
      intent: { mode: 'compile', designRef: 'design.md', baseRef: 'integration',
        approval: { decision: 'approved', verificationProfileDigest: approvedProfileDigest(repo.checkout), designDigest: createHash('sha256').update(text).digest('hex') } } },
    stateDir, fixtureWiring(stateDir, events), { catalogInvariants: () => [] }));
    expect(again).toMatchObject({ success: false, error: { code: 'PHASE_NOT_PREPARABLE', message: expect.stringContaining('boundary') } });

    await mkdir(join(scope.checkout, 'docs'), { recursive: true });
    await writeFile(join(scope.checkout, 'docs/notes.md'), 'notes\n');
    await git(scope.checkout, 'add', 'docs/notes.md');
    await git(scope.checkout, 'commit', '-q', '-m', 'add the documents');
    const second = await settle('docs', await git(scope.checkout, 'rev-parse', 'HEAD'), false);
    expect(second.success, JSON.stringify(second)).toBe(true);
    expect(second.data).toMatchObject({ phaseMove: { kind: 'moved', from: 'overhaul-update-docs', to: 'completed' } });
    const state = foldWorkflowState(await events.query(stream));
    expect(state.phase).toBe('completed');
    expect(valueAt(state, 'synthesis.boundaryReached')).toBe(true);
  }, 240000);

  /**
   * A typed prepare of a user definition compiles compiler 10. The exit of the review step reads a fact that no stage sets,
   * so that step is no stage. The stage path ends before it, as the compiler 9 locator ends, and the settle walk moves the phase onto it.
   */
  it('TwoCallBuiltins_UserDefinitionWithAStepThatIsNoStage_Compiles', async () => {
    const definition = structuredClone(releaseCheckDefinition());
    const exarchos = definition.exarchos as { edges: Record<string, { obligation: { presence: unknown } }> };
    const verify = exarchos.edges['verify->completed'];
    if (verify === undefined) throw new Error('The fixture lacks the verify exit');
    verify.obligation.presence = { kind: 'factEquals', field: 'planReview.approved', value: true };
    const build = exarchos.edges['build->verify'];
    if (build === undefined) throw new Error('The fixture lacks the build exit');
    build.obligation.presence = { kind: 'all', operands: [
      { kind: 'factEquals', field: 'tasks.allComplete', value: true },
      { kind: 'counterCompare', field: 'tasks.count', op: 'gte', value: 2 },
    ] };
    const prepared = await preparedCase('release-check', ['alpha', 'beta'], undefined, undefined,
      { '.exarchos/workflows/release-check.json': `${JSON.stringify(definition, null, 2)}\n` });
    const capsule = await preparedCapsuleOf(prepared);
    expect(capsule.graph.stages?.map(stage => `${stage.kind}:${stage.stepId}`)).toEqual(['task-batch:build']);
    const result = await settleEveryClaim(prepared, capsule, { name: 'release-check', workflowType: 'release-check', tasks: ['alpha', 'beta'],
      entry: 'build', stages: ['task-batch:build'], path: ['build->verify'], facts: {} });
    expect(result.success, JSON.stringify(result)).toBe(true);
    expect(result.data).toMatchObject({ outcome: 'settled', phaseMove: { kind: 'moved', from: 'build', to: 'verify' } });
    expect(foldWorkflowState(await prepared.events.query(prepared.stream)).phase).toBe('verify');
  }, 240000);

  /** A compile prepare reads the stage path facts of the stream. A stream policy that differs from the plan refuses before any row. */
  it('TwoCallBuiltins_CompileStreamFactDiffersFromPlan_Refuses', async () => {
    const prepared = await compiledCase('oneshot', 'implementing', { synthesisPolicy: 'never' }, { 'oneshot.synthesisPolicy': 'always' });
    expect(prepared).toMatchObject({ success: false, error: { code: 'PLAN_UNSOUND', message: expect.stringContaining("'oneshot.synthesisPolicy'") } });
  }, 120000);

  /** A compile prepare refuses the plan policy on-request, as the bootstrap does. */
  it('TwoCallBuiltins_CompileOnRequestPolicy_Refuses', async () => {
    const prepared = await compiledCase('oneshot', 'implementing', { synthesisPolicy: 'on-request' }, { 'oneshot.synthesisPolicy': 'never' });
    expect(prepared).toMatchObject({ success: false, error: { code: 'PLAN_UNSOUND', message: expect.stringContaining('on-request') } });
  }, 120000);

  /** A compile prepare whose stream facts agree with the plan compiles the stage path of the plan. */
  it('TwoCallBuiltins_CompileStreamFactsAgree_Compiles', async () => {
    const prepared = await compiledCase('oneshot', 'implementing', { synthesisPolicy: 'always' }, { 'oneshot.synthesisPolicy': 'always' });
    expect(prepared.success, JSON.stringify(prepared)).toBe(true);
  }, 120000);

  /** A compile prepare of a debug plan with no workflow block takes the track of the stream for the workflow block check. */
  it('TwoCallBuiltins_CompileStreamTrackWithNoWorkflowBlock_Compiles', async () => {
    const prepared = await compiledCase('debug', 'debug-implement', {}, { track: 'thorough' });
    expect(prepared.success, JSON.stringify(prepared)).toBe(true);
  }, 120000);

  /** A document-first capsule pins no integration ref, so a compile prepare of a discovery stream with no integration branch compiles. */
  it('TwoCallBuiltins_CompileDiscoveryWithNoIntegrationBranch_Compiles', async () => {
    const prepared = await compiledCase('discovery', 'gathering', {}, {}, { recordedBranch: false, replay: true });
    expect(prepared.success, JSON.stringify(prepared)).toBe(true);
  }, 120000);

  /** The synthesis policy on-request refuses, because no settlement writes the synthesis request. */
  it('TwoCallBuiltins_OnRequestPolicy_Refuses', async () => {
    const { prepared } = await preparedCase('oneshot', ['change'], { synthesisPolicy: 'on-request' });
    expect(prepared).toMatchObject({ success: false, error: { code: 'BOOTSTRAP_UNSUPPORTED', message: expect.stringContaining('on-request') } });
  }, 120000);

  /** A thorough debug plan with no root cause path stops the prefix at rca, so prepare refuses and names the workflow field. */
  it('TwoCallBuiltins_MissingPrefixFact_Refuses', async () => {
    const { prepared } = await preparedCase('debug', ['fix'], { track: 'thorough', symptom: 'The parser drops a line.', fixDesignPath: 'docs/fix.md' });
    expect(prepared).toMatchObject({ success: false, error: { code: 'BOOTSTRAP_UNSUPPORTED', message: expect.stringContaining('workflow.rcaPath') } });
  }, 120000);

  /** A track that the definition does not route on refuses before any row. */
  it('TwoCallBuiltins_UnknownTrack_Refuses', async () => {
    const { prepared } = await preparedCase('refactor', ['tidy'], { track: 'thorough', scopeAssessment: 'One module.' });
    expect(prepared).toMatchObject({ success: false, error: { code: 'BOOTSTRAP_UNSUPPORTED', message: expect.stringContaining("no track 'thorough'") } });
  }, 120000);
});
