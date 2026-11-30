/** Prepared and settled receipts replay across CLI flag and stdin input. */
import Database from 'better-sqlite3';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { readFile, unlink, writeFile } from 'node:fs/promises';
import { vi, describe, expect, it } from 'vitest';

import { ContentDigestV1Schema } from '../../src/workflow/admission/types.js';
import { PARITY_CONTRACT, assertParity } from '../helpers/parity-contract.js';
import { RunBundleStore } from '../../src/events/bundle/run-bundle-store.js';
import { STORE_DB_FILENAME } from '../../src/utils/paths.js';
import { SettlementReceiptData } from '../../src/verbs/settle/schemas.js';
import { approvedProfileDigest, task, textOf } from '../helpers/capsule/prepared-authority.js';
import { decodeExecuteIntentBundle } from '../../src/verbs/execute/run-bundle.js';
import { decodeSettlementBundle } from '../../src/verbs/settle/settlement-bundle.js';
import { normalize } from '../helpers/normalizers.js';
import { releaseCheckDefinition } from '../helpers/definitions/user-definition.js';
import { rmrfAsync } from '../../tools/test-helpers/temp-dir.js';
import { runCli, runCliAction } from '../helpers/cli-runner.js';
import { scopedRepository, type FixtureFiles, type ScopedRepository } from '../helpers/scoped-repository.js';
import { seedPatch, seedTransition, seedWorkflowStart, withSeedStore } from '../helpers/seed-workflow.js';
import { storedRows } from '../helpers/replay/stored-rows.js';
import { withHermeticEnv, type HermeticEnv } from '../helpers/hermetic.js';

vi.mock('bun:sqlite', () => import('../../src/storage/__shims__/bun-sqlite-node.js'));

const TASK = 'task-1';
const BATCH = 'batch-1';
const INTEGRATION_BRANCH = 'integration';
/** The path of the plan under the checkout. The `plan-review` transition needs it, and `prepare` reads it as the design record. */
const PLAN_PATH = 'docs/specs/plan.md';
/** The cheapest npm script that exits 0. */
const OK = 'node -e ""';
/** A Node project that the static-analysis gate passes. */
const PROJECT: FixtureFiles = {
  'package.json': JSON.stringify(
    {
      name: 'parity-prepare-settle',
      private: true,
      scripts: {
        lint: OK,
        typecheck: OK,
        'quality-check': OK,
        'test:files': 'node --test',
        'test:run': 'node --test tests/integration.test.cjs',
      },
    },
    null,
    2,
  ),
  'tests/integration.test.cjs': [
    "const assert = require('node:assert/strict');",
    "const { readFileSync } = require('node:fs');",
    "require('node:test')('the integration branch includes the task result', () => {",
    "  assert.match(readFileSync('src/task-1.ts', 'utf8'), /export const result = 1/);",
    "});",
  ].join('\n'),
};
/** A case can spawn the packaged binary several times and run integration verification. */
const CASE_TIMEOUT_MS = 60_000;

type Envelope = Readonly<Record<string, unknown>>;

/** The facts of one case: the state directory, the workflow and the worktree of its task. */
interface Fixture {
  readonly env: HermeticEnv;
  readonly featureId: string;
  readonly worktree: string;
}

function isRecord(value: unknown): value is Envelope {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Runs the JSON input path on the same state directory as the flag input path. */
async function withRequest<T>(env: HermeticEnv, work: (call: (group: string, args: Envelope) => Promise<Envelope>) => Promise<T>): Promise<T> {
  return work(async (group, args) => (await runCliAction(group, args, {
    env: { WORKFLOW_STATE_DIR: env.stateDir, EXARCHOS_TELEMETRY: 'true' },
    timeout: CASE_TIMEOUT_MS,
  })).envelope);
}

/** Runs one CLI command with `--json` on the state directory and returns its exit code and the envelope on stdout. */
async function cli(env: HermeticEnv, args: readonly string[]): Promise<{ exitCode: number; envelope: Envelope }> {
  const result = await runCli({
    args: [...args, '--json'],
    env: { WORKFLOW_STATE_DIR: env.stateDir, EXARCHOS_STATE_DIR: env.stateDir, EXARCHOS_TELEMETRY: 'true' },
    timeout: CASE_TIMEOUT_MS,
  });
  const envelope: unknown = JSON.parse(result.stdout);
  if (!isRecord(envelope)) throw new Error(`the CLI printed no object: ${result.stdout}`);
  return { exitCode: result.exitCode, envelope };
}

/**
 * Compares two envelopes on the fields of one contract entry, after `normalize`.
 * Each top-level key of the two envelopes must be in the entry, as a field to compare or as a field that can differ.
 */
function expectParity(cliEnvelope: Envelope, stdinEnvelope: Envelope, action: string): void {
  const spec = PARITY_CONTRACT.find((entry) => entry.action === action);
  if (spec === undefined) throw new Error(`PARITY_CONTRACT has no entry for ${action}`);
  expect(cliEnvelope).not.toHaveProperty('_eventHints');
  expect(stdinEnvelope).not.toHaveProperty('_eventHints');
  const named = new Set([...spec.fieldsRequiringEquality, ...spec.fieldsAllowedToDiffer].map((field) => field.split('.')[0]));
  const unnamed = [...Object.keys(cliEnvelope), ...Object.keys(stdinEnvelope)].filter((key) => !named.has(key));
  expect(unnamed, `envelope keys that ${action} does not name`).toEqual([]);
  assertParity(normalize(cliEnvelope), normalize(stdinEnvelope), spec);
}

/** The `data` of a successful envelope. Any other envelope fails the case and shows the envelope. */
function dataOf(envelope: Envelope): Envelope {
  if (envelope.success !== true || !isRecord(envelope.data)) throw new Error(`the call failed: ${JSON.stringify(envelope)}`);
  return envelope.data;
}

/** Read the immutable operation claims of this isolated stream. */
function operationClaims(fixture: Fixture): unknown[] {
  const database = new Database(path.join(fixture.env.stateDir, STORE_DB_FILENAME), { readonly: true });
  try {
    return database.prepare(
      "SELECT idempotencyKey, eventIds, sequences, timestamps, events_json FROM idempotency_claims WHERE json_extract(events_json, '$.streamId') = ? ORDER BY idempotencyKey",
    ).all(fixture.featureId);
  } finally {
    database.close();
  }
}

/** The claim that the task is complete in its worktree. */
function claimsOf(worktree: string): Envelope[] {
  return [{ taskId: TASK, fields: { worktreePath: worktree, files: [`src/${TASK}.ts`] }, evidence: [] }];
}

/** The batch submitted through the packaged JSON stdin command. */
function settleCall(fixture: Fixture, capsuleVersion: number): Envelope {
  return { action: 'settle', featureId: fixture.featureId, capsuleVersion, batchId: BATCH, claims: claimsOf(fixture.worktree) };
}

/** The same settle as `settleCall`, as CLI arguments. */
function settleArgs(fixture: Fixture, capsuleVersion: number): string[] {
  const claims = JSON.stringify(claimsOf(fixture.worktree));
  return ['orchestrate', 'settle', '--feature-id', fixture.featureId, '--capsule-version', String(capsuleVersion), '--batch-id', BATCH, '--claims', claims];
}

/**
 * Creates a real checkout with a typed plan, a linked worktree, and a delegating feature.
 * The projected task list lets the compile cases check that the approved plan supplies task authority.
 */
async function withDelegatingWorkflow(
  work: (fixture: Fixture, repository: ScopedRepository) => Promise<void>,
): Promise<void> {
  await withHermeticEnv(async (env) => {
    const repository = await scopedRepository({
      integrationBranch: INTEGRATION_BRANCH,
      files: {
        ...PROJECT,
        [PLAN_PATH]: textOf([task(TASK, { files: [`src/${TASK}.ts`] })]),
      },
    });
    try {
      const fixture: Fixture = { env, featureId: `parity-prepare-settle-${env.testId.slice(0, 8)}`, worktree: await repository.worktreeFor(TASK) };
      await withSeedStore(env.stateDir, async (store) => {
        await seedWorkflowStart(store, fixture.featureId, { workflowType: 'feature' });
        await seedPatch(store, fixture.featureId, { 'artifacts.plan': PLAN_PATH });
        await seedTransition(store, fixture.featureId, 'plan', 'plan-review');
        await seedPatch(store, fixture.featureId, { planReview: { approved: true } });
        await seedTransition(store, fixture.featureId, 'plan-review', 'delegate');
        await seedPatch(store, fixture.featureId, {
          'synthesis.integrationBranch': INTEGRATION_BRANCH,
          tasks: [{ id: TASK, title: 'the task', status: 'pending', blockedBy: [], riskTier: 'low', boundaryTouching: false }],
        });
      });
      await work(fixture, repository);
    } finally {
      await rmrfAsync(repository.root);
    }
  });
}

/** Formats the approval of the committed plan for both packaged input routes. */
async function compileCalls(fixture: Fixture, checkout: string) {
  const designDigest = createHash('sha256').update(await readFile(path.join(checkout, PLAN_PATH))).digest('hex');
  const intent = {
    mode: 'compile', designRef: PLAN_PATH, baseRef: INTEGRATION_BRANCH,
    approval: { decision: 'approved', verificationProfileDigest: approvedProfileDigest(checkout), designDigest },
  };
  return {
    request: { action: 'prepare', featureId: fixture.featureId, repoRoot: checkout, intent },
    flags: ['orchestrate', 'prepare', '--feature-id', fixture.featureId, '--repo-root', checkout, '--intent', JSON.stringify(intent)],
  };
}

async function prepareOverStdin(fixture: Fixture, calls: Awaited<ReturnType<typeof compileCalls>>) {
  const envelope = await withRequest(fixture.env, (call) => call('orchestrate', calls.request));
  const { capsuleVersion } = dataOf(envelope);
  if (typeof capsuleVersion !== 'number') throw new Error(`prepare returned no capsule version: ${JSON.stringify(envelope)}`);
  return { envelope, capsuleVersion };
}

async function landTask(repository: ScopedRepository): Promise<void> {
  await repository.commitIn(TASK, { [`src/${TASK}.ts`]: 'export const result = 1;\n' });
  await repository.land(TASK);
}

/** The number of rows of one type on the stream of the workflow, read from the store. */
async function rowCount(fixture: Fixture, type: string): Promise<number> {
  return storedRows(fixture.env.stateDir, fixture.featureId, type).length;
}

/** Starts each test with an empty stream and an approved typed file in a real checkout. */
async function withBootstrapRepository(
  work: (env: HermeticEnv, checkout: string, designDigest: string) => Promise<void>,
): Promise<void> {
  await withHermeticEnv(async (env) => {
    const text = textOf([task('T-01', { testFiles: ['tests/task.test.ts'] })]);
    const repository = await scopedRepository({
      integrationBranch: INTEGRATION_BRANCH,
      files: {
        ...PROJECT,
        'package.json': JSON.stringify({
          scripts: { lint: OK, typecheck: OK, 'test:files': OK, 'test:run': OK },
        }),
        [PLAN_PATH]: text,
        '.exarchos/workflows/release-check.json': JSON.stringify({ ...releaseCheckDefinition(), entryStepId: 'build' }),
      },
    });
    try {
      const captured = await readFile(path.join(repository.checkout, PLAN_PATH));
      await work(env, repository.checkout, createHash('sha256').update(captured).digest('hex'));
    } finally {
      await rmrfAsync(repository.root);
    }
  });
}

function bootstrapCalls(featureId: string, checkout: string, designDigest: string, workflowType = 'feature') {
  const intent = {
    mode: 'bootstrap', workflowType, baseRef: INTEGRATION_BRANCH, designRef: PLAN_PATH,
    approval: { decision: 'approved', verificationProfileDigest: approvedProfileDigest(checkout), designDigest },
  };
  return {
    request: { action: 'prepare', featureId, repoRoot: checkout, intent },
    cli: ['orchestrate', 'prepare', '--feature-id', featureId, '--repo-root', checkout, '--intent', JSON.stringify(intent)],
  };
}

describe('packaged bootstrap parity', () => {
  it.each(['stdin', 'flags'] as const)('Prepare_BootstrapStartsOn_%s_AndReplaysOnTheOtherTransport', async (firstTransport) => {
    await withBootstrapRepository(async (env, checkout, digest) => {
      const featureId = 'parity-bootstrap';
      const args = bootstrapCalls(featureId, checkout, digest);
      const fromStdin = () => withRequest(env, (call) => call('orchestrate', args.request));
      const fromFlags = async () => {
        const result = await cli(env, args.cli);
        expect(result.exitCode, JSON.stringify(result.envelope)).toBe(0);
        return result.envelope;
      };
      const first = await (firstTransport === 'stdin' ? fromStdin() : fromFlags());
      const original = dataOf(first);
      expect(original).toMatchObject({
        streamId: featureId, capsuleVersion: 1,
        capsule: {
          graph: { tasks: [{ taskId: 'T-01', stepId: 'delegate' }], stages: [
            { kind: 'task-batch', stepId: 'delegate' }, { kind: 'critic', stepId: 'review' }, { kind: 'boundary', stepId: 'synthesize' }] },
          provenance: { compilerVersion: 'exarchos-prepare-10' },
          settlementContract: { integration: { ref: `refs/heads/${INTEGRATION_BRANCH}` } },
        },
      });
      await unlink(path.join(checkout, PLAN_PATH));
      const replay = await (firstTransport === 'stdin' ? fromFlags() : fromStdin());
      expect(dataOf(replay)).toEqual(original);
      expectParity(first, replay, 'orchestrate.prepare');
      const fixture = { env, featureId, worktree: checkout };
      for (const type of ['workflow.started', 'task.assigned', 'workflow.prepared']) {
        expect(await rowCount(fixture, type), type).toBe(1);
      }
      const events = storedRows(env.stateDir, featureId, 'workflow.started');
      expect(events).toMatchObject([{ schemaVersion: '1.1', data: { initialPhase: 'plan' } }]);
    });
  }, CASE_TIMEOUT_MS);

  it('Prepare_BootstrapApprovalRefusal_MatchesAcrossTransports', async () => {
    await withBootstrapRepository(async (env, checkout) => {
      const featureId = 'parity-refused-bootstrap';
      const args = bootstrapCalls(featureId, checkout, '0'.repeat(64));
      const mcp = await withRequest(env, (call) => call('orchestrate', args.request));
      const command = await cli(env, args.cli);
      expect(mcp).toMatchObject({ success: false, error: { code: 'DESIGN_APPROVAL_MISMATCH' } });
      expect(command.exitCode).not.toBe(0);
      expectParity(command.envelope, mcp, 'orchestrate.refusal');
      const fixture = { env, featureId, worktree: checkout };
      for (const type of ['workflow.started', 'task.assigned', 'workflow.prepared']) {
        expect(await rowCount(fixture, type), type).toBe(0);
      }
    });
  }, CASE_TIMEOUT_MS);

  it('Dispatch_ColdUserType_UsesRecordedEntry', async () => {
    await withBootstrapRepository(async (env, checkout, digest) => {
      const featureId = 'cold-release-check';
      const args = bootstrapCalls(featureId, checkout, digest, 'release-check');
      const prepared = await cli(env, args.cli);
      expect(prepared.exitCode, JSON.stringify(prepared.envelope)).toBe(0);
      expect(dataOf(prepared.envelope)).toMatchObject({
        capsule: { graph: { tasks: [{ taskId: 'T-01', stepId: 'build' }] } },
      });
      await unlink(path.join(checkout, '.exarchos/workflows/release-check.json'));
      const fixture = { env, featureId, worktree: checkout };
      expect(await rowCount(fixture, 'workflow.transition')).toBe(0);
      await withRequest(env, async (call) => {
        const described = await call('view', { action: 'inspect', featureId });
        expect(dataOf(described)).toMatchObject({ featureId, state: { workflowType: 'release-check', phase: 'build' } });
      });
    });
  }, CASE_TIMEOUT_MS);
});

describe('parity: exarchos orchestrate prepare and settle — flags and stdin', () => {
  it('Prepare_StdinIntentAndCliFlag_ReplayOneAcceptedCapsule', async () => {
    await withDelegatingWorkflow(async (fixture, { checkout }) => {
      const text = textOf([task('T-01', { title: 'Misleading task 999' })]);
      await writeFile(path.join(checkout, PLAN_PATH), text);
      const designDigest = createHash('sha256').update(text).digest('hex');
      const intent = { mode: 'compile', designRef: PLAN_PATH, approval: { decision: 'approved', verificationProfileDigest: approvedProfileDigest(checkout), designDigest } };
      const subject = { featureId: fixture.featureId, repoRoot: checkout };
      const prepared = await withRequest(fixture.env, async (call) => {
        expect(await call('orchestrate', { action: 'prepare', ...subject, intent: 'task-completion' }))
          .toMatchObject({ success: false, error: { code: 'INVALID_INPUT' } });
        const typedRunbook = await call('orchestrate', { action: 'execute_intent', intent, args: {} });
        expect(typedRunbook).toMatchObject({ success: false, error: { code: 'ACTION_RETIRED' } });
        return call('orchestrate', { action: 'prepare', ...subject, intent });
      });
      expect(dataOf(prepared)).toMatchObject({
        capsuleVersion: 1,
        capsule: {
          graph: { tasks: [{ taskId: 'T-01' }] },
          provenance: { sources: expect.arrayContaining([{ sourceId: 'design-record', digest: designDigest }]) },
          settlementContract: { skipPhases: [] },
        },
      });
      const retried = await cli(fixture.env, [
        'orchestrate', 'prepare', '--feature-id', fixture.featureId, '--repo-root', checkout, '--intent', JSON.stringify(intent),
      ]);
      expect(retried.exitCode).toBe(0);
      expectParity(retried.envelope, prepared, 'orchestrate.prepare');
      expect(await rowCount(fixture, 'workflow.prepared')).toBe(1);
    });
  }, CASE_TIMEOUT_MS);

  it('Prepare_TypedCliIntent_ReplaysOverStdin', async () => {
    await withDelegatingWorkflow(async (fixture, { checkout }) => {
      const designFile = path.join(checkout, PLAN_PATH);
      await writeFile(designFile, textOf([task('T-01', { title: 'Compile from the approved record' })]));
      const designDigest = createHash('sha256').update(await readFile(designFile)).digest('hex');
      const intent = { mode: 'compile', designRef: PLAN_PATH, approval: { decision: 'approved', verificationProfileDigest: approvedProfileDigest(checkout), designDigest } };
      const prepared = await cli(fixture.env, [
        'orchestrate', 'prepare', '--feature-id', fixture.featureId, '--repo-root', checkout, '--intent', JSON.stringify(intent),
      ]);
      expect(prepared.exitCode, JSON.stringify(prepared.envelope)).toBe(0);
      expect(dataOf(prepared.envelope)).toMatchObject({
        capsuleVersion: 1,
        capsule: { graph: { tasks: [{ taskId: 'T-01', stepId: 'delegate' }] } },
      });
      const replay = await withRequest(fixture.env, (call) => call('orchestrate', {
        action: 'prepare', featureId: fixture.featureId, repoRoot: checkout, intent,
      }));
      expect(dataOf(replay)).toEqual(dataOf(prepared.envelope));
      expectParity(prepared.envelope, replay, 'orchestrate.prepare');
      expect(await rowCount(fixture, 'workflow.started')).toBe(1);
      expect(await rowCount(fixture, 'workflow.prepared')).toBe(1);
    });
  }, CASE_TIMEOUT_MS);

  /**
   * The stdin command compiles the approved plan. Flags replay the same compilation and return
   * the recorded data.
   */
  it('prepare_cliRetryOfStdinPrepare_envelopesMatchAfterNormalize', async () => {
    await withDelegatingWorkflow(async (fixture, { checkout }) => {
      const calls = await compileCalls(fixture, checkout);
      const prepared = await prepareOverStdin(fixture, calls);
      expect(prepared.capsuleVersion).toBe(1);
      expect(dataOf(prepared.envelope)).toMatchObject({
        capsule: { provenance: { compilerVersion: 'exarchos-prepare-10' }, graph: { tasks: [{ taskId: TASK }] } },
      });

      const retried = await cli(fixture.env, calls.flags);
      expect(retried.exitCode, JSON.stringify(retried.envelope)).toBe(0);
      expect(dataOf(retried.envelope)).toEqual(dataOf(prepared.envelope));
      expectParity(retried.envelope, prepared.envelope, 'orchestrate.prepare');
      expect(await rowCount(fixture, 'workflow.prepared')).toBe(1);
    });
  }, CASE_TIMEOUT_MS);

  /**
   * Flags settle the batch and run verification. JSON stdin returns the same persisted receipt.
   * The test asserts the verdict first, so parity does not pass on two equal refusals.
   */
  it('settle_stdinRetryOfCliSettle_envelopesMatchAfterNormalize', async () => {
    await withDelegatingWorkflow(async (fixture, repository) => {
      const { capsuleVersion } = await prepareOverStdin(fixture, await compileCalls(fixture, repository.checkout));
      await landTask(repository);

      const settled = await cli(fixture.env, settleArgs(fixture, capsuleVersion));
      expect(settled.exitCode, JSON.stringify(settled.envelope)).toBe(0);
      expect(dataOf(settled.envelope)).toMatchObject({ outcome: 'settled', acceptedTasks: [TASK] });

      const retried = await withRequest(fixture.env, (call) => call('orchestrate', settleCall(fixture, capsuleVersion)));
      expect(dataOf(retried)).toEqual(dataOf(settled.envelope));
      expectParity(settled.envelope, retried, 'orchestrate.settle');
    });
  }, CASE_TIMEOUT_MS);

  /**
   * JSON stdin settles the batch. Once the task worktree is gone, both input routes still replay
   * the receipt. The operation claims and event counts show that neither retry ran verification.
   */
  it('settle_duplicateOnEachTransport_returnsThePriorDecision', async () => {
    await withDelegatingWorkflow(async (fixture, repository) => {
      const { capsuleVersion, envelope: preparedEnvelope } = await prepareOverStdin(fixture, await compileCalls(fixture, repository.checkout));
      await landTask(repository);
      const first = await withRequest(fixture.env, (call) => call('orchestrate', settleCall(fixture, capsuleVersion)));
      expect(dataOf(first), JSON.stringify(first)).toMatchObject({ outcome: 'settled', acceptedTasks: [TASK] });
      const receipt = SettlementReceiptData.parse(dataOf(first));
      const bundleStore = RunBundleStore.forStateDir(fixture.env.stateDir);
      const ref = receipt.bundleRefs?.[0];
      if (ref === undefined) throw new Error('Missing settlement custody');
      const settlement = decodeSettlementBundle(await bundleStore.resolve(ContentDigestV1Schema.parse(ref.digest)));
      const trace = settlement.verification?.[0];
      const runRef = trace?.bundleRefs?.[0];
      if (trace === undefined || runRef === undefined) throw new Error('Missing segment custody');
      expect(trace).toMatchObject({ taskId: TASK, outcome: 'verified', treeCommit: expect.stringMatching(/^[a-f0-9]{40}$/) });
      const runBytes = await bundleStore.resolve(runRef.digest);
      const run = decodeExecuteIntentBundle(runBytes);
      expect(run).toMatchObject({ kind: 'execute-intent-run', bundleVersion: '1.0', intent: 'task-completion', outcome: 'committed' });
      expect(run.leaves.map(leaf => leaf.action)).toEqual([
        'check_contract_drift', 'check_mock_boundary',
        'check_integration_suite', 'check_static_analysis', 'task_complete',
      ]);
      expect(run.leaves.slice(0, 3).map(leaf => leaf.args.baseBranch)).toEqual(Array(3).fill(INTEGRATION_BRANCH));
      expect(run.leaves.at(-1)?.args).toMatchObject({
        taskId: TASK, capsuleVersion, result: { worktreePath: fixture.worktree, files: [`src/${TASK}.ts`] },
      });
      expect(Object.hasOwn(run, 'args')).toBe(false);
      expect(Object.hasOwn(run, 'inputBinding')).toBe(false);
      expect(run.input).toMatchObject({ intent: 'task-completion', streamId: fixture.featureId });
      const coordinate = run.input?.args.coordinate;
      expect(coordinate).toMatchObject({
        taskId: TASK,
        capsule: { workflowId: fixture.featureId, capsuleVersion },
        rootBaseCommit: repository.baseCommit,
        diffBaseCommit: repository.baseCommit,
        observedHeadCommit: trace.treeCommit,
        blockers: [],
      });
      expect(trace.coordinate).toEqual(coordinate);
      const originalClaims = operationClaims(fixture);
      expect(originalClaims).toEqual(expect.arrayContaining([
        expect.objectContaining({ idempotencyKey: dataOf(preparedEnvelope).operationId }),
        expect.objectContaining({ idempotencyKey: receipt.operationId }),
        expect.objectContaining({ idempotencyKey: run.operationId }),
      ]));
      await rmrfAsync(fixture.worktree);
      const replayedSegment = await withRequest(fixture.env, call => call('orchestrate', {
        action: 'execute_intent', intent: 'task-completion', featureId: fixture.featureId,
        operationId: run.operationId,
        args: {
          taskId: TASK, worktreePath: fixture.worktree, riskTier: 'low', boundaryTouching: false,
          baseRef: INTEGRATION_BRANCH, result: { worktreePath: fixture.worktree, files: [`src/${TASK}.ts`] }, capsuleVersion,
        },
      }));
      expect(replayedSegment).toMatchObject({ success: false, error: { code: 'ACTION_RETIRED' } });
      expect(await bundleStore.resolve(runRef.digest)).toEqual(runBytes);

      const cliDuplicate = await cli(fixture.env, settleArgs(fixture, capsuleVersion));
      const stdinDuplicate = await withRequest(fixture.env, (call) => call('orchestrate', settleCall(fixture, capsuleVersion)));
      expect(cliDuplicate.exitCode).toBe(0);
      expect(dataOf(stdinDuplicate)).toEqual(dataOf(first));
      expect(dataOf(cliDuplicate.envelope)).toEqual(dataOf(first));
      expectParity(first, stdinDuplicate, 'orchestrate.settle');
      expectParity(cliDuplicate.envelope, first, 'orchestrate.settle');
      expect(await rowCount(fixture, 'execution.settled')).toBe(1);
      expect(await rowCount(fixture, 'task.completed')).toBe(1);
      expect(operationClaims(fixture)).toEqual(originalClaims);
    });
  }, CASE_TIMEOUT_MS);

  /**
   * A workflow in `plan` cannot be prepared, and no capsule was prepared for it, so both verbs refuse.
   * Each refusal must carry the same code and message on both transports, and the CLI must exit with an error code.
   */
  it('prepareAndSettle_refusedOnEachTransport_envelopesMatchAfterNormalize', async () => {
    await withHermeticEnv(async (env) => {
      const fixture: Fixture = { env, featureId: `parity-refusal-${env.testId.slice(0, 8)}`, worktree: env.gitDir };
      const prepareCall = { action: 'prepare', featureId: fixture.featureId, repoRoot: env.gitDir };
      await withSeedStore(env.stateDir, async (store) => {
        await seedWorkflowStart(store, fixture.featureId, { workflowType: 'feature' });
      });
      const [stdinPrepare, stdinSettle] = await withRequest(env, async (call) => {
        return [await call('orchestrate', prepareCall), await call('orchestrate', settleCall(fixture, 1))];
      });
      expect(stdinPrepare.error).toMatchObject({ code: 'PHASE_NOT_PREPARABLE' });
      expect(stdinSettle.error).toMatchObject({ code: 'CAPSULE_NOT_PREPARED' });

      const cliPrepare = await cli(env, ['orchestrate', 'prepare', '--feature-id', fixture.featureId, '--repo-root', env.gitDir]);
      const cliSettle = await cli(env, settleArgs(fixture, 1));
      expect(cliPrepare.exitCode).not.toBe(0);
      expect(cliSettle.exitCode).not.toBe(0);
      expectParity(cliPrepare.envelope, stdinPrepare, 'orchestrate.refusal');
      expectParity(cliSettle.envelope, stdinSettle, 'orchestrate.refusal');
    });
  }, CASE_TIMEOUT_MS);
});
