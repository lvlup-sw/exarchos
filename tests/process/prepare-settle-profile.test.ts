/**
 * The packaged chain of the verification profile: the binary of the branch runs `prepare` and `settle` through the CLI.
 *
 * The operator approves a high-tier task with an integration suite. Its committed worktree changes
 * one module with a passing test and breaks another module's existing test.
 * Settlement records the failing suite and leaves the task unaccepted.
 *
 * The case tests the `exarchos` binary on PATH. `npm run test:files` builds the binary of the tree and puts it first on PATH.
 * Under another binary a red run of this case says nothing.
 *
 * @oracle-sources: ../../src/verbs/settle/handler.ts, the receipts that the spawned binary returns through the CLI
 */

import { mkdir, writeFile } from 'node:fs/promises';
import * as path from 'node:path';
import { describe, expect, it, vi } from 'vitest';

import { CONTRACT_EXIT_CODES } from '../../src/contract/error-families.js';
import { BundleRefV1Schema } from '../../src/events/bundle/digest-references.js';
import { RunBundleStore } from '../../src/events/bundle/run-bundle-store.js';
import { decodeExecuteIntentBundle } from '../../src/verbs/execute/run-bundle.js';
import { PreparedCapsuleReceiptData } from '../../src/verbs/prepare/schemas.js';
import { SettlementReceiptData } from '../../src/verbs/settle/schemas.js';
import { decodeSettlementBundle } from '../../src/verbs/settle/settlement-bundle.js';
import { execFileAsync } from '../../tools/test-helpers/spawn.js';
import { approvedPlanIntent, task } from '../helpers/capsule/prepared-authority.js';
import { withHermeticEnv, type HermeticEnv } from '../helpers/hermetic.js';
import { runCliAction } from '../helpers/cli-runner.js';
import { storedRows } from '../helpers/replay/stored-rows.js';
import { seedPatch, seedTransition, seedWorkflowStart, withSeedStore } from '../helpers/seed-workflow.js';

vi.mock('bun:sqlite', () => import('../../src/storage/__shims__/bun-sqlite-node.js'));

const FEATURE = 'packaged-profile-chain';
const TASK = 'task-1';
const INTEGRATION_BRANCH = 'integration';
/** The cheapest npm script that exits 0. */
const OK = 'node -e ""';
/** The chain spawns Git and runs the approved integration suite. */
const CASE_TIMEOUT_MS = 120_000;
/** The pinned digest of the full feature definition. It equals the feature literal of `pin-definition.test.ts`, and both change together. */
const FEATURE_DEFINITION_VERSION = '4a7b4783e378ea8eef94d017041f1dc5ee5a59a3ba856f1619da8d584d300105';

/** The body of a module that returns `value`. */
function moduleOf(value: number): string {
  return `export function value() {\n  return ${value};\n}\n`;
}

/** A test that asserts the value of one module. */
function testOf(module: string, expected: number): string {
  return [
    "import assert from 'node:assert/strict';",
    "import { test } from 'node:test';",
    `import { value } from '../src/${module}.js';`,
    '',
    `test('${module}', () => assert.strictEqual(value(), ${expected}));`,
    '',
  ].join('\n');
}

function git(cwd: string, args: readonly string[]): Promise<string> {
  return execFileAsync('git', args, { cwd, timeout: 30_000 });
}

/** Writes one file of the fixture and its parent directory. */
async function writeFixtureFile(root: string, file: string, content: string): Promise<void> {
  await mkdir(path.dirname(path.join(root, file)), { recursive: true });
  await writeFile(path.join(root, file), content, 'utf-8');
}

/** Commit the typed plan and ready the linked worktree used as the verification coordinate. */
async function taskFixture(checkout: string) {
  await git(checkout, ['config', 'user.email', 'test@example.com']);
  await git(checkout, ['config', 'user.name', 'Test']);
  await git(checkout, ['config', 'commit.gpgsign', 'false']);
  const scripts = { 'test:files': 'node --test', 'test:run': 'node --test', lint: OK, typecheck: OK };
  await writeFixtureFile(checkout, 'package.json', JSON.stringify({ name: FEATURE, private: true, type: 'module', scripts }, null, 2));
  const intent = await approvedPlanIntent(checkout, [task(TASK, {
    title: 'Implement the change',
    riskTier: 'high',
    files: ['src/a.js', 'src/b.js'],
    testFiles: ['test/a.test.js'],
  })], INTEGRATION_BRANCH);
  await writeFixtureFile(checkout, 'src/a.js', moduleOf(1));
  await writeFixtureFile(checkout, 'src/b.js', moduleOf(1));
  await writeFixtureFile(checkout, 'test/b.test.js', testOf('b', 1));
  await git(checkout, ['add', '.']);
  await git(checkout, ['commit', '-q', '-m', 'the integration branch']);
  await git(checkout, ['switch', '-c', INTEGRATION_BRANCH]);

  const worktree = path.join(path.dirname(checkout), TASK);
  await git(checkout, ['worktree', 'add', '-q', '-b', TASK, worktree, INTEGRATION_BRANCH]);
  await writeFixtureFile(worktree, 'src/a.js', moduleOf(2));
  await writeFixtureFile(worktree, 'test/a.test.js', testOf('a', 2));
  await writeFixtureFile(worktree, 'src/b.js', moduleOf(3));
  await git(worktree, ['add', '.']);
  await git(worktree, ['commit', '-q', '-m', 'the task breaks a test that its probe does not run']);
  return { intent, worktree, taskHead: (await git(worktree, ['rev-parse', 'HEAD'])).trim() };
}

async function dataOf(env: HermeticEnv, action: string, fields: Readonly<Record<string, unknown>>) {
  const result = await runCliAction('orchestrate', { action, featureId: FEATURE, ...fields }, {
    env: { WORKFLOW_STATE_DIR: env.stateDir },
  });
  const { data, success } = result.envelope;
  if (success !== true) throw new Error(result.stdout);
  expect(result.exitCode).toBe(action === 'settle' ? CONTRACT_EXIT_CODES.SETTLEMENT_CORRECTIVE : CONTRACT_EXIT_CODES.SUCCESS);
  return data;
}

/** Record the workflow's delegate stage and base. The approved plan supplies the task. */
async function seedDelegation(stateDir: string): Promise<void> {
  await withSeedStore(stateDir, async (store) => {
    await seedWorkflowStart(store, FEATURE, { workflowType: 'feature' });
    await seedTransition(store, FEATURE, 'plan', 'plan-review');
    await seedTransition(store, FEATURE, 'plan-review', 'delegate');
    await seedPatch(store, FEATURE, { 'synthesis.integrationBranch': INTEGRATION_BRANCH });
  });
}

describe('the packaged chain of prepare and settle', () => {
  it('PackagedChain_ApprovedHighTierTask_RecordsAFailingIntegrationSuite', async () => {
    await withHermeticEnv(async (env) => {
      const { worktree, intent, taskHead } = await taskFixture(env.gitDir);
      await seedDelegation(env.stateDir);
      const prepared = PreparedCapsuleReceiptData.parse(await dataOf(env, 'prepare', { repoRoot: env.gitDir, intent }));
      expect(prepared.capsule).toMatchObject({
        provenance: { compilerVersion: 'exarchos-prepare-10' },
        settlementContract: {
          verificationMode: 'immutable-task-diff-v1',
          verificationProfileApproval: intent.approval.verificationProfileDigest,
          taskVerification: { [TASK]: { riskTier: 'high', boundaryTouching: false } },
          verificationProfile: { integration: { command: { state: 'resolved', argv: ['npm', 'run', 'test:run'] } } },
        },
      });
      expect(prepared.capsule).toMatchObject({ identity: { definitionVersion: FEATURE_DEFINITION_VERSION } });

      const settled = SettlementReceiptData.parse(await dataOf(
        env, 'settle', {
          capsuleVersion: prepared.capsuleVersion,
          batchId: 'batch-1',
          claims: [{ taskId: TASK, fields: { worktreePath: worktree, branch: TASK, files: ['src/a.js', 'src/b.js'] }, evidence: [] }],
        },
      ));

      expect(settled).toMatchObject({
        outcome: 'corrective-capsule',
        acceptedTasks: [],
        verification: [{ taskId: TASK, outcome: 'failed', failedLeaf: 'check_integration_suite' }],
      });
      const bundles = RunBundleStore.forStateDir(env.stateDir);
      const settlementRef = settled.bundleRefs?.[0];
      if (settlementRef === undefined) throw new Error('Missing settlement custody');
      const bundle = decodeSettlementBundle(await bundles.resolve(BundleRefV1Schema.parse(settlementRef).digest));
      const trace = bundle.verification?.[0];
      expect(trace).toMatchObject({
        taskId: TASK,
        failedLeaf: 'check_integration_suite',
      });
      const segmentRef = trace?.bundleRefs?.[0];
      if (segmentRef === undefined) throw new Error('Missing verification segment custody');
      const segment = decodeExecuteIntentBundle(await bundles.resolve(segmentRef.digest));
      expect(segment).toMatchObject({
        outcome: 'failed',
        failedLeaf: 'check_integration_suite',
        steering: { riskTier: 'high', source: 'capsule' },
        input: { args: { coordinate: { observedHeadCommit: taskHead, taskId: TASK } } },
      });
      expect(storedRows(env.stateDir, FEATURE, 'gate.executed')).toContainEqual(expect.objectContaining({
        data: expect.objectContaining({ gateName: 'integration-suite', passed: false }),
      }));
      expect(storedRows(env.stateDir, FEATURE, 'task.completed')).toEqual([]);
    });
  }, CASE_TIMEOUT_MS);
});
