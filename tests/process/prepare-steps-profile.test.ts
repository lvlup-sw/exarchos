/**
 * The packaged chain of the step locator: the binary of the branch compiles the task-batch step of a refactor over MCP.
 *
 * The case seeds a refactor workflow in `overhaul-delegate` with the rows that the retired workflow actions wrote. Then `prepare` compiles that step.
 * The capsule tasks name `overhaul-delegate`, and the non-goal names `overhaul-review`, the step that follows.
 * The capsule holds the digest of the lowered refactor kernel as its definition version. It equals the refactor literal of the golden test.
 *
 * The case tests the `exarchos` binary on PATH. `npm run test:files` builds the binary of the tree and puts it first on PATH.
 * A binary that compiles only the feature type refuses the refactor workflow with `WORKFLOW_TYPE_UNSUPPORTED`.
 *
 * @oracle-sources: ../../src/verbs/prepare/handler.ts, the receipts that the spawned binary returns over MCP
 */

import { mkdir, writeFile } from 'node:fs/promises';
import * as path from 'node:path';
import { describe, expect, it, vi } from 'vitest';

import { execFileAsync } from '../../tools/test-helpers/spawn.js';
import { withHermeticEnv, type HermeticEnv } from '../helpers/hermetic.js';
import { runCliAction } from '../helpers/cli-action.js';
import { seedPatch, seedTransition, seedWorkflowStart, withSeedStore } from '../helpers/seed-workflow.js';

vi.mock('bun:sqlite', () => import('../../src/storage/__shims__/bun-sqlite-node.js'));

const FEATURE = 'packaged-refactor-overhaul';
const TASK_IDS: readonly string[] = ['task-a', 'task-b'];
const INTEGRATION_BRANCH = 'integration';
/** The path of the plan under the checkout. */
const PLAN_PATH = 'docs/specs/plan.md';
/** The cheapest npm script that exits 0. */
const OK = 'node -e ""';
/** The chain runs each call of the drive, one prepare and each git step of the fixture. */
const CASE_TIMEOUT_MS = 120_000;
/** The pinned digest of the full refactor definition. It equals the refactor literal of `pin-definition.test.ts`, and both change together. */
const REFACTOR_DEFINITION_VERSION = '2538ac6346eb2b179be0df5cab15ca74051328f0c183cf5355a4478392dcc0ba';

function git(cwd: string, args: readonly string[]): Promise<string> {
  return execFileAsync('git', args, { cwd, timeout: 30_000 });
}

/** Writes one file of the fixture and its parent directory. */
async function writeFixtureFile(root: string, file: string, content: string): Promise<void> {
  await mkdir(path.dirname(path.join(root, file)), { recursive: true });
  await writeFile(path.join(root, file), content, 'utf-8');
}

/** Builds the checkout with one commit and the integration branch. */
async function checkoutFixture(checkout: string): Promise<void> {
  await git(checkout, ['config', 'user.email', 'test@example.com']);
  await git(checkout, ['config', 'user.name', 'Test']);
  await git(checkout, ['config', 'commit.gpgsign', 'false']);
  const scripts = { 'test:files': 'node --test', 'test:run': 'node --test', lint: OK, typecheck: OK };
  await writeFixtureFile(checkout, 'package.json', JSON.stringify({ name: FEATURE, private: true, type: 'module', scripts }, null, 2));
  await writeFixtureFile(checkout, PLAN_PATH, '# Plan\n');
  await git(checkout, ['add', '.']);
  await git(checkout, ['commit', '-q', '-m', 'the integration branch']);
  await git(checkout, ['branch', INTEGRATION_BRANCH]);
}

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

async function dataOf(env: HermeticEnv, action: string, fields: Readonly<Record<string, unknown>>) {
  const result = await runCliAction('orchestrate', { action, featureId: FEATURE, ...fields }, {
    env: { WORKFLOW_STATE_DIR: env.stateDir },
  });
  const { data, success } = result.envelope;
  if (success !== true || !isRecord(data)) throw new Error(result.stdout);
  expect(result.exitCode).toBe(action === 'settle' ? 7 : 0);
  return data;
}

/** Seeds a refactor workflow in `overhaul-delegate`, with two tasks and the integration branch, in the state directory. */
async function seedOverhaulDelegation(stateDir: string): Promise<void> {
  await withSeedStore(stateDir, async (store) => {
    await seedWorkflowStart(store, FEATURE, { workflowType: 'refactor' });
    await seedPatch(store, FEATURE, { explore: { scopeAssessment: { filesAffected: ['src/a.js'] } } });
    await seedTransition(store, FEATURE, 'explore', 'brief');
    await seedPatch(store, FEATURE, { track: 'overhaul' });
    await seedTransition(store, FEATURE, 'brief', 'overhaul-plan');
    await seedPatch(store, FEATURE, { 'artifacts.plan': PLAN_PATH });
    await seedTransition(store, FEATURE, 'overhaul-plan', 'overhaul-plan-review');
    await seedPatch(store, FEATURE, { planReview: { approved: true } });
    await seedTransition(store, FEATURE, 'overhaul-plan-review', 'overhaul-delegate');
    await seedPatch(store, FEATURE, {
      'synthesis.integrationBranch': INTEGRATION_BRANCH,
      tasks: TASK_IDS.map((id) => ({ id, title: `the task ${id}`, status: 'pending', blockedBy: [], riskTier: 'low', boundaryTouching: false })),
    });
  });
}

describe('the packaged chain of the step locator', () => {
  it('PackagedChain_ARefactorInOverhaulDelegate_PreparesThatStep', async () => {
    await withHermeticEnv(async (env) => {
      await checkoutFixture(env.gitDir);
      await seedOverhaulDelegation(env.stateDir);
      const prepared = await dataOf(env, 'prepare', { repoRoot: env.gitDir });
      expect(prepared.capsule).toMatchObject({
        graph: {
          tasks: TASK_IDS.map((taskId) => ({ taskId, stepId: 'overhaul-delegate' })),
        },
        intent: {
          nonGoals: [{ statement: "The work of the 'overhaul-review' step, which follows this batch." }],
        },
      });
      expect(prepared.capsule).toMatchObject({ identity: { definitionVersion: REFACTOR_DEFINITION_VERSION } });
    });
  }, CASE_TIMEOUT_MS);
});
