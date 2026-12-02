// @oracle-sources: real Git merges on the integration branch observed by the constrained observer, the local check executor that runs the suite at the observed tip, a suite log outside the checkout, and SQLite claims and bindings read directly
/**
 * A settlement attempt that stops after its suite leg commits nothing. After a restart of the store, the same call runs the suite once more and admits.
 * The case prepares a typed plan through the public prepare handler with an approved plan.
 * Settle runs the suite at the observed tip in its own local executor, in the integration checkout of the capsule scope.
 * The suite appends the tip that it saw to a log outside the checkout, so the case counts each suite run.
 */
import { createHash } from 'node:crypto';
import { realpathSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RemitCapsuleV1Schema, type RemitCapsuleV1 } from '../../src/contract/capsule/remit-capsule.js';
import { EventStore } from '../../src/events/store.js';
import { WorkflowPreparedData } from '../../src/events/schemas.js';
import { ACTION_HANDLERS } from '../../src/verbs/composite.js';
import { productionExecuteDeps } from '../../src/verbs/execute/executor.js';
import { handlePrepare } from '../../src/verbs/prepare/handler.js';
import { PreparedCapsuleReceiptData } from '../../src/verbs/prepare/schemas.js';
import { handleSettle } from '../../src/verbs/settle/handler.js';
import { IntegrationAttemptBindingV1Schema, IntegrationAttemptRequestV1Schema, integrationAttemptId } from '../../src/verbs/settle/integration-attempts.js';
import { decodeSettlementBundle } from '../../src/verbs/settle/settlement-bundle.js';
import type { DispatchContext } from '../../src/dispatch/core/dispatch.js';
import { settlementClaimKey } from '../../src/verbs/settle/settlement-reads.js';
import { resolveTaskStanding } from '../../src/verbs/settle/task-standing.js';
import { makeTempDir, rmrfAsync } from '../../tools/test-helpers/temp-dir.js';
import { execFileAsync } from '../../tools/test-helpers/spawn.js';
import { runAsTrustedCaller } from '../../tools/test-helpers/trusted-context.js';
import { scopedRepository } from '../helpers/scoped-repository.js';
import { approvedProfileDigest, task, textOf } from '../helpers/capsule/prepared-authority.js';
import { deriveMcpCallerIdentity } from '../../src/dispatch/caller-identity.js';
import { createInMemoryResolver } from '../../src/workflow/capabilities/resolver.js';

/** The crash switch of the executor. While it holds true, each integration attempt throws after its suite leg and before its terminal observation. */
const crash = vi.hoisted(() => ({ afterSuite: false }));

vi.mock('../../src/verbs/verification/check-executor.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/verbs/verification/check-executor.js')>();
  const runApprovedCheck: typeof actual.runApprovedCheck = (request, body) => request.integration !== undefined && crash.afterSuite
    ? actual.runApprovedCheck(request, async (session) => {
      await body(session);
      throw new Error('The fixture stopped the attempt after its suite leg');
    })
    : actual.runApprovedCheck(request, body);
  return { ...actual, runApprovedCheck };
});

const cleanup: (() => Promise<void> | void)[] = [];

/** The dispatch context of the fixture: a trusted caller with the capabilities that prepare, settle and the segment leaves need. */
function fixtureWiring(stateDir: string, eventStore: EventStore): DispatchContext {
  return { stateDir, eventStore, enableTelemetry: true, callerIdentity: deriveMcpCallerIdentity({ sessionId: 'settle-integration-restart' }),
    capabilityResolver: createInMemoryResolver(['fs:read', 'fs:write', 'shell:exec', 'isolation:worktree', 'remit', 'admission:issue-gate-evidence']) };
}
afterEach(async () => {
  crash.afterSuite = false;
  vi.unstubAllEnvs();
  for (const close of cleanup.splice(0).reverse()) await close();
});

/** The canonical path of the Git executable of the fixture. */
const GIT = realpathSync((await execFileAsync('which', ['git'])).trim());

/** The Git identity of each fixture commit. */
const IDENTITY = { GIT_AUTHOR_NAME: 'Fixture', GIT_AUTHOR_EMAIL: 'fixture@example.invalid', GIT_COMMITTER_NAME: 'Fixture', GIT_COMMITTER_EMAIL: 'fixture@example.invalid' };

/** Run one Git command in a tree and return its trimmed output. */
async function git(tree: string, ...args: string[]): Promise<string> {
  return (await execFileAsync(GIT, ['-C', tree, ...args], { env: { ...process.env, ...IDENTITY } })).trim();
}

/** The checkout config of the fixture. `suite` resolves the integration term, and without it the term stays unresolved. */
function config(suite: boolean): string {
  return JSON.stringify({ verification: { staticAnalysis: { lint: 'node command.cjs static' },
    tests: { globs: ['tests/**/*.test.cjs'], probe: { command: 'node command.cjs probe', files: 'as-arguments', failureExitCodes: [1] } },
    ...(suite ? { integration: { command: 'node command.cjs integration' } } : {}) } });
}

/**
 * The command of the fixture. The suite appends the tip that it sees to the log that `FIXTURE_SUITE_LOG` names.
 * Then it runs the next action of the queue that `FIXTURE_SUITE_ACTIONS` names: a `commit` adds an empty commit, and `reset <sha>` resets the checkout.
 * The suite fails while the integration checkout holds a FAIL file.
 */
const COMMAND = [
  "const fs=require('node:fs');const cp=require('node:child_process');",
  "if(process.argv[2]==='integration'){",
  "const log=process.env.FIXTURE_SUITE_LOG;if(log)fs.appendFileSync(log,cp.execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim()+'\\n');",
  "const queue=process.env.FIXTURE_SUITE_ACTIONS;",
  "if(queue&&fs.existsSync(queue)){const lines=fs.readFileSync(queue,'utf8').split('\\n').filter(Boolean);const next=lines.shift();",
  "fs.writeFileSync(queue,lines.join('\\n')+(lines.length?'\\n':''));const id=['-c','user.name=Fixture','-c','user.email=fixture@example.invalid'];",
  "if(next==='commit')cp.execFileSync('git',[...id,'commit','-q','--allow-empty','-m','moved during the suite']);",
  "else if(next&&next.startsWith('reset '))cp.execFileSync('git',['reset','-q','--hard',next.slice(6)]);}",
  "if(fs.existsSync('FAIL'))process.exit(1);}",
].join('');

/**
 * Prepare a typed plan and build each task in its own linked worktree.
 * `land` merges task branches into the integration checkout, and `settle` claims tasks with their worktree and branch.
 * `suiteTips` reads the tip of each suite run, and `queue` adds the actions that the next suite runs take.
 */
async function fixture(edges: Readonly<Record<string, readonly string[]>>, options: { readonly suite?: boolean } = {}) {
  const suite = options.suite ?? true;
  const tasks = Object.entries(edges).map(([id, parents]) => task(id, { blockedBy: [...parents], files: [`src/${id}.cjs`], testFiles: [`tests/${id}.test.cjs`] }));
  const text = textOf(tasks);
  const repo = await scopedRepository({ integrationBranch: 'integration', files: { 'design.md': text, 'command.cjs': COMMAND, '.remit.yml': config(suite) } });
  cleanup.push(() => rmrfAsync(repo.root));
  const stateDir = makeTempDir('settle-integration-restart-');
  const outside = makeTempDir('settle-integration-restart-log-');
  cleanup.push(() => rmrfAsync(outside));
  const log = join(outside, 'suite.log');
  const actions = join(outside, 'actions');
  vi.stubEnv('FIXTURE_SUITE_LOG', log);
  vi.stubEnv('FIXTURE_SUITE_ACTIONS', actions);
  let events = new EventStore(stateDir); await events.initialize();
  cleanup.push(async () => { events.close(); await rmrfAsync(stateDir); });
  const stream = 'integration-capsule';
  const prepareCtx = () => fixtureWiring(stateDir, events);
  const args = { featureId: stream, repoRoot: repo.checkout, intent: { mode: 'bootstrap', workflowType: 'feature', baseRef: 'integration', designRef: 'design.md',
    approval: { decision: 'approved', verificationProfileDigest: approvedProfileDigest(repo.checkout), designDigest: createHash('sha256').update(text).digest('hex') } } };
  const prepared = await runAsTrustedCaller(stateDir, () => handlePrepare(args, stateDir, prepareCtx(), { catalogInvariants: () => [] }));
  expect(prepared.success, JSON.stringify(prepared)).toBe(true);
  const record = WorkflowPreparedData.parse((await events.query(stream)).find(row => row.type === 'workflow.prepared')?.data);
  const receipt = PreparedCapsuleReceiptData.parse(events.getAppender().ensureSqliteBackendSync().lookupOperationClaim(record.operationId)?.result);
  const capsule: RemitCapsuleV1 = RemitCapsuleV1Schema.parse(receipt.capsule);
  const scope = capsule.settlementContract.scope;
  const profile = capsule.settlementContract.verificationProfile;
  if (scope === undefined || profile === undefined) throw new Error('The prepared capsule lacks its scope or profile');
  const trees = new Map<string, string>(); const heads = new Map<string, string>(); const forks = new Map<string, string>();
  for (const [id, parents] of Object.entries(edges)) {
    const tree = await repo.worktreeFor(id); trees.set(id, tree);
    for (const parent of parents) await git(tree, 'merge', '--no-edit', `task/${parent}`);
    forks.set(id, await git(tree, 'rev-parse', 'HEAD'));
    await repo.commitIn(id, { [`src/${id}.cjs`]: 'module.exports = 1;\n', [`tests/${id}.test.cjs`]: `require('../src/${id}.cjs');\n` });
    heads.set(id, await git(tree, 'rev-parse', 'HEAD'));
  }
  const settle = (ids: readonly string[], batchId: string, extra: Record<string, unknown> = {}) =>
    runAsTrustedCaller(stateDir, () => handleSettle({ featureId: stream, capsuleVersion: record.capsuleVersion, batchId, ...extra,
      claims: ids.map(taskId => ({ taskId, fields: { worktreePath: trees.get(taskId), branch: `task/${taskId}`,
        ...((edges[taskId]?.length ?? 0) > 0 ? { forkCommit: forks.get(taskId) } : {}) }, evidence: [] })) },
    stateDir, fixtureWiring(stateDir, events),
    { execute: productionExecuteDeps(ACTION_HANDLERS, 'verb') }));
  const land = async (...ids: string[]) => {
    for (const id of ids) await git(scope.checkout, 'merge', '--no-edit', `task/${id}`);
    return git(scope.checkout, 'rev-parse', 'HEAD');
  };
  const commitOnIntegration = async (file: string, body = 'x\n') => {
    await writeFile(join(scope.checkout, file), body);
    await git(scope.checkout, 'add', file); await git(scope.checkout, 'commit', '-q', '-m', `add ${file}`);
    return git(scope.checkout, 'rev-parse', 'HEAD');
  };
  const suiteTips = async (): Promise<string[]> => (await readFile(log, 'utf8').catch(() => '')).split('\n').filter(Boolean);
  const queue = (...steps: string[]) => writeFile(actions, steps.map(step => `${step}\n`).join(''));
  const backend = () => events.getAppender().ensureSqliteBackendSync();
  const rows = () => events.query(stream);
  const bundleOf = async (result: { readonly data?: unknown }) => {
    const data = result.data;
    if (typeof data !== 'object' || data === null || !('bundleRefs' in data) || !Array.isArray(data.bundleRefs)) throw new Error('Missing settlement bundle');
    const ref: unknown = data.bundleRefs[0];
    if (typeof ref !== 'object' || ref === null || !('digest' in ref)) throw new Error('Missing settlement bundle reference');
    const digest = ref.digest;
    if (typeof digest !== 'object' || digest === null || !('algorithm' in digest) || !('value' in digest)
      || digest.algorithm !== 'sha256' || typeof digest.value !== 'string') throw new Error('Malformed settlement bundle reference');
    return decodeSettlementBundle(await events.bundleStore.resolve({ algorithm: 'sha256', value: digest.value }));
  };
  const attemptId = (batchId: string, tip: string, ids: readonly string[]) => integrationAttemptId({
    outerOperationId: settlementClaimKey(stream, { ...capsule.identity, batchId }), ref: 'refs/heads/integration', tip,
    heads: ids.map(id => heads.get(id) ?? '').sort(), profile });
  const boundRequest = async (batchId: string, tip: string, ids: readonly string[]) => {
    const payload = IntegrationAttemptBindingV1Schema.parse(JSON.parse(backend().lookupSegmentInput(attemptId(batchId, tip, ids)) ?? 'null'));
    return IntegrationAttemptRequestV1Schema.parse(JSON.parse((await events.bundleStore.resolve(payload.request)).toString('utf8')));
  };
  const standing = async (taskId: string) => (await resolveTaskStanding({ streamId: stream, taskId, rows: await rows(), bundles: events.bundleStore,
    lookupClaim: id => backend().lookupOperationClaim(id) })).kind;
  const restart = async () => { events.close(); events = new EventStore(stateDir); await events.initialize(); };
  return { repo, scope, profile, capsule, record, stream, stateDir, trees, heads, settle, land, commitOnIntegration, suiteTips, queue,
    backend, rows, bundleOf, attemptId, boundRequest, standing, restart, events: () => events };
}

/** The settlement records of the stream. */
function settled(rows: readonly { readonly type: string }[]) { return rows.filter(row => row.type === 'execution.settled'); }

describe('settlement of the integration tip', () => {
  /**
   * An attempt that stops after its suite leg and before its terminal observation commits nothing and stays incomplete.
   * After a restart of the store, the same call finds the binding, records the attempt as incomplete, runs the suite once more and admits.
   * A third call replays the receipt with no suite run.
   */
  it('SettleIntegration_CrashAfterTheClaim_RunsTheIncompleteAttemptAgainAfterARestart', async () => {
    const f = await fixture({ root: [] });
    const tip = await f.land('root');
    crash.afterSuite = true;
    const crashed = await f.settle(['root'], 'restart').catch((error: unknown) => error);
    expect(JSON.stringify(crashed) + String(crashed)).toContain('stopped the attempt after its suite leg');
    expect(settled(await f.rows())).toEqual([]);
    const binding = f.backend().lookupSegmentInput(f.attemptId('restart', tip, ['root']));
    expect(binding).toBeDefined();
    expect(await f.suiteTips()).toEqual([tip]);
    crash.afterSuite = false;
    await f.restart();
    const recovered = await f.settle(['root'], 'restart');
    expect(recovered.success, JSON.stringify(recovered)).toBe(true);
    expect(recovered.data).toMatchObject({ acceptedTasks: ['root'] });
    expect(await f.suiteTips()).toEqual([tip, tip]);
    expect(f.backend().lookupSegmentInput(f.attemptId('restart', tip, ['root']))).toBe(binding);
    expect(await f.settle(['root'], 'restart')).toEqual(recovered);
    expect(await f.suiteTips()).toEqual([tip, tip]);
  }, 120000);
});
