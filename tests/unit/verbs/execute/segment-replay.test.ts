// @oracle-sources: ../../../../src/verbs/execute/executor.ts, original persisted SQLite claim and receipt rows, content-addressed stored input bytes, and real Git subprocess heads observed before independent publication
/** Real SQLite publication and executor retries preserve one immutable input without public coordinate authority. */
import { resolveConfig } from '../../../../src/config/resolve.js';
import { createHash } from 'node:crypto';
import { afterEach, describe, expect, it } from 'vitest';
import { canonicalJson, requestDigest as canonicalRequestDigest } from '../../../../src/contract/request-context.js';
import { capsuleDigest, contentDigest } from '../../../../src/contract/capsule/capsule-digest.js';
import { profiledValidCapsule } from '../../../helpers/capsule/remit-capsule-fixtures.js';
import { encodePreparedBundle } from '../../../../src/contract/capsule/prepared-bundle.js';
import { TaskVerificationCoordinateSchema } from '../../../../src/contract/capsule/remit-capsule.js';
import { EventStore } from '../../../../src/events/store.js';
import { RunBundleStore } from '../../../../src/events/bundle/run-bundle-store.js';
import { runWithDispatchContext } from '../../../../src/dispatch/dispatch-context.js';
import { declared, none } from '../../../../src/registry.js';
import { observeRepository } from '../../../../src/utils/git-tree.js';
import { loadPreparedCustody, selectPreparedAuthority } from '../../../../src/workflow/capsule/prepared-custody.js';
import { readDesignRecord } from '../../../../src/workflow/design-record/read.js';
import { configDigestAt } from '../../../../src/verbs/prepare/prepare-scope.js';
import { handleSettle } from '../../../../src/verbs/settle/handler.js';
import { TaskCompletionArgs } from '../../../../src/verbs/execute/arg-schemas.js';
import { handleExecuteIntent, type ExecuteIntentDeps } from '../../../../src/verbs/execute/executor.js';
import { verificationOperationId, settlementClaimKey } from '../../../../src/verbs/settle/settlement-reads.js';
import { fixture as preparedFixture, prepared, task, textOf } from '../../../helpers/capsule/prepared-authority.js';
import { scopedRepository } from '../../../helpers/scoped-repository.js';
import { fixtureAction, fixtureRunbook, fixtureStep, findFixtureAction, fixtureWiring, fixtureCorrelation, FIXTURE_TOOL } from '../../../unit/verbs/execute/fixtures.js';
import { makeTempDir, rmrfAsync } from '../../../../tools/test-helpers/temp-dir.js';

const TIME = '2026-11-14T00:00:00.000Z';
const closes: (() => Promise<void>)[] = [];
afterEach(async () => { for (const close of closes.splice(0).reverse()) await close(); });

/** Fail final custody after a real leaf committed, while retaining durable pre-leaf input. */
class InterruptedStore extends RunBundleStore {
  failTerminal = true;
  override async put(bytes: Uint8Array) {
    if (this.failTerminal && JSON.parse(Buffer.from(bytes).toString()).kind === 'execute-intent-run') throw new Error('interrupted before terminal custody');
    return super.put(bytes);
  }
}

/** The fixture uses approved source bytes, a real clean checkout and actual operation claims. */
async function setup(unsafe = false, enforcement: 'block' | 'advisory' = 'block', quiet = false, pinnedConfig = false, declarePath = true) {
  const repo = await scopedRepository({ integrationBranch: 'integration', files: { 'file.txt': 'base' } });
  const worktree = await repo.worktreeFor('root');
  closes.push(() => rmrfAsync(repo.root));
  const repository = await observeRepository(worktree);
  if (repository.kind !== 'repository') throw new Error('Missing fixture repository');
  const root = makeTempDir('segment-input-');
  let events = new EventStore(root); await events.initialize();
  closes.push(async () => { events.close(); await rmrfAsync(root); });
  const text = textOf([task('root')]);
  const bundle = preparedFixture(text);
  const streamId = bundle.capsule.identity.workflowId;
  const read = readDesignRecord(Buffer.from(text), bundle.designRecord?.reference ?? 'plan.md');
  if (read.kind !== 'typed') throw new Error('Invalid fixture plan');
  const capsule = bundle.capsule;
  capsule.graph.tasks = read.snapshot.tasks.map(entry => ({ taskId: entry.id, title: entry.title, stepId: 'delegate',
    stage: { kind: 'task-batch', stepId: 'delegate' }, taskContext: {
      taskId: entry.id, title: entry.title, instructions: entry.instructions, files: [...entry.files], testFiles: [...entry.testFiles],
      acceptance: [...entry.acceptance], riskTier: entry.riskTier, boundaryTouching: entry.boundaryTouching, testLayer: entry.testLayer,
      blockedBy: [...entry.blockedBy], resultContractRef: entry.id,
      source: { reference: read.snapshot.reference, digest: read.snapshot.digest, span: { ...entry.span } },
      knowledgeSlice: { invariantIds: [], adrRefs: [], symbols: [], files: [] },
    } }));
  capsule.graph.dependencies = []; capsule.graph.joins = [];
  capsule.contracts.taskInputs = {};
  capsule.contracts.taskResults = Object.fromEntries(['root'].map(id => [id,
    id === 'child' ? [{ name: 'forkCommit', type: 'string' as const, required: true }] : [{ name: 'passed', type: 'boolean' as const, required: true }],
  ]));
  if (quiet && declarePath) capsule.contracts.taskResults.root = [{ name: 'passed', type: 'boolean', required: true }, { name: 'worktreePath', type: 'string', required: true }];
  capsule.settlementContract = { ...capsule.settlementContract, verificationProfile: profiledValidCapsule().settlementContract.verificationProfile, requiredResults: ['root'], skipPhases: [], verificationProfileApproval: contentDigest(profiledValidCapsule().settlementContract.verificationProfile),
    verificationMode: 'immutable-task-diff-v1', scope: { repository: repository.repository, checkout: repo.checkout, configDigest: pinnedConfig ? await configDigestAt(repo.checkout) : 'c'.repeat(64) },
    taskVerification: Object.fromEntries(['root'].map(id => [id, { riskTier: 'low', boundaryTouching: false, baseRef: 'main', baseCommit: repo.baseCommit }])),
    integration: { ref: 'refs/heads/integration' } };
  const preparedDigest = await events.bundleStore.put(encodePreparedBundle(bundle));
  const initial = prepared(bundle);
  await events.append(streamId, { type: 'workflow.prepared', schemaVersion: '1.0', timestamp: TIME, data: {
    ...initial.data, capsuleDigest: capsuleDigest(capsule), bundleRefs: [{ artifactId: 'run-bundle:prepared', digest: preparedDigest }],
  } });
  const selection = selectPreparedAuthority(await events.query(streamId), streamId);
  if (selection === undefined) throw new Error('Missing prepared record');
  const authority = await loadPreparedCustody(selection, events.bundleStore);
  const outer = settlementClaimKey(streamId, { ...capsule.identity, batchId: 'batch' });
  const operationId = verificationOperationId(outer, 'root');
  const coordinate = TaskVerificationCoordinateSchema.parse({ protocolVersion: '1', taskId: 'root', capsule: capsule.identity,
    repository: repository.repository, rootBaseCommit: repo.baseCommit, diffBaseCommit: repo.baseCommit, observedHeadCommit: repo.baseCommit, blockers: [] });
  const args = { taskId: 'root', worktreePath: worktree, baseRef: 'main', riskTier: 'low', boundaryTouching: false,
    capsuleVersion: capsule.identity.capsuleVersion, result: quiet ? { passed: true, worktreePath: worktree } : { z: { b: 2, a: 1 }, a: true } };
  const callerDigest = quiet ? canonicalRequestDigest({ streamId, identity: { ...capsule.identity, batchId: 'batch' },
    claims: [{ taskId: 'root', fields: args.result, evidence: [] }], deviations: [] })
    : `sha256:${createHash('sha256').update(canonicalJson(args)).digest('hex')}`;
  const bundles = new InterruptedStore(events.bundleStore.root); bundles.failTerminal = false;
  let calls = 0; const profiles: unknown[] = [];
  const action = fixtureAction({ name: 'fixture_effect', replay: quiet ? { kind: 'safe-repeat' } : unsafe ? { kind: 'claim-required', scope: 'stream-subject-request' } : { kind: 'reject-replay', because: 'the persisted event proves this fixture effect' },
    emissions: quiet ? none('the safe-repeat fixture has no event effects') : declared({ event: 'task.completed', condition: 'always', owner: 'orchestrate', role: 'primary' }) });
  const deps: ExecuteIntentDeps = { runbookTable: [fixtureRunbook('task-completion', [fixtureStep('fixture_effect', 'stop')])],
    findAction: findFixtureAction([action]), argSchemas: { 'task-completion': TaskCompletionArgs }, handlerTool: FIXTURE_TOOL,
    handlers: { fixture_effect: async (_args, _state, ctx) => {
      calls++; profiles.push(ctx?.verificationProfile);
      if (ctx === undefined) throw new Error('Missing context');
      if (!quiet) await ctx.eventStore.append(streamId, { type: 'task.completed', timestamp: TIME, data: { taskId: 'root' } }, { idempotencyKey: `${operationId}:effect` });
      return { success: true, data: { appended: 'task.completed' } };
    } }, bundleStore: bundles, verificationInput: { authority, round: 0, outerOperationId: outer, batchId: 'batch', callerDigest, coordinate } };
  const run = (rawArgs: Record<string, unknown> = args, overrides: ExecuteIntentDeps = deps) => runWithDispatchContext(fixtureCorrelation(), () =>
    handleExecuteIntent({ intent: 'task-completion', featureId: streamId, operationId, args: rawArgs }, root, { ...fixtureWiring(root, events), projectConfig: resolveConfig({ events: { 'emission-enforcement': enforcement } }) }, overrides));
  const backend = () => events.getAppender().ensureSqliteBackendSync();
  return { repo, root, worktree, coordinate, args, streamId, operationId, deps, bundles, run, backend,
    settle: () => handleSettle({ featureId: streamId, capsuleVersion: capsule.identity.capsuleVersion, batchId: 'batch',
      claims: [{ taskId: 'root', fields: args.result, evidence: [] }] }, root, fixtureWiring(root, events), { execute: deps }),
    profiles: () => profiles,
    calls: () => calls, rows: () => events.query(streamId),
    reopen: async () => { events.close(); events = new EventStore(root); await events.initialize(); } };
}

describe('immutable segment input', () => {

  /** One real leaf effect survives the failed final publication. The supported elision verifies its already committed emission. */
  it('LeafCommittedBeforeCrash_OriginalCoordinate', async () => {
    const f = await setup(); f.bundles.failTerminal = true;
    expect((await f.run()).success).toBe(false); expect(f.calls()).toBe(1);
    expect(f.backend().lookupOperationClaim(f.operationId)).toBeUndefined();
    const held = f.backend().lookupSegmentInput(f.operationId); await f.reopen(); f.bundles.failTerminal = false;
    expect((await f.run()).success).toBe(true); expect(f.calls()).toBe(1);
    expect((await f.rows()).filter(row => row.type === 'emission.violated')).toHaveLength(0);
    expect((await f.rows()).filter(row => row.type === 'task.completed')).toHaveLength(1);
    expect(f.backend().lookupSegmentInput(f.operationId)).toBe(held);
    const resumed = await f.run();
    await rmrfAsync(f.worktree); await f.reopen();
    expect(await f.run()).toEqual(resumed); expect(f.calls()).toBe(1);
  });

  /** The binding does not grant an unsafe leaf permission to repeat effects without its terminal receipt. */
  it('InterruptedClaimRequiredLeaf_RefusesWithoutReplacement', async () => {
    const f = await setup(true); f.bundles.failTerminal = true; await f.run(); const held = f.backend().lookupSegmentInput(f.operationId);
    await f.reopen(); f.bundles.failTerminal = false; const retry = await f.run();
    expect(retry.success).toBe(false); expect(retry.error?.message).toContain('safe continuation'); expect(f.calls()).toBe(1);
    expect(f.backend().lookupSegmentInput(f.operationId)).toBe(held);
  });

  /** Recovery authenticates input first but cannot execute an unfinished segment before the normal pinned-profile gate. */
  it('InterruptedBinding_ResumesOnlyAfterPinnedProfileEligibility', async () => {
    const f = await setup(false, 'block', true); f.bundles.failTerminal = true;
    expect((await f.run()).success).toBe(false); expect(f.calls()).toBe(1);
    expect(f.backend().lookupOperationClaim(f.operationId)).toBeUndefined();
    const held = f.backend().lookupSegmentInput(f.operationId); expect(held).toBeDefined();
    const internal = f.deps.verificationInput; if (internal === undefined) throw new Error('Missing internal fixture');
    const replayOnly = await f.run(f.args, { ...f.deps, verificationInput: { ...internal, replayOnly: true } });
    expect(replayOnly.success).toBe(false); expect(replayOnly.error?.message).toContain('Replay-only'); expect(f.calls()).toBe(1);
    f.bundles.failTerminal = false;
    const result = await f.settle();
    expect(result.success, JSON.stringify(result)).toBe(false);
    expect(f.calls()).toBe(1); expect(f.backend().lookupOperationClaim(f.operationId)).toBeUndefined();
    expect(f.backend().lookupSegmentInput(f.operationId)).toBe(held);
    expect(result.error?.code).toBe('CAPSULE_UNRESOLVED');
    expect(result.error?.message).toContain('config');
    const valid = await setup(false, 'block', true, true); valid.bundles.failTerminal = true;
    expect((await valid.run()).success).toBe(false); const validInput = valid.backend().lookupSegmentInput(valid.operationId); await valid.reopen(); valid.bundles.failTerminal = false;
    const admitted = await valid.settle(); expect(admitted.success).toBe(false);
    expect(admitted.error?.code).toBe('SEGMENT_INPUT_REFUSED');
    expect(admitted.error?.message).toContain('Verified segment head');
    expect(valid.calls()).toBe(2);
    expect(valid.backend().lookupOperationClaim(valid.operationId)).toBeDefined();
    expect(valid.backend().lookupSegmentInput(valid.operationId)).toBe(validInput);
    const admittedRows = await valid.rows();
    expect(admittedRows.filter(row => row.type === 'orchestrate.intent_executed')).toHaveLength(1);
    expect(admittedRows.filter(row => row.type === 'task.completed' || row.type === 'execution.settled')).toEqual([]);
    expect(valid.profiles()).toEqual([undefined, { capsuleVersion: valid.coordinate.capsule.capsuleVersion,
      profile: valid.deps.verificationInput?.authority.capsule.settlementContract.verificationProfile }]);
    const ineligible = await setup(false, 'block', true, true, false); ineligible.bundles.failTerminal = true;
    expect((await ineligible.run()).success).toBe(false); ineligible.bundles.failTerminal = false;
    const rejected = await ineligible.settle(); expect(rejected.success).toBe(false); expect(rejected.error?.code).toBe('INVALID_INPUT');
    expect(ineligible.calls()).toBe(1); expect(ineligible.backend().lookupOperationClaim(ineligible.operationId)).toBeUndefined();
    expect((await ineligible.rows()).filter(row => row.type === 'execution.settled')).toEqual([]);
    expect(ineligible.backend().lookupSegmentInput(ineligible.operationId)).toBeDefined();
  });

});
