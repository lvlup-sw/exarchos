/**
 * Full typed graphs retain approved context, with an explicit historical frontier control.
 * @oracle-sources: ../../src/verbs/prepare/handler.ts, literal authored graphs and source coordinates, the testgen emitter for a bound request
 */
import * as outputEconomy from '../../src/dispatch/core/economy.js';
import { summarizePreparedCapsuleReceipt } from '../../src/verbs/prepare/economy.js';
import { handleReadPreparedCapsule } from '../../src/verbs/prepare/read-prepared-capsule.js';
import { readDesignRecord } from '../../src/workflow/design-record/read.js';
import { preparedDetailDeliverable } from '../../src/verbs/prepare/economy.js';
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import fc from 'fast-check';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { capsuleDigest, contentDigest } from '../../src/contract/capsule/capsule-digest.js';
import { resolvePreparedCapsuleReferences } from '../../src/contract/capsule/capsule-references.js';
import { RemitCapsuleV1Schema, type RemitCapsuleV1 } from '../../src/contract/capsule/remit-capsule.js';
import type { DesignTask } from '../../src/workflow/design-record/schema.js';
import { decodePreparedBundle } from '../../src/contract/capsule/prepared-bundle.js';
import { deriveLocalOperatorIdentity, snapshotCallerAuthorization } from '../../src/dispatch/caller-identity.js';
import { mintDispatchContext, runWithDispatchContext } from '../../src/dispatch/dispatch-context.js';
import { EventStore } from '../../src/events/store.js';
import { handlePrepare, type PrepareDeps } from '../../src/verbs/prepare/handler.js';
import { PreparedCapsuleReceiptData } from '../../src/verbs/prepare/schemas.js';
import { ContentDigestV1Schema } from '../../src/workflow/admission/types.js';
import { dispatch as testgen } from '../../src/testgen/contract/operations.js';
import { createInMemoryResolver } from '../../src/workflow/capabilities/resolver.js';
import { makeTempDir, rmrfAsync } from '../../tools/test-helpers/temp-dir.js';
import { approvedProfileDigest, task, textOf } from '../helpers/capsule/prepared-authority.js';

const STREAM = 'full-graph';
const BASE = 'codex/integration';
const HEAD = 'a'.repeat(40);
const cleanup: (() => Promise<void> | void)[] = [];

afterEach(async () => {
  vi.restoreAllMocks();
  for (const close of cleanup.splice(0).reverse()) await close();
});

function digest(text: string): string {
  return createHash('sha256').update(text).digest('hex');
}

async function fixture(text: string) {
  const root = makeTempDir('prepare-full-graph-');
  cleanup.push(() => rmrfAsync(root));
  const checkout = path.join(root, 'checkout');
  await mkdir(checkout);
  await writeFile(path.join(checkout, 'plan.md'), text);
  const stateDir = path.join(root, 'state');
  const events = new EventStore(stateDir);
  await events.initialize();
  cleanup.push(() => events.close());
  await events.append(STREAM, { type: 'workflow.started', schemaVersion: '1.1', data: {
    featureId: STREAM, workflowType: 'feature', initialPhase: 'delegate',
  } });
  await events.append(STREAM, { type: 'state.patched', data: { patch: { 'synthesis.integrationBranch': BASE } } });
  const deps: PrepareDeps = {
    now: () => '2026-11-14T00:00:00.000Z', catalogInvariants: () => [],
    scopeGit: {
      observe: async () => ({ kind: 'repository', toplevel: checkout, repository: path.join(checkout, '.git') }),
      commitOf: async (_checkout, ref) => ref.startsWith('refs/tags/') ? { kind: 'absent' } : { kind: 'commit', commit: HEAD },
      isAncestor: async () => ({ kind: 'ancestor' }),
    },
  };
  const call = (overrides: PrepareDeps = {}) => {
    const identity = deriveLocalOperatorIdentity(stateDir);
    const dispatch = mintDispatchContext(undefined, snapshotCallerAuthorization(identity,
      createInMemoryResolver(['fs:read', 'fs:write', 'shell:exec', 'remit'])));
    return runWithDispatchContext(dispatch, () => handlePrepare({ featureId: STREAM, repoRoot: checkout, intent: {
      mode: 'compile', designRef: 'plan.md', approval: { decision: 'approved', verificationProfileDigest: approvedProfileDigest(checkout), designDigest: digest(text) },
    } }, stateDir, { stateDir, eventStore: events, enableTelemetry: false }, { ...deps, ...overrides }));
  };
  const prepare = async (overrides: PrepareDeps = {}) => {
    const result = await call(overrides);
    expect(result.success, JSON.stringify(result.error)).toBe(true);
    const receipt = PreparedCapsuleReceiptData.parse(result.data);
    return { ...receipt, capsule: RemitCapsuleV1Schema.parse(receipt.capsule) };
  };
  return { checkout, events, call, prepare };
}

/** A plan with two requirements and an optional decisions list. */
function planOf(tasks: readonly DesignTask[], decisions?: readonly Record<string, unknown>[]): string {
  const plan = { version: 1, requirements: ['DR-1', 'DR-2'], ...(decisions === undefined ? {} : { decisions }), tasks };
  return `## Design & Rationale\n### DR-1: Requirement\nKeep all work.\n### DR-2: Second requirement\nKeep the rest.\n` +
    `## Tasks\n\`\`\`remit-plan-v1\n${JSON.stringify(plan)}\n\`\`\`\n`;
}

/** One decision entry. */
function decision(id: string, patch: Record<string, unknown> = {}): Record<string, unknown> {
  return { id, question: `Question ${id}?`, default: `Default ${id}.`, status: 'approved', appliesTo: ['DR-1'], round: 1, ...patch };
}

/** The capsule digest with the per-run checkout paths set to fixed values. Nothing else in the capsule depends on the temporary directory. */
function fixedPathDigest(capsule: RemitCapsuleV1): string {
  const { settlementContract } = capsule;
  const scope = settlementContract.scope;
  if (scope === undefined) throw new Error('Missing capsule scope');
  return capsuleDigest({ ...capsule, settlementContract: { ...settlementContract,
    scope: { ...scope, repository: '/fixed/checkout/.git', checkout: '/fixed/checkout' } } });
}

function threeWaves() {
  return [task('root'), task('left', { blockedBy: ['root'] }), task('right', { blockedBy: ['root'] }),
    task('finish', { blockedBy: ['right', 'left'] })];
}

describe('complete approved graph compilation', () => {
  it('ThreeWaves_OneGraph_PreservesOrderedEdgesJoinsAndForkContracts', async () => {
    const s = await fixture(textOf(threeWaves()));
    const receipt = await s.prepare();
    expect(receipt.capsule.provenance.compilerVersion).toBe('remit-prepare-10');
    expect(receipt.capsule.graph.tasks.map(node => [node.taskId, node.stepId, node.stage])).toEqual([
      ['root', 'delegate', { kind: 'task-batch', stepId: 'delegate' }],
      ['left', 'delegate', { kind: 'task-batch', stepId: 'delegate' }],
      ['right', 'delegate', { kind: 'task-batch', stepId: 'delegate' }],
      ['finish', 'delegate', { kind: 'task-batch', stepId: 'delegate' }],
    ]);
    expect(receipt.capsule.graph.dependencies).toEqual([
      { from: 'root', to: 'left' }, { from: 'root', to: 'right' },
      { from: 'right', to: 'finish' }, { from: 'left', to: 'finish' },
    ]);
    expect(receipt.capsule.graph.joins).toEqual([{
      joinId: `join:${digest(JSON.stringify('finish'))}`, forTaskId: 'finish', waitsFor: ['right', 'left'], mode: 'all',
    }]);
    expect(receipt.capsule.settlementContract.requiredResults).toEqual(['root', 'left', 'right', 'finish']);
    expect(receipt.capsule.settlementContract).toMatchObject({ skipPhases: [], verificationMode: 'immutable-task-diff-v1' });
    expect(receipt.capsule.contracts.taskResults.root?.some(field => field.name === 'forkCommit')).toBe(false);
    for (const id of ['left', 'right', 'finish']) {
      expect(receipt.capsule.contracts.taskResults[id]).toContainEqual({ name: 'forkCommit', type: 'string', required: true });
    }
    expect((await s.prepare()).operationId).toBe(receipt.operationId);
    expect((await s.events.query(STREAM)).filter(row => row.type === 'workflow.prepared')).toHaveLength(1);
  });

  it('CompletedAncestor_RemainsReferencedWithoutGrantingStanding', async () => {
    const s = await fixture(textOf(threeWaves()));
    for (const id of ['root', 'left', 'right', 'finish']) {
      await s.events.append(STREAM, { type: 'task.completed', data: { taskId: id } });
    }
    const receipt = await s.prepare();
    expect(receipt.capsule.graph.tasks.map(node => node.taskId)).toEqual(['root', 'left', 'right', 'finish']);
    expect(receipt.capsule.settlementContract.requiredResults).toEqual(['root', 'left', 'right', 'finish']);
    expect(receipt.capsule.graph.dependencies).toHaveLength(4);
  });

  it('Context_MissingDecision_RefusesBeforePublishing', async () => {
    const knowledgeSlice = { invariantIds: [], adrRefs: ['ADR-missing'], symbols: [], files: [] };
    const s = await fixture(textOf([task('root', { knowledgeSlice })]));
    const rows = await s.events.query(STREAM);
    expect(await s.call()).toMatchObject({
      success: false,
      error: { code: 'SCOPE_UNRESOLVED', message: expect.stringContaining('ADR-missing') },
    });
    expect(await s.events.query(STREAM)).toEqual(rows);
  });

  it('Context_ApprovedBytesOnly_SurvivesAnEditedSource', async () => {
    const authored = task('root', { title: 'Approved title', instructions: 'Preserve the approved behavior.',
      acceptance: ['Keep exact acceptance.'], knowledgeSlice: { invariantIds: ['INV-1'], adrRefs: ['ADR-1'], symbols: ['compile'], files: ['src/a.ts'] } });
    const text = textOf([authored]);
    const s = await fixture(text);
    await mkdir(path.join(s.checkout, '.remit', 'knowledge'), { recursive: true });
    await writeFile(path.join(s.checkout, '.remit', 'knowledge', 'ADR-1.md'), 'Keep this component separate.\n');
    const receipt = await s.prepare({ catalogInvariants: () => {
      writeFileSync(path.join(s.checkout, 'plan.md'), textOf([task('replacement')]));
      return [
        { id: 'INV-1', summary: 'Keep the public contract.' },
        { id: 'irrelevant', summary: 'Only applies to another component.', appliesTo: ['different/**'] },
      ];
    } });
    const start = text.indexOf(JSON.stringify(authored));
    const end = start + JSON.stringify(authored).length;
    const line = text.slice(0, start).split('\n').length;
    expect(receipt.capsule.graph.tasks[0]?.taskContext).toEqual({
      taskId: 'root', title: 'Approved title', instructions: 'Preserve the approved behavior.',
      files: ['root.ts'], testFiles: [], acceptance: ['Keep exact acceptance.'],
      riskTier: 'low', boundaryTouching: false, testLayer: 'unit', blockedBy: [], resultContractRef: 'root',
      knowledgeSlice: { invariantIds: ['INV-1'], adrRefs: ['ADR-1'], symbols: ['compile'], files: ['src/a.ts'] },
      boundKnowledge: expect.objectContaining({
        mustPreserve: expect.arrayContaining([{ id: 'INV-1', statement: 'Keep the public contract.' }]),
        rationale: [{ id: 'DR-1', statement: 'DR-1: Requirement\nKeep all work.' }],
        decisions: [{ reference: '.remit/knowledge/ADR-1.md', digest: expect.stringMatching(/^[a-f0-9]{64}$/), text: 'Keep this component separate.\n' }],
      }),
      source: { reference: 'plan.md', digest: digest(text), span: { start, end, startLine: line, endLine: line } },
    });
    expect(receipt.capsule.graph.tasks[0]?.taskContext?.boundKnowledge?.mustPreserve)
      .not.toContainEqual(expect.objectContaining({ id: 'irrelevant' }));
    const ref = receipt.bundleRefs?.[0];
    if (ref === undefined) throw new Error('Missing prepared custody');
    const stored = decodePreparedBundle(await s.events.bundleStore.resolve(ContentDigestV1Schema.parse(ref.digest)));
    expect(stored.designRecord?.text).toBe(text);
    expect(stored.capsule).toEqual(receipt.capsule);
  });


  it('DefaultTypedCompiler_ActivatesCompleteApprovedGraph', async () => {
    const s = await fixture(textOf(threeWaves()));
    const receipt = await s.prepare();
    expect(receipt.capsule.provenance.compilerVersion).toBe('remit-prepare-10');
    expect(receipt.capsule.settlementContract.integration).toBeDefined();
    expect(receipt.capsule.graph.stages?.map(stage => stage.kind)).toEqual(['task-batch', 'critic', 'boundary']);
    expect(receipt.capsule.graph.tasks.map(node => node.taskId)).toEqual(['root', 'left', 'right', 'finish']);
    expect(receipt.capsule.graph.dependencies).toHaveLength(4);
    expect(receipt.capsule.settlementContract.verificationMode).toBe('immutable-task-diff-v1');
  });

  /**
   * The typed prepare resolves the catalog again at the critic step. The authority binds both catalogs as guidance. Only compiled enforcement enters the critic's executable set.
   * An invariant whose phase affinity names only review is in the critic catalog and not in the catalog of the batch step.
   */
  it('DefaultTypedCompiler_PinsTheCatalogOfTheCriticStep', async () => {
    const s = await fixture(textOf(threeWaves()));
    const phases: string[] = [];
    const receipt = await s.prepare({ catalogInvariants: (_type, phase) => {
      phases.push(phase);
      return phase === 'review'
        ? [{ id: 'REVIEW-2', summary: 'a review statement', audit: true }, { id: 'REVIEW-1', summary: 'another review statement' }]
        : [{ id: 'BATCH-1', summary: 'a batch statement' }];
    } });
    expect(phases).toContain('review');
    const critic = receipt.capsule.graph.stages?.find(stage => stage.kind === 'critic');
    expect(critic?.kind === 'critic' ? critic.reviewContext : undefined).toMatchObject({
      invariantIds: ['SDLC-2', 'SDLC-3'],
    });
    expect(receipt.capsule.settlementContract.invariantPolicy?.rules.map(rule => rule.id)).toEqual(['SDLC-2', 'SDLC-3']);
    expect(receipt.capsule.authority.invariants.map(invariant => invariant.id)).toEqual(expect.arrayContaining(['BATCH-1', 'REVIEW-1', 'REVIEW-2']));
  });

  it('WholeGraph_InvalidDisconnectedComponent_RefusesWithoutCustody', async () => {
    const s = await fixture(textOf([task('root'), task('bad', { blockedBy: ['missing'] })]));
    const rows = await s.events.query(STREAM);
    const put = vi.spyOn(s.events.bundleStore, 'putThenReference');
    const claim = vi.spyOn(s.events.getAppender(), 'decideOnce');
    expect(await s.call()).toMatchObject({ success: false, error: { code: 'PLAN_UNSOUND' } });
    expect(await s.events.query(STREAM)).toEqual(rows);
    expect(put).not.toHaveBeenCalled();
    expect(claim).not.toHaveBeenCalled();
  });

  it('JoinIdentity_AnAuthoredCollision_UsesOneStableFreeId', async () => {
    const collision = `join:${digest(JSON.stringify('finish'))}`;
    const s = await fixture(textOf([...threeWaves(), task(collision)]));
    const receipt = await s.prepare();
    expect(receipt.capsule.graph.joins[0]?.joinId).toBe(`${collision}:1`);
    expect(new Set([...receipt.capsule.graph.tasks.map(node => node.taskId), ...receipt.capsule.graph.joins.map(join => join.joinId)]).size).toBe(6);
  });

  it('GraphModel_AuthoredChainsKeepEveryEdgeAndContext', async () => {
    await fc.assert(fc.asyncProperty(fc.integer({ min: 2, max: 6 }), async count => {
      const tasks = Array.from({ length: count }, (_, index) => task(`node-${index}`, { blockedBy: index === 0 ? [] : [`node-${index - 1}`] }));
      const s = await fixture(textOf(tasks));
      const receipt = await s.prepare();
      expect(receipt.capsule.graph.tasks.map(node => node.taskId)).toEqual(tasks.map(entry => entry.id));
      expect(receipt.capsule.graph.dependencies).toEqual(tasks.slice(1).map((entry, index) => ({ from: `node-${index}`, to: entry.id })));
      expect(receipt.capsule.graph.tasks.map(node => node.taskContext?.instructions)).toEqual(tasks.map(entry => entry.instructions));
      expect(receipt.capsule.graph.joins).toEqual([]);
    }), { seed: 192703, numRuns: 8 });
  });

  it('ThirtyTasks_CompileWithinTheBoundAndRetainEveryContext', async () => {
    const tasks = Array.from({ length: 30 }, (_, index) => task(`node-${index}`, { blockedBy: index < 10 ? [] : [`node-${index - 10}`, `node-${(index - 10 + 1) % 10 + (index >= 20 ? 10 : 0)}`] }));
    const s = await fixture(textOf(tasks));
    const started = performance.now();
    const receipt = await s.prepare();
    console.info(JSON.stringify({ measurement: 'thirty-task-prepare', elapsedMs: performance.now() - started }));
    for (const node of receipt.capsule.graph.tasks) {
      const envelope = { context: node.taskContext, resultContract: receipt.capsule.contracts.taskResults[node.taskId] };
      expect(Buffer.byteLength(JSON.stringify(envelope), 'utf8')).toBeLessThanOrEqual(24000);
    }
    expect(receipt.capsule.graph.tasks).toHaveLength(30);
    expect(receipt.capsule.graph.tasks.every(node => node.taskContext !== undefined)).toBe(true);
    expect(receipt.capsule.graph.dependencies).toHaveLength(40);
    const backend = s.events.getAppender().ensureSqliteBackendSync();
    const original = backend.lookupOperationClaim(receipt.operationId);
    expect(original?.result).toMatchObject({ capsule: receipt.capsule });
    expect(outputEconomy.estimateOutputTokens(receipt)).toBeGreaterThan(8000);
    const summary = summarizePreparedCapsuleReceipt(receipt); expect(summary.detailRead).toBeDefined();
    const replay = await s.prepare(); expect(replay).toEqual(receipt);
    expect(backend.lookupOperationClaim(receipt.operationId)).toEqual(original);
    const invocation = summary.detailRead; if (invocation === undefined) throw new Error('Missing read invocation');
    const detail = await handleReadPreparedCapsule(invocation.arguments, '', { stateDir: '', eventStore: s.events });
    expect(detail.success, JSON.stringify(detail)).toBe(true);
  });

  /** A decision that applies to a requirement reaches each task that implements it. A decision that names a task reaches that task. */
  it('Decisions_BindToEachTaskThatTheyReach_AndTheReceiptCountsThem', async () => {
    const text = planOf([task('root'), task('left', { implements: ['DR-2'], blockedBy: ['root'] }), task('right', { blockedBy: ['root'] })], [
      decision('D-1'),
      decision('D-2', { status: 'answered', answer: 'Answer D-2.', appliesTo: ['left'] }),
      decision('D-3', { status: 'delegated', appliesTo: ['DR-2'] }),
    ]);
    const s = await fixture(text);
    const receipt = await s.prepare();
    const bound = (id: string) => receipt.capsule.graph.tasks.find(node => node.taskId === id)?.taskContext?.boundKnowledge;
    const record = (body: string) => ({ reference: 'plan.md', digest: contentDigest(body), text: body });
    expect(bound('root')?.decisions).toEqual([record('D-1: Question D-1?\nDefault D-1.')]);
    expect(bound('right')?.decisions).toEqual([record('D-1: Question D-1?\nDefault D-1.')]);
    expect(bound('left')?.decisions).toEqual([record('D-2: Question D-2?\nAnswer D-2.')]);
    expect(bound('left')?.delegatedChoices.at(-1)).toEqual({ id: 'D-3', statement: 'Question D-3?\nDefault: Default D-3.' });
    for (const id of ['root', 'right']) expect(bound(id)?.delegatedChoices).not.toContainEqual(expect.objectContaining({ id: 'D-3' }));
    expect(receipt.decisions).toEqual({ approved: 1, answered: 1, delegated: 1, unbound: [] });
    expect(summarizePreparedCapsuleReceipt(receipt)).toMatchObject({
      counts: { unboundDecisions: 0 }, decisions: { approved: 1, answered: 1, delegated: 1, unbound: [] },
    });
    expect(await s.prepare()).toEqual(receipt);
  });

  /**
   * The receipt names each limit of the input domain of a testgen check that the approved table does not cover.
   * Prepare does not refuse for it, a decision with a covered domain adds no limit, and the summary keeps the limits.
   */
  it('Decisions_WithATestgenCheck_NameTheLimitsThatTheTableDoesNotCover', async () => {
    const expected = { kind: 'string', alphabet: '0123456789+', minLength: 1, maxLength: 4 };
    const badge = { kind: 'testgen', domain: { input: { kind: 'integer', min: '0', max: '1000' }, expected },
      cases: [{ input: '0', expected: '0' }, { input: '99', expected: '99' }, { input: '100', expected: '99+' }] };
    const mode = { kind: 'testgen', domain: { input: { kind: 'enum', values: ['a', 'b'] }, expected: { kind: 'boolean' } },
      cases: [{ input: 'a', expected: true }, { input: 'b', expected: false }] };
    const text = planOf([task('root'), task('other', { implements: ['DR-2'] })], [
      decision('D-1', { check: badge }), decision('D-2', { check: mode }), decision('D-3', { check: { kind: 'test', path: 'tests/unit/badge.test.ts' } }),
    ]);
    const s = await fixture(text);
    const receipt = await s.prepare();
    const uncovered = [
      { decisionId: 'D-1', path: 'input', value: '1' }, { decisionId: 'D-1', path: 'input', value: '999' },
      { decisionId: 'D-1', path: 'input', value: '1000' },
    ];
    expect(receipt.decisions).toEqual({ approved: 3, answered: 0, delegated: 0, unbound: [], uncovered });
    expect(PreparedCapsuleReceiptData.safeParse(receipt).success).toBe(true);
    expect(summarizePreparedCapsuleReceipt(receipt)).toMatchObject({ counts: { uncoveredLimits: 3 }, decisions: { uncovered } });
    expect(await s.prepare()).toEqual(receipt);
  });

  /**
   * Each approved decision with a testgen check binds its testgen request to each task that it reaches.
   * The `propertyRef` is the unit reference of the decision, and the cases are the approved table with no change.
   * A `test` check and a task that no checked decision reaches bind no request. Testgen emits each approved case under that reference.
   */
  it('Decisions_WithATestgenCheck_BindTheRequestOfTheApprovedTableToTheTask', async () => {
    const table = [{ input: '0', expected: '0' }, { input: '99', expected: '99' }, { input: '100', expected: '99+' }];
    const domain = { input: { kind: 'integer', min: '0', max: '1000' }, expected: { kind: 'string', alphabet: '0123456789+', minLength: 1, maxLength: 4 } };
    const text = planOf([task('root'), task('other', { implements: ['DR-2'] })], [
      decision('D-1', { check: { kind: 'testgen', domain, cases: table } }),
      decision('D-2', { check: { kind: 'test', path: 'tests/unit/badge.test.ts' } }),
    ]);
    const s = await fixture(text);
    const receipt = await s.prepare();
    const bound = (taskId: string) => receipt.capsule.graph.tasks.find(node => node.taskId === taskId)?.taskContext?.boundKnowledge;
    const reference = `${STREAM}#D-1@1`;
    expect(bound('root')?.checks).toEqual([{ decisionId: 'D-1', request: {
      contractVersion: 2, propertyRef: reference, assumptions: [],
      domain: { kind: 'record', fields: domain }, cases: table,
    } }]);
    expect(bound('other')).not.toHaveProperty('checks');
    const request = bound('root')?.checks?.[0]?.request;
    const emitted = testgen('generate_property_tests', { ...request, framework: 'vitest', frameworkVersion: '3.2.7',
      target: { path: 'tests/badge.test.ts', bindingModule: 'src/badge-binding.ts' } });
    if (!emitted.ok) throw new Error(JSON.stringify(emitted));
    expect(emitted.propertyRefs).toEqual([reference]);
    expect(emitted.fixture.cases).toEqual(table);
    expect(await s.prepare()).toEqual(receipt);
  });

  /** Knowledge files and plan decisions share the sixteen entries of a task. Each decision that does not fit is named, and no limit is raised. */
  it('Decisions_OverTheSixteenEntryLimit_AreNamedInTheReceipt', async () => {
    const knowledgeSlice = { invariantIds: [], adrRefs: ['ADR-1'], symbols: [], files: [] };
    const text = planOf([task('root', { knowledgeSlice }), task('other', { implements: ['DR-2'] })],
      Array.from({ length: 17 }, (_, index) => decision(`D-${index + 1}`)));
    const s = await fixture(text);
    await mkdir(path.join(s.checkout, '.remit', 'knowledge'), { recursive: true });
    await writeFile(path.join(s.checkout, '.remit', 'knowledge', 'ADR-1.md'), 'Keep this component separate.\n');
    const receipt = await s.prepare();
    const root = receipt.capsule.graph.tasks.find(node => node.taskId === 'root')?.taskContext?.boundKnowledge;
    expect(root?.decisions.map(entry => entry.reference)).toEqual(['.remit/knowledge/ADR-1.md', ...Array.from({ length: 15 }, () => 'plan.md')]);
    expect(root?.decisions.at(-1)?.text).toBe('D-15: Question D-15?\nDefault D-15.');
    expect(receipt.capsule.graph.tasks.find(node => node.taskId === 'other')?.taskContext?.boundKnowledge?.decisions).toEqual([]);
    expect(receipt.decisions).toEqual({ approved: 17, answered: 0, delegated: 0,
      unbound: [{ taskId: 'root', decisionId: 'D-16' }, { taskId: 'root', decisionId: 'D-17' }] });
    expect(summarizePreparedCapsuleReceipt(receipt).summary).toContain('2 did not fit');
  });

  /** Custody admits plan decisions only after the knowledge files, from the source design record, each id once, with the digest of its text. */
  it('Decisions_CustodyRefusesAMisplacedOrRepeatedPlanDecision', async () => {
    const knowledgeSlice = { invariantIds: [], adrRefs: ['ADR-1'], symbols: [], files: [] };
    const s = await fixture(planOf([task('root', { knowledgeSlice }), task('other', { implements: ['DR-2'] })], [decision('D-1')]));
    await mkdir(path.join(s.checkout, '.remit', 'knowledge'), { recursive: true });
    await writeFile(path.join(s.checkout, '.remit', 'knowledge', 'ADR-1.md'), 'Keep this component separate.\n');
    const receipt = await s.prepare();
    const ref = receipt.bundleRefs?.[0];
    if (ref === undefined) throw new Error('Missing prepared custody');
    const { definition } = decodePreparedBundle(await s.events.bundleStore.resolve(ContentDigestV1Schema.parse(ref.digest)));
    const withDecisions = (edit: (entries: { reference: string; digest: string; text: string }[]) => typeof entries) => {
      const tasks = receipt.capsule.graph.tasks.map(node => {
        const context = node.taskContext;
        const bound = context?.boundKnowledge;
        if (node.taskId !== 'root' || context === undefined || bound === undefined) return node;
        return { ...node, taskContext: { ...context, boundKnowledge: { ...bound, decisions: edit([...bound.decisions]) } } };
      });
      return resolvePreparedCapsuleReferences({ ...receipt.capsule, graph: { ...receipt.capsule.graph, tasks } }, { definition }).ok;
    };
    expect(withDecisions(entries => entries)).toBe(true);
    expect(withDecisions(entries => [...entries].reverse())).toBe(false);
    expect(withDecisions(entries => entries.map((entry, index) => index === 1 ? { ...entry, reference: 'other.md' } : entry))).toBe(false);
    expect(withDecisions(entries => [...entries, ...entries.slice(1)])).toBe(false);
    expect(withDecisions(entries => entries.map((entry, index) => index === 1 ? { ...entry, text: 'Untagged text.', digest: contentDigest('Untagged text.') } : entry))).toBe(false);
    expect(withDecisions(entries => entries.map((entry, index) => index === 1 ? { ...entry, text: `${entry.text} edited` } : entry))).toBe(false);
  });

  /**
   * A plan with no decisions list compiles to the capsule of the build before decisions were bound.
   * The pinned digest was measured with that build. Only the temporary checkout paths are set to fixed values.
   */
  it('NoDecisionsList_PreparesToTheSameCapsuleDigestAsBefore', async () => {
    const receipt = await (await fixture(textOf(threeWaves()))).prepare();
    expect(fixedPathDigest(receipt.capsule)).toBe('4aa35c93a5e96309b452716125affdfc55f7451b53eb2858b169f6e435814785');
    expect(receipt).not.toHaveProperty('decisions');
    expect(summarizePreparedCapsuleReceipt(receipt)).not.toHaveProperty('decisions');
  });

  /** Exact escaped UTF-8 context limits are enforced before prepared custody is published. */
  it('Context_ExactUtf8Limit_AndOneOver_Preflight', async () => {
    const measurement = vi.spyOn(outputEconomy, 'estimateOutputTokens');
    for (const instructions of ['x'.repeat(6000), '界'.repeat(2000), '\"'.repeat(6000)]) {
      const make = (padding: number) => task('bounded', { instructions,
        acceptance: Array.from({ length: 12 }, (_, i) => `${i}:` + 'a'.repeat(1 + Math.floor(padding / 12) + (i < padding % 12 ? 1 : 0))) });
      const base = await fixture(textOf([make(0)])); const receipt = await base.prepare();
      const context = receipt.capsule.graph.tasks[0]?.taskContext; if (context === undefined) throw new Error('Missing context');
      const size = (padding: number) => {
        const authored = make(padding); const text = textOf([authored]);
        const read = readDesignRecord(Buffer.from(text), context.source.reference); if (read.kind !== 'typed') throw new Error('Invalid plan');
        const entry = read.snapshot.tasks[0]; if (entry === undefined) throw new Error('Missing task');
        return Buffer.byteLength(JSON.stringify({ context: { ...context, instructions, acceptance: authored.acceptance,
          source: { ...context.source, digest: read.snapshot.digest, span: entry.span } }, resultContract: receipt.capsule.contracts.taskResults.bounded }), 'utf8');
      };
      let padding = 24000 - size(0);
      for (let count = 0; count < 5 && size(padding) !== 24000; count++) padding += 24000 - size(padding);
      expect(size(padding)).toBe(24000);
      const exact = await fixture(textOf([make(padding)])); const accepted = await exact.prepare();
      const maximumCalls = measurement.mock.calls.filter(([value]) => typeof value === 'object' && value !== null
        && 'data' in value && typeof value.data === 'object' && value.data !== null
        && 'operationId' in value.data && value.data.operationId === 'x'.repeat(256));
      expect(maximumCalls.length).toBeGreaterThan(0);
      expect(JSON.stringify(maximumCalls.at(-1))).toContain(String(Number.MAX_SAFE_INTEGER));
      expect(preparedDetailDeliverable(accepted.capsule)).toBe(true);
      const over = await fixture(textOf([make(padding + 1)])); const before = await over.events.query(STREAM);
      expect(size(padding + 1)).toBe(24001);
      const refused = await over.call(); expect(refused.success).toBe(false); expect(refused.error?.code).toBe('CAPSULE_UNSOUND');
      expect(await over.events.query(STREAM)).toEqual(before);
    }
  });

});
