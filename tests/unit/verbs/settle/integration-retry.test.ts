// @oracle-sources: the local check executor that runs the suite in the integration checkout, real Git merges, SQLite segment bindings read directly and a suite log outside the checkout
/**
 * Integration attempts bind one request before the executor runs, then run the suite in the local check executor.
 * Each case runs the real executor in this process, in the integration checkout of a prepared scope. The suite appends the tip that it sees to a log.
 * A stop before the claim and a stop after the suite leg each leave the attempt retryable. A retry runs once more and a later call replays.
 */
import { readFile, realpath } from 'node:fs/promises';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { capsuleDigest, contentDigest } from '../../../../src/contract/capsule/capsule-digest.js';
import { encodePreparedBundle } from '../../../../src/contract/capsule/prepared-bundle.js';
import { EventStore } from '../../../../src/events/store.js';
import { HostedAdequacyPending } from '../../../../src/verbs/gates/gate-runner.js';
import {
  IntegrationAttemptBindingV1Schema, IntegrationAttemptRequestV1Schema, integrationAttemptId, runIntegrationAttempt, type IntegrationAttemptTerms,
} from '../../../../src/verbs/settle/integration-attempts.js';
import { runApprovedCheck, type CheckExecutor } from '../../../../src/verbs/verification/check-executor.js';
import type { VerificationProfile } from '../../../../src/workflow/verification/profile.js';
import { makeTempDir, rmrfAsync } from '../../../../tools/test-helpers/temp-dir.js';
import { execFileAsync } from '../../../../tools/test-helpers/spawn.js';
import { runAsTrustedCaller } from '../../../../tools/test-helpers/trusted-context.js';
import { fixture as preparedFixture, prepared } from '../../../helpers/capsule/prepared-authority.js';
import { scopedRepository } from '../../../helpers/scoped-repository.js';
import { nodeTestProfile } from '../../../helpers/verification-profile.js';

const cleanup: (() => Promise<void> | void)[] = [];
afterEach(async () => { for (const close of cleanup.splice(0).reverse()) await close(); });

/** Run one Git command in a tree and return its trimmed output. */
async function git(tree: string, ...args: string[]): Promise<string> {
  return (await execFileAsync('git', ['-C', tree, ...args])).trim();
}

/** An executor that stops each attempt before its claim, as a crash before the binding does. */
const stopBeforeClaim: CheckExecutor = async () => { throw new HostedAdequacyPending('The fixture stopped the attempt before its claim'); };

/** An executor that runs the real attempt and stops it after its suite leg, as a crash before the terminal observation does. */
const stopAfterSuite: CheckExecutor = (request, body) => runApprovedCheck(request, async (session) => {
  await body(session);
  throw new HostedAdequacyPending('The fixture stopped the attempt after its suite leg');
});

/**
 * A repository with three task branches, a prepared scope that names the integration checkout, and a suite that logs the tip that it sees.
 * `attempt` runs one integration attempt with the governor event store. `restartStore` closes and opens the store.
 */
async function localAttempts() {
  const root = makeTempDir('integration-retry-');
  cleanup.push(() => rmrfAsync(root));
  const log = join(root, 'suite.log');
  const repo = await scopedRepository({ integrationBranch: 'integration', files: {
    'suite.cjs': `const fs = require('node:fs'); fs.appendFileSync(${JSON.stringify(log)}, require('node:child_process').execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' })); process.exit(fs.existsSync('FAIL') ? 1 : 0);\n` } });
  cleanup.push(() => rmrfAsync(repo.root));
  const treeA = await repo.worktreeFor('a', { 'a.txt': 'a\n' });
  const treeB = await repo.worktreeFor('b', { 'b.txt': 'b\n' });
  const treeC = await repo.worktreeFor('c', { 'c.txt': 'c\n' });
  const heads = { a: await git(treeA, 'rev-parse', 'HEAD'), b: await git(treeB, 'rev-parse', 'HEAD'), c: await git(treeC, 'rev-parse', 'HEAD') };
  const repository = await realpath(join(repo.checkout, '.git'));
  const profile: VerificationProfile = nodeTestProfile();
  profile.integration = { command: { state: 'resolved', source: 'config', argv: ['node', 'suite.cjs'] }, report: 'exit-code',
    failureExitCodes: { codes: [1], source: 'config' } };
  const bundle = preparedFixture();
  const scope = { repository, checkout: repo.checkout, configDigest: '4'.repeat(64) };
  bundle.capsule.settlementContract = { ...bundle.capsule.settlementContract, scope };
  const streamId = bundle.capsule.identity.workflowId;
  const stateDir = makeTempDir('integration-retry-store-');
  let events = new EventStore(stateDir); await events.initialize();
  cleanup.push(async () => { events.close(); await rmrfAsync(stateDir); });
  const storeDigest = await events.bundleStore.put(encodePreparedBundle(bundle));
  await events.append(streamId, { ...prepared(bundle), data: {
    ...prepared(bundle).data, capsuleDigest: capsuleDigest(bundle.capsule), bundleRefs: [{ artifactId: 'run-bundle:prepared', digest: storeDigest }],
  } });
  const land = async (branch: string) => { await git(repo.checkout, 'merge', '--no-edit', branch); return git(repo.checkout, 'rev-parse', 'HEAD'); };
  const terms = (outerOperationId: string, tip: string, accepted: readonly string[], extra: Partial<IntegrationAttemptTerms> = {}): IntegrationAttemptTerms => ({
    eventStore: events, bundles: events.bundleStore, streamId, outerOperationId, ref: 'refs/heads/integration',
    tip, heads: [...accepted].sort(), preparedDigest: '1'.repeat(64), scope, profile, ...extra });
  const attempt = (outerOperationId: string, tip: string, accepted: readonly string[], extra: Partial<IntegrationAttemptTerms> = {}) =>
    runAsTrustedCaller(stateDir, () => runIntegrationAttempt(terms(outerOperationId, tip, accepted, extra)));
  const suiteTips = async (): Promise<string[]> => (await readFile(log, 'utf8').catch(() => '')).split('\n').filter(Boolean);
  const binding = (outerOperationId: string, tip: string, accepted: readonly string[]) =>
    events.getAppender().ensureSqliteBackendSync().lookupSegmentInput(integrationAttemptId(terms(outerOperationId, tip, accepted)));
  const restartStore = async () => { events.close(); events = new EventStore(stateDir); await events.initialize(); };
  return { repo, heads, repository, profile, scope, trees: { a: treeA, b: treeB, c: treeC }, land, attempt, suiteTips, binding, restartStore,
    bundles: () => events.bundleStore };
}

describe('integration attempts in the local executor', () => {
  /**
   * The request binds before the executor runs. A stop before the claim runs no suite. A stop after the suite leg leaves the claimed attempt incomplete.
   * The retry runs the suite once more. A re-entry, a duplicate and a restart of the store each replay the stored observation with no run.
   */
  it('IntegrationRetry_CrashesBeforeAndAfterBinding_RunOnceMoreThenReplay', async () => {
    const f = await localAttempts();
    const tip = await f.land('task/a');
    expect(f.binding('outer-1', tip, [f.heads.a])).toBeUndefined();
    const before = await f.attempt('outer-1', tip, [f.heads.a], { executor: stopBeforeClaim });
    expect(before.outcome).toMatchObject({ kind: 'pending', result: { success: false, error: { code: 'HOSTED_ADEQUACY_PENDING' } } });
    expect(await f.suiteTips()).toEqual([]);
    const bound = f.binding('outer-1', tip, [f.heads.a]);
    const payload = IntegrationAttemptBindingV1Schema.parse(JSON.parse(bound ?? 'null'));
    const stored = IntegrationAttemptRequestV1Schema.parse(JSON.parse((await f.bundles().resolve(payload.request)).toString('utf8')));
    expect(stored).toMatchObject({ tip, acceptedHeads: [f.heads.a], outerOperationId: 'outer-1', checkout: f.scope.checkout,
      repository: f.repository, profileDigest: contentDigest(f.profile) });

    const after = await f.attempt('outer-1', tip, [f.heads.a], { executor: stopAfterSuite });
    expect(after.outcome).toMatchObject({ kind: 'pending', result: { success: false, error: { code: 'HOSTED_ADEQUACY_PENDING' } } });
    expect(await f.suiteTips()).toEqual([tip]);

    const reentry = await f.attempt('outer-1', tip, [f.heads.a]);
    expect(reentry.outcome.kind).toBe('passed');
    expect(await f.suiteTips()).toEqual([tip, tip]);
    const evidence = reentry.outcome.kind === 'passed' ? reentry.outcome.evidenceDigest : '';
    expect(evidence).toMatch(/^[a-f0-9]{64}$/);

    const duplicate = await f.attempt('outer-1', tip, [f.heads.a]);
    expect(duplicate.outcome).toEqual(reentry.outcome);
    await f.restartStore();
    const restarted = await f.attempt('outer-1', tip, [f.heads.a]);
    expect(restarted.outcome).toEqual({ kind: 'passed', attemptBinding: integrationAttemptId({ outerOperationId: 'outer-1', ref: 'refs/heads/integration',
      tip, heads: [f.heads.a], profile: f.profile }), evidenceDigest: evidence });
    expect(await f.suiteTips()).toEqual([tip, tip]);
    expect(f.binding('outer-1', tip, [f.heads.a])).toBe(bound);
  }, 120000);

  /**
   * Two tips in one phase attempt each run the suite exactly once. A moved tip needs a fresh attempt.
   * The attempt of the old tip refuses in the executor, because the checkout no longer holds that tip. A new attempt for the old tip refuses too.
   * Neither runs the suite.
   */
  it('IntegrationRetry_TwoTipsInOnePhaseAttempt_EachClaimsExactlyOnce', async () => {
    const f = await localAttempts();
    const first = await f.land('task/a');
    const one = await f.attempt('outer-1', first, [f.heads.a]);
    expect(one.outcome.kind).toBe('passed');
    const second = await f.land('task/b');
    const two = await f.attempt('outer-1', second, [f.heads.a, f.heads.b]);
    expect(two.outcome.kind).toBe('passed');
    expect(await f.suiteTips()).toEqual([first, second]);
    const stored = async (tip: string, accepted: readonly string[]) => {
      const payload = IntegrationAttemptBindingV1Schema.parse(JSON.parse(f.binding('outer-1', tip, accepted) ?? 'null'));
      return IntegrationAttemptRequestV1Schema.parse(JSON.parse((await f.bundles().resolve(payload.request)).toString('utf8')));
    };
    const earlier = await stored(first, [f.heads.a]);
    const later = await stored(second, [f.heads.a, f.heads.b]);
    expect(later).toMatchObject({ phaseAttemptId: earlier.phaseAttemptId, tip: second });
    expect(earlier).toMatchObject({ tip: first });
    const original = await f.attempt('outer-1', first, [f.heads.a]);
    expect(original.outcome).toMatchObject({ kind: 'refused', result: { error: { code: 'LOCAL_CHECK_REFUSED',
      message: expect.stringContaining('does not hold the integration ref at the observed tip') } } });
    const stale = await f.attempt('outer-2', first, [f.heads.a]);
    expect(stale.outcome).toMatchObject({ kind: 'refused', result: { error: { code: 'LOCAL_CHECK_REFUSED' } } });
    expect(await f.suiteTips()).toEqual([first, second]);
  }, 120000);

  /**
   * The suite runs only in the integration checkout of the prepared scope. A scope that names a task worktree refuses in the executor before any claim.
   * A checkout of the scope on another branch refuses too. Neither runs the suite.
   */
  it('IntegrationRetry_WrongCheckout_RefusesBeforeAnyClaim', async () => {
    const f = await localAttempts();
    const tip = await f.land('task/a');
    const elsewhere = await f.attempt('outer-1', tip, [f.heads.a], { scope: { ...f.scope, checkout: f.trees.a } });
    expect(elsewhere.outcome).toMatchObject({ kind: 'refused', result: { error: { code: 'LOCAL_CHECK_REFUSED',
      message: expect.stringContaining('not the integration checkout of the prepared scope') } } });
    const taskTip = await git(f.trees.c, 'rev-parse', 'HEAD');
    const otherBranch = await f.attempt('outer-1', taskTip, [f.heads.c], { ref: 'refs/heads/task/c' });
    expect(otherBranch.outcome).toMatchObject({ kind: 'refused', result: { error: { code: 'LOCAL_CHECK_REFUSED' } } });
    expect(await f.suiteTips()).toEqual([]);
  }, 120000);
});
