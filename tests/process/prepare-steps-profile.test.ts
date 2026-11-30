/**
 * The packaged CLI compiles the task-batch stage of an approved refactor plan.
 *
 * The case seeds a refactor in `overhaul-delegate` and approves its typed plan. The capsule
 * names that stage for both tasks and pins the critic stage that follows it.
 * The capsule holds the digest of the lowered refactor kernel as its definition version. It equals the refactor literal of the golden test.
 *
 * The case tests the `exarchos` binary on PATH. `npm run test:files` builds the binary of the tree and puts it first on PATH.
 * A binary that compiles only the feature type refuses the refactor workflow with `WORKFLOW_TYPE_UNSUPPORTED`.
 *
 * @oracle-sources: ../../src/verbs/prepare/handler.ts, the receipts that the spawned CLI returns
 */

import { mkdir, writeFile } from 'node:fs/promises';
import * as path from 'node:path';
import { describe, expect, it, vi } from 'vitest';

import { PreparedCapsuleReceiptData } from '../../src/verbs/prepare/schemas.js';
import { execFileAsync } from '../../tools/test-helpers/spawn.js';
import { approvedPlanIntent, task } from '../helpers/capsule/prepared-authority.js';
import { withHermeticEnv } from '../helpers/hermetic.js';
import { runCliAction } from '../helpers/cli-runner.js';
import { seedPatch, seedTransition, seedWorkflowStart, withSeedStore } from '../helpers/seed-workflow.js';

vi.mock('bun:sqlite', () => import('../../src/storage/__shims__/bun-sqlite-node.js'));

const FEATURE = 'packaged-refactor-overhaul';
const TASK_IDS: readonly string[] = ['task-a', 'task-b'];
const INTEGRATION_BRANCH = 'integration';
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
async function checkoutFixture(checkout: string) {
  await git(checkout, ['config', 'user.email', 'test@example.com']);
  await git(checkout, ['config', 'user.name', 'Test']);
  await git(checkout, ['config', 'commit.gpgsign', 'false']);
  const scripts = { 'test:files': 'node --test', 'test:run': 'node --test', lint: OK, typecheck: OK };
  await writeFixtureFile(checkout, 'package.json', JSON.stringify({ name: FEATURE, private: true, type: 'module', scripts }, null, 2));
  const intent = await approvedPlanIntent(checkout, TASK_IDS.map((id) => task(id)), INTEGRATION_BRANCH);
  await git(checkout, ['add', '.']);
  await git(checkout, ['commit', '-q', '-m', 'the integration branch']);
  await git(checkout, ['switch', '-c', INTEGRATION_BRANCH]);
  return { ...intent, refactor: { track: 'overhaul', scopeAssessment: 'The overhaul updates two modules.' } };
}

/** Record the refactor lifecycle facts and the integration branch before prepare. */
async function seedOverhaulDelegation(stateDir: string): Promise<void> {
  await withSeedStore(stateDir, async (store) => {
    await seedWorkflowStart(store, FEATURE, { workflowType: 'refactor' });
    await seedPatch(store, FEATURE, { explore: { scopeAssessment: { filesAffected: ['src/a.js'] } } });
    await seedTransition(store, FEATURE, 'explore', 'brief');
    await seedPatch(store, FEATURE, { track: 'overhaul' });
    await seedTransition(store, FEATURE, 'brief', 'overhaul-plan');
    await seedTransition(store, FEATURE, 'overhaul-plan', 'overhaul-plan-review');
    await seedTransition(store, FEATURE, 'overhaul-plan-review', 'overhaul-delegate');
    await seedPatch(store, FEATURE, { 'synthesis.integrationBranch': INTEGRATION_BRANCH });
  });
}

describe('the packaged chain of the step locator', () => {
  it('PackagedChain_ARefactorInOverhaulDelegate_PreparesThatStep', async () => {
    await withHermeticEnv(async (env) => {
      const intent = await checkoutFixture(env.gitDir);
      await seedOverhaulDelegation(env.stateDir);
      const result = await runCliAction('orchestrate', { action: 'prepare', featureId: FEATURE, repoRoot: env.gitDir, intent }, {
        env: { WORKFLOW_STATE_DIR: env.stateDir },
      });
      expect(result.exitCode, result.stdout).toBe(0);
      expect(result.envelope.success).toBe(true);
      const prepared = PreparedCapsuleReceiptData.parse(result.envelope.data);
      expect(prepared.capsule).toMatchObject({
        graph: {
          tasks: TASK_IDS.map((taskId) => ({ taskId, stepId: 'overhaul-delegate' })),
          stages: [
            { kind: 'task-batch', stepId: 'overhaul-delegate' },
            { kind: 'critic', stepId: 'overhaul-review' },
            { kind: 'document', stepId: 'overhaul-update-docs' },
            { kind: 'boundary', stepId: 'synthesize' },
          ],
        },
        settlementContract: { verificationProfileApproval: intent.approval.verificationProfileDigest },
      });
      expect(prepared.capsule).toMatchObject({ identity: { definitionVersion: REFACTOR_DEFINITION_VERSION } });
    });
  }, CASE_TIMEOUT_MS);
});
