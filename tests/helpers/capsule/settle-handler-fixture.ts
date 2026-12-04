/**
 * The shared store, repository and capsule fixture of the settle handler tests.
 * Each test file opens a seeded store before each test and closes it after, with `openSeededStore` and `closeStore`.
 * The helpers read and write the module state, so a test file reads the live store through these exports.
 */

import { expect } from 'vitest';
import * as path from 'node:path';
import { mkdtemp,readdir,stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';

import type { CapsuleScope,RemitCapsuleV1 } from '../../../src/contract/capsule/remit-capsule.js';
import { baseValidCapsule as corpusCapsule } from './remit-capsule-fixtures.js';
import { capsuleDigest } from '../../../src/contract/capsule/capsule-digest.js';
import { decodePreparedBundle,PREPARED_BUNDLE_KIND,PREPARED_BUNDLE_VERSION } from '../../../src/contract/capsule/prepared-bundle.js';
import {
deriveLocalOperatorIdentity,
snapshotCallerAuthorization,
} from '../../../src/dispatch/caller-identity.js';
import type { DispatchContext } from '../../../src/dispatch/core/dispatch.js';
import {
mintDispatchContext,
runWithDispatchContext,
} from '../../../src/dispatch/dispatch-context.js';
import { EventStore } from '../../../src/events/store.js';
import {
DesignRevisedData,WorkflowPreparedData,
type DesignRevised
} from '../../../src/events/schemas.js';
import { type ToolResult } from '../../../src/format.js';
import { ACTION_HANDLERS } from '../../../src/verbs/composite.js';
import {
type ExecuteIntentDeps,
type LeafHandler,
productionExecuteDeps
} from '../../../src/verbs/execute/executor.js';
import { builtInWorkflowAuthority } from '../../../src/workflow/stages/authority.js';
import { commitPreparedCapsule } from '../../../src/verbs/prepare/prepared-record.js';
import { resolveWorkflowState } from '../../../src/verbs/resolve-state.js';
import {
handleSettle
} from '../../../src/verbs/settle/handler.js';
import { decodeSettlementBundle } from '../../../src/verbs/settle/settlement-bundle.js';
import {
type SettlementReceipt
} from '../../../src/verbs/settle/types.js';
import { createInMemoryResolver } from '../../../src/workflow/capabilities/resolver.js';
import { rmrfAsync } from '../../../tools/test-helpers/temp-dir.js';
import { seedActivePhaseAttempt } from '../../../tools/test-helpers/trusted-context.js';
import { scopeOfCheckout } from '../scoped-capsule.js';
import { settlementFixture, textOf } from './settlement-fixture.js';
import { designUnitReference, type DesignDecision } from '../../../src/workflow/design-record/schema.js';
import { readDesignRecord } from '../../../src/workflow/design-record/read.js';
import { partitionTypedGraph } from '../../../src/verbs/prepare/partition-tasks.js';
import { bindTaskKnowledge } from '../../../src/verbs/prepare/bind-knowledge.js';
import { task as approvedTask } from './prepared-authority.js';
import { scopedRepository,type ScopedRepository } from '../scoped-repository.js';
import { nodeTestProfile,staticAnalysisTerm } from '../verification-profile.js';
import { execFileAsync } from '../../../tools/test-helpers/spawn.js';


export const STREAM = 'feat-settle-unit';

/** Bind the corpus fixture to the stream that records its custody. */
export function baseValidCapsule() {
  const capsule = corpusCapsule();
  return {
    ...capsule,
    identity: { ...capsule.identity, workflowId: STREAM },
    graph: { ...capsule.graph, tasks: [{ taskId: 'task-verify', title: 'verify the result', stepId: 'delegate' }],
      dependencies: [], joins: [] },
    contracts: { ...capsule.contracts, taskInputs: {} },
  };
}
export function worktreeOf(taskId: string): string {
  return path.posix.join(repository.root, `worktree-${taskId}`);
}
/** The capabilities that the composed leaves declare. The gate runner also needs a trusted caller. */
export const CAPABILITIES = ['fs:read', 'fs:write', 'shell:exec', 'remit', 'admission:issue-gate-evidence'];
export const INTEGRATION_REF = 'feature/capsule-corpus';

export let stateDir: string;
export let store: EventStore;
export let repository: ScopedRepository;
export const preparedCapsules = new Map<number, RemitCapsuleV1>();
export const passingWorktrees = new Set<string>();
export const materializedWorktrees = new Set<string>();
/** The phase attempt of the seeded workflow. The tests record cited evidence under it. */
export let phaseAttemptId: string;
/** Blobs in custody once the base capsule is prepared, before any settlement. */
export let seededBlobs: number;
/** The scope that each seeded capsule pins: a temp checkout with no config, so its digest matches. */
export let scope: CapsuleScope;

/** Connect each call to this test's durable store. */
export function wiring(): DispatchContext {
  return { stateDir, eventStore: store, enableTelemetry: false };
}

export function correlation(): ReturnType<typeof mintDispatchContext> {
  const identity = deriveLocalOperatorIdentity(stateDir);
  return mintDispatchContext(
    undefined,
    snapshotCallerAuthorization(identity, createInMemoryResolver(CAPABILITIES)),
  );
}

/** The live handler of one leaf of the orchestrate table. */
export function liveHandler(action: string): LeafHandler {
  const handler = ACTION_HANDLERS[action];
  if (handler === undefined) throw new Error(`the orchestrate table has no ${action}`);
  return handler;
}

export function executeDeps(overrides: Readonly<Record<string, LeafHandler>> = {}): ExecuteIntentDeps {
  return productionExecuteDeps({ ...ACTION_HANDLERS, ...overrides }, 'verb');
}

export async function materializeTask(taskId: string): Promise<void> {
  if (materializedWorktrees.has(taskId)) return;
  const value = passingWorktrees.has(taskId) ? 'pass' : 'fail';
  await repository.worktreeFor(taskId, { [`fixture-verdict-${taskId}.txt`]: value });
  await repository.land(taskId);
  materializedWorktrees.add(taskId);
}

export async function seedPassingStaticAnalysis(taskId: string): Promise<void> {
  if (passingWorktrees.has(taskId)) return;
  passingWorktrees.add(taskId);
  if (materializedWorktrees.has(taskId)) {
    await repository.commitIn(taskId, { [`fixture-verdict-${taskId}.txt`]: 'pass' });
    await repository.land(taskId);
  }
}

/**
 * Prepares a capsule over the plan. With `bindKnowledge`, the fixture binds the knowledge of each task from the decisions.
 * Each approved decision check then reaches its tasks as a testgen request under the unit reference of the decision.
 */
export async function seedPrepared(
  capsule: RemitCapsuleV1 = baseValidCapsule(),
  approvedTaskIds: readonly string[] = [],
  decisions?: readonly DesignDecision[],
  options: { readonly bindKnowledge?: boolean } = {},
): Promise<void> {
  const graph = new Map(capsule.graph.tasks.map((entry) => [entry.taskId, entry]));
  const ids = [...new Set([...graph.keys(), ...PLAN.map((entry) => String(entry.id)), ...approvedTaskIds])];
  const tasks = ids.map((id) => {
    const selected = graph.get(id);
    const verification = capsule.settlementContract.taskVerification?.[id];
    return approvedTask(id, {
      title: selected?.title ?? id,
      riskTier: verification?.riskTier ?? 'low',
      boundaryTouching: verification?.boundaryTouching ?? false,
      blockedBy: capsule.graph.dependencies.filter((edge) => edge.to === id).map((edge) => edge.from),
    });
  });
  for (const id of Object.keys(capsule.contracts.taskResults)) await materializeTask(id);
  const profile = nodeTestProfile();
  profile.staticAnalysis = staticAnalysisTerm({ lint: [process.execPath, 'verify.cjs', 'static'] });
  profile.integration.command = { state: 'resolved', argv: [process.execPath, 'verify.cjs', 'integration'], source: 'config' };
  const taskContexts = decisions === undefined || options.bindKnowledge !== true ? undefined
    : await boundTaskContexts(textOf(tasks, decisions), capsule.identity.designVersion);
  const prepared = settlementFixture({
    capsule,
    scope,
    baseRef: INTEGRATION_REF,
    baseCommit: repository.baseCommit,
    profile,
    tasks,
    ...(decisions === undefined ? {} : { designRecord: { reference: 'fixture.md', text: textOf(tasks, decisions) } }),
    ...(taskContexts === undefined ? {} : { taskContexts }),
  });
  await runWithDispatchContext(correlation(), () =>
    commitPreparedCapsule(wiring(), {
      streamId: STREAM,
      operationId: `seed:${capsule.identity.capsuleVersion}`,
      requestDigest: `sha256:seed-${capsule.identity.capsuleVersion}`,
      workflowType: 'feature',
      capsule: prepared.capsule,
      definition: prepared.definition,
      plan: { digest: prepared.planDigest, designRecord: prepared.designRecord },
    }),
  );
  preparedCapsules.set(capsule.identity.capsuleVersion, prepared.capsule);
}

/** The task context of each task of a typed plan, with the knowledge that prepare binds and the unit references of the stream. */
async function boundTaskContexts(text: string, designVersion: string) {
  const read = readDesignRecord(Buffer.from(text), 'fixture.md');
  if (read.kind !== 'typed') throw new Error('The fixture plan is not typed');
  const partition = partitionTypedGraph(read.snapshot, 'delegate');
  if (!partition.ok) throw new Error(partition.refusal.message);
  const version = Number(designVersion.replace(/^design-v/, ''));
  const bound = await bindTaskKnowledge(repository.checkout, read.snapshot, partition.batch, [], undefined,
    id => designUnitReference(STREAM, id, version));
  if (!bound.ok) throw new Error(bound.refusal.message);
  return new Map(bound.batch.tasks.flatMap(entry => entry.taskContext === undefined ? [] : [[entry.taskId, entry.taskContext] as const]));
}

/** Corrupt stored bytes after encoding so the normal custody writer remains strict. */
export async function seedDamagedCustody(
  version: number,
  damage: (capsule: RemitCapsuleV1) => RemitCapsuleV1,
): Promise<void> {
  const [event] = await store.query(STREAM, { type: 'workflow.prepared' });
  const authority = WorkflowPreparedData.parse(event?.data);
  const [reference] = authority.bundleRefs;
  if (!reference) throw new Error('base fixture is missing its prepared bundle');
  const bundle = decodePreparedBundle(await store.bundleStore.resolve(reference.digest));
  const capsule = damage(withVersion(bundle.capsule, version));
  const bytes = Buffer.from(JSON.stringify({
    bundleVersion: PREPARED_BUNDLE_VERSION,
    kind: PREPARED_BUNDLE_KIND,
    ...bundle,
    capsule,
  }));
  const digest = await store.bundleStore.put(bytes);
  await store.append(STREAM, {
    type: 'workflow.prepared',
    schemaVersion: '1.0',
    data: {
      ...authority,
      operationId: `seed-damaged:${version}`,
      capsuleVersion: version,
      capsuleDigest: capsuleDigest(capsule),
      bundleRefs: [{ ...reference, digest }],
    },
  });
}

export function withVersion(capsule: RemitCapsuleV1, capsuleVersion: number): RemitCapsuleV1 {
  return { ...capsule, identity: { ...capsule.identity, capsuleVersion } };
}

/**
 * The capsule with the delegated decisions that prepare compiles into each capsule. Each of them
 * has an id, so a rationale can name it. The fixture capsule gives no id to its delegated decision.
 */
export function withBuiltInDelegatedDecisions(capsule: RemitCapsuleV1): RemitCapsuleV1 {
  return {
    ...capsule,
    authority: { ...capsule.authority, delegatedDecisions: builtInWorkflowAuthority().delegatedDecisions },
  };
}

/** Opens a new store in a new directory, with the seeded workflow, the seeded gate and the base capsule. */
export async function openSeededStore(reuseRepository = false): Promise<void> {
  stateDir = await mkdtemp(path.join(tmpdir(), 'settle-unit-'));
  store = new EventStore(stateDir);
  await store.initialize();
  preparedCapsules.clear();
  phaseAttemptId = await seedActivePhaseAttempt(store, STREAM);
  await store.append(STREAM, { type: 'workflow.transition', data: { from: 'plan-review', to: 'delegate' } });
  if (!reuseRepository) {
    passingWorktrees.clear();
    materializedWorktrees.clear();
    repository = await scopedRepository({
      integrationBranch: INTEGRATION_REF,
      files: {
        'verify.cjs': `const fs = require('node:fs');
const cp = require('node:child_process');
if (process.argv[2] === 'integration') process.exit(0);
const branch = cp.execFileSync('git', ['branch', '--show-current'], { encoding: 'utf8' }).trim();
const taskId = branch.slice('task/'.length);
process.exit(fs.readFileSync('fixture-verdict-' + taskId + '.txt', 'utf8') === 'pass' ? 0 : 1);`,
      },
    });
    scope = await scopeOfCheckout(repository.checkout);
    await seedPassingStaticAnalysis('task-verify');
  }
  await seedPrepared();
  seededBlobs = await bundleBlobCount();
}

/** Closes the open store and removes its directory. */
export async function closeStore(): Promise<void> {
  store.close();
  await rmrfAsync(stateDir);
  await rmrfAsync(repository.root);
}



export function passingClaim(): Record<string, unknown> {
  return { taskId: 'task-verify', fields: { passed: true, worktreePath: worktreeOf('task-verify') }, evidence: [] };
}

export function failingClaim(): Record<string, unknown> {
  return { ...passingClaim(), evidence: [{ kind: 'test', ref: 'missing-verifier-output' }] };
}

export async function taskCommit(taskId: string): Promise<string> {
  return (await execFileAsync('git', ['rev-parse', 'HEAD'], { cwd: worktreeOf(taskId) })).trim();
}

export async function settle(
  raw: Record<string, unknown>,
  overrides: Readonly<Record<string, LeafHandler>> = {},
): Promise<ToolResult> {
  return runWithDispatchContext(correlation(), () =>
    handleSettle(raw, stateDir, wiring(), { execute: executeDeps(overrides) }),
  );
}

export function receiptOf(result: ToolResult): SettlementReceipt {
  expect(result.success, JSON.stringify(result)).toBe(true);
  if (!result.success) throw new Error('unreachable');
  return result.data as unknown as SettlementReceipt;
}

/**
 * Counts every blob under the run-bundle root.
 *
 * A replay from the persisted claim builds no bundle. A replay that falls through to `decideOnce`
 * custody but returns the first receipt, so an orphan blob stays. The receipts are equal in both
 * cases, so a comparison of receipts cannot see the difference.
 */
export async function bundleBlobCount(): Promise<number> {
  const root = store.bundleStore.root;
  let count = 0;
  const walk = async (dir: string): Promise<void> => {
    let entries: string[];
    try {
      entries = await readdir(dir);
    } catch {
      return;
    }
    for (const entry of entries) {
      const full = path.join(dir, entry);
      const info = await stat(full);
      if (info.isDirectory()) await walk(full);
      else count += 1;
    }
  };
  await walk(root);
  return count;
}

export async function settledRows(): Promise<
  { readonly type: string; readonly data: Record<string, unknown> }[]
> {
  const events = await store.query(STREAM);
  return events
    .filter((e) => e.type === 'execution.settled')
    .map((e) => ({ type: e.type, data: e.data as Record<string, unknown> }));
}



export async function completionRows(): Promise<
  { readonly sequence: number; readonly operationId?: string | undefined; readonly data: Record<string, unknown> }[]
> {
  const events = await store.query(STREAM);
  return events
    .filter((e) => e.type === 'task.completed')
    .map((e) => ({ sequence: e.sequence, operationId: e.operationId, data: e.data as Record<string, unknown> }));
}

export async function rowsOf(type: string): Promise<{ readonly sequence: number; readonly operationId?: string | undefined; readonly data: unknown }[]> {
  return (await store.query(STREAM)).filter((e) => e.type === type)
    .map((e) => ({ sequence: e.sequence, operationId: e.operationId, data: e.data }));
}

/** The base capsule with a second adjudicable task beside `task-verify`, required on its own. */
export function capsuleWithTask(taskId: string, capsuleVersion: number): RemitCapsuleV1 {
  const base = baseValidCapsule();
  return withVersion(addingTask(base, taskId), capsuleVersion);
}

export function addingTask(base: RemitCapsuleV1, taskId: string): RemitCapsuleV1 {
  return {
    ...base,
    graph: { ...base.graph, tasks: [...base.graph.tasks, { taskId, title: `also ${taskId}` }] },
    contracts: {
      ...base.contracts,
      taskResults: { ...base.contracts.taskResults, [taskId]: base.contracts.taskResults['task-verify'] ?? [] },
    },
    settlementContract: {
      requiredResults: [taskId],
      taskVerification: {
        ...base.settlementContract.taskVerification,
        [taskId]: { riskTier: 'low', boundaryTouching: false, baseRef: 'feature/capsule-corpus' },
      },
    },
  };
}



/**
 * The current plan of the seeded workflow. `task-verify` is the task that the batch claims.
 * `task-done` and `task-shipped` are finished under the two spellings that the plan reader takes.
 */
export const PLAN: readonly Record<string, unknown>[] = [
  { id: 'task-verify', title: 'verify the result', status: 'pending' },
  { id: 'task-later', title: 'later work', status: 'pending' },
  { id: 'task-other', title: 'other work', status: 'pending' },
  { id: 'task-done', title: 'finished work', status: 'complete' },
  { id: 'task-shipped', title: 'shipped work', status: 'completed' },
];

export async function verifyPendingPlanTask(taskId: string): Promise<void> {
  await seedPassingStaticAnalysis(taskId);
  await materializeTask(taskId);
  const receipt = receiptOf(await settle({
    featureId: STREAM,
    capsuleVersion: 7,
    batchId: `verify-fixture-${taskId}`,
    claims: [{ taskId, fields: { worktreePath: worktreeOf(taskId) }, evidence: [] }],
  }));
  expect(receipt.acceptedTasks).toEqual([taskId]);
  expect(receipt.verification).toEqual([expect.objectContaining({ taskId, outcome: 'verified' })]);
}

/** Records a plan on the stream as a state patch, which replaces the task list of the projection. */
export async function seedPlan(tasks: readonly unknown[] = PLAN): Promise<void> {
  await store.append(STREAM, { type: 'state.patched', data: { patch: { tasks } } });
}

/** The task list that the workflow state resolver gives for the stream, as settlement reads it. */
export async function resolvedTasks(): Promise<unknown> {
  const resolved = await resolveWorkflowState({ featureId: STREAM, eventStore: store });
  if ('error' in resolved) throw new Error(JSON.stringify(resolved.error));
  return resolved.state.tasks;
}

/** The settlement bundle that a receipt references, decoded from custody. */
export async function bundleOf(receipt: SettlementReceipt): Promise<ReturnType<typeof decodeSettlementBundle>> {
  const digest = receipt.bundleRefs?.[0]?.digest;
  if (digest === undefined) throw new Error('the receipt references no bundle');
  return decodeSettlementBundle(await store.bundleStore.resolve(digest));
}



/** The capsule with the envelope that this build compiles: two allowed kinds, and one of them material. */
export function withMaterialEnvelope(capsule: RemitCapsuleV1, requiresApproval = true): RemitCapsuleV1 {
  return {
    ...capsule,
    contracts: {
      ...capsule.contracts,
      deviationEnvelope: {
        allowedDeviationKinds: ['invalidated-assumption', 'missing-context'],
        materialDeviationKinds: ['invalidated-assumption'],
        requiresApproval,
      },
    },
  };
}

/** The design revisions of the stream in commit order, each with its sequence. */
export async function revisions(): Promise<{ readonly sequence: number; readonly data: DesignRevised }[]> {
  return (await rowsOf('design.revised')).map((row) => ({
    sequence: row.sequence,
    data: DesignRevisedData.parse(row.data),
  }));
}















/** Each `description` text of a JSON schema, at any depth. */
export function descriptionsIn(node: unknown, found: string[] = []): string[] {
  if (Array.isArray(node)) {
    for (const item of node) descriptionsIn(item, found);
    return found;
  }
  if (typeof node !== 'object' || node === null) return found;
  for (const [key, value] of Object.entries(node)) {
    if (key === 'description' && typeof value === 'string') found.push(value);
    else descriptionsIn(value, found);
  }
  return found;
}
