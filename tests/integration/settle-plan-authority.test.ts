/**
 * Settlement phase authority uses immutable whole plans and committing completion rows.
 * @oracle-sources: ../../src/verbs/settle/handler.ts, persisted receipts and independent completion traces
 */
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { capsuleDigest, contentDigest } from '../../src/contract/capsule/capsule-digest.js';
import { encodePreparedBundle, type PreparedBundleV1 } from '../../src/contract/capsule/prepared-bundle.js';
import { resolveConfig } from '../../src/config/resolve.js';
import type { DispatchContext } from '../../src/dispatch/core/dispatch.js';
import { EventStore } from '../../src/events/store.js';
import { SqliteBackend } from '../../src/storage/sqlite-backend.js';
import { ACTION_HANDLERS } from '../../src/verbs/composite.js';
import { productionExecuteDeps } from '../../src/verbs/execute/executor.js';
import { configDigestAt } from '../../src/verbs/prepare/prepare-scope.js';
import { handleSettle } from '../../src/verbs/settle/handler.js';
import { SettlementReceiptData } from '../../src/verbs/settle/schemas.js';
import { loadPreparedCustody, selectPreparedAuthority } from '../../src/workflow/capsule/prepared-custody.js';
import { observeRepository } from '../../src/utils/git-tree.js';
import { fixture, prepared, task } from '../helpers/capsule/prepared-authority.js';
import { settlementFixture } from '../helpers/capsule/settlement-fixture.js';
import { scopedRepository } from '../helpers/scoped-repository.js';
import { nodeTestProfile } from '../helpers/verification-profile.js';
import { makeTempDir, rmrfAsync } from '../../tools/test-helpers/temp-dir.js';
import { runAsTrustedCaller, seedActivePhaseAttempt } from '../../tools/test-helpers/trusted-context.js';

const STREAM = 'wf-capsule-corpus';
const A = 'task-compile';
const B = 'task-verify';
const cleanup: (() => Promise<void> | void)[] = [];
afterEach(async () => {
  vi.restoreAllMocks();
  for (const close of cleanup.splice(0).reverse()) await close();
});

async function store() {
  const stateDir = makeTempDir('settle-authority-');
  cleanup.push(() => rmrfAsync(stateDir));
  const backend = new SqliteBackend(path.join(stateDir, 'remit.db'));
  backend.initialize();
  cleanup.push(() => backend.close());
  const events = new EventStore(stateDir, { backend });
  await events.initialize();
  cleanup.push(() => events.close());
  const repo = await scopedRepository({ integrationBranch: 'integration', files: { 'check.cjs': 'process.exit(0);' } });
  cleanup.push(() => rmrfAsync(repo.root));
  const location = await observeRepository(repo.checkout);
  if (location.kind !== 'repository') throw new Error('Missing fixture repository');
  const scope = { checkout: repo.checkout, repository: location.repository, configDigest: await configDigestAt(repo.checkout) };
  const trees = new Map([
    [A, await repo.worktreeFor(A, { 'compile.ts': 'export {};' })],
    [B, await repo.worktreeFor(B, { 'verify.ts': 'export {};' })],
  ]);
  await repo.land(A);
  await repo.land(B);
  const ctx: DispatchContext = { stateDir, eventStore: events, enableTelemetry: false };
  return { stateDir, backend, events, ctx, repo, scope, trees };
}
type Store = Awaited<ReturnType<typeof store>>;

function bundle(s: Store, version = 7, ids = [A, B]): PreparedBundleV1 {
  const { capsule } = fixture();
  capsule.identity.capsuleVersion = version;
  capsule.contracts.taskResults = {};
  capsule.settlementContract.requiredResults = ids;
  const profile = nodeTestProfile();
  profile.staticAnalysis = { state: 'resolved', source: 'config', checks: [
    { name: 'lint', command: { state: 'resolved', argv: [process.execPath, 'check.cjs'], source: 'config' } },
  ] };
  profile.integration.command = { state: 'resolved', argv: [process.execPath, 'check.cjs'], source: 'config' };
  const compiled = settlementFixture({ capsule, scope: s.scope, baseCommit: s.repo.baseCommit,
    baseRef: s.repo.integrationBranch, profile, tasks: ids.map(id => task(id)) });
  return { capsule: compiled.capsule, definition: compiled.definition, designRecord: compiled.designRecord };
}

async function prepare(s: Store, b = bundle(s), storedBytes = encodePreparedBundle(b)) {
  const digest = await s.events.bundleStore.put(storedBytes);
  const ref = { artifactId: `run-bundle:test-${b.capsule.identity.capsuleVersion}`, digest };
  const source = prepared(b);
  return s.events.append(STREAM, { type: 'workflow.prepared', schemaVersion: '1.0',
    operationId: `outer-${b.capsule.identity.capsuleVersion}`, correlationId: 'correlation-distinct', causationId: 'cause-distinct',
    data: { ...source.data, bundleRefs: [ref] } });
}
async function seed(s: Store, completed: readonly string[] = []) {
  await seedActivePhaseAttempt(s.events, STREAM);
  await s.events.append(STREAM, { type: 'workflow.transition', data: { from: 'plan-review', to: 'delegate' } });
  await s.events.append(STREAM, { type: 'state.patched', data: { patch: { tasks: [{ id: A, title: A, status: 'complete' }], riskTier: 'low', boundaryTouching: false } } });
  for (const taskId of completed) await s.events.append(STREAM, { type: 'task.completed', data: { taskId } });
}
function args(s: Store, tasks = [A, B]) {
  return { featureId: STREAM, capsuleVersion: 7, batchId: 'batch',
    claims: tasks.map(taskId => ({ taskId, fields: { worktreePath: s.trees.get(taskId) }, evidence: [] })) };
}
function settle(s: Store, overrides: Record<string, unknown> = {}, ctx = s.ctx) {
  return runAsTrustedCaller(s.stateDir, () => handleSettle({ ...args(s), ...overrides }, s.stateDir, ctx,
    { execute: productionExecuteDeps(ACTION_HANDLERS, 'verb') }));
}
async function receipt(s: Store, overrides: Record<string, unknown> = {}) {
  const result = await settle(s, overrides);
  expect(result.success, JSON.stringify(result)).toBe(true);
  return SettlementReceiptData.parse(result.data);
}
async function settledRows(s: Store) { return s.events.query(STREAM, { type: 'execution.settled' }); }

/** The hook races only settlement transactions. Custody is never read inside their closures. */
function race(s: Store, before: (attempt: number) => Promise<void>) {
  const appender = s.events.getAppender();
  const original = appender.decideOnce.bind(appender);
  const resolve = s.events.bundleStore.resolve.bind(s.events.bundleStore);
  let committing = false;
  let attempts = 0;
  vi.spyOn(s.events.bundleStore, 'resolve').mockImplementation(async digest => {
    expect(committing).toBe(false);
    return resolve(digest);
  });
  vi.spyOn(appender, 'decideOnce').mockImplementation(async (id, digest, closure) => {
    if (!id.startsWith('settle:')) return original(id, digest, closure);
    await before(++attempts);
    return original(id, digest, tx => {
      committing = true;
      try { return closure(tx); } finally { committing = false; }
    });
  });
  return () => attempts;
}

describe('settle whole-plan authority', () => {
  it('Settle_BareCompletionOutsideTheBatch_DoesNotAdvance', async () => {
    const s = await store(); await seed(s, [A, B]); await prepare(s);
    expect(await receipt(s, args(s, [A]))).toMatchObject({ acceptedTasks: [A], phaseMove: { kind: 'not-decided', reason: 'outcome-does-not-move' } });
  });
  it('Settle_SupersededCapsuleCannotStartVerification', async () => {
    const s = await store(); await seed(s); await prepare(s); await prepare(s, bundle(s, 8));
    const before = await s.events.query(STREAM);
    expect((await settle(s)).error?.code).toBe('SEGMENT_INPUT_REFUSED');
    expect(await s.events.query(STREAM)).toEqual(before);
    expect((await receipt(s, { capsuleVersion: 8 })).phaseMove).toMatchObject({ kind: 'moved', from: 'delegate', to: 'review' });
  });
  it.each(['plan', 'definition', 'skips', 'skip-order', 'skip-duplicates'] as const)(
    'Settle_DifferentPlanDefinitionOrSkips_RefusesFreshVerification: %s', async change => {
      const s = await store(); await seed(s);
      let named = bundle(s);
      let latest = bundle(s, 8);
      if (change === 'plan') latest = bundle(s, 8, [A, B, 'later']);
      if (change === 'definition') {
        const definition = { ...latest.definition, steps: latest.definition.steps.map(step => ({ ...step, stepName: `${step.stepName} updated` })) };
        latest = { ...latest, definition, capsule: { ...latest.capsule, identity: { ...latest.capsule.identity, definitionVersion: contentDigest(definition) } } };
      }
      if (change === 'skips') latest = { ...latest, capsule: { ...latest.capsule, settlementContract: { ...latest.capsule.settlementContract, skipPhases: ['unknown'] } } };
      if (change === 'skip-order' || change === 'skip-duplicates') {
        named = { ...named, capsule: { ...named.capsule, settlementContract: { ...named.capsule.settlementContract, skipPhases: ['unknown', 'other'] } } };
        latest = { ...latest, capsule: { ...latest.capsule, settlementContract: { ...latest.capsule.settlementContract, skipPhases: change === 'skip-order' ? ['other', 'unknown'] : ['unknown', 'other', 'unknown'] } } };
      }
      await prepare(s, named); await prepare(s, latest);
      const before = await s.events.query(STREAM);
      const code = change === 'definition' ? 'CAPSULE_UNRESOLVED' : 'SEGMENT_INPUT_REFUSED';
      expect((await settle(s)).error?.code).toBe(code);
      expect(await s.events.query(STREAM)).toEqual(before);
      expect(await settledRows(s)).toHaveLength(0);
    });
  it('Settle_CompletionLostDuringCommit_RefusesWithoutMoving', async () => {
    const s = await store(); await seed(s); await prepare(s);
    const attempts = race(s, async () => { await s.events.append(STREAM, { type: 'task.failed', data: { taskId: B } }); });
    expect((await settle(s)).error?.code).toBe('SEGMENT_INPUT_REFUSED');
    expect(await settledRows(s)).toEqual([]);
    expect(attempts()).toBe(1);
  });
  it.each([1, 3])('Settle_NewPreparedEnvelopeAfterRead_ReloadsOutsideCommit: %s', async changes => {
    const s = await store(); await seed(s); await prepare(s);
    const attempts = race(s, async n => { if (n <= changes) await prepare(s, bundle(s, 7 + n)); });
    const result = await settle(s);
    if (changes === 1) {
      expect(SettlementReceiptData.parse(result.data).phaseMove).toMatchObject({ kind: 'moved' });
      expect(attempts()).toBe(2);
    } else {
      expect(result.error?.code).toBe('CONCURRENCY_CONFLICT');
      expect(await settledRows(s)).toHaveLength(0);
      vi.restoreAllMocks();
      expect((await receipt(s)).phaseMove).toMatchObject({ kind: 'moved' });
    }
  });
  it('Settle_LateMissingCustody_PreservesCompletionAndNoMove', async () => {
    const s = await store(); await seed(s); await prepare(s);
    race(s, async n => {
      if (n !== 1) return;
      const source = prepared(bundle(s, 8));
      await s.events.append(STREAM, { type: source.type, data: source.data });
    });
    expect((await settle(s)).error?.code).toBe('CAPSULE_UNRESOLVED');
    expect(await settledRows(s)).toHaveLength(0);
    expect(await s.events.query(STREAM, { type: 'task.completed' })).toHaveLength(2);
    vi.restoreAllMocks();
    await prepare(s, bundle(s, 9));
    expect((await receipt(s)).phaseMove).toMatchObject({ kind: 'moved' });
  });
  it('Settle_FrozenSkips_IgnoreCurrentConfig', async () => {
    const s = await store(); await seed(s); await prepare(s);
    const ctx = { ...s.ctx, projectConfig: resolveConfig({ workflow: { 'skip-phases': ['review'] } }) };
    const result = await settle(s, {}, ctx);
    expect(SettlementReceiptData.parse(result.data).phaseMove).toMatchObject({ kind: 'moved', to: 'review' });
  });
  it.each(['missing', 'text', 'duplicate-source', 'marker', 'definition'] as const)('Settle_CorruptCustody_RefusesWithoutReceipt: %s', async damage => {
    const s = await store(); await seed(s); await prepare(s);
    let newer = bundle(s, 8);
    if (damage === 'text') newer = { ...newer, designRecord: { reference: 'plan.md', text: 'invalid plan' } };
    if (damage === 'duplicate-source') newer = { ...newer, capsule: { ...newer.capsule, provenance: { ...newer.capsule.provenance,
      sources: [...newer.capsule.provenance.sources, ...newer.capsule.provenance.sources.filter(source => source.sourceId === 'design-record')] } } };
    if (damage === 'definition') newer = { ...newer, definition: { ...newer.definition, name: 'wrong-type' } };
    if (damage === 'missing') {
      const row = prepared(newer); await s.events.append(STREAM, { type: row.type, data: row.data });
    } else if (damage === 'marker') {
      const bytes = encodePreparedBundle(newer);
      const { designRecord: _record, ...withoutMarker } = newer;
      await prepare(s, withoutMarker, bytes);
    } else if (damage === 'text' || damage === 'duplicate-source' || damage === 'definition') {
      const bytes = Buffer.from(JSON.stringify({ bundleVersion: '1.0', kind: 'prepared-capsule', ...newer }));
      await prepare(s, newer, bytes);
    }
    const result = await settle(s);
    expect(result.error?.code).toBe('CAPSULE_UNRESOLVED');
    expect(await settledRows(s)).toHaveLength(0);
  });
  /**
   * Bare completion and failure rows of task B never stand in for its verified completion.
   * The table holds each shape of trace: one completion, one failure, a completion last, a failure last, a long mix and only failures.
   */
  it.each([
    [[true]], [[false]], [[false, true]], [[true, false]], [[true, true, false, true, false, true, true, false]], [[false, false, false]],
  ])('Settle_BareCompletionTrace %j_NeverSuppliesStanding', async (trace: boolean[]) => {
    const s = await store(); await seed(s); await prepare(s);
    for (const complete of trace) await s.events.append(STREAM, { type: complete ? 'task.completed' : 'task.failed', data: { taskId: B } });
    const actual = await receipt(s, args(s, [A]));
    expect(actual).toMatchObject({ acceptedTasks: [A], phaseMove: { kind: 'not-decided', reason: 'outcome-does-not-move' } });
    expect(await s.events.query(STREAM, { type: 'task.completed' })).toHaveLength(1 + trace.filter(Boolean).length);
  });
});

describe('settle actual receipt replay', () => {
  it('Settle_UnavailableCustody_ReplaysReceiptAndRejectsChangedPayload', async () => {
    const s = await store(); await seed(s); await prepare(s);
    const resolve = vi.spyOn(s.events.bundleStore, 'resolve');
    const first = await receipt(s);
    expect(resolve).toHaveBeenCalled();
    await s.events.append(STREAM, { type: 'task.failed', data: { taskId: B } });
    resolve.mockClear().mockRejectedValue(new Error('unavailable'));
    expect(await receipt(s)).toEqual(first);
    expect(resolve).not.toHaveBeenCalled();
    expect((await settle(s, { claims: [{ taskId: A, fields: { changed: true }, evidence: [] }] })).error?.code).toBe('OPERATION_DIGEST_MISMATCH');
    expect(resolve).not.toHaveBeenCalled();
    expect(await settledRows(s)).toHaveLength(1);
  });
  it('Settle_SubmittedCapsuleDigest_IsStillCheckedOnReplay', async () => {
    const s = await store(); await seed(s); const b = bundle(s); await prepare(s, b); await receipt(s);
    const changed = { ...b.capsule, intent: { ...b.capsule.intent, goals: [{ statement: 'Changed request' }] } };
    expect(capsuleDigest(changed)).not.toBe(capsuleDigest(b.capsule));
    expect((await settle(s, { capsule: changed })).error?.code).toBe('CAPSULE_DIGEST_MISMATCH');
  });
  it.each([false, true])('Settle_WinnerDuringCustody_ReplaysBeforeFreshValidation: fails=%s', async fails => {
    const s = await store(); await seed(s); await prepare(s);
    const resolve = s.events.bundleStore.resolve.bind(s.events.bundleStore);
    let winner: Awaited<ReturnType<typeof receipt>> | undefined;
    let entered = false;
    vi.spyOn(s.events.bundleStore, 'resolve').mockImplementation(async digest => {
      if (!entered) {
        entered = true;
        winner = await receipt(s);
        if (fails) throw new Error('custody disappeared after winner');
      }
      return resolve(digest);
    });
    expect(await receipt(s)).toEqual(winner);
    expect(await settledRows(s)).toHaveLength(1);
  });
  it('Settle_CopiedSettlementRow_IsNotAClaim', async () => {
    const first = await store(); await seed(first); await prepare(first); await receipt(first);
    const record = (await settledRows(first))[0];
    if (!record) throw new Error('Missing settlement record');
    const s = await store(); await seed(s); await prepare(s);
    await s.events.append(STREAM, { type: record.type, data: record.data });
    vi.spyOn(s.events.bundleStore, 'resolve').mockRejectedValue(new Error('missing'));
    expect((await settle(s)).error?.code).toBe('CAPSULE_UNRESOLVED');
    expect(await settledRows(s)).toHaveLength(1);
  });
  it('Settle_BoundedCustodySelectionBenchmark_ReportsSeparateCosts', async () => {
    const s = await store(); await seed(s); await prepare(s);
    const rows = await s.events.query(STREAM);
    const started = performance.now();
    for (let n = 0; n < 100; n += 1) {
      const selected = selectPreparedAuthority(rows, STREAM);
      if (!selected) throw new Error('Missing authority');
      await loadPreparedCustody(selected, s.events.bundleStore);
    }
    const custodyMs = performance.now() - started;
    const settlementStart = performance.now();
    await receipt(s);
    const settlementMs = performance.now() - settlementStart;
    const segments = await s.events.query(STREAM, { type: 'orchestrate.intent_executed' });
    expect(segments).toHaveLength(2);
    console.log(JSON.stringify({ iterations: 100, custodySelectionMs: custodyMs, settlementMs, segmentRuns: segments.length }));
  });
});


describe('settle receipt integrity', () => {
  it.each([false, true])('Settle_LateWinnerDifferentPayload_PreservesDigestRefusal: %s', async fails => {
    const s = await store(); await seed(s); await prepare(s);
    const original = s.events.bundleStore.resolve.bind(s.events.bundleStore);
    let entered = false;
    vi.spyOn(s.events.bundleStore, 'resolve').mockImplementation(async digest => {
      if (!entered) {
        entered = true;
        await receipt(s);
        if (fails) throw new Error('unavailable after winner');
      }
      return original(digest);
    });
    const result = await settle(s, { claims: [{ taskId: A, fields: { changed: true }, evidence: [] }] });
    expect(result.error?.code).toBe('OPERATION_DIGEST_MISMATCH');
    expect(await settledRows(s)).toHaveLength(1);
  });
  it('Settle_ReceiptDigestDisagreesWithClaim_RefusesReplay', async () => {
    const s = await store(); await seed(s); await prepare(s);
    const appender = s.events.getAppender();
    const original = appender.decideOnce.bind(appender);
    vi.spyOn(appender, 'decideOnce').mockImplementation((id, digest, closure) => original(id, digest, tx => {
      const decision = closure(tx);
      if (!id.startsWith('settle:') || typeof decision.result !== 'object' || decision.result === null) return decision;
      return { ...decision, result: { ...decision.result, requestDigest: 'different' } };
    }));
    await settle(s);
    expect((await settle(s)).error?.code).toBe('CAPSULE_UNRESOLVED');
    expect(await settledRows(s)).toHaveLength(1);
  });
});


it('Settle_ActualClaimStreamDiffers_RefusesReceiptWithoutRepair', async () => {
  const source = await store(); await seed(source); await prepare(source);
  const request = args(source);
  const recorded = SettlementReceiptData.parse((await settle(source, request)).data);
  expect(recorded.outcome).toBe('settled');
  const row = (await settledRows(source))[0];
  if (row === undefined) throw new Error('Missing settlement row');
  const target = await store();
  const wrongStream = 'other-workflow';
  await target.events.getAppender().decideOnce(recorded.operationId, recorded.requestDigest, () => ({
    streamId: wrongStream,
    events: [{ type: row.type, data: row.data }],
    result: recorded,
  }));
  const claim = target.backend.lookupOperationClaim(recorded.operationId);
  expect(claim).toMatchObject({ streamId: wrongStream, requestDigest: recorded.requestDigest, result: recorded });
  const custody = vi.spyOn(target.events.bundleStore, 'resolve');
  const result = await settle(target, request);
  expect(result.success).toBe(false);
  expect(result.error?.code).toBe('CAPSULE_UNRESOLVED');
  expect(custody).not.toHaveBeenCalled();
  expect(await target.events.query(STREAM)).toEqual([]);
  expect(await target.events.query(wrongStream)).toHaveLength(1);
  expect(target.backend.lookupOperationClaim(recorded.operationId)).toEqual(claim);
});
