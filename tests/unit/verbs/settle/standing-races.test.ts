// @oracle-sources: real Git ancestry, persisted SQLite operation claims and original run custody, independent dependency-position model
/** Whole-DAG settlement authenticates predecessors and retains original verification coordinates. */
import { PREPARE_COMPILER_VERSION } from '../../../../src/contract/capsule/compiler-version.js';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Database } from 'bun:sqlite';
import { ArtifactIdSchema } from '../../../../src/workflow/admission/types.js';
import { handlePrepare } from '../../../../src/verbs/prepare/handler.js';
import { PreparedCapsuleReceiptData } from '../../../../src/verbs/prepare/schemas.js';
import { RemitCapsuleV1Schema } from '../../../../src/contract/capsule/remit-capsule.js';
import { requestDigest } from '../../../../src/contract/request-context.js';
import { handleExecuteIntent } from '../../../../src/verbs/execute/executor.js';
import { decodeExecuteIntentBundle } from '../../../../src/verbs/execute/run-bundle.js';
import { IntentExecutedOutputSchema } from '../../../../src/verbs/execute/schemas.js';
import { loadPreparedCustody, selectPreparedAuthority } from '../../../../src/workflow/capsule/prepared-custody.js';
import { decodeSettlementBundle, encodeSettlementBundle } from '../../../../src/verbs/settle/settlement-bundle.js';
import { settlementClaimKey, verificationOperationId } from '../../../../src/verbs/settle/settlement-reads.js';
import { SettlementReceiptData } from '../../../../src/verbs/settle/schemas.js';
import { ACTION_HANDLERS } from '../../../../src/verbs/composite.js';
import { capsuleDigest, contentDigest } from '../../../../src/contract/capsule/capsule-digest.js';
import { encodePreparedBundle } from '../../../../src/contract/capsule/prepared-bundle.js';
import { readDesignRecord } from '../../../../src/workflow/design-record/read.js';
import { configDigestAt } from '../../../../src/verbs/prepare/prepare-scope.js';
import { handleSettle } from '../../../../src/verbs/settle/handler.js';
import { productionExecuteDeps } from '../../../../src/verbs/execute/executor.js';
import { resolveTaskStanding } from '../../../../src/verbs/settle/task-standing.js';
import { approvedProfileDigest, fixture as preparedFixture, prepared, task, textOf } from '../../../helpers/capsule/prepared-authority.js';
import { fixtureWiring } from '../../../unit/verbs/execute/fixtures.js';
import { EventStore } from '../../../../src/events/store.js';
import { observeRepository } from '../../../../src/utils/git-tree.js';
import { nodeTestProfile } from '../../../helpers/verification-profile.js';
import { scopedRepository } from '../../../helpers/scoped-repository.js';
import { makeTempDir, rmrfAsync } from '../../../../tools/test-helpers/temp-dir.js';
import { execFileAsync } from '../../../../tools/test-helpers/spawn.js';
import { runAsTrustedCaller, seedActivePhaseAttempt } from '../../../../tools/test-helpers/trusted-context.js';
import type { SettlementClaim } from '../../../../src/verbs/settle/adjudicate.js';

const closes: (() => Promise<void>)[] = [];
afterEach(async () => { vi.restoreAllMocks(); for (const close of closes.splice(0).reverse()) await close(); });
/** Git commands operate only on disposable linked fixture trees. */
async function git(tree: string, ...args: string[]) { return (await execFileAsync('git', ['-C', tree, ...args])).trim(); }

/** The independent model scans remaining authored tasks for satisfied predecessor predicates. */
function referenceOrder(tasks: readonly string[], edges: readonly { from: string; to: string }[]): string[] {
  const remaining = [...tasks]; const done: string[] = [];
  while (remaining.length > 0) {
    const next = remaining.findIndex(task => edges.filter(edge => edge.to === task).every(edge => done.includes(edge.from)));
    if (next < 0) throw new Error('Model cycle');
    const [task] = remaining.splice(next, 1); if (task === undefined) throw new Error('Missing model task');
    done.push(task);
  }
  return done;
}

/** Publishes an approved typed graph whose real task heads contain their direct predecessors. */
async function fixture(dependencies: Readonly<Record<string, readonly string[]>> = { a: [], b: [], c: ['a', 'b'], d: ['c'] }, compilerVersion: string = PREPARE_COMPILER_VERSION) {
  const stateDir = makeTempDir('standing-races-');
  const journal = join(stateDir, 'commands.jsonl');
  const command = `const fs=require('node:fs'),cp=require('node:child_process');fs.appendFileSync(${JSON.stringify(journal)},JSON.stringify({cwd:process.cwd(),args:process.argv.slice(2),head:cp.execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim()})+'\\n');process.exit(fs.existsSync('FAIL')?1:0);`;
  const repo = await scopedRepository({ integrationBranch: 'integration', files: { 'command.cjs': command } });
  closes.push(() => rmrfAsync(repo.root));
  const events = new EventStore(stateDir); await events.initialize();
  closes.push(async () => { events.close(); await rmrfAsync(stateDir); });
  const edges = Object.entries(dependencies).flatMap(([to, from]) => from.map(from => ({ from, to })));
  const trees = new Map<string, string>(); const heads = new Map<string, string>(); const forks = new Map<string, string>();
  for (const id of referenceOrder(Object.keys(dependencies), edges)) {
    const tree = await repo.worktreeFor(id); trees.set(id, tree);
    for (const parent of dependencies[id] ?? []) await git(tree, 'merge', '--no-edit', `task/${parent}`);
    forks.set(id, await git(tree, 'rev-parse', 'HEAD'));
    await repo.commitIn(id, { [`${id}.ts`]: `export const ${id} = true;\n` });
    heads.set(id, await git(tree, 'rev-parse', 'HEAD'));
  }
  for (const id of heads.keys()) await repo.land(id);
  const text = textOf(Object.entries(dependencies).map(([id, blockedBy]) => task(id, { blockedBy: [...blockedBy] })));
  const bundle = preparedFixture(text); const capsule = bundle.capsule;
  const read = readDesignRecord(Buffer.from(text), bundle.designRecord?.reference ?? 'plan.md');
  if (read.kind !== 'typed') throw new Error('Invalid typed fixture');
  const repository = await observeRepository(repo.checkout); if (repository.kind !== 'repository') throw new Error('Missing repository');
  const profile = nodeTestProfile();
  const cmd = (name: string) => ({ state: 'resolved' as const, argv: [process.execPath, 'command.cjs', name], source: 'config' as const });
  profile.staticAnalysis = { state: 'resolved', checks: [{ name: 'lint', command: cmd('static') }], source: 'config' };
  profile.integration.command = cmd('integration');
  profile.contract = { codegen: cmd('codegen'), typecheck: cmd('types'), diff: { ...cmd('diff'), argv: [...cmd('diff').argv, '@baseCommit@', '@headCommit@'] } };
  capsule.provenance.compilerVersion = compilerVersion;
  capsule.graph.tasks = read.snapshot.tasks.map(entry => ({ taskId: entry.id, title: entry.title, stepId: 'delegate',
    stage: { kind: 'task-batch', stepId: 'delegate' }, taskContext: { taskId: entry.id, title: entry.title,
      instructions: entry.instructions, files: [...entry.files], testFiles: [...entry.testFiles], acceptance: [...entry.acceptance],
      riskTier: entry.riskTier, boundaryTouching: entry.boundaryTouching, testLayer: entry.testLayer,
      blockedBy: [...entry.blockedBy], resultContractRef: entry.id,
      source: { reference: read.snapshot.reference, digest: read.snapshot.digest, span: { ...entry.span } },
      knowledgeSlice: { invariantIds: [], adrRefs: [], symbols: [], files: [] } } }));
  capsule.graph.dependencies = edges; capsule.graph.joins = Object.entries(dependencies).filter(([, parents]) => parents.length > 1)
    .map(([id, parents]) => ({ joinId: `join-${id}`, forTaskId: id, waitsFor: [...parents], mode: 'all' }));
  capsule.contracts.taskInputs = {};
  capsule.contracts.taskResults = Object.fromEntries(Object.entries(dependencies).map(([id, parents]) => [id,
    [{ name: 'worktreePath', type: 'string', required: true }, ...(parents.length ? [{ name: 'forkCommit', type: 'string', required: true }] : [])]]));
  capsule.settlementContract = { ...capsule.settlementContract, integration: { ref: 'refs/heads/integration' }, requiredResults: Object.keys(dependencies), skipPhases: [],
    verificationProfile: profile, verificationProfileApproval: contentDigest(profile), verificationMode: 'immutable-task-diff-v1',
    scope: { repository: repository.repository, checkout: repo.checkout, configDigest: await configDigestAt(repo.checkout) },
    taskVerification: Object.fromEntries(Object.keys(dependencies).map(id => [id, { riskTier: 'low', boundaryTouching: false, baseRef: 'main', baseCommit: repo.baseCommit }])) };
  await seedActivePhaseAttempt(events, capsule.identity.workflowId);
  await events.append(capsule.identity.workflowId, { type: 'workflow.transition', data: { from: 'plan-review', to: 'delegate' } });
  await events.append(capsule.identity.workflowId, { type: 'state.patched', data: {
    patch: { synthesis: { integrationBranch: 'integration' } },
  } });
  const digest = await events.bundleStore.put(encodePreparedBundle(bundle)); const initial = prepared(bundle);
  await events.append(capsule.identity.workflowId, { type: 'workflow.prepared', schemaVersion: '1.0', data: {
    ...initial.data, capsuleDigest: capsuleDigest(capsule), bundleRefs: [{ artifactId: 'run-bundle:prepared', digest }] } });
  const claim = (taskId: string): SettlementClaim => ({ taskId, fields: { worktreePath: trees.get(taskId),
    ...((dependencies[taskId]?.length ?? 0) > 0 ? { forkCommit: forks.get(taskId) } : {}) }, evidence: [] });
  const ctx = fixtureWiring(stateDir, events);
  const call = (claims: readonly SettlementClaim[], batchId = 'batch', handlers = ACTION_HANDLERS) => runAsTrustedCaller(stateDir, () => handleSettle({
    featureId: capsule.identity.workflowId, capsuleVersion: capsule.identity.capsuleVersion, batchId, claims }, stateDir, ctx,
    { execute: productionExecuteDeps(handlers, 'verb') }));
  const rows = () => events.query(capsule.identity.workflowId);
  const commands = async (): Promise<{cwd:string;args:string[];head:string}[]> => (await readFile(journal, 'utf8')).trim().split('\n').map(line => JSON.parse(line));
  const standing = async (taskId: string) => resolveTaskStanding({ streamId: capsule.identity.workflowId, taskId, rows: await rows(),
    bundles: events.bundleStore, lookupClaim: id => events.getAppender().ensureSqliteBackendSync().lookupOperationClaim(id) });
  return { text, stateDir, repo, events, bundle, capsule, trees, heads, forks, claim, ctx, call, rows, commands, standing };
}


/** Intercepts only the outer write after verification and before its transaction acquires the lock. */
function beforeCommit(f: Awaited<ReturnType<typeof fixture>>, change: (attempt: number) => Promise<void>) {
  const appender = f.events.getAppender(); const decide = appender.decideOnce.bind(appender);
  const resolve = f.events.bundleStore.resolve.bind(f.events.bundleStore);
  let committing = false; let attempts = 0;
  vi.spyOn(f.events.bundleStore, 'resolve').mockImplementation(async digest => {
    expect(committing).toBe(false); return resolve(digest);
  });
  vi.spyOn(appender, 'decideOnce').mockImplementation(async (id, digest, closure) => {
    if (!id.startsWith('settle:')) return decide(id, digest, closure);
    await change(++attempts);
    return decide(id, digest, tx => {
      committing = true;
      try { return closure(tx); } finally { committing = false; }
    });
  });
  return () => attempts;
}

/** Changes one selected row while its head and task-level judgement stay constant. */
async function changeMember(f: Awaited<ReturnType<typeof fixture>>, kind: string, tick: number) {
  const rows = await f.rows(); const row = rows.find(row => row.type === kind && (kind !== 'gate.executed' || row.data?.gateName === 'static-analysis'));
  if (row === undefined) throw new Error('Missing selected effect');
  const db = new Database(join(f.stateDir, 'remit.db'));
  try {
    const data = { ...row.data, fenceProbe: tick }; const payload = { ...row, data };
    db.exec('DROP TRIGGER IF EXISTS refuse_event_update');
    db.prepare('UPDATE events SET data=?,payload=? WHERE streamId=? AND sequence=?').run(JSON.stringify(data), JSON.stringify(payload), row.streamId, row.sequence);
  } finally { db.close(); }
}


/** Publishes a genuine new root segment and an actual accepting claim for a competing coordinator. */
async function competingAcceptance(f: Awaited<ReturnType<typeof fixture>>, taskId: string) {
  const prior = await f.standing(taskId); if (prior.kind !== 'accepted') throw new Error('Missing prior acceptance');
  const rows = await f.rows(); const selection = selectPreparedAuthority(rows, f.capsule.identity.workflowId);
  if (selection === undefined) throw new Error('Missing prepared authority');
  const authority = await loadPreparedCustody(selection, f.events.bundleStore);
  const original = decodeExecuteIntentBundle(await f.events.bundleStore.resolve(prior.proof.runBundle.digest));
  if (original.input === undefined) throw new Error('Missing original input');
  await f.repo.commitIn(taskId, { 'later.txt': 'new accepted root' });
  const head = await git(f.trees.get(taskId) ?? '', 'rev-parse', 'HEAD');
  const identity = { ...f.capsule.identity, batchId: 'competing' };
  const outer = settlementClaimKey(f.capsule.identity.workflowId, identity);
  const segment = verificationOperationId(outer, taskId);
  const claims = [f.claim(taskId)]; const digest = requestDigest({ streamId: f.capsule.identity.workflowId, identity, claims, deviations: [] });
  const coordinate = { ...prior.proof.coordinate, capsule: f.capsule.identity, observedHeadCommit: head };
  const args = { ...original.input.args, capsuleVersion: f.capsule.identity.capsuleVersion, coordinate };
  const profile = f.capsule.settlementContract.verificationProfile; if (profile === undefined) throw new Error('Missing pinned profile');
  const result = await runAsTrustedCaller(f.stateDir, () => handleExecuteIntent({ intent: 'task-completion', featureId: f.capsule.identity.workflowId,
    operationId: segment, args }, f.stateDir, { ...f.ctx, verificationProfile: { capsuleVersion: f.capsule.identity.capsuleVersion,
      profile } }, { ...productionExecuteDeps(ACTION_HANDLERS, 'verb'),
    verificationInput: { authority, round: 0, outerOperationId: outer, callerDigest: digest, batchId: identity.batchId, coordinate } }));
  expect(result.success, JSON.stringify(result)).toBe(true);
  const receipt = IntentExecutedOutputSchema.options[0].shape.data.parse(result.data); expect(receipt.outcome).toBe('committed');
  const oldOuter = f.events.getAppender().ensureSqliteBackendSync().lookupOperationClaim(prior.proof.outerOperationId);
  const oldReceipt = SettlementReceiptData.parse(oldOuter?.result);
  const ref = oldReceipt.bundleRefs?.[0]; if (ref === undefined) throw new Error('Missing outer custody');
  const oldBundle = decodeSettlementBundle(await f.events.bundleStore.resolve(ref.digest));
  const trace = { taskId, outcome: 'verified' as const, operationId: segment, bundleRefs: receipt.bundleRefs, treeCommit: head, coordinate };
  const bundle = { ...oldBundle, operationId: outer, requestDigest: digest, capsule: identity, claims, verification: [trace], acceptedTasks: [taskId] };
  const bundleRef = { artifactId: ArtifactIdSchema.parse(`run-bundle:settlement-adjudication:${identity.batchId}:${identity.capsuleVersion}`), digest: await f.events.bundleStore.put(encodeSettlementBundle(bundle)) };
  const oldRecord = rows.find(row => row.type === 'execution.settled' && row.data?.operationId === prior.proof.outerOperationId);
  await f.events.getAppender().decideOnce(outer, digest, tx => ({ streamId: f.capsule.identity.workflowId,
    events: [{ type: 'execution.settled', schemaVersion: '1.0', data: { ...oldRecord?.data, operationId: outer,
      workflowId: identity.workflowId, capsuleVersion: identity.capsuleVersion, definitionVersion: identity.definitionVersion,
      batchId: identity.batchId, requestDigest: digest, acceptedTasks: [taskId], bundleRefs: [bundleRef] } }],
    result: { ...oldReceipt, operationId: outer, capsule: identity, requestDigest: digest, acceptedTasks: [taskId], verification: [trace],
      tailSequence: tx.readStream(f.capsule.identity.workflowId).version + 1, bundleRefs: [bundleRef] } }));
  const current = await f.standing(taskId); expect(current.kind, JSON.stringify(current)).toBe('accepted');
  if (current.kind === 'accepted') expect(current.proof.headCommit).toBe(head);
}

/** Uses the public prepare handler with pinned local commands, then reuses its full compiled capsule. */
async function compiledFixture(dependencies: Readonly<Record<string, readonly string[]>>) {
  const f = await fixture(dependencies);
  const command = `${process.execPath} command.cjs`;
  await writeFile(join(f.repo.checkout, '.remit.yml'), JSON.stringify({ verification: { staticAnalysis: { lint: `${command} static` },
    integration: { command: `${command} integration` } }, contract: { codegen: `${command} codegen`, diff: `${command} diff @baseCommit@ @headCommit@` }, typecheck: `${command} types` }));
  await writeFile(join(f.repo.checkout, 'plan.md'), f.text);
  await git(f.repo.checkout, 'add', '.remit.yml', 'plan.md');
  await git(f.repo.checkout, 'commit', '-m', 'Pin approved fixture configuration and design');
  const prepare = () => runAsTrustedCaller(f.stateDir, () => handlePrepare({ featureId: f.capsule.identity.workflowId, repoRoot: f.repo.checkout,
    intent: { mode: 'compile', designRef: 'plan.md', approval: { decision: 'approved', verificationProfileDigest: approvedProfileDigest(f.repo.checkout), designDigest: createHash('sha256').update(f.text).digest('hex') } } },
    f.stateDir, f.ctx, { catalogInvariants: () => [] }));
  const result = await prepare(); expect(result.success, JSON.stringify(result)).toBe(true);
  const receipt = PreparedCapsuleReceiptData.parse(result.data); Object.assign(f.capsule, RemitCapsuleV1Schema.parse(receipt.capsule));
  return { ...f, prepare };
}

describe('standing transaction fences', () => {

  /** A newer accepted root cannot replace the original blocker inside a committed child input. */
  it('ConflictingBlockerHead_NoSubstitution', async () => {
    const f = await fixture({ a: [], b: ['a'] });
    expect((await f.call([f.claim('a')], 'first')).success).toBe(true);
    let injected = false;
    beforeCommit(f, async () => {
      if (injected) return; injected = true; await competingAcceptance(f, 'a');
    });
    const result = await f.call([f.claim('b')], 'child'); expect(result.success, JSON.stringify(result)).toBe(false);
    expect(result.error?.code).toBe('SEGMENT_INPUT_REFUSED');
    expect((await f.rows()).filter(row => row.type === 'execution.settled').map(row => row.data?.batchId)).toEqual(['first', 'competing']);
    expect((await f.commands()).filter(row => row.cwd === f.trees.get('b') && row.args[0] === 'static')).toHaveLength(1);
  });

});
