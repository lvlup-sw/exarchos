// @oracle-sources: real Git merges on the integration branch observed by the constrained observer, the local check executor that runs the suite at the observed tip, and the stored stream rows folded by the workflow-state projection
/**
 * One typed feature workflow runs with two Remit calls: prepare, then settle.
 * Prepare compiles compiler 10 by default, so the capsule lists the task batch, the critic and the boundary.
 * The harness lands every task on the integration ref, and one settle judges the tasks, the critic claim and the synthesis boundary.
 * The settle walks delegate, review, synthesize and completed in one commit, with no transition call.
 * The other cases show the critic and boundary outcomes that keep the phase short of completed.
 */

import { contentDigest } from '../../src/contract/capsule/capsule-digest.js';
import { createHash } from 'node:crypto';
import { realpathSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RemitCapsuleV1Schema, type RemitCapsuleV1 } from '../../src/contract/capsule/remit-capsule.js';
import { EventStore } from '../../src/events/store.js';
import { WorkflowPreparedData } from '../../src/events/schemas.js';
import { foldWorkflowState } from '../../src/projections/guard-input/fold.js';
import { ACTION_HANDLERS } from '../../src/verbs/composite.js';
import { productionExecuteDeps } from '../../src/verbs/execute/executor.js';
import { handlePrepare } from '../../src/verbs/prepare/handler.js';
import { PreparedCapsuleReceiptData } from '../../src/verbs/prepare/schemas.js';
import { handleSettle } from '../../src/verbs/settle/handler.js';
import { decodeSettlementBundle } from '../../src/verbs/settle/settlement-bundle.js';
import { makeTempDir, rmrfAsync } from '../../tools/test-helpers/temp-dir.js';
import { execFileAsync } from '../../tools/test-helpers/spawn.js';
import { runAsTrustedCaller } from '../../tools/test-helpers/trusted-context.js';
import { scopedRepository } from '../helpers/scoped-repository.js';
import { approvedProfileDigest, task, textOf } from '../helpers/capsule/prepared-authority.js';
import type { DispatchContext } from '../../src/dispatch/core/dispatch.js';
import { deriveMcpCallerIdentity } from '../../src/dispatch/caller-identity.js';
import { createInMemoryResolver } from '../../src/workflow/capabilities/resolver.js';

const cleanup: (() => Promise<void> | void)[] = [];

afterEach(async () => {
  vi.unstubAllEnvs();
  for (const close of cleanup.splice(0).reverse()) await close();
});

/** The dispatch context of the fixture: a trusted caller with the capabilities that prepare, settle and the segment leaves need. */
function fixtureWiring(stateDir: string, eventStore: EventStore): DispatchContext {
  return { stateDir, eventStore, enableTelemetry: true, callerIdentity: deriveMcpCallerIdentity({ sessionId: 'two-call-feature' }),
    capabilityResolver: createInMemoryResolver(['fs:read', 'fs:write', 'shell:exec', 'isolation:worktree', 'remit', 'admission:issue-gate-evidence']) };
}

/** The canonical path of the Git executable of the fixture. */
const GIT = realpathSync((await execFileAsync('which', ['git'])).trim());

/** The Git identity of each fixture commit. */
const IDENTITY = { GIT_AUTHOR_NAME: 'Fixture', GIT_AUTHOR_EMAIL: 'fixture@example.invalid', GIT_COMMITTER_NAME: 'Fixture', GIT_COMMITTER_EMAIL: 'fixture@example.invalid' };

/** Run one Git command in a tree and return its trimmed output. */
async function git(tree: string, ...args: string[]): Promise<string> {
  return (await execFileAsync(GIT, ['-C', tree, ...args], { env: { ...process.env, ...IDENTITY } })).trim();
}

/** The checkout config of the fixture: a static-analysis command, a test probe and a resolved integration suite. */
const CONFIG = JSON.stringify({ verification: { staticAnalysis: { lint: 'node command.cjs static' },
  tests: { globs: ['tests/**/*.test.cjs'], probe: { command: 'node command.cjs probe', files: 'as-arguments', failureExitCodes: [1] } },
  integration: { command: 'node command.cjs integration' } } });

/**
 * The command of the fixture. The suite appends the tip that it sees to the log that `FIXTURE_SUITE_LOG` names.
 * The queue at `FIXTURE_SUITE_ACTIONS` can add an empty commit or edit the project config during the suite.
 * The suite fails while the checkout holds a FAIL file.
 */
const COMMAND = [
  "const fs=require('node:fs');const run=require('node:util').promisify(require('node:child_process').execFile);",
  "async function main(){if(process.argv[2]!=='integration')return;",
  "const log=process.env.FIXTURE_SUITE_LOG;if(log)fs.appendFileSync(log,(await run('git',['rev-parse','HEAD'])).stdout.trim()+'\\n');",
  "const queue=process.env.FIXTURE_SUITE_ACTIONS;",
  "if(queue&&fs.existsSync(queue)){const lines=fs.readFileSync(queue,'utf8').split('\\n').filter(Boolean);const next=lines.shift();",
  "fs.writeFileSync(queue,lines.join('\\n')+(lines.length?'\\n':''));const id=['-c','user.name=Fixture','-c','user.email=fixture@example.invalid'];",
  "if(next==='commit')await run('git',[...id,'commit','-q','--allow-empty','-m','moved during the suite']);",
  "if(next==='config')fs.writeFileSync('.remit.yaml','# added during integration\\n');}",
  "if(fs.existsSync('FAIL'))process.exitCode=1;}",
  "main().catch(error=>{console.error(error);process.exitCode=1;});",
].join('');

/** A user catalog with one blocking invariant that applies at the review step. */
function reviewCatalog(id: string, mode: 'check' | 'audit' = 'check', appliesTo = '**'): string {
  const enforcement = mode === 'audit'
    ? ['      mode: audit', '      audit-prompt: Verify the change matches the approved design.']
    : ['      mode: check', '      check:', '        kind: grep', "        pattern: 'FORBIDDEN'", '        file-glob: "src/**"'];
  return ['---', 'schema-version: 3', 'invariants:', `  - id: ${id}`, '    dimension: lint', '    axis: substrate', '    cost-of-load: always-load',
    '    phase-affinity: [ review ]', '    applies-to:', `      - "${appliesTo}"`, '    summary: The change matches the approved design.', '    references: []',
    '    severity:', '      default: blocking', '    enforcement:', ...enforcement, '---', ''].join('\n');
}

/** The fixture config with the review catalog registered as a user catalog, and optional extra keys of the invariants block. */
function catalogConfig(invariants: Record<string, unknown> = {}): string {
  return JSON.stringify({ ...JSON.parse(CONFIG), invariants: { catalogs: [{ path: 'team-invariants.md', tier: 'user' }], ...invariants } });
}

/** The settle calls and the prepare call that a case makes, so the case can count its Remit calls. */
interface CallCount { prepare: number; settle: number }

/** The extra checkout files, the config and the task source of a fixture. Each option has a default. */
interface FixtureOptions {
  readonly files?: Readonly<Record<string, string>>;
  readonly config?: string;
  readonly source?: string;
  readonly taskFiles?: readonly string[];
  readonly policyChecks?: ReturnType<typeof task>['policyChecks'];
}

/**
 * Prepare one typed feature plan with the default compiler and build each task in its own linked worktree.
 * `land` merges task branches into the integration checkout. `settle` claims tasks and an optional critic claim.
 * Prepare resolves the real catalog of the checkout, so the critic stage pins the invariants that the catalog holds at the review step.
 */
async function fixture(ids: readonly string[], options: FixtureOptions = {}) {
  const calls: CallCount = { prepare: 0, settle: 0 };
  const tasks = ids.map(id => task(id, { files: [`src/${id}.cjs`, ...(options.taskFiles ?? [])], testFiles: [`tests/${id}.test.cjs`],
    ...(options.policyChecks === undefined ? {} : { policyChecks: options.policyChecks }) }));
  const text = textOf(tasks);
  const repo = await scopedRepository({ integrationBranch: 'integration', files: { 'design.md': text, 'command.cjs': COMMAND,
    '.remit.yml': options.config ?? CONFIG, ...(options.files ?? {}) } });
  cleanup.push(() => rmrfAsync(repo.root));
  const stateDir = makeTempDir('two-call-feature-');
  const outside = makeTempDir('two-call-feature-log-');
  cleanup.push(() => rmrfAsync(outside));
  const log = join(outside, 'suite.log');
  const actions = join(outside, 'actions');
  vi.stubEnv('FIXTURE_SUITE_LOG', log);
  vi.stubEnv('FIXTURE_SUITE_ACTIONS', actions);
  const events = new EventStore(stateDir); await events.initialize();
  cleanup.push(async () => { events.close(); await rmrfAsync(stateDir); });
  const stream = 'two-call-feature';
  const args = { featureId: stream, repoRoot: repo.checkout, intent: { mode: 'bootstrap', workflowType: 'feature', baseRef: 'integration', designRef: 'design.md',
    approval: { decision: 'approved', verificationProfileDigest: approvedProfileDigest(repo.checkout), designDigest: createHash('sha256').update(text).digest('hex') } } };
  const prepare = () => {
    calls.prepare += 1;
    return runAsTrustedCaller(stateDir, () => handlePrepare(args, stateDir, fixtureWiring(stateDir, events)));
  };
  let prepared = await prepare();
  if (prepared.error?.code === 'VERIFICATION_APPROVAL_REQUIRED') {
    const match = /invariantPolicyDigest: ([a-f0-9]{64})/.exec(prepared.error.message);
    if (match?.[1] === undefined) throw new Error('The policy preview returned no digest');
    Object.assign(args.intent.approval, { invariantPolicyDigest: match[1] });
    prepared = await prepare();
  }
  expect(prepared.success, JSON.stringify(prepared)).toBe(true);
  const record = WorkflowPreparedData.parse((await events.query(stream)).find(row => row.type === 'workflow.prepared')?.data);
  const receipt = PreparedCapsuleReceiptData.parse(events.getAppender().ensureSqliteBackendSync().lookupOperationClaim(record.operationId)?.result);
  const capsule: RemitCapsuleV1 = RemitCapsuleV1Schema.parse(receipt.capsule);
  const scope = capsule.settlementContract.scope;
  if (scope === undefined) throw new Error('The prepared capsule lacks its scope');
  const trees = new Map<string, string>();
  for (const id of ids) {
    const tree = await repo.worktreeFor(id); trees.set(id, tree);
    await repo.commitIn(id, { [`src/${id}.cjs`]: options.source ?? 'module.exports = 1;\n', [`tests/${id}.test.cjs`]: `require('../src/${id}.cjs');\n` });
  }
  const settle = (claimed: readonly string[], batchId: string, critic?: Record<string, unknown>, capsuleVersion = record.capsuleVersion) => {
    calls.settle += 1;
    return runAsTrustedCaller(stateDir, () => handleSettle({ featureId: stream, capsuleVersion, batchId,
      ...(critic === undefined ? {} : { critic }),
      ...(claimed.length === 0 ? {} : { claims: claimed.map(taskId => ({ taskId, fields: { worktreePath: trees.get(taskId), branch: `task/${taskId}` }, evidence: [] })) }) },
    stateDir, fixtureWiring(stateDir, events), { execute: productionExecuteDeps(ACTION_HANDLERS, 'verb') }));
  };
  const land = async (...landed: string[]) => {
    for (const id of landed) await git(scope.checkout, 'merge', '--no-edit', `task/${id}`);
    return git(scope.checkout, 'rev-parse', 'HEAD');
  };
  const commitOnIntegration = async (file: string, content = 'x\n') => {
    await writeFile(join(scope.checkout, file), content);
    await git(scope.checkout, 'add', file); await git(scope.checkout, 'commit', '-q', '-m', `add ${file}`);
    return git(scope.checkout, 'rev-parse', 'HEAD');
  };
  const rows = () => events.query(stream);
  const phase = async () => foldWorkflowState(await rows()).phase;
  const suiteTips = async (): Promise<string[]> => (await readFile(log, 'utf8').catch(() => '')).split('\n').filter(Boolean);
  const queue = (...steps: string[]) => writeFile(actions, steps.map(step => `${step}\n`).join(''));
  const bundleOf = async (result: { readonly data?: unknown }) => {
    const data = result.data;
    if (typeof data !== 'object' || data === null || !('bundleRefs' in data) || !Array.isArray(data.bundleRefs)) throw new Error('Missing settlement bundle');
    const ref: unknown = data.bundleRefs[0];
    if (typeof ref !== 'object' || ref === null || !('digest' in ref)) throw new Error('Missing settlement bundle reference');
    const digest = ref.digest;
    if (typeof digest !== 'object' || digest === null || !('value' in digest) || typeof digest.value !== 'string') throw new Error('Malformed reference');
    return decodeSettlementBundle(await events.bundleStore.resolve({ algorithm: 'sha256', value: digest.value }));
  };
  const stage = capsule.graph.stages?.find(candidate => candidate.kind === 'critic');
  const auditIds = stage?.reviewContext.auditInvariantIds ?? [];
  const critic = (reviewedTip: string, overrides: Record<string, unknown> = {}, pendingAuditId?: string) => {
    const dimensionResults = Object.fromEntries(auditIds.filter(id => id !== pendingAuditId)
      .map(id => [id, { passed: true, findingCount: 0 }]));
    return { stageId: 'review', reviewedTip, high: 0, medium: 0, low: 1, dimensionResults, ...overrides };
  };
  const reprepare = async (nextTasks = tasks) => {
    const next = textOf(nextTasks);
    if (await readFile(join(repo.checkout, 'design.md'), 'utf8') !== next) await commitOnIntegration('design.md', next);
    calls.prepare += 1;
    return runAsTrustedCaller(stateDir, () => handlePrepare({
      ...args, intent: { ...args.intent, mode: 'compile', approval: {
        ...args.intent.approval, designDigest: createHash('sha256').update(next).digest('hex'),
      } },
    }, stateDir, fixtureWiring(stateDir, events)));
  };
  return { calls, capsule, scope, stream, settle, critic, land, commitOnIntegration, rows, phase, suiteTips, queue, bundleOf, tasks, reprepare, events };
}

/** The phase rows of the stream that settle appended, in order, as `from->to`. */
function settleHops(rows: readonly { readonly type: string; readonly data?: unknown }[]): string[] {
  return rows.flatMap(row => {
    if (row.type !== 'workflow.transition' || typeof row.data !== 'object' || row.data === null) return [];
    const data: Record<string, unknown> = { ...row.data };
    return data.trigger === 'settle' ? [`${String(data.from)}->${String(data.to)}`] : [];
  });
}

describe('the two-call feature workflow', () => {
  it('Prepare_AnAdvancedIntegrationRetainsTheApprovedRootAndAcceptedStanding', async () => {
    const f = await fixture(['alpha', 'beta']);
    const root = f.capsule.settlementContract.taskVerification?.alpha?.baseCommit;
    const advanced = await f.land('alpha');
    expect(advanced).not.toBe(root);
    expect((await f.settle(['alpha'], 'first')).data).toMatchObject({ outcome: 'settled', acceptedTasks: ['alpha'] });

    const result = await f.reprepare(f.tasks.map(entry => entry.id === 'beta' ? { ...entry, title: 'Updated beta' } : entry));
    expect(result.success, JSON.stringify(result)).toBe(true);
    const prepared = PreparedCapsuleReceiptData.parse(result.data);
    expect(prepared.capsule).toMatchObject({ settlementContract: {
      requiredResults: ['beta'], taskVerification: { alpha: { baseCommit: root }, beta: { baseCommit: root } },
    } });
    const final = await f.land('beta');
    const settled = await f.settle(['beta'], 'last', f.critic(final), prepared.capsuleVersion);
    expect(settled.success, JSON.stringify(settled)).toBe(true);
    expect(settled.data).toMatchObject({ outcome: 'settled', acceptedTasks: ['beta'], boundary: { tip: final } });
    expect(await f.phase()).toBe('completed');
    expect((await f.rows()).filter(row => row.type === 'task.completed' && row.data?.taskId === 'alpha')).toHaveLength(1);
  });

  it('Prepare_IntegrationRewrittenAwayFromTheApprovedRoot_Refuses', async () => {
    const f = await fixture(['alpha']);
    const tree = await git(f.scope.checkout, 'rev-parse', 'HEAD^{tree}');
    const rewritten = await git(f.scope.checkout, 'commit-tree', tree, '-m', 'Unrelated history');
    await git(f.scope.checkout, 'update-ref', 'refs/heads/integration', rewritten);
    const rows = await f.rows();
    const result = await f.reprepare();
    expect(result).toMatchObject({ success: false, error: {
      code: 'BASE_UNRESOLVED', message: expect.stringContaining('does not prove ancestry from the workflow base'),
    } });
    expect(await f.rows()).toEqual(rows);
  });

  /**
   * Prepare then settle (every task and the critic claim) reaches completed with two Remit calls and no transition call.
   * A retry of the batch replays its receipt, and the same batch with another critic claim is a different request.
   */
  it('TwoCallFeature_PrepareThenSettle_ReachesCompleted', async () => {
    const f = await fixture(['alpha', 'beta']);
    expect(f.capsule.provenance.compilerVersion).toBe('remit-prepare-10');
    expect(f.capsule.graph.stages?.map(stage => `${stage.kind}:${stage.stepId}`)).toEqual(['task-batch:delegate', 'critic:review', 'boundary:synthesize']);
    expect(await f.phase()).toBe('delegate');
    const bootstrapRows = (await f.rows()).length;
    const tip = await f.land('alpha', 'beta');
    const result = await f.settle(['alpha', 'beta'], 'all', f.critic(tip));
    expect(result.success, JSON.stringify(result)).toBe(true);
    expect(result.data).toMatchObject({ outcome: 'settled', acceptedTasks: ['alpha', 'beta'], findings: [],
      critic: { stepId: 'review', verdict: 'APPROVED', tip }, boundary: { ref: 'refs/heads/integration', tip },
      phaseMove: { kind: 'moved', from: 'delegate', to: 'completed', path: [
        { from: 'delegate', to: 'review' }, { from: 'review', to: 'synthesize' }, { from: 'synthesize', to: 'completed' }] } });
    expect(f.calls).toEqual({ prepare: 1, settle: 1 });
    const rows = await f.rows();
    const replay = await f.settle(['alpha', 'beta'], 'all', f.critic(tip));
    expect(replay).toEqual(result);
    expect(await f.rows()).toEqual(rows);
    const other = await f.settle(['alpha', 'beta'], 'all', f.critic(tip, { low: 4 }));
    expect(other).toMatchObject({ success: false, error: { code: 'OPERATION_DIGEST_MISMATCH' } });
    expect(settleHops(rows)).toEqual(['delegate->review', 'review->synthesize', 'synthesize->completed']);
    expect(settleHops(rows.slice(bootstrapRows))).toHaveLength(rows.slice(bootstrapRows).filter(row => row.type === 'workflow.transition').length);
    expect(await f.phase()).toBe('completed');
    expect(foldWorkflowState(rows).synthesis.boundaryReached).toBe(true);
    const bundle = await f.bundleOf(result);
    expect(bundle.criticClaim).toMatchObject({ stageId: 'review', reviewedTip: tip });
    expect(bundle.boundary?.tip).toBe(tip);
    expect(await f.suiteTips()).toEqual([tip]);
  }, 180000);

  /**
   * NEEDS_FIXES leaves the critic unresolved at review. A critic-only batch at the fixed tip then completes the workflow in a third call.
   * The first walk stops at the critic step that it did not judge and takes no route edge back to delegate. The second walk starts at review.
   */
  it('TwoCallFeature_NeedsFixesThenCriticOnlyBatch_Completes', async () => {
    const f = await fixture(['alpha']);
    const tip = await f.land('alpha');
    const first = await f.settle(['alpha'], 'first', f.critic(tip, { high: 2 }));
    expect(first.success, JSON.stringify(first)).toBe(true);
    expect(first.data).toMatchObject({ outcome: 'corrective-capsule', acceptedTasks: ['alpha'],
      unresolved: [{ taskId: 'review', cause: 'critic-needs-fixes' }], critic: { verdict: 'NEEDS_FIXES' } });
    expect(await f.phase()).toBe('review');
    expect(first.data).toMatchObject({ phaseMove: { kind: 'moved', from: 'delegate', to: 'review', transitionId: 'delegate-to-review' } });
    expect(first.data).not.toHaveProperty('phaseMove.path');
    expect(settleHops(await f.rows())).toEqual(['delegate->review']);
    const fixed = await f.commitOnIntegration('fix.txt');
    const second = await f.settle([], 'critic-again', f.critic(fixed));
    expect(second.success, JSON.stringify(second)).toBe(true);
    expect(second.data).toMatchObject({ outcome: 'settled', acceptedTasks: [], critic: { verdict: 'APPROVED', tip: fixed },
      boundary: { tip: fixed }, phaseMove: { kind: 'moved', from: 'review', to: 'completed',
        path: [{ from: 'review', to: 'synthesize' }, { from: 'synthesize', to: 'completed' }] } });
    expect(f.calls).toEqual({ prepare: 1, settle: 2 });
    expect(await f.phase()).toBe('completed');
    expect(settleHops(await f.rows())).toEqual(['delegate->review', 'review->synthesize', 'synthesize->completed']);
  }, 180000);

  it('TwoCallFeature_RepeatedCriticFailure_StopsAfterThreeReworkMoves', async () => {
    const f = await fixture(['alpha']);
    const tip = await f.land('alpha');
    const start = await f.settle(['alpha'], 'at-review');
    expect(start.data).toMatchObject({
      phaseMove: { kind: 'moved', from: 'delegate', to: 'review' },
    });
    const fail = f.critic(tip, { high: 2 });
    for (const count of [1, 2, 3]) {
      const batchId = `rework-${count}`;
      const rework = await f.settle([], batchId, fail);
      expect(rework.success, JSON.stringify(rework)).toBe(true);
      expect(rework.data).toMatchObject({
        outcome: 'corrective-capsule',
        critic: { verdict: 'NEEDS_FIXES' },
        phaseMove: { kind: 'moved', from: 'review', to: 'delegate', transitionId: 'review-rework-delegate' },
      });
      expect(rework.data).not.toHaveProperty('phaseMove.path');
      expect(await f.phase()).toBe('delegate');
      const rows = await f.rows();
      expect(rows.filter(row => row.type === 'workflow.fix-cycle').map(row => row.data?.count)).toEqual(
        Array.from({ length: count }, (_, index) => index + 1),
      );
      expect(await f.settle([], batchId, fail)).toEqual(rework);
      expect(await f.rows()).toEqual(rows);
      expect((await f.settle([], `review-${count}`, fail)).data).toMatchObject({
        phaseMove: { kind: 'moved', from: 'delegate', to: 'review' },
      });
    }
    const exhausted = await f.settle([], 'exhausted', fail);
    expect(exhausted.data).toMatchObject({
      outcome: 'corrective-capsule',
      phaseMove: { kind: 'stayed', phase: 'review', reason: 'decision-required' },
    });
    expect(await f.phase()).toBe('review');
    expect((await f.rows()).filter(row => row.type === 'workflow.fix-cycle')).toHaveLength(3);
  }, 180000);

  it('TwoCallFeature_FirstFailedBoundary_ReturnsToTheEntry', async () => {
    const f = await fixture(['alpha']);
    const tip = await f.land('alpha');
    expect((await f.settle(['alpha'], 'at-review')).data).toMatchObject({
      phaseMove: { kind: 'moved', from: 'delegate', to: 'review' },
    });
    await f.events.append(f.stream, {
      type: 'workflow.transition',
      data: { from: 'review', to: 'synthesize', trigger: 'fixture', featureId: f.stream },
    });

    const stale = await f.settle([], 'stale-at-boundary', f.critic('0'.repeat(40)));
    expect(stale.data).toMatchObject({ outcome: 'corrective-capsule' });
    expect(await f.phase()).toBe('synthesize');
    expect((await f.rows()).filter(row => row.type === 'workflow.fix-cycle')).toHaveLength(0);

    const red = await f.commitOnIntegration('FAIL');
    expect(red).not.toBe(tip);
    const failed = await f.settle([], 'failed-boundary', f.critic(red));
    expect(failed.data).toMatchObject({
      outcome: 'corrective-capsule',
      phaseMove: { kind: 'moved', from: 'synthesize', to: 'delegate', transitionId: 'synthesize-rework-delegate' },
    });
    expect(await f.phase()).toBe('delegate');
    expect((await f.rows()).filter(row => row.type === 'workflow.fix-cycle').map(row => row.data)).toMatchObject([
      { compoundStateId: 'synthesize', count: 1 },
    ]);
  }, 180000);

  /** A critic claim for an older tip is stale: the tasks are accepted, the phase stops at review and no boundary is recorded. */
  it('TwoCallFeature_StaleCriticTip_StopsAtReview', async () => {
    const f = await fixture(['alpha']);
    const before = await git(f.scope.checkout, 'rev-parse', 'HEAD');
    await f.land('alpha');
    const result = await f.settle(['alpha'], 'stale', f.critic(before));
    expect(result.success, JSON.stringify(result)).toBe(true);
    expect(result.data).toMatchObject({ outcome: 'corrective-capsule', acceptedTasks: ['alpha'],
      unresolved: [{ taskId: 'review', cause: 'critic-stale-tip' }] });
    expect(result.data).not.toHaveProperty('boundary');
    expect(await f.phase()).toBe('review');
  }, 180000);

  /**
   * A blocked critic holds the batch before verification, so nothing is accepted and the phase stays at delegate.
   * The held batch is a dead hold with no pending deviation. A fresh batch that claims the tasks and the critic again completes the workflow.
   */
  it('TwoCallFeature_BlockedCritic_HoldsTheBatch', async () => {
    const f = await fixture(['alpha']);
    const tip = await f.land('alpha');
    const result = await f.settle(['alpha'], 'blocked', f.critic(tip, { blockedReason: 'the design does not hold' }));
    expect(result.success, JSON.stringify(result)).toBe(true);
    expect(result.data).toMatchObject({ outcome: 'deviation-pending', acceptedTasks: ['alpha'], findings: [{ kind: 'critic-blocked' }],
      invariantResults: [
        { id: 'SDLC-2', outcome: 'unresolved' },
        { id: 'SDLC-3', outcome: 'unresolved' },
      ] });
    expect(await f.phase()).toBe('delegate');
    expect(await f.suiteTips()).toEqual([]);
    const fresh = await f.settle(['alpha'], 'after-blocked', f.critic(tip));
    expect(fresh.success, JSON.stringify(fresh)).toBe(true);
    expect(fresh.data).toMatchObject({ outcome: 'settled', acceptedTasks: ['alpha'], critic: { verdict: 'APPROVED', tip },
      boundary: { tip }, phaseMove: { kind: 'moved', from: 'delegate', to: 'completed' } });
    expect(await f.phase()).toBe('completed');
  }, 180000);

  /** A task head that the tip does not contain, and a red suite, each leave the boundary unreached and the tasks unaccepted. */
  it('TwoCallFeature_MissingHeadOrRedSuite_ReachesNoBoundary', async () => {
    const f = await fixture(['alpha', 'beta']);
    const tip = await f.land('alpha');
    const missing = await f.settle(['alpha', 'beta'], 'missing', f.critic(tip));
    expect(missing.success, JSON.stringify(missing)).toBe(true);
    expect(missing.data).toMatchObject({ outcome: 'corrective-capsule' });
    expect(missing.data).not.toHaveProperty('boundary');
    expect(await f.phase()).toBe('delegate');

    const g = await fixture(['alpha']);
    await g.land('alpha');
    const red = await g.commitOnIntegration('FAIL');
    const failed = await g.settle(['alpha'], 'red', g.critic(red));
    expect(failed.success, JSON.stringify(failed)).toBe(true);
    expect(failed.data).toMatchObject({ acceptedTasks: [], findings: [{ kind: 'verification-failed', subject: 'alpha' },
      { kind: 'critic-integration-failed', subject: 'review' }] });
    expect(failed.data).not.toHaveProperty('boundary');
    expect(failed.data).not.toHaveProperty('critic');
    expect(await g.phase()).toBe('delegate');
    expect(foldWorkflowState(await g.rows()).reviews).not.toHaveProperty('review');
  }, 240000);

  /**
   * A fix commit that turns the suite red gives the critic no green tip. A critic-only batch at that tip gets no APPROVED verdict.
   * The critic stage stays unresolved, the phase stays at review, and the receipt names the red suite.
   */
  it('TwoCallFeature_NeedsFixesThenRedFixCommit_StaysAtReview', async () => {
    const f = await fixture(['alpha']);
    const tip = await f.land('alpha');
    const first = await f.settle(['alpha'], 'first', f.critic(tip, { high: 2 }));
    expect(first.success, JSON.stringify(first)).toBe(true);
    expect(await f.phase()).toBe('review');
    const red = await f.commitOnIntegration('FAIL');
    const second = await f.settle([], 'critic-red', f.critic(red));
    expect(second.success, JSON.stringify(second)).toBe(true);
    expect(second.data).toMatchObject({ outcome: 'corrective-capsule', acceptedTasks: [],
      unresolved: [{ taskId: 'review', cause: 'critic-integration-failed' }], findings: [{ kind: 'critic-integration-failed', subject: 'review' }] });
    expect(second.data).not.toHaveProperty('critic');
    expect(second.data).not.toHaveProperty('boundary');
    expect(await f.phase()).toBe('review');
    const state = foldWorkflowState(await f.rows());
    expect(state.reviews).toMatchObject({ review: { status: 'failed' } });
    expect(state.synthesis.boundaryReached).not.toBe(true);
  }, 180000);

  /**
   * Prepare resolves the catalog at the critic step, so the critic stage pins a check-mode invariant whose phase affinity names only review.
   * A diff that violates it gives NEEDS_FIXES even for a critic claim with no finding, and the phase stays at review.
   */
  it('TwoCallFeature_ReviewOnlyInvariantViolated_NeedsFixes', async () => {
    const f = await fixture(['alpha'], {
      files: {
        'team-invariants.md': reviewCatalog('TEAM-1'),
        'untouched.md': reviewCatalog('TEAM-UNTOUCHED', 'check', 'src/unchanged.cjs'),
      },
      config: catalogConfig({ catalogs: [
        { path: 'team-invariants.md', tier: 'user' },
        { path: 'untouched.md', tier: 'user' },
      ] }),
      taskFiles: ['src/unchanged.cjs'],
      source: "module.exports = 'FORBIDDEN';\n",
    });
    const stage = f.capsule.graph.stages?.find(candidate => candidate.kind === 'critic');
    expect(stage?.kind === 'critic' ? stage.reviewContext.invariantIds : undefined).toContain('TEAM-1');
    expect(f.capsule.authority.invariants.map(invariant => invariant.id)).toContain('TEAM-1');
    const tip = await f.land('alpha');
    const result = await f.settle(['alpha'], 'violated', f.critic(tip, { low: 0 }));
    expect(result.success, JSON.stringify(result)).toBe(true);
    expect(result.data).toMatchObject({ outcome: 'corrective-capsule', acceptedTasks: ['alpha'],
      unresolved: [{ taskId: 'review', cause: 'critic-needs-fixes' }], critic: { verdict: 'NEEDS_FIXES', tip },
      invariantResults: [
        { id: 'SDLC-2', outcome: 'passed' },
        { id: 'SDLC-3', outcome: 'passed' },
        { id: 'TEAM-1', outcome: 'failed' },
        { id: 'TEAM-UNTOUCHED', outcome: 'not_applicable' },
      ] });
    expect(result.data).not.toHaveProperty('boundary');
    expect(await f.phase()).toBe('review');
  }, 180000);

  it('TwoCallFeature_ApprovedTaskPolicy_IsIndependentOfCatalogGuidance', async () => {
    const f = await fixture(['alpha'], {
      source: 'module.exports = "FORBIDDEN";',
      policyChecks: [{ id: 'TASK-EXPORT', summary: 'Keep the export format.', enforcement: {
        mode: 'check', check: { kind: 'grep', pattern: 'FORBIDDEN' },
      } }],
    });
    const frozen = f.capsule.settlementContract.invariantPolicy?.rules.find(rule => rule.id === 'TASK-EXPORT');
    expect(frozen).toMatchObject({ taskId: 'alpha', source: { kind: 'design' }, effect: 'blocking' });
    const tip = await f.land('alpha');
    const failed = await f.settle(['alpha'], 'task-policy', f.critic(tip));
    expect(failed.data).toMatchObject({ outcome: 'corrective-capsule',
      findings: expect.arrayContaining([expect.objectContaining({ message: expect.stringContaining('TASK-EXPORT failed') })]) });
  }, 180000);

  /** Settlement holds an incomplete audit and completes after the reviewer submits the audit result. */
  it('TwoCallFeature_AuditInvariantRequiresAReviewResult', async () => {
    const files = { 'team-invariants.md': reviewCatalog('TEAM-AUDIT', 'audit') };
    const f = await fixture(['alpha'], { files, config: catalogConfig() });
    const stage = f.capsule.graph.stages?.find(candidate => candidate.kind === 'critic');
    expect(stage?.kind === 'critic' ? stage.reviewContext.auditInvariantIds : undefined).toContain('TEAM-AUDIT');
    const tip = await f.land('alpha');

    const incomplete = await f.settle(['alpha'], 'incomplete-review', f.critic(tip, {}, 'TEAM-AUDIT'));
    expect(incomplete.data).toMatchObject({
      outcome: 'corrective-capsule',
      critic: { verdict: 'NEEDS_FIXES' },
      findings: expect.arrayContaining([expect.objectContaining({
        message: expect.stringContaining('TEAM-AUDIT'),
      })]),
    });
    expect(await f.phase()).toBe('review');

    const results = [{ id: 'TEAM-AUDIT', verdict: 'satisfied', quote: '+module.exports = 1;' }];
    const approvalDigest = contentDigest({ policyDigest: f.capsule.settlementContract.invariantPolicyApproval, tip, results });
    const complete = await f.settle([], 'complete-review', { ...f.critic(tip), invariantAudit: { approvalDigest, results } });
    expect(complete.data).toMatchObject({ outcome: 'settled', critic: { verdict: 'APPROVED' }, boundary: { tip } });
    expect(await f.phase()).toBe('completed');
  }, 180000);

  /**
   * The diff under review cannot turn the invariant leaf off. A pinned entry that the catalog no longer holds gives NEEDS_FIXES.
   * A config that differs from the pinned bytes, such as an advisory review enforcement, refuses the critic before its segment runs.
   */
  it('TwoCallFeature_DiffThatTurnsTheInvariantLeafOff_FailsClosed', async () => {
    const files = { 'team-invariants.md': reviewCatalog('TEAM-1') };
    const f = await fixture(['alpha'], { files, config: catalogConfig(), taskFiles: ['team-invariants.md'] });
    const tip = await f.land('alpha');
    const first = await f.settle(['alpha'], 'first', f.critic(tip, { high: 2 }));
    expect(first.data).toMatchObject({ outcome: 'corrective-capsule', critic: { verdict: 'NEEDS_FIXES' } });
    const edited = await f.commitOnIntegration('team-invariants.md', reviewCatalog('TEAM-1').replace('FORBIDDEN', 'module.exports'));
    const frozen = await f.settle([], 'same-id-drift', f.critic(edited));
    expect(frozen.success, JSON.stringify(frozen)).toBe(true);
    expect(frozen.data).toMatchObject({ outcome: 'settled', critic: { verdict: 'APPROVED' } });

    const h = await fixture(['alpha'], { files, config: catalogConfig() });
    const hTip = await h.land('alpha');
    await h.settle(['alpha'], 'first', h.critic(hTip, { high: 2 }));
    const removed = await h.commitOnIntegration('team-invariants.md', reviewCatalog('TEAM-2'));
    const second = await h.settle([], 'removed', h.critic(removed));
    expect(second.success, JSON.stringify(second)).toBe(true);
    expect(second.data).toMatchObject({ outcome: 'corrective-capsule', unresolved: [{ taskId: 'review', cause: 'critic-needs-fixes' }],
      critic: { verdict: 'NEEDS_FIXES', tip: removed } });
    expect(second.data).toMatchObject({ phaseMove: { kind: 'moved', from: 'review', to: 'delegate' } });
    expect(await h.phase()).toBe('delegate');

    const g = await fixture(['alpha'], { files, config: catalogConfig() });
    const gTip = await g.land('alpha');
    await g.settle(['alpha'], 'first', g.critic(gTip, { high: 2 }));
    const flipped = await g.commitOnIntegration('.remit.yml', catalogConfig({ enforcement: { review: 'advisory' } }));
    const refused = await g.settle([], 'advisory', g.critic(flipped));
    expect(refused).toMatchObject({ success: false, error: { code: 'CAPSULE_UNRESOLVED' } });
    expect(JSON.stringify(refused)).toContain('changed after prepare');
    expect(await g.phase()).toBe('review');
  }, 240000);

  /** A ref that moves during the suite gives a fresh attempt at the new tip, so the critic claim for the first tip is stale. */
  it('TwoCallFeature_MovedRef_MakesTheCriticStale', async () => {
    const f = await fixture(['alpha']);
    const tip = await f.land('alpha');
    await f.queue('commit');
    const result = await f.settle(['alpha'], 'moved', f.critic(tip));
    expect(result.success, JSON.stringify(result)).toBe(true);
    const tips = await f.suiteTips();
    expect(tips).toHaveLength(2);
    expect(result.data).toMatchObject({ acceptedTasks: ['alpha'], unresolved: [{ taskId: 'review', cause: 'critic-stale-tip' }] });
    expect(await f.phase()).toBe('review');
  }, 180000);

  /** The alternate config is ignored by Git and still part of the prepared config digest. */
  it('TwoCallFeature_ConfigChangedDuringIntegration_RefusesCritic', async () => {
    const f = await fixture(['alpha'], { files: { '.gitignore': '.remit.yaml\n' } });
    const tip = await f.land('alpha');
    await f.queue('config');
    const result = await f.settle(['alpha'], 'config-edited', f.critic(tip));

    expect(await f.suiteTips()).toEqual([tip]);
    expect(result, JSON.stringify(result)).toMatchObject({ success: false, error: { code: 'CAPSULE_UNRESOLVED' } });
    expect(JSON.stringify(result)).toContain('changed after prepare');
    expect(await f.phase()).toBe('delegate');
  }, 180000);
});
