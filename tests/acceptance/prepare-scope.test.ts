/**
 * `prepare` pins the repository of `repoRoot` and the commit of the base, through the real dispatcher and real git.
 *
 * Each call goes through `dispatch` with a real caller identity and capability resolver, and with telemetry at its shipped default.
 * Each workflow uses an approved plan in its checkout and seeds its phase in the event store.
 * Blocker cases use real task branches, completion rows, and landings.
 * Each case spawns git, so it sets its own timeout and does not raise the budget of its tier.
 *
 * @oracle-sources: ../../src/verbs/prepare/handler.ts, the plane rows and the blobs counted out of the real event store and bundle store, the commits that real git reports in each case
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createHash } from 'node:crypto';
import { mkdtemp, readdir, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import * as path from 'node:path';

import { z } from 'zod';

import { WIN32_SPAWN_HEADROOM } from '../../vitest.config.js';
import { resolveConfig } from '../../src/config/resolve.js';
import { loadProjectConfig } from '../../src/config/yaml-loader.js';
import { ExarchosCapsuleV1Schema } from '../../src/contract/capsule/exarchos-capsule.js';
import { deriveLocalOperatorIdentity } from '../../src/dispatch/caller-identity.js';
import { dispatch, type DispatchContext } from '../../src/dispatch/core/dispatch.js';
import { EventStore } from '../../src/events/store.js';
import { handlePrepare } from '../../src/verbs/prepare/handler.js';
import { createInMemoryResolver } from '../../src/workflow/capabilities/resolver.js';
import { execFileAsync } from '../../tools/test-helpers/spawn.js';
import { makeTempDir, rmrfAsync } from '../../tools/test-helpers/temp-dir.js';
import { canonicalPath } from '../../src/utils/git-tree.js';
import { scopedRepository, type FixtureFiles, type ScopedRepository } from '../helpers/scoped-repository.js';
import { approvedPlanIntent, task } from '../helpers/capsule/prepared-authority.js';

const STREAM = 'feat-prepare-scope-acceptance';
const INTEGRATION_BRANCH = 'feature/prepare-scope';
/** The budget of one case. Each case spawns up to about twenty git processes. */
const CASE_TIMEOUT_MS = 60_000 * WIN32_SPAWN_HEADROOM;

/** The files of the integration branch: a manifest and one source file in a subdirectory. */
const FIXTURE: FixtureFiles = {
  'package.json': '{ "name": "prepare-scope-fixture", "private": true }\n',
  'src/index.js': 'export const value = 1;\n',
};

/** The plane rows that a recorded prepare appends. A refused prepare appends none of them. */
const PLANE_ROW_TYPES: readonly string[] = ['workflow.prepared', 'task.assigned', 'capsule.recompiled'];

let stateDir: string;
let eventStore: EventStore;
let repository: ScopedRepository;
let intent: Awaited<ReturnType<typeof approvedPlanIntent>>;
const scratchDirs: string[] = [];

beforeEach(async () => {
  stateDir = await mkdtemp(path.join(tmpdir(), 'prepare-scope-acceptance-'));
  eventStore = new EventStore(stateDir);
  await eventStore.initialize();
  repository = await scopedRepository({ integrationBranch: INTEGRATION_BRANCH, files: FIXTURE });
  scratchDirs.push(repository.root);
});

afterEach(async () => {
  vi.restoreAllMocks();
  eventStore.close();
  await rmrfAsync(stateDir);
  for (const dir of scratchDirs.splice(0)) await rmrfAsync(dir);
});

/** The local operator's dispatch context, with telemetry at its shipped default. */
function callerContext(): DispatchContext {
  return {
    stateDir,
    eventStore,
    enableTelemetry: true,
    callerIdentity: deriveLocalOperatorIdentity(stateDir),
    capabilityResolver: createInMemoryResolver(['fs:read', 'fs:write', 'mcp:exarchos', 'shell:exec']),
  };
}

const CallResultSchema = z.object({
  success: z.boolean(),
  data: z.unknown().optional(),
  error: z.object({ code: z.string().optional(), message: z.string().optional() }).passthrough().optional(),
});

type CallResult = z.infer<typeof CallResultSchema>;

async function call(args: Record<string, unknown>, context: DispatchContext = callerContext()): Promise<CallResult> {
  return CallResultSchema.parse(await dispatch('exarchos_orchestrate', { action: 'prepare', intent, ...args }, context));
}

/** The fields of a receipt that the cases read. The parse checks them, so no case trusts the shape of the data. */
const ReceiptView = z.object({ capsuleVersion: z.number().int(), capsule: ExarchosCapsuleV1Schema });

type Receipt = z.infer<typeof ReceiptView>;

function receiptOf(result: CallResult): Receipt {
  expect(result.success, JSON.stringify(result)).toBe(true);
  return ReceiptView.parse(result.data);
}

/** The code and the message of a refused call. */
function refusalOf(result: CallResult): { readonly code: string; readonly message: string } {
  expect(result.success, JSON.stringify(result)).toBe(false);
  return { code: result.error?.code ?? '', message: result.error?.message ?? '' };
}

const READY_PLAN = [task('task-a'), task('task-b')];
const DEPENDENT_PLAN = [task('task-a'), task('task-b', { blockedBy: ['task-a'] })];

/** A feature at delegate with an approved plan in its checkout. */
async function seed(tasks = READY_PLAN, integrationBranch = INTEGRATION_BRANCH): Promise<void> {
  intent = await approvedPlanIntent(repository.checkout, tasks, integrationBranch);
  await eventStore.append(STREAM, { type: 'workflow.started', data: { featureId: STREAM, workflowType: 'feature' } });
  await eventStore.append(STREAM, { type: 'workflow.transition', data: { from: 'plan-review', to: 'delegate' } });
  await eventStore.append(STREAM, {
    type: 'state.patched',
    data: { patch: { 'synthesis.integrationBranch': integrationBranch } },
  });
}

/** Record a historical completion row for a named tree and commit. */
async function recordCompletion(taskId: string, worktreePath: string, commit: string): Promise<void> {
  await eventStore.append(STREAM, {
    type: 'task.completed',
    data: { taskId, worktreePath, commit, verified: true, evidence: { type: 'test', output: 'pass', passed: true } },
  });
}

/** The plane rows of the stream, by type, in commit order. */
async function planeRows(): Promise<string[]> {
  return (await eventStore.query(STREAM)).filter((event) => PLANE_ROW_TYPES.includes(event.type)).map((event) => event.type);
}

/** The number of blobs in the bundle store. A refused prepare writes none. */
async function blobCount(): Promise<number> {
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
      if ((await stat(full)).isDirectory()) await walk(full);
      else count += 1;
    }
  };
  await walk(eventStore.bundleStore.root);
  return count;
}

/** Runs one git command in a directory and returns its output with no trailing newline. */
async function git(cwd: string, args: readonly string[]): Promise<string> {
  return (await execFileAsync('git', [...args], { cwd })).trim();
}

/** The sha256 of a text, in bare hex. */
function sha256(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

/** A config of the server directory: a policy that adds the mock-boundary gate to the low tier. */
const FOREIGN_CONFIG = 'verification:\n  policy:\n    low: [check_static_analysis, check_mock_boundary]\n';

describe('prepare pins the scope of repoRoot', () => {
  /**
   * The server directory is another repository with a config of its own: the process directory, the dispatch workspace and the server config.
   * The capsule pins the repository and the checkout of `repoRoot`, the commit of its base, and the digest of its two absent config files.
   * The gate sequence follows the checkout, which holds no config, so the mock-boundary gate of the server policy is absent.
   */
  it('Prepare_FromAServerInAForeignRepository_PinsTheScopeOfRepoRoot', async () => {
    await seed();
    const foreign = await scopedRepository({
      integrationBranch: 'feature/foreign',
      files: { ...FIXTURE, '.exarchos.yml': FOREIGN_CONFIG },
    });
    scratchDirs.push(foreign.root);
    vi.spyOn(process, 'cwd').mockReturnValue(foreign.checkout);
    const server = { ...callerContext(), cwd: foreign.checkout, projectConfig: resolveConfig(loadProjectConfig(foreign.checkout)) };

    const receipt = receiptOf(await call({ featureId: STREAM, repoRoot: repository.checkout }, server));
    const { settlementContract, knowledge } = receipt.capsule;
    expect(settlementContract.scope).toStrictEqual({
      repository: `${repository.checkout}/.git`,
      checkout: repository.checkout,
      configDigest: sha256('[{"digest":null,"name":".exarchos.yml"},{"digest":null,"name":".exarchos.yaml"}]'),
    });
    expect(settlementContract.taskVerification?.['task-a']?.baseCommit).toBe(repository.baseCommit);
    expect(knowledge.patterns.map((pattern) => pattern.statement)).toStrictEqual([
      'A task at riskTier=low, boundaryTouching=false is verified at settlement by: check_static_analysis.',
      `Each task forks from ${INTEGRATION_BRANCH} at ${repository.baseCommit}. Settlement refuses a worktree that does not hold ${repository.baseCommit}.`,
    ]);
    expect(receipt.capsule.provenance.compilerVersion).toBe('exarchos-prepare-10');
  }, CASE_TIMEOUT_MS);

  /**
   * The parse of the action schema refuses a call with no `repoRoot` before the handler, and a direct handler call refuses it with `INVALID_INPUT`.
   * Neither appends a plane row or writes a blob.
   */
  it('Prepare_NoRepoRoot_IsRefusedAndRecordsNothing', async () => {
    await seed();
    const dispatched = refusalOf(await call({ featureId: STREAM }));
    expect(dispatched.code).toBe('INVALID_INPUT');
    expect(dispatched.message).toContain('repoRoot');

    const direct = await handlePrepare({ featureId: STREAM }, stateDir, callerContext());
    expect(direct.success).toBe(false);
    expect(direct.error?.code).toBe('INVALID_INPUT');
    expect(direct.error?.message).toContain('repoRoot is required');
    expect(await planeRows()).toStrictEqual([]);
    expect(await blobCount()).toBe(0);
  }, CASE_TIMEOUT_MS);

  /**
   * Git resolves a relative path against the server directory, so a relative `repoRoot` is refused.
   * The parse of the action schema refuses it, and the handler refuses it again in a direct call.
   */
  it('Prepare_ARelativeRepoRoot_IsRefusedAndRecordsNothing', async () => {
    await seed();
    const dispatched = refusalOf(await call({ featureId: STREAM, repoRoot: path.basename(repository.checkout) }));
    expect(dispatched.code).toBe('INVALID_INPUT');
    expect(dispatched.message).toContain('absolute');

    const direct = await handlePrepare({ featureId: STREAM, repoRoot: 'checkout/src' }, stateDir, callerContext());
    expect(direct.success).toBe(false);
    expect(direct.error?.code).toBe('INVALID_INPUT');
    expect(direct.error?.message).toContain('is not an absolute path');
    expect(await planeRows()).toStrictEqual([]);
    expect(await blobCount()).toBe(0);
  }, CASE_TIMEOUT_MS);

  /** A directory outside any git work tree has no repository to pin. The refusal names the directory and the recovery. */
  it('Prepare_ARepoRootOutsideGit_IsRefusedAsScopeUnresolved', async () => {
    await seed();
    const outside = canonicalPath(makeTempDir('prepare-scope-outside-'));
    scratchDirs.push(outside);
    const refused = refusalOf(await call({ featureId: STREAM, repoRoot: outside }));
    expect(refused.code).toBe('SCOPE_UNRESOLVED');
    expect(refused.message).toContain(`repoRoot '${outside}' is not inside a git work tree`);
    expect(refused.message).toContain('Pass as repoRoot a worktree of the repository');
    expect(await planeRows()).toStrictEqual([]);
    expect(await blobCount()).toBe(0);
  }, CASE_TIMEOUT_MS);

  /** A subdirectory of the checkout pins the root of its work tree, so a call from either directory compiles the same scope. */
  it('Prepare_ASubdirectory_PinsTheRootOfItsWorkTree', async () => {
    await seed();
    const fromSubdirectory = receiptOf(await call({ featureId: STREAM, repoRoot: `${repository.checkout}/src` }));
    expect(fromSubdirectory.capsule.settlementContract.scope?.checkout).toBe(repository.checkout);
    expect(fromSubdirectory.capsule.settlementContract.scope?.repository).toBe(`${repository.checkout}/.git`);

    const fromRoot = receiptOf(await call({ featureId: STREAM, repoRoot: repository.checkout }));
    expect(fromRoot.capsuleVersion).toBe(1);
    expect(await planeRows()).toStrictEqual(['task.assigned', 'task.assigned', 'workflow.prepared']);
  }, CASE_TIMEOUT_MS);
});

describe('prepare pins the commit of the base', () => {
  /** A recorded integration branch that names no commit in the repository refuses before any effect. */
  it('Prepare_ABaseWithNoCommit_IsRefusedAsBaseUnresolved', async () => {
    await seed(READY_PLAN, 'feature/never-created');
    const refused = refusalOf(await call({ featureId: STREAM, repoRoot: repository.checkout }));
    expect(refused.code).toBe('BASE_UNRESOLVED');
    expect(refused.message).toContain(`'feature/never-created', and the repository of '${repository.checkout}' holds no commit`);
    expect(await planeRows()).toStrictEqual([]);
    expect(await blobCount()).toBe(0);
  }, CASE_TIMEOUT_MS);

  /** Old completion rows alone cannot take a blocker off the required results list. */
  it('Prepare_AnUnlandedCompletionRow_ConfersNoStanding', async () => {
    const worktree = await repository.worktreeFor('task-a', { 'src/a.js': 'export const a = 2;\n' });
    const completed = await git(worktree, ['rev-parse', 'HEAD']);
    await seed(DEPENDENT_PLAN);
    await recordCompletion('task-a', worktree, completed);

    const receipt = receiptOf(await call({ featureId: STREAM, repoRoot: repository.checkout }));
    expect(receipt.capsule.graph.dependencies).toEqual([{ from: 'task-a', to: 'task-b' }]);
    expect(receipt.capsule.settlementContract.requiredResults).toEqual(['task-a', 'task-b']);
    expect(receipt.capsule.settlementContract.taskVerification?.['task-b']?.baseCommit).toBe(repository.baseCommit);
  }, CASE_TIMEOUT_MS);

  /** Squash metadata records a Git fact. Accepted settlement standing still needs verifier evidence. */
  it('Prepare_ARecordedSquash_DoesNotAuthenticateAnOldCompletionRow', async () => {
    const worktree = await repository.worktreeFor('task-a', { 'src/a.js': 'export const a = 2;\n' });
    const completed = await git(worktree, ['rev-parse', 'HEAD']);
    await seed(DEPENDENT_PLAN);
    await recordCompletion('task-a', worktree, completed);
    await git(repository.checkout, ['merge', '-q', '--squash', 'task/task-a']);
    await git(repository.checkout, ['commit', '-q', '-m', 'task-a: the squashed work']);
    const squashed = await git(repository.checkout, ['rev-parse', 'HEAD']);
    expect(squashed).not.toBe(completed);

    await eventStore.append(STREAM, {
      type: 'merge.executed',
      data: {
        taskId: 'task-a',
        sourceBranch: 'task/task-a',
        targetBranch: INTEGRATION_BRANCH,
        strategy: 'squash',
        mergeSha: squashed,
        rollbackSha: repository.baseCommit,
      },
    });
    const prepared = receiptOf(await call({ featureId: STREAM, repoRoot: repository.checkout }));
    expect(prepared.capsule.settlementContract.requiredResults).toEqual(['task-a', 'task-b']);
    expect(prepared.capsule.settlementContract.taskVerification?.['task-b']?.baseCommit).toBe(squashed);
  }, CASE_TIMEOUT_MS);

  /** Preparation pins the real integration tip. Neither a merged nor an unmerged legacy completion grants standing. */
  it('Prepare_LandedAndUnlandedCompletionRows_BothRequireVerifierEvidence', async () => {
    const first = await repository.worktreeFor('task-a', { 'src/a.js': 'export const a = 2;\n' });
    const second = await repository.worktreeFor('task-b', { 'src/b.js': 'export const b = 2;\n' });
    const firstCommit = await git(first, ['rev-parse', 'HEAD']);
    const secondCommit = await git(second, ['rev-parse', 'HEAD']);
    await git(repository.checkout, ['merge', '-q', '--ff-only', 'task/task-a']);
    await seed([...READY_PLAN, task('task-c', { blockedBy: ['task-a', 'task-b'] })]);
    await recordCompletion('task-a', first, firstCommit);
    await recordCompletion('task-b', second, secondCommit);

    const receipt = receiptOf(await call({ featureId: STREAM, repoRoot: repository.checkout }));
    expect(receipt.capsule.graph.dependencies).toEqual([{ from: 'task-a', to: 'task-c' }, { from: 'task-b', to: 'task-c' }]);
    expect(receipt.capsule.settlementContract.requiredResults).toEqual(['task-a', 'task-b', 'task-c']);
    expect(receipt.capsule.settlementContract.taskVerification?.['task-c']?.baseCommit).toBe(firstCommit);
    expect(await planeRows()).toStrictEqual(['task.assigned', 'task.assigned', 'task.assigned', 'workflow.prepared']);
  }, CASE_TIMEOUT_MS);

  /** A recorded completion without Git coordinates still leaves the approved blocker required. */
  it('Prepare_ABlockerWithNoRecordedCommit_RemainsInRequiredResults', async () => {
    const worktree = await repository.worktreeFor('task-b');
    await seed([...READY_PLAN, task('task-c', { blockedBy: ['task-a', 'task-b'] })]);
    await eventStore.append(STREAM, { type: 'task.completed', data: { taskId: 'task-b', worktreePath: worktree, verified: false } });

    const receipt = receiptOf(await call({ featureId: STREAM, repoRoot: repository.checkout }));
    expect(receipt.capsule.settlementContract.requiredResults).toEqual(['task-a', 'task-b', 'task-c']);
    expect(receipt.capsule.settlementContract.taskVerification?.['task-c']).toStrictEqual({
      riskTier: 'low', boundaryTouching: false, baseRef: INTEGRATION_BRANCH, baseCommit: repository.baseCommit,
    });
  }, CASE_TIMEOUT_MS);

  /** An advancing integration ref preserves the original diff root for retries and new approvals. */
  it('Prepare_AnAdvancedIntegration_RetainsTheApprovedRoot', async () => {
    await seed();
    const first = receiptOf(await call({ featureId: STREAM, repoRoot: repository.checkout }));

    await git(repository.checkout, ['commit', '-q', '--allow-empty', '-m', 'the integration ref moves']);
    const moved = await git(repository.checkout, ['rev-parse', 'HEAD']);
    expect(moved).not.toBe(repository.baseCommit);
    expect(receiptOf(await call({ featureId: STREAM, repoRoot: repository.checkout }))).toEqual(first);

    intent = await approvedPlanIntent(repository.checkout, [
      task('task-a', { title: 'Revised task A' }), task('task-b'),
    ], INTEGRATION_BRANCH);
    const next = receiptOf(await call({ featureId: STREAM, repoRoot: repository.checkout }));
    expect(next.capsuleVersion).toBe(2);
    expect(next.capsule.settlementContract.taskVerification?.['task-a']?.baseCommit).toBe(repository.baseCommit);
    expect((await planeRows()).filter((type) => type === 'workflow.prepared')).toHaveLength(2);
  }, CASE_TIMEOUT_MS);
});
