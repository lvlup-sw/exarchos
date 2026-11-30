/**
 * The pure scope cases compare observations with the pinned terms. The settlement cases record an
 * approved capsule and use real Git worktrees. Selected observation errors are injected through the
 * dispatch seam. The tree-commit case reads the verified heads from the persisted settlement bundle.
 *
 * @oracle-sources: ../../../../src/verbs/settle/settle-scope.ts, the observations that each case hands the seam, the rows that the real store holds after each call, and the bundle read back out of custody
 */

import { writeFile } from 'node:fs/promises';
import * as path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { WIN32_SPAWN_HEADROOM } from '../../../../vitest.config.js';
import type { CapsuleScope, ExarchosCapsuleV1 } from '../../../../src/contract/capsule/exarchos-capsule.js';
import { scopedValidCapsule as corpusCapsule } from '../../../../src/contract/capsule/exarchos-capsule-fixtures.js';
import { contentDigest } from '../../../../src/contract/capsule/capsule-digest.js';
import { deriveMcpCallerIdentity, snapshotCallerAuthorization } from '../../../../src/dispatch/caller-identity.js';
import type { DispatchContext } from '../../../../src/dispatch/core/dispatch.js';
import {
  mintDispatchContext,
  runWithDispatchContext,
} from '../../../../src/dispatch/dispatch-context.js';
import type { BundleRefV1 } from '../../../../src/events/bundle/digest-references.js';
import { RunBundleStore } from '../../../../src/events/bundle/run-bundle-store.js';
import { EventStore } from '../../../../src/events/store.js';
import type { ToolResult } from '../../../../src/format.js';
import { ALL_RUNBOOKS } from '../../../../src/runbooks/definitions.js';
import type { ClaimedTreeObservation, TreeObserver } from '../../../../src/utils/git-tree.js';
import { observeConstrainedClaimedTree } from '../../../../src/verbs/settle/claimed-tree.js';
import { ACTION_HANDLERS } from '../../../../src/verbs/composite.js';
import { productionExecuteDeps, type ExecuteIntentDeps, type LeafHandler } from '../../../../src/verbs/execute/executor.js';
import { commitPreparedCapsule } from '../../../../src/verbs/prepare/prepared-record.js';
import { handleSettle } from '../../../../src/verbs/settle/handler.js';
import { claimScopeOf, type ClaimedTree, type ScopeTerms } from '../../../../src/verbs/settle/settle-scope.js';
import { decodeSettlementBundle, type SettlementBundleV1 } from '../../../../src/verbs/settle/settlement-bundle.js';
import { settlementFactsOf } from '../../../../src/verbs/settle/settlement-reads.js';
import type { SettlementReceipt } from '../../../../src/verbs/settle/types.js';
import type { ArtifactId } from '../../../../src/workflow/admission/types.js';
import { createInMemoryResolver } from '../../../../src/workflow/capabilities/resolver.js';
import { makeTempDir, rmrfAsync } from '../../../../tools/test-helpers/temp-dir.js';
import { seedActivePhaseAttempt } from '../../../../tools/test-helpers/trusted-context.js';
import { execFileAsync } from '../../../../tools/test-helpers/spawn.js';
import { task } from '../../../helpers/capsule/prepared-authority.js';
import { settlementFixture } from '../../../helpers/capsule/settlement-fixture.js';
import { settlementRepository } from '../../../helpers/capsule/settlement-repository.js';
import { scopeOfCheckout } from '../../../helpers/scoped-capsule.js';
import { nodeTestProfile } from '../../../helpers/verification-profile.js';

vi.mock('../../../../src/verbs/verification/check-executor.js', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../../../src/verbs/verification/check-executor.js')>(),
  runApprovedCheck: (await import('../../../helpers/verification/check-executor.js'))
    .fakeExecutor(() => ({ exitCode: 0, stdout: '', stderr: '' })).executor,
}));

const STREAM = 'feat-settle-scope-unit';

/** Bind the corpus fixture to the stream that records its custody. */
function scopedValidCapsule() {
  const capsule = corpusCapsule();
  return { ...capsule, identity: { ...capsule.identity, workflowId: STREAM } };
}
const FIRST = 'task-first';
const SECOND = 'task-second';
/** The capabilities that the composed leaves declare. The gate runner also needs a trusted caller. */
const CAPABILITIES = ['fs:read', 'fs:write', 'shell:exec', 'mcp:exarchos', 'admission:issue-gate-evidence'];
/** The budget of the case that makes a real git tree. */
const GIT_CASE_TIMEOUT_MS = 30_000 * WIN32_SPAWN_HEADROOM;

/** The worktree that the claim, the seed and the completion of one task name. */
function worktreeOf(taskId: string): string {
  return repository.treeOf(taskId);
}

/** The scoped capsule of the fixture corpus. */
const FIXTURE = scopedValidCapsule();

/** The scope that the fixture capsule pins. */
function fixtureScope(): CapsuleScope {
  const scope = FIXTURE.settlementContract.scope;
  if (scope === undefined) throw new Error('the scoped fixture capsule pins no scope');
  return scope;
}

/** The base that the fixture capsule pins for its task: the base ref and the base commit. */
function fixtureBase(): { readonly baseRef: string; readonly baseCommit: string } {
  const terms = FIXTURE.settlementContract.taskVerification?.['task-verify'];
  if (terms?.baseCommit === undefined) throw new Error('the scoped fixture capsule pins no base commit');
  return { baseRef: terms.baseRef, baseCommit: terms.baseCommit };
}

const SCOPE = fixtureScope();
const { baseRef: BASE_REF, baseCommit: BASE_COMMIT } = fixtureBase();

/** The scoped fixture capsule with two more tasks of the same result shape and base. Settlement requires both. */
function scopedCapsule(): ExarchosCapsuleV1 {
  const shape = FIXTURE.contracts.taskResults['task-verify'] ?? [];
  return {
    ...FIXTURE,
    graph: {
      ...FIXTURE.graph,
      tasks: [...FIXTURE.graph.tasks, { taskId: FIRST, title: 'the first task' }, { taskId: SECOND, title: 'the second task' }],
    },
    contracts: { ...FIXTURE.contracts, taskResults: { ...FIXTURE.contracts.taskResults, [FIRST]: shape, [SECOND]: shape } },
    settlementContract: {
      ...FIXTURE.settlementContract,
      requiredResults: [FIRST, SECOND],
      taskVerification: {
        ...FIXTURE.settlementContract.taskVerification,
        [FIRST]: { riskTier: 'low', boundaryTouching: false, baseRef: BASE_REF, baseCommit: BASE_COMMIT },
        [SECOND]: { riskTier: 'low', boundaryTouching: false, baseRef: BASE_REF, baseCommit: BASE_COMMIT },
      },
    },
  };
}

const CAPSULE_VERSION = scopedCapsule().identity.capsuleVersion;

let stateDir: string;
let store: EventStore;
let repository: Awaited<ReturnType<typeof settlementRepository>>;
let scope: CapsuleScope;

/** A caller with the capabilities of the composed leaves. */
function correlation(): ReturnType<typeof mintDispatchContext> {
  const identity = deriveMcpCallerIdentity({ sessionId: 'settle-scope-fixture' });
  return mintDispatchContext(undefined, snapshotCallerAuthorization(identity, createInMemoryResolver(CAPABILITIES)));
}

/** The wiring of one call, with the observer of the case in place of git. */
function wiring(observer: TreeObserver): DispatchContext {
  return { stateDir, eventStore: store, enableTelemetry: false, treeObserver: observer };
}

/** The live handler of one leaf of the orchestrate table. */
function liveHandler(action: string): LeafHandler {
  const handler = ACTION_HANDLERS[action];
  if (handler === undefined) throw new Error(`the orchestrate table has no ${action}`);
  return handler;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** The task that one `gate.executed` row names, and whether it is a passing static-analysis row. */
function gateRowOf(data: unknown): { readonly taskId: unknown; readonly passingStaticAnalysis: boolean } {
  if (!isRecord(data)) return { taskId: undefined, passingStaticAnalysis: false };
  const details = isRecord(data.details) ? data.details : {};
  return { taskId: details.taskId, passingStaticAnalysis: data.gateName === 'static-analysis' && data.passed === true };
}

/** The tasks that a gate row of the stream names. */
async function tasksWithGateRows(): Promise<unknown[]> {
  return (await store.query(STREAM, { type: 'gate.executed' })).map((row) => gateRowOf(row.data).taskId);
}

/** The mock-boundary leaf of one call, and the task of each run of it in order. */
interface GateLeaf {
  readonly runs: string[];
  readonly handler: LeafHandler;
}

function gateLeaf(block = false): GateLeaf {
  const runs: string[] = [];
  const handler: LeafHandler = async (args, leafStateDir, leafCtx) => {
    runs.push(typeof args.taskId === 'string' ? args.taskId : '');
    if (block) return { success: false, error: { code: 'GATE_BLOCKED', message: 'the boundary check failed' } };
    return liveHandler('check_mock_boundary')(args, leafStateDir, leafCtx);
  };
  return { runs, handler };
}

function executeDeps(gate: GateLeaf): ExecuteIntentDeps {
  const production = productionExecuteDeps({ ...ACTION_HANDLERS, check_mock_boundary: gate.handler }, 'exarchos_orchestrate');
  return {
    ...production,
    runbookTable: ALL_RUNBOOKS.map((runbook) => runbook.id === 'task-completion' ? {
      ...runbook,
      steps: runbook.steps.map((step) => step.action === 'check_mock_boundary' ? { ...step, onFail: 'stop' } : step),
    } : runbook),
  };
}

/** A different batch verifies the task on the given worktree and publishes durable standing. */
async function recordCompletion(taskId: string, worktreePath: string): Promise<void> {
  const receipt = receiptOf(await settle({
    batchId: `record-completion-${taskId}`,
    claims: [claimOn(taskId, worktreePath)],
  }, observe));
  expect(receipt.acceptedTasks).toContain(taskId);
}

/** A completed claim on a path. The claim names no branch. */
function claimOn(taskId: string, worktreePath: string = worktreeOf(taskId)): Record<string, unknown> {
  return { taskId, fields: { passed: true, worktreePath }, evidence: [] };
}

/** The options of one settle call beside its observer. */
interface SettleOptions {
  readonly gate?: GateLeaf;
  readonly execute?: ExecuteIntentDeps;
  readonly bundleStore?: RunBundleStore;
}

/** One settle call on the prepared capsule, with the observer of the case. */
async function settle(raw: Record<string, unknown>, observer: TreeObserver, options: SettleOptions = {}): Promise<ToolResult> {
  const execute = options.execute ?? executeDeps(options.gate ?? gateLeaf());
  return runWithDispatchContext(correlation(), () =>
    handleSettle({ featureId: STREAM, capsuleVersion: CAPSULE_VERSION, ...raw }, stateDir, wiring(observer), {
      execute,
      ...(options.bundleStore === undefined ? {} : { bundleStore: options.bundleStore }),
    }),
  );
}

function isReceipt(value: unknown): value is SettlementReceipt {
  return isRecord(value) && typeof value.operationId === 'string' && typeof value.outcome === 'string' && Array.isArray(value.acceptedTasks);
}

function receiptOf(result: ToolResult): SettlementReceipt {
  expect(result.success, JSON.stringify(result)).toBe(true);
  if (!isReceipt(result.data)) throw new Error(`the call returned no receipt: ${JSON.stringify(result)}`);
  return result.data;
}

/** The kind, the subject and the message of each finding. */
function findingsOf(receipt: SettlementReceipt): string[][] {
  return receipt.findings.map((finding) => [finding.kind, finding.subject, finding.message]);
}

/** The message of the one finding of a task. */
function messageFor(receipt: SettlementReceipt, taskId: string): string {
  const found = receipt.findings.filter((finding) => finding.subject === taskId);
  expect(found, JSON.stringify(receipt.findings)).toHaveLength(1);
  return found[0]?.message ?? '';
}

/** The task and the outcome of each trace of a receipt. */
function tracesOf(receipt: SettlementReceipt): string[][] {
  return (receipt.verification ?? []).map((trace) => [trace.taskId, trace.outcome]);
}

/** The tasks that the stream records complete. */
async function completedTasks(): Promise<unknown[]> {
  return (await store.query(STREAM, { type: 'task.completed' })).map((row) => (isRecord(row.data) ? row.data.taskId : undefined));
}

/** The settlement rows of the stream. */
async function settlementRows(): Promise<number> {
  return (await store.query(STREAM, { type: 'execution.settled' })).length;
}

const observe: TreeObserver = (dir, baseCommit) =>
  observeConstrainedClaimedTree(dir, baseCommit, scope.repository, 'immutable');

/** Changes only the selected Git observations. */
function answering(answers: Readonly<Record<string, ClaimedTreeObservation>>): TreeObserver {
  return async (dir, baseCommit) => answers[dir] ?? observe(dir, baseCommit);
}

/** An observer that records each call, and gives the answer of the observer that it wraps. */
function recording(observer: TreeObserver): { readonly calls: string[][]; readonly observer: TreeObserver } {
  const calls: string[][] = [];
  return {
    calls,
    observer: async (dir, baseCommit) => {
      calls.push([dir, baseCommit]);
      return observer(dir, baseCommit);
    },
  };
}

/**
 * A bundle store that acts before its first put, which is after the last read of the first attempt.
 * It keeps each bundle that the call put.
 */
class RacingBundleStore extends RunBundleStore {
  readonly puts: SettlementBundleV1[] = [];
  private readonly race: () => Promise<void>;

  constructor(root: string, race: () => Promise<void>) {
    super(root);
    this.race = race;
  }

  override async putThenReference<T>(
    artifactId: ArtifactId,
    bytes: Uint8Array,
    commit: (ref: BundleRefV1) => Promise<T>,
  ): Promise<T> {
    this.puts.push(decodeSettlementBundle(bytes));
    if (this.puts.length === 1) await this.race();
    return super.putThenReference(artifactId, bytes, commit);
  }
}

/** Record the capsule as prepared, through the production commit. */
async function seedPrepared(capsule: ExarchosCapsuleV1): Promise<void> {
  const fixture = settlementFixture({
    capsule, scope, baseCommit: repository.baseCommit, baseRef: repository.integrationBranch,
    profile: nodeTestProfile(), tasks: [task(FIRST), task(SECOND)],
  });
  await runWithDispatchContext(correlation(), () =>
    commitPreparedCapsule(
      { stateDir, eventStore: store, enableTelemetry: false },
      {
        streamId: STREAM,
        operationId: `seed:${capsule.identity.capsuleVersion}`,
        requestDigest: `sha256:seed-${capsule.identity.capsuleVersion}`,
        workflowType: fixture.definition.name,
        capsule: fixture.capsule,
        definition: fixture.definition,
        plan: { digest: fixture.planDigest, designRecord: fixture.designRecord },
      },
    ),
  );
}

beforeEach(async () => {
  stateDir = makeTempDir('settle-scope-unit-');
  store = new EventStore(stateDir);
  await store.initialize();
  repository = await settlementRepository('feature/settlement');
  for (const taskId of [FIRST, SECOND]) await repository.addTask(taskId);
  scope = await scopeOfCheckout(repository.checkout);
  await seedActivePhaseAttempt(store, STREAM, { repoRoot: repository.checkout });
  await seedPrepared(scopedCapsule());
});

afterEach(async () => {
  store.close();
  await rmrfAsync(stateDir);
  await rmrfAsync(repository.root);
});

/** The scope of the rule cases. Its checkout is a linked worktree, so the primary worktree is another tree. */
const RULE_SCOPE: CapsuleScope = {
  repository: '/repos/corpus/.git',
  checkout: '/repos/coordinator',
  configDigest: contentDigest([]),
};

/** The pinned terms of the rule cases. */
const RULE_TERMS: ScopeTerms = { scope: RULE_SCOPE, baseRef: 'feature/rules', baseCommit: 'e'.repeat(40) };

/** The claimed path of the rule cases. */
const CLAIMED = '/repos/worktrees/task-first';

/** A tree at a path that each rule finds in scope, before a case changes it. */
function ruleTree(overrides: Partial<Extract<ClaimedTreeObservation, { readonly kind: 'tree' }>> = {}): ClaimedTreeObservation {
  return {
    kind: 'tree',
    toplevel: CLAIMED,
    repository: RULE_SCOPE.repository,
    branch: 'task/task-first',
    head: RULE_TERMS.baseCommit,
    holdsBase: true,
    dirtyPaths: [],
    ...overrides,
  };
}

/** One rule case: the claimed tree, the other claims and completions, and the cause of the first rule that fails. */
interface RuleCase {
  readonly name: string;
  readonly claimed: ClaimedTree;
  readonly otherClaim?: string;
  readonly otherCompletion?: string;
  readonly cause: string | undefined;
  readonly says?: string;
}

/**
 * Each case fails its rule. Where it can, it also fails a later rule, so the cause shows the order.
 * Each later case passes each earlier rule. The first case passes each rule.
 */
const RULE_CASES: readonly RuleCase[] = [
  { name: 'an in-scope tree', claimed: { path: CLAIMED, observed: ruleTree() }, cause: undefined },
  {
    name: 'a tree that git did not observe, and that another claim names',
    claimed: { path: CLAIMED, observed: { kind: 'unobservable', cause: 'git timed out' } },
    otherClaim: CLAIMED,
    cause: 'unobservable',
    says: 'git timed out',
  },
  {
    name: 'a path outside any work tree, and that another claim names',
    claimed: { path: CLAIMED, observed: { kind: 'no-work-tree', path: CLAIMED } },
    otherClaim: CLAIMED,
    cause: 'not-a-worktree-root',
    says: 'outside any git work tree',
  },
  {
    name: 'a path inside a work tree of another repository',
    claimed: { path: CLAIMED, observed: ruleTree({ toplevel: '/repos/worktrees', repository: '/repos/other/.git' }) },
    cause: 'not-a-worktree-root',
    says: '"/repos/worktrees"',
  },
  {
    name: 'the checkout path in another repository',
    claimed: { path: RULE_SCOPE.checkout, observed: ruleTree({ toplevel: RULE_SCOPE.checkout, repository: '/repos/other/.git' }) },
    cause: 'other-repository',
    says: '"/repos/other/.git"',
  },
  {
    name: 'the checkout, on the base branch',
    claimed: { path: RULE_SCOPE.checkout, observed: ruleTree({ toplevel: RULE_SCOPE.checkout, branch: RULE_TERMS.baseRef }) },
    cause: 'the-checkout',
    says: 'the checkout that prepare read',
  },
  {
    name: 'the primary worktree, on the base branch',
    claimed: { path: '/repos/corpus', observed: ruleTree({ toplevel: '/repos/corpus', branch: RULE_TERMS.baseRef }) },
    cause: 'the-checkout',
    says: 'the primary worktree of the repository',
  },
  {
    name: 'a tree on the base branch, which a claim names another branch for',
    claimed: { path: CLAIMED, branch: 'task/other', observed: ruleTree({ branch: RULE_TERMS.baseRef }) },
    cause: 'on-the-base-branch',
    says: '"feature/rules"',
  },
  {
    name: 'a tree on a branch that the claim does not name, and that does not hold the base',
    claimed: { path: CLAIMED, branch: 'task/other', observed: ruleTree({ holdsBase: false }) },
    cause: 'other-branch',
    says: '"task/other"',
  },
  {
    name: 'a tree that does not hold the base, with a dirty status',
    claimed: { path: CLAIMED, observed: ruleTree({ holdsBase: false, dirtyPaths: ['stray.txt'] }) },
    cause: 'base-not-held',
    says: RULE_TERMS.baseCommit,
  },
  {
    name: 'a tree with a dirty status, and that another claim names',
    claimed: { path: CLAIMED, observed: ruleTree({ dirtyPaths: ['stray.txt', 'src/new.ts'] }) },
    otherClaim: CLAIMED,
    cause: 'uncommitted-changes',
    says: '"stray.txt", "src/new.ts"',
  },
  {
    name: 'a tree that another claim of the batch names',
    claimed: { path: CLAIMED, observed: ruleTree() },
    otherClaim: CLAIMED,
    cause: 'shared-worktree',
    says: 'the claim of task "task-other"',
  },
  {
    name: 'a tree that the completion row of another task names',
    claimed: { path: CLAIMED, observed: ruleTree() },
    otherCompletion: CLAIMED,
    cause: 'shared-worktree',
    says: 'the completion of task "task-other"',
  },
];

describe('the scope rules of settle', () => {
  /**
   * The nine rules run in order, and the first rule that fails gives the cause. Rule 4 refuses both the checkout and
   * the primary worktree. Each message names the cause, what the observation shows and the recovery.
   */
  it('SettleScope_EachRule_GivesItsCauseInOrder', () => {
    const causes: (string | undefined)[] = [];
    for (const rule of RULE_CASES) {
      const claims = new Map<string, ClaimedTree>([[FIRST, rule.claimed]]);
      if (rule.otherClaim !== undefined) claims.set('task-other', { path: rule.otherClaim, observed: ruleTree({ toplevel: rule.otherClaim }) });
      const completed = new Map<string, string>(rule.otherCompletion === undefined ? [] : [['task-other', rule.otherCompletion]]);
      const judged = claimScopeOf(FIRST, RULE_TERMS, claims, completed);
      if (rule.cause === undefined) {
        expect(judged, rule.name).toEqual({ kind: 'in-scope' });
        causes.push(undefined);
        continue;
      }
      expect(judged?.kind, rule.name).toBe('out-of-scope');
      if (judged?.kind !== 'out-of-scope') continue;
      causes.push(judged.cause);
      expect(judged.message, rule.name).toContain(`(${rule.cause})`);
      expect(judged.message, rule.name).toContain(rule.says ?? '');
      expect(judged.message, rule.name).toMatch(/[Tt]hen claim the task in a new batch\.$/);
    }
    expect(causes).toEqual([
      undefined,
      'unobservable',
      'not-a-worktree-root',
      'not-a-worktree-root',
      'other-repository',
      'the-checkout',
      'the-checkout',
      'on-the-base-branch',
      'other-branch',
      'base-not-held',
      'uncommitted-changes',
      'shared-worktree',
      'shared-worktree',
    ]);
    const onlyFirst = new Map<string, ClaimedTree>([[FIRST, { path: CLAIMED, observed: ruleTree() }]]);
    expect(claimScopeOf(SECOND, RULE_TERMS, onlyFirst, new Map())).toBeUndefined();
  });

  /**
   * A row of an earlier build can hold a path that is not in normal form. The fold reads each row in lexical form, so
   * the rules compare it with a canonical claimed path. A row with no path or with an empty path names no tree.
   */
  it('CompletedTrees_ARowOfAnEarlierBuild_IsNormalizedOnRead', () => {
    const rows = [
      { type: 'task.completed', sequence: 2, data: { taskId: FIRST, worktreePath: '/repos/worktrees/../worktrees/./task-first' } },
      { type: 'task.completed', sequence: 3, data: { taskId: SECOND, worktreePath: 'C:\\repos\\worktrees\\task-second' } },
      { type: 'task.completed', sequence: 4, data: { taskId: 'task-third', worktreePath: '' } },
      { type: 'task.completed', sequence: 5, data: { taskId: 'task-fourth', verified: true } },
    ];
    const facts = settlementFactsOf(rows, { pinnedSequence: 1, cited: [] });
    expect([...facts.completed].sort()).toEqual([FIRST, 'task-fourth', SECOND, 'task-third']);
    expect([...facts.completedTrees.entries()]).toEqual([
      [FIRST, '/repos/worktrees/task-first'],
      [SECOND, 'C:/repos/worktrees/task-second'],
    ]);
    const claims = new Map<string, ClaimedTree>([['task-fifth', { path: '/repos/worktrees/task-first', observed: ruleTree() }]]);
    expect(claimScopeOf('task-fifth', RULE_TERMS, claims, facts.completedTrees)).toMatchObject({ cause: 'shared-worktree' });
  });
});

describe('settle checks each claimed worktree before any gate runs', () => {
  /** Two claims on one worktree are both unresolved. Neither task runs a gate, and no gate row names either task. */
  it('Settle_TwoClaimsThatNameOneWorktree_AreBothUnresolvedAndRunNoGate', async () => {
    const gate = gateLeaf();
    const shared = worktreeOf(FIRST);
    const receipt = receiptOf(
      await settle({ batchId: 'batch-shared', claims: [claimOn(FIRST, shared), claimOn(SECOND, shared)] }, observe, { gate }),
    );
    expect(receipt.outcome).toBe('corrective-capsule');
    expect(receipt.acceptedTasks).toEqual([]);
    expect(receipt.unresolved?.map((task) => [task.taskId, task.cause])).toEqual([
      [FIRST, 'worktree-out-of-scope'],
      [SECOND, 'worktree-out-of-scope'],
    ]);
    expect(messageFor(receipt, FIRST)).toContain(`(shared-worktree): the claim of task "${SECOND}" names it too`);
    expect(messageFor(receipt, SECOND)).toContain(`(shared-worktree): the claim of task "${FIRST}" names it too`);
    expect(gate.runs).toEqual([]);
    expect(await tasksWithGateRows()).toEqual([]);
  });

  /** A claim on the worktree on which another task completed is unresolved, and the task runs no gate. */
  it('Settle_AClaimOnTheWorktreeOfACompletedTask_IsUnresolvedAsSharedWorktree', async () => {
    await recordCompletion(SECOND, worktreeOf(SECOND));
    const gate = gateLeaf();
    const receipt = receiptOf(
      await settle({ batchId: 'batch-on-a-completed-tree', claims: [claimOn(FIRST, worktreeOf(SECOND))] }, observe, { gate }),
    );
    expect(receipt.outcome).toBe('corrective-capsule');
    expect(receipt.unresolved?.map((task) => [task.taskId, task.cause])).toEqual([[FIRST, 'worktree-out-of-scope']]);
    expect(messageFor(receipt, FIRST)).toContain(`(shared-worktree): the completion of task "${SECOND}" names it too`);
    expect(tracesOf(receipt)).toEqual([[SECOND, 'already-complete']]);
    expect(gate.runs).toEqual([]);
  });

  /**
   * The segment of the claim halts on its gate. Then another batch verifies a task on that tree before the commit.
   * The commit judges the claim again with the rows of its transaction, and the next attempt leaves it unresolved as shared.
   */
  it('Settle_AHaltedClaimOnTheTreeOfATaskCompletedBeforeTheCommit_IsUnresolvedAsSharedWorktree', async () => {
    const gate = gateLeaf(true);
    const racing = new RacingBundleStore(store.bundleStore.root, () => recordCompletion(SECOND, worktreeOf(FIRST)));
    const receipt = receiptOf(
      await settle(
        { batchId: 'batch-halted-then-shared', claims: [claimOn(FIRST)] },
        observe,
        { gate, bundleStore: racing },
      ),
    );
    expect(gate.runs).toEqual([FIRST]);
    expect(racing.puts.map((bundle) => bundle.findings.map((finding) => finding.kind))).toEqual([
      ['verification-failed'],
      ['worktree-out-of-scope'],
    ]);
    expect(receipt.outcome).toBe('corrective-capsule');
    expect(receipt.unresolved?.map((task) => [task.taskId, task.cause])).toEqual([[FIRST, 'worktree-out-of-scope']]);
    expect(messageFor(receipt, FIRST)).toContain(`(shared-worktree): the completion of task "${SECOND}" names it too`);
    expect(await completedTasks()).toEqual([SECOND]);
  });

  /** An out-of-scope claim leaves its task unresolved and runs no gate for it. The other task verifies and completes. */
  it('Settle_AnOutOfScopeClaim_LeavesTheOtherTasksVerifiedAndIsCorrectiveCapsule', async () => {
    const gate = gateLeaf();
    const reading = await observe(worktreeOf(SECOND), repository.baseCommit);
    if (reading.kind !== 'tree') throw new Error('The fixture is missing its worktree');
    const elsewhere = { ...reading, repository: '/repos/another/.git' };
    const receipt = receiptOf(
      await settle(
        { batchId: 'batch-out-of-scope', claims: [claimOn(FIRST), claimOn(SECOND)] },
        answering({ [worktreeOf(SECOND)]: elsewhere }),
        { gate },
      ),
    );
    expect(receipt.outcome).toBe('corrective-capsule');
    expect(receipt.acceptedTasks).toEqual([FIRST]);
    expect(tracesOf(receipt)).toEqual([[FIRST, 'verified']]);
    expect(receipt.unresolved?.map((task) => [task.taskId, task.cause])).toEqual([[SECOND, 'worktree-out-of-scope']]);
    expect(messageFor(receipt, SECOND)).toContain('(other-repository)');
    expect(gate.runs).toEqual([FIRST]);
    expect(await completedTasks()).toEqual([FIRST]);
  });

  /** A removed worktree gives a finding for a task that is not complete. The removed worktree of a complete task gives none. */
  it('Settle_ARemovedWorktree_GivesAFindingOnlyForATaskThatIsNotComplete', async () => {
    await recordCompletion(FIRST, worktreeOf(FIRST));
    const removed: TreeObserver = async (dir) => ({ kind: 'no-work-tree', path: dir });
    const gate = gateLeaf();
    const receipt = receiptOf(
      await settle({ batchId: 'batch-removed', claims: [claimOn(FIRST), claimOn(SECOND)] }, removed, { gate }),
    );
    expect(receipt.outcome).toBe('corrective-capsule');
    expect(findingsOf(receipt).map(([kind, subject]) => [kind, subject])).toEqual([['worktree-out-of-scope', SECOND]]);
    expect(messageFor(receipt, SECOND)).toContain('(not-a-worktree-root)');
    expect(tracesOf(receipt)).toEqual([[FIRST, 'already-complete']]);
    expect(gate.runs).toEqual([]);
  });

  /**
   * The first call observes each claim once before any gate. Verification rechecks the selected Git coordinate internally.
   * A retry of the recorded batch returns its receipt and observes nothing.
   */
  it('Settle_AFirstCallObservesItsClaimsAndARetryOfTheRecordedBatchObservesNothing', async () => {
    const seam = recording(observe);
    const batch = { batchId: 'batch-observed-once', claims: [claimOn(FIRST), claimOn(SECOND)] };
    const first = receiptOf(await settle(batch, seam.observer));
    expect(first.outcome).toBe('settled');
    expect(seam.calls).toEqual([
      [worktreeOf(FIRST), repository.baseCommit],
      [worktreeOf(SECOND), repository.baseCommit],
    ]);
    const retried = receiptOf(await settle(batch, seam.observer));
    expect(retried).toEqual(first);
    expect(seam.calls).toHaveLength(2);
  });

  /** A tree that git cannot observe gives a finding with the cause of git, and the other claim verifies. */
  it('Settle_AnUnobservableTree_GivesAFindingAndTheOtherClaimsVerify', async () => {
    const receipt = receiptOf(
      await settle(
        { batchId: 'batch-unobservable', claims: [claimOn(FIRST), claimOn(SECOND)] },
        answering({ [worktreeOf(SECOND)]: { kind: 'unobservable', cause: 'git did not end in time' } }),
      ),
    );
    expect(receipt.outcome).toBe('corrective-capsule');
    expect(receipt.acceptedTasks).toEqual([FIRST]);
    expect(receipt.unresolved?.map((task) => [task.taskId, task.cause])).toEqual([[SECOND, 'worktree-out-of-scope']]);
    expect(messageFor(receipt, SECOND)).toContain('(unobservable): git did not answer: git did not end in time');
    expect(await completedTasks()).toEqual([FIRST]);
  });

  /**
   * The static-analysis row of a verified segment names the head of its tree. The bundle trace carries that head as
   * `treeCommit` for each verified task, and the receipt trace omits the Git object name.
   */
  it(
    'Settle_AVerifiedTrace_CarriesTheTreeCommitInTheBundleOnly',
    async () => {
      const heads = await Promise.all([FIRST, SECOND].map(async (id) => [
        id, (await execFileAsync('git', ['rev-parse', 'HEAD'], { cwd: worktreeOf(id) })).trim(),
      ]));
      const receipt = receiptOf(await settle({ batchId: 'batch-tree-commit', claims: [claimOn(FIRST), claimOn(SECOND)] }, observe));
      expect(receipt.outcome).toBe('settled');
      expect(tracesOf(receipt)).toEqual([
        [FIRST, 'verified'],
        [SECOND, 'verified'],
      ]);
      expect((receipt.verification ?? []).map((trace) => Object.keys(trace).includes('treeCommit'))).toEqual([false, false]);
      const ref = receipt.bundleRefs[0];
      if (ref === undefined) throw new Error('the receipt names no bundle');
      const bundle = decodeSettlementBundle(await store.bundleStore.resolve(ref.digest));
      expect((bundle.verification ?? []).map((trace) => [trace.taskId, trace.treeCommit])).toEqual(heads);
    },
    GIT_CASE_TIMEOUT_MS,
  );

  /**
   * A completed claim with no `worktreePath` is neither observed nor judged. The other claim is observed once.
   * The compile of the segment that the claim needs refuses the call, and nothing runs or settles.
   */
  it('Settle_ACompletedClaimWithNoWorktreePath_IsNotObservedAndTheCompileRefusalStands', async () => {
    const seam = recording(observe);
    const gate = gateLeaf();
    const result = await settle(
      { batchId: 'batch-no-path', claims: [claimOn(FIRST), { taskId: SECOND, fields: { passed: true }, evidence: [] }] },
      seam.observer,
      { gate },
    );
    expect(result.success).toBe(false);
    expect(result.error?.code).toBe('INVALID_INPUT');
    expect(result.error?.message).toContain(`"${SECOND}" cannot be verified`);
    expect(seam.calls).toEqual([[worktreeOf(FIRST), repository.baseCommit]]);
    expect(gate.runs).toEqual([]);
    expect(await settlementRows()).toBe(0);
  });

  /**
   * The submission observes a clean tree and holds the batch. A file is added during the hold. The accepting decision
   * observes the held claims again, so the claim on that tree is unresolved and names the file, and the other task verifies.
   * The other task completes on the selected immutable coordinate.
   */
  it('Settle_AnAcceptingDecision_ObservesTheHeldClaimsAndAFileAddedDuringTheHoldIsUncommittedChanges', async () => {
    const seam = recording(observe);
    const holding = receiptOf(
      await settle(
        {
          batchId: 'batch-held-then-dirty',
          claims: [claimOn(FIRST), claimOn(SECOND)],
          deviations: [{ deviationKind: 'invalidated-assumption', statement: 'the store was not SQLite' }],
        },
        seam.observer,
      ),
    );
    expect(holding.outcome).toBe('deviation-pending');
    const deviationId = holding.pendingDeviations?.[0]?.deviationId;
    await writeFile(path.join(worktreeOf(FIRST), 'notes.txt'), 'uncommitted\n');
    const decided = receiptOf(
      await settle(
        {
          batchId: 'batch-held-then-dirty',
          decisions: [{ deviationId, decision: 'accepted', actor: 'reviewer', rationale: 'the assumption did not hold' }],
        },
        seam.observer,
      ),
    );
    expect(seam.calls).toEqual([
      [worktreeOf(FIRST), repository.baseCommit],
      [worktreeOf(SECOND), repository.baseCommit],
      [worktreeOf(FIRST), repository.baseCommit],
      [worktreeOf(SECOND), repository.baseCommit],
    ]);
    expect(decided.outcome).toBe('corrective-capsule');
    expect(decided.acceptedTasks).toEqual([SECOND]);
    expect(decided.unresolved?.map((task) => [task.taskId, task.cause])).toEqual([[FIRST, 'worktree-out-of-scope']]);
    expect(messageFor(decided, FIRST)).toContain('(uncommitted-changes): git status lists "notes.txt"');
    expect(await completedTasks()).toEqual([SECOND]);
  });
});
