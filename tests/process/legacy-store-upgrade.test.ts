import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { buffer } from 'node:stream/consumers';
import Database from 'better-sqlite3';
import { describe, expect, it, vi } from 'vitest';
import { openPromise } from 'yauzl';
import { resolveEffectiveCatalog } from '../../src/architecture/resolve-effective-catalog.js';
import { resolveVerificationProfile } from '../../src/config/verification-profile.js';
import { contentDigest } from '../../src/contract/capsule/capsule-digest.js';
import { CONTRACT_EXIT_CODES } from '../../src/contract/error-families.js';
import { requestDigest } from '../../src/contract/request-context.js';
import type { EventStore } from '../../src/events/store.js';
import { ExecutionSettledData } from '../../src/events/schemas.js';
import { compileDelegationCapsule } from '../../src/verbs/prepare/compile-capsule.js';
import { planeExecutionCapabilities } from '../../src/verbs/prepare/handler.js';
import { partitionDelegationBatch } from '../../src/verbs/prepare/partition-tasks.js';
import { pinDefinition } from '../../src/verbs/prepare/pin-definition.js';
import { commitPreparedCapsule, decodePreparedBundle } from '../../src/verbs/prepare/prepared-record.js';
import type { PreparedCapsuleReceipt } from '../../src/verbs/prepare/types.js';
import { decodeSettlementBundle, encodeSettlementBundle } from '../../src/verbs/settle/settlement-bundle.js';
import { settlementClaimKey } from '../../src/verbs/settle/settlement-reads.js';
import { builtInDefinition } from '../../src/workflow/definitions/built-in.js';
import { rmrfAsync } from '../../tools/test-helpers/temp-dir.js';
import { RunBundleStore } from '../../src/events/bundle/run-bundle-store.js';
import { STORE_DB_FILENAME } from '../../src/utils/paths.js';
import { approvedPlanIntent, task } from '../helpers/capsule/prepared-authority.js';
import { runCli } from '../helpers/cli-runner.js';
import { withHermeticEnv, type HermeticEnv } from '../helpers/hermetic.js';
import { storedRows } from '../helpers/replay/stored-rows.js';
import { scopedRepository, type ScopedRepository } from '../helpers/scoped-repository.js';
import { seedWorkflow, seedWorkflowStart, withSeedStore } from '../helpers/seed-workflow.js';

vi.mock('bun:sqlite', () => import('../../src/storage/__shims__/bun-sqlite-node.js'));

const FEATURE = 'legacy-upgrade-feature';

function stores(env: HermeticEnv) {
  return {
    legacy: path.join(env.homeDir, '.claude', 'workflow-state'),
    canonical: path.join(env.homeDir, '.exarchos', 'state'),
  };
}

async function seed(dir: string, featureId: string): Promise<void> {
  await mkdir(dir, { recursive: true });
  await withSeedStore(dir, async (store) => {
    await seedWorkflowStart(store, featureId, { workflowType: 'feature' });
  });
}

async function cli(env: HermeticEnv, args: string[], stateDir = '') {
  const result = await runCli({
    args: [...args, '--json'],
    cwd: env.gitDir,
    env: {
      HOME: env.homeDir,
      USERPROFILE: env.homeDir,
      XDG_STATE_HOME: '',
      CLAUDE_PLUGIN_ROOT: '/old/plugin',
      WORKFLOW_STATE_DIR: stateDir,
      EXARCHOS_ALLOW_STORE_DIVERGENCE: '',
    },
  });
  return { ...result, envelope: JSON.parse(result.stdout) };
}

const ARCHIVED_FEATURE = 'legacy-capsule-fixture';
const ARCHIVED_TASK = 'task-a';
const ARCHIVED_AT = '2026-10-01T00:00:00.000Z';

/** Seed the receipt and exact compiler-7 key that an upgraded store already contains. */
async function seedArchivedPrepare(store: EventStore, repo: ScopedRepository): Promise<PreparedCapsuleReceipt> {
  const tasks = [{ id: ARCHIVED_TASK, title: 'Archived task', status: 'pending', riskTier: 'low', boundaryTouching: false, blockedBy: [] }];
  await seedWorkflow(store, ARCHIVED_FEATURE, {
    workflowType: 'feature', phases: ['plan', 'delegate'],
    patch: { 'synthesis.integrationBranch': repo.integrationBranch, tasks },
  });
  const partition = partitionDelegationBatch(tasks, 'delegate');
  if (!partition.ok) throw new Error(partition.refusal.message);

  const lowered = pinDefinition('feature', builtInDefinition('feature'));
  const { checkout, baseCommit, integrationBranch: baseRef } = repo;
  const scope = {
    checkout, repository: path.posix.join(checkout, '.git'),
    configDigest: contentDigest([{ name: '.exarchos.yml', digest: null }, { name: '.exarchos.yaml', digest: null }]),
  };
  const verificationProfile = resolveVerificationProfile(checkout);
  const catalog = resolveEffectiveCatalog({ repoRoot: checkout, phase: 'delegate', workflowType: 'feature' });
  const catalogInvariants = catalog.entries.map(({ id, summary, enforcement }) =>
    ({ id, summary, ...(enforcement?.mode === 'audit' ? { audit: true } : {}) }));
  const executionProfile = { capabilities: planeExecutionCapabilities() };
  const gateSequence = ['check_static_analysis'];
  const verificationTerms = [{ riskTier: 'low', boundaryTouching: false, sequence: gateSequence }];
  const archivedInputs = {
    streamId: ARCHIVED_FEATURE, workflowType: 'feature', definitionVersion: lowered.definitionVersion, batch: partition.batch,
    catalogInvariants, designRef: null, designVersion: 1, compilerVersion: 'exarchos-prepare-7',
    executionProfile, verificationTerms, baseRef, baseCommit, scope, verificationProfile, skipPhases: [],
  };
  const compiled = compileDelegationCapsule({
    workflowId: ARCHIVED_FEATURE, capsuleVersion: 1, lowered, batch: partition.batch, catalogInvariants,
    designRef: undefined, designVersion: 1, designRevisions: [], acceptedChanges: [], compilerVersion: 'exarchos-prepare-7',
    baseRef, pin: { scope, baseCommit }, verificationProfile, executionProfile, skipPhases: [],
    verificationSequence: () => gateSequence, compiledAt: ARCHIVED_AT,
  });
  if (!compiled.ok) throw new Error(compiled.refusal.message);
  return commitPreparedCapsule({ stateDir: store.dir, eventStore: store, enableTelemetry: false }, {
    streamId: ARCHIVED_FEATURE, operationId: `prepare:${contentDigest(archivedInputs)}`, requestDigest: requestDigest(archivedInputs),
    workflowType: 'feature', capsule: compiled.capsule, definition: lowered.definition,
    announce: [{ taskId: ARCHIVED_TASK, title: 'Archived task' }],
  });
}

/** Seed a rejected claimless batch in the shape accepted by earlier versions. */
async function seedArchivedSettlement(store: EventStore, prepared: PreparedCapsuleReceipt) {
  const capsule = { ...prepared.capsule.identity, batchId: 'archived-batch' };
  const operationId = settlementClaimKey(ARCHIVED_FEATURE, capsule);
  const digest = requestDigest({ streamId: ARCHIVED_FEATURE, identity: capsule, claims: [], deviations: [] });
  const findings = [{
    kind: 'missing-claim' as const, subject: ARCHIVED_TASK, at: 'claims',
    message: 'The archived batch had no claim for its required task.',
  }];
  const adjudicated = { claims: 0, requiredResults: 1, fields: 0, evidence: 0, deviations: 0, verification: 0, decisions: 0 };
  const historical = {
    operationId, streamId: ARCHIVED_FEATURE, capsule, outcome: 'rejected' as const, adjudicated, acceptedTasks: [], findings,
    requestDigest: digest,
  };
  const stored = await store.bundleStore.put(encodeSettlementBundle({
    ...historical, bundleVersion: '1.0', kind: 'settlement-adjudication', claims: [], deviations: [], settledAt: ARCHIVED_AT,
  }));
  const bundleRefs = [{ artifactId: 'run-bundle:settlement-adjudication:archived-batch:1', digest: stored }];
  const data = ExecutionSettledData.parse({
    operationId, workflowId: capsule.workflowId, capsuleVersion: capsule.capsuleVersion, batchId: capsule.batchId,
    definitionVersion: capsule.definitionVersion, outcome: historical.outcome, acceptedTasks: [],
    findingCounts: [{ kind: 'missing-claim', count: 1 }], adjudicated, requestDigest: digest, bundleRefs,
  });
  return store.getAppender().decideOnce(operationId, digest, (tx) => ({
    streamId: ARCHIVED_FEATURE, events: [{ type: 'execution.settled', schemaVersion: '1.0', data }],
    result: { ...historical, bundleRefs, tailSequence: tx.readStream(ARCHIVED_FEATURE).version + 1 },
  }));
}

describe('legacy state upgrade through the packaged CLI', () => {
  it('moves the history and bundle store together, then safely retries and exports', async () => {
    await withHermeticEnv(async (env) => {
      const { legacy, canonical } = stores(env);
      await seed(legacy, FEATURE);
      await withSeedStore(legacy, async (store) => {
        await store.append(FEATURE, {
          type: 'subagent.tokens_used',
          data: { agentId: 'old-worker', outputTokens: 22 },
        });
      });
      const events = storedRows(legacy, FEATURE);
      expect(events).toMatchObject([{ type: 'workflow.started' }, { type: 'subagent.tokens_used' }]);
      const sidecar = `${FEATURE}.hook-events.jsonl`;
      await writeFile(path.join(legacy, sidecar), 'legacy sidecar bytes\n');
      const evidence = Buffer.from('legacy evidence');
      const digest = await RunBundleStore.forStateDir(legacy).put(evidence);

      const refused = await cli(env, ['describe', '-f', FEATURE]);
      expect(refused.envelope).toMatchObject({ success: false, error: { code: 'LEGACY_STORE_MIGRATION_REQUIRED' } });
      await expect(stat(canonical)).rejects.toMatchObject({ code: 'ENOENT' });

      const migration = await cli(env, ['doctor', '--migrate-store']);
      expect(migration.exitCode, migration.stdout).toBe(0);
      expect(migration.envelope).toMatchObject({ data: { status: 'migrated' } });
      expect(storedRows(canonical, FEATURE)).toEqual(events);
      await expect(RunBundleStore.forStateDir(canonical).resolve(digest)).resolves.toEqual(evidence);
      await expect(stat(legacy)).rejects.toMatchObject({ code: 'ENOENT' });

      const retry = await cli(env, ['doctor', '--migrate-store']);
      expect(retry.envelope).toMatchObject({ success: true, data: { status: 'no-legacy-store' } });
      expect(storedRows(canonical, FEATURE)).toEqual(events);

      const show = await cli(env, ['describe', '-f', FEATURE]);
      expect(show.envelope).toMatchObject({ success: true, data: { workflowExists: true, featureId: FEATURE } });
      const output = path.join(env.gitDir, 'history.zip');
      const exported = await cli(env, ['export', '-f', FEATURE, '-o', output]);
      expect(exported.exitCode, exported.stdout).toBe(0);
      expect((await readFile(output)).includes(Buffer.from('events.jsonl'))).toBe(true);
      expect(storedRows(canonical, FEATURE).slice(0, events.length)).toEqual(events);
      expect(await readFile(path.join(canonical, sidecar), 'utf8')).toBe('legacy sidecar bytes\n');
    });
  }, 30_000);

  it('migrates archived receipts, refuses new legacy writes, and exports the original bundles', async () => {
    await withHermeticEnv(async (env) => {
      const { legacy, canonical } = stores(env);
      const repo = await scopedRepository({
        integrationBranch: 'integration',
        files: { 'package.json': JSON.stringify({ scripts: { lint: 'node -e ""', typecheck: 'node -e ""', 'test:run': 'node -e ""' } }) },
      });
      try {
        let archivedPrepare: PreparedCapsuleReceipt | undefined;
        let archivedSettle: Awaited<ReturnType<typeof seedArchivedSettlement>> | undefined;
        await withSeedStore(legacy, async (store) => {
          archivedPrepare = await seedArchivedPrepare(store, repo);
          archivedSettle = await seedArchivedSettlement(store, archivedPrepare);
        });
        if (archivedPrepare === undefined || archivedSettle === undefined) throw new Error('Missing archived receipts');
        const preparedRef = archivedPrepare.bundleRefs?.[0];
        const settledRef = archivedSettle.bundleRefs[0];
        if (preparedRef === undefined || settledRef === undefined) throw new Error('Missing archived bundle references');
        const archiveStore = RunBundleStore.forStateDir(legacy);
        const preparedBytes = await archiveStore.resolve(preparedRef.digest);
        const settledBytes = await archiveStore.resolve(settledRef.digest);
        expect(decodePreparedBundle(preparedBytes).capsule).toEqual(archivedPrepare.capsule);
        expect(decodeSettlementBundle(settledBytes)).toMatchObject({
          capsule: archivedSettle.capsule, operationId: archivedSettle.operationId, outcome: archivedSettle.outcome,
        });
        const originalHistory = storedRows(legacy, ARCHIVED_FEATURE);
        const originalDatabase = await readFile(path.join(legacy, STORE_DB_FILENAME));

        const migration = await cli(env, ['doctor', '--migrate-store']);
        expect(migration.exitCode, migration.stdout).toBe(0);
        expect(migration.envelope).toMatchObject({ data: { status: 'migrated' } });
        await expect(stat(legacy)).rejects.toMatchObject({ code: 'ENOENT' });
        expect(await readFile(path.join(canonical, STORE_DB_FILENAME))).toEqual(originalDatabase);
        expect(storedRows(canonical, ARCHIVED_FEATURE)).toEqual(originalHistory);

        const prepareArgs = ['prepare', '--feature-id', ARCHIVED_FEATURE, '--repo-root', repo.checkout];
        const replayedPrepare = await cli(env, prepareArgs);
        expect(replayedPrepare.exitCode, replayedPrepare.stdout).toBe(0);
        expect(replayedPrepare.envelope.data).toEqual(archivedPrepare);
        const settleArgs = ['settle', '--feature-id', ARCHIVED_FEATURE, '--capsule-version', '1', '--batch-id'];
        const replayedSettle = await cli(env, [...settleArgs, 'archived-batch']);
        expect(replayedSettle.exitCode, replayedSettle.stdout).toBe(CONTRACT_EXIT_CODES.SETTLEMENT_REJECTED);
        expect(replayedSettle.envelope.success).toBe(true);
        expect(replayedSettle.envelope.data).toEqual(archivedSettle);
        expect(storedRows(canonical, ARCHIVED_FEATURE)).toEqual(originalHistory);

        await writeFile(path.join(repo.checkout, '.exarchos.yml'), 'review: {}\n');
        const changedPrepare = await cli(env, prepareArgs);
        expect(changedPrepare.envelope).toMatchObject({ success: false, error: { code: 'PREPARE_INTENT_REQUIRED' } });
        const claims = [{ taskId: ARCHIVED_TASK, status: 'blocked', reason: 'A new request over an archived capsule' }];
        const freshSettle = await cli(env, [...settleArgs, 'new-batch', '--claims', JSON.stringify(claims)]);
        expect(freshSettle.envelope).toMatchObject({ success: false, error: {
          code: 'CAPSULE_UNRESOLVED', message: expect.stringContaining('retired verification policy'),
        } });
        expect(storedRows(canonical, ARCHIVED_FEATURE)).toEqual(originalHistory);

        const archive = path.join(env.gitDir, 'archived-capsule.zip');
        const exported = await cli(env, ['export', '-f', ARCHIVED_FEATURE, '-o', archive]);
        expect(exported.exitCode, exported.stdout).toBe(0);
        const zip = await openPromise(archive, { lazyEntries: true });
        const entries = new Map<string, Buffer>();
        try {
          for await (const entry of zip.eachEntry()) {
            entries.set(entry.fileName, await buffer(await zip.openReadStreamPromise(entry)));
          }
        } finally {
          zip.close();
        }
        const eventsJsonl = entries.get('events.jsonl');
        if (eventsJsonl === undefined) throw new Error('Export omitted its event history');
        expect(eventsJsonl.toString('utf8').trimEnd().split('\n').map((json) => JSON.parse(json))).toEqual(originalHistory);
        expect(entries.get(`bundles/${preparedRef.digest.algorithm}/${preparedRef.digest.value}`)).toEqual(preparedBytes);
        expect(entries.get(`bundles/${settledRef.digest.algorithm}/${settledRef.digest.value}`)).toEqual(settledBytes);
        const history = storedRows(canonical, ARCHIVED_FEATURE);
        expect(history.slice(0, originalHistory.length)).toEqual(originalHistory);
        expect(history.slice(originalHistory.length).map(({ type }) => type)).toEqual(['export.requested', 'export.executed']);

        const intent = await approvedPlanIntent(repo.checkout, [task(ARCHIVED_TASK)], repo.integrationBranch);
        const continued = await cli(env, [...prepareArgs, '--intent', JSON.stringify(intent)]);
        expect(continued.exitCode, continued.stdout).toBe(0);
        expect(continued.envelope).toMatchObject({
          success: true,
          data: { capsuleVersion: 2, capsule: { settlementContract: { verificationMode: 'immutable-task-diff-v1' } } },
        });
        expect(storedRows(canonical, ARCHIVED_FEATURE).slice(0, history.length)).toEqual(history);
      } finally {
        await rmrfAsync(repo.root);
      }
    });
  }, 30_000);

  it('refuses conflicting stores and respects an explicit override', async () => {
    await withHermeticEnv(async (env) => {
      const { legacy, canonical } = stores(env);
      await seed(legacy, FEATURE);
      await seed(canonical, 'canonical-feature');
      const legacyRows = storedRows(legacy, FEATURE);
      const canonicalRows = storedRows(canonical, 'canonical-feature');

      const refused = await cli(env, ['doctor', '--migrate-store']);
      expect(refused.envelope).toMatchObject({ success: false, error: { code: 'LEGACY_STORE_MIGRATION_REQUIRED' } });
      expect(storedRows(legacy, FEATURE)).toEqual(legacyRows);
      expect(storedRows(canonical, 'canonical-feature')).toEqual(canonicalRows);

      const explicit = await cli(env, ['doctor', '--migrate-store'], legacy);
      expect(explicit.envelope).toMatchObject({ success: true, data: { status: 'explicit-store' } });
      const show = await cli(env, ['describe', '-f', FEATURE], legacy);
      expect(show.envelope).toMatchObject({ success: true, data: { workflowExists: true } });
    });
  }, 30_000);

  it('uses the canonical path on a clean home under plugin environment variables', async () => {
    await withHermeticEnv(async (env) => {
      const { legacy, canonical } = stores(env);
      const report = await cli(env, ['doctor', '--migrate-store']);
      expect(report.envelope).toMatchObject({ success: true, data: { status: 'no-legacy-store' } });
      const show = await cli(env, ['describe', '-f', FEATURE]);
      expect(show.envelope).toMatchObject({ success: true, data: { workflowExists: false } });
      await expect(stat(path.join(canonical, 'exarchos.db'))).resolves.toBeDefined();
      await expect(stat(legacy)).rejects.toMatchObject({ code: 'ENOENT' });
    });
  }, 30_000);

  it('recovers committed history from abandoned WAL sidecars before moving the legacy store', async () => {
    await withHermeticEnv(async (env) => {
      const { legacy, canonical } = stores(env);
      await seed(legacy, FEATURE);
      const database = path.join(legacy, STORE_DB_FILENAME);
      const before = storedRows(legacy, FEATURE);
      const checkpointed = await readFile(database);
      const walOnly = {
        streamId: FEATURE,
        sequence: 2,
        type: 'subagent.tokens_used',
        timestamp: ARCHIVED_AT,
        schemaVersion: '1.0',
        data: { agentId: 'old-worker', outputTokens: 22 },
      };
      const sqliteModule = createRequire(import.meta.url).resolve('better-sqlite3');
      const writer = await runCli({
        command: process.execPath,
        env: { HOME: env.homeDir, USERPROFILE: env.homeDir },
        args: ['-e', `
          const Database = require(process.argv[1]);
          const db = new Database(process.argv[2]);
          const payload = process.argv[3];
          const { streamId, sequence, type, timestamp } = JSON.parse(payload);
          db.pragma('wal_autocheckpoint = 0');
          db.prepare('INSERT INTO events (streamId, sequence, type, timestamp, payload, writer_epoch) VALUES (?, ?, ?, ?, ?, 7)')
            .run(streamId, sequence, type, timestamp, payload);
          process.exit(0);
        `, sqliteModule, database, JSON.stringify(walOnly)],
      });
      expect(writer.exitCode, writer.stderr).toBe(0);
      expect((await stat(`${database}-wal`)).size).toBeGreaterThan(0);
      expect((await stat(`${database}-shm`)).size).toBeGreaterThan(0);
      expect(await readFile(database)).toEqual(checkpointed);

      const migration = await cli(env, ['doctor', '--migrate-store']);
      expect(migration.exitCode, migration.stdout).toBe(0);
      expect(migration.envelope).toMatchObject({ success: true, data: { status: 'migrated' } });
      await expect(stat(legacy)).rejects.toMatchObject({ code: 'ENOENT' });
      expect(storedRows(canonical, FEATURE)).toEqual([...before, walOnly]);
    });
  }, 30_000);

  it('leaves an open legacy SQLite store in place', async () => {
    await withHermeticEnv(async (env) => {
      const { legacy, canonical } = stores(env);
      await seed(legacy, FEATURE);
      const database = new Database(path.join(legacy, 'exarchos.db'));
      try {
        for (const begin of ['BEGIN', 'BEGIN IMMEDIATE']) {
          database.exec(begin);
          database.prepare('SELECT sequence FROM events WHERE streamId = ?').get(FEATURE);
          const migration = await cli(env, ['doctor', '--migrate-store']);
          expect(migration.envelope).toMatchObject({ success: false, error: {
            code: 'LEGACY_STORE_MIGRATION_REQUIRED', message: expect.stringContaining('SQLite may still be open'),
          } });
          await expect(stat(canonical)).rejects.toMatchObject({ code: 'ENOENT' });
          database.exec('ROLLBACK');
        }
      } finally {
        database.close();
      }
      expect(storedRows(legacy, FEATURE)).toMatchObject([{ type: 'workflow.started' }]);
    });
  }, 30_000);
});
