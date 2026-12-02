// @oracle-sources: ../../../../src/verbs/execute/executor.ts, real Git endpoint commits, probe-process source snapshots, persisted SQLite evidence and immutable input custody
/** Immutable leaf measurements retain the selected task delta, and an unbound coordinate command refuses. */
import { PREPARE_COMPILER_VERSION } from '../../../../src/contract/capsule/compiler-version.js';
import fc from 'fast-check';
import { resolveConfig } from '../../../../src/config/resolve.js';
import { readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ACTION_HANDLERS } from '../../../../src/verbs/composite.js';
import type { DispatchContext } from '../../../../src/dispatch/core/dispatch.js';
import { TaskVerificationCoordinateSchema } from '../../../../src/contract/capsule/remit-capsule.js';
import { capsuleDigest, contentDigest } from '../../../../src/contract/capsule/capsule-digest.js';
import { encodePreparedBundle } from '../../../../src/contract/capsule/prepared-bundle.js';
import { readDesignRecord } from '../../../../src/workflow/design-record/read.js';
import { configDigestAt } from '../../../../src/verbs/prepare/prepare-scope.js';
import { handleSettle } from '../../../../src/verbs/settle/handler.js';
import { productionExecuteDeps } from '../../../../src/verbs/execute/executor.js';
import { fixture as preparedFixture, prepared, task, textOf } from '../../../helpers/capsule/prepared-authority.js';
import { fixtureWiring } from '../../../unit/verbs/execute/fixtures.js';
import { EventStore } from '../../../../src/events/store.js';
import { observeRepository } from '../../../../src/utils/git-tree.js';
import { nodeTestProfile } from '../../../helpers/verification-profile.js';
import { scopedRepository } from '../../../helpers/scoped-repository.js';
import { profiledValidCapsule } from '../../../helpers/capsule/remit-capsule-fixtures.js';
import { makeTempDir, rmrfAsync } from '../../../../tools/test-helpers/temp-dir.js';
import { execFileAsync } from '../../../../tools/test-helpers/spawn.js';
import { deriveRepoKey } from '../../../../src/utils/paths.js';
import { runAsTrustedCaller, seedActivePhaseAttempt } from '../../../../tools/test-helpers/trusted-context.js';

const closes: (() => Promise<void>)[] = [];
afterEach(async () => { for (const close of closes.splice(0).reverse()) await close(); });

/** Executes fixture Git operations only in the isolated repository. */
async function git(tree: string, ...args: string[]) { return (await execFileAsync('git', ['-C', tree, ...args])).trim(); }

/** A probe runner that records the source bytes of each run. No leaf of the task segment runs it, so the journal stays absent. */
async function setup() {
  const stateDir = makeTempDir('coordinate-execution-');
  const journal = join(stateDir, 'probe.jsonl');
  const runner = `const fs=require('node:fs');const paths=process.argv.slice(2).filter(x=>x!=='--');const source=fs.readFileSync('src/value.cjs','utf8');const blocker=fs.existsSync('src/blocker.cjs')?fs.readFileSync('src/blocker.cjs','utf8'):null;fs.appendFileSync(${JSON.stringify(journal)},JSON.stringify({paths,source,blocker})+'\\n');let ok=true;for(const p of paths){const t=JSON.parse(fs.readFileSync(p,'utf8'));ok=ok&&source===t.source&&(t.blocker===undefined||blocker===t.blocker)}process.exit(ok?0:1);`;
  const repo = await scopedRepository({ integrationBranch: 'integration', files: { 'src/value.cjs': 'root', 'probe.cjs': runner } });
  closes.push(() => rmrfAsync(repo.root));
  const tree = await repo.worktreeFor('target');
  const events = new EventStore(stateDir); await events.initialize();
  closes.push(async () => { events.close(); await rmrfAsync(stateDir); });
  const identity = profiledValidCapsule().identity;
  await seedActivePhaseAttempt(events, identity.workflowId, { repoRoot: deriveRepoKey(tree) });
  const repository = await observeRepository(tree); if (repository.kind !== 'repository') throw new Error('Missing Git repository');
  const profile = nodeTestProfile();
  profile.tests.probe = { ...profile.tests.probe, command: { state: 'resolved', argv: [process.execPath, 'probe.cjs'], source: 'config' }, globs: ['**/*.test.json'], files: 'after-separator' };
  profile.tests.globs = { state: 'resolved', globs: ['**/*.test.json', '**/*.test.ts'], source: 'config' };
  const ctx: DispatchContext = { stateDir, eventStore: events, verificationProfile: { capsuleVersion: identity.capsuleVersion, profile } };
  const coordinate = async (base = repo.baseCommit, head?: string) => TaskVerificationCoordinateSchema.parse({ protocolVersion: '1', taskId: 'target', capsule: identity,
    repository: repository.repository, rootBaseCommit: repo.baseCommit, diffBaseCommit: base, observedHeadCommit: head ?? await git(tree, 'rev-parse', 'HEAD'), blockers: [] });
  const args = { featureId: identity.workflowId, taskId: 'target', repoRoot: tree, worktreePath: tree, baseBranch: 'main', branch: 'task/target', riskTier: 'medium', boundaryTouching: true };
  const call = (action: string, fields: Record<string, unknown>, context: DispatchContext = ctx) => runAsTrustedCaller(stateDir, () => {
    const handler = ACTION_HANDLERS[action]; if (handler === undefined) throw new Error('Missing real gate adapter');
    return handler({ ...args, ...fields }, stateDir, context);
  });
  const trusted = (selected: Awaited<ReturnType<typeof coordinate>>): DispatchContext => ({ ...ctx, verificationInput: { coordinate: selected, segmentOperationId: 'segment:fixture' } });
  const snapshots = async (): Promise<unknown[]> => (await readFile(journal, 'utf8')).trim().split('\n').map(line => JSON.parse(line));
  return { stateDir, journal, repo, tree, events, identity, ctx, coordinate, args, call, trusted, snapshots };
}

/** Publishes real approved custody and executes the canonical completion runbook. */
async function preparedRun() {
  const f = await setup();
  const commands = join(f.stateDir, 'commands.jsonl');
  const expected = join(f.stateDir, 'expected.json');
  const command = `const fs=require('node:fs'),cp=require('node:child_process');const expected=JSON.parse(fs.readFileSync(${JSON.stringify(expected)},'utf8'));const args=process.argv.slice(2);const head=cp.execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();fs.appendFileSync(${JSON.stringify(commands)},JSON.stringify(args)+'\\n');if(head!==expected.head)process.exit(6);if(args[0]==='diff'&&(args.length!==3||args[1]!==expected.base||args[2]!==expected.head))process.exit(7);if(args[0]==='dirty')fs.writeFileSync('DIRTY','changed');`;
  await f.repo.commitIn('target', { 'src/value.cjs': 'task', 'value.test.json': JSON.stringify({ source: 'task' }), 'commands.cjs': command });
  const selected = await f.coordinate();
  await writeFile(expected, JSON.stringify({base:f.repo.baseCommit,head:selected.observedHeadCommit}));
  const profile = f.ctx.verificationProfile!.profile;
  const cmd = (leg: string) => ({state:'resolved' as const, argv:[process.execPath,'commands.cjs',leg],source:'config' as const});
  profile.staticAnalysis={state:'resolved',checks:[{name:'lint',command:cmd('static')}],source:'config'};
  profile.integration.command=cmd('integration');
  profile.contract={codegen:cmd('codegen'),typecheck:cmd('typecheck'),diff:{...cmd('diff'),argv:[...cmd('diff').argv,'@baseCommit@','@headCommit@']}};
  const publish = async (approved = true, compilerVersion: string = PREPARE_COMPILER_VERSION) => {
    const text = textOf([task('target', { riskTier: 'medium', boundaryTouching: true })]);
    const bundle = preparedFixture(text); const capsule = bundle.capsule;
    const read = readDesignRecord(Buffer.from(text), bundle.designRecord?.reference ?? 'plan.md');
    if (read.kind !== 'typed') throw new Error('Invalid approved fixture');
    capsule.provenance.compilerVersion = compilerVersion;
    capsule.graph.tasks = read.snapshot.tasks.map(entry => ({ taskId: entry.id, title: entry.title, stepId: 'delegate',
      stage: { kind: 'task-batch', stepId: 'delegate' }, taskContext: {
        taskId: entry.id, title: entry.title, instructions: entry.instructions, files: [...entry.files], testFiles: [...entry.testFiles],
        acceptance: [...entry.acceptance], riskTier: entry.riskTier, boundaryTouching: entry.boundaryTouching, testLayer: entry.testLayer,
        blockedBy: [...entry.blockedBy], resultContractRef: entry.id,
        source: { reference: read.snapshot.reference, digest: read.snapshot.digest, span: { ...entry.span } },
        knowledgeSlice: { invariantIds: [], adrRefs: [], symbols: [], files: [] },
      } }));
    capsule.graph.dependencies = []; capsule.graph.joins = []; capsule.contracts.taskInputs = {};
    capsule.contracts.taskResults = { target: [{ name: 'worktreePath', type: 'string', required: true }] };
    capsule.settlementContract = { ...capsule.settlementContract, integration: { ref: 'refs/heads/integration' }, requiredResults: ['target'], skipPhases: [],
      verificationProfile: f.ctx.verificationProfile?.profile,
      ...(approved ? { verificationProfileApproval: contentDigest(f.ctx.verificationProfile?.profile) } : {}),
      verificationMode: 'immutable-task-diff-v1', scope: { repository: selected.repository, checkout: f.repo.checkout, configDigest: await configDigestAt(f.repo.checkout) },
      taskVerification: { target: { riskTier: 'medium', boundaryTouching: true, baseRef: 'main', baseCommit: f.repo.baseCommit } } };
    if (!approved) delete capsule.settlementContract.verificationProfileApproval;
    const digest = await f.events.bundleStore.put(encodePreparedBundle(bundle)); const initial = prepared(bundle);
    await f.events.append(capsule.identity.workflowId, { type: 'workflow.prepared', schemaVersion: '1.0', data: {
      ...initial.data, capsuleDigest: capsuleDigest(capsule), bundleRefs: [{ artifactId: 'run-bundle:prepared', digest }] } });

    return capsule;
  };
  const call = async (handlers = ACTION_HANDLERS, batchId = 'bound') => runAsTrustedCaller(f.stateDir, () => handleSettle({
    featureId:f.identity.workflowId,capsuleVersion:f.identity.capsuleVersion,batchId,
    claims:[{taskId:'target',fields:{worktreePath:f.tree},evidence:[]}]},f.stateDir,fixtureWiring(f.stateDir,f.events),
    {execute:productionExecuteDeps(handlers,'verb')}));
  return {...f, selected,profile,commands,publish,call};
}

describe('selected coordinate execution', () => {
  /** Real configured commands require the exact pair even after the moving base ref reaches the task head. */
  it('DriftTool_ConsumesExactCoordinate',async()=>{
    const f=await preparedRun();await f.publish();await git(f.tree,'update-ref','refs/heads/main',f.selected.observedHeadCommit);
    const result=await f.call();expect(result.success,JSON.stringify(result)).toBe(true);
    const rows=await f.events.query(f.identity.workflowId);
    expect(rows.filter(row=>row.type==='task.completed')).toHaveLength(1);
    const commands=(await readFile(f.commands,'utf8')).trim().split('\n').map(line=>JSON.parse(line));
    expect(commands).toContainEqual(['diff',f.repo.baseCommit,f.selected.observedHeadCommit]);
    expect(commands).toContainEqual(['static']);expect(existsSync(f.journal)).toBe(false);
    expect(await git(f.tree,'status','--porcelain')).toBe('');
  });

  /** Every missing or embedded token refuses before any configured command starts. */
  it('ResolvedUnboundCommand_Refuses',async()=>{
    const variants=[[],['@baseCommit@'],['@headCommit@'],['--base=@baseCommit@','@headCommit@'],['@baseCommit@','prefix@headCommit@']];
    await fc.assert(fc.asyncProperty(fc.boolean(),async(reverse)=>{
      for(const tokens of reverse?[...variants].reverse():variants){
        const f=await preparedRun();f.profile.contract.diff={state:'resolved',argv:[process.execPath,'commands.cjs','diff',...tokens],source:'config'};
        const result=await runAsTrustedCaller(f.stateDir,()=>ACTION_HANDLERS.check_contract_drift!({...f.args,coordinate:f.selected},f.stateDir,{...f.trusted(f.selected),projectConfig:resolveConfig({review:{gates:{'contract-drift':{D1:'warn'}}}})}));
        expect(result.error?.code).toBe('PROFILE_DIFF_COORDINATE_UNBOUND');expect(existsSync(f.commands)).toBe(false);
      }
    }),{numRuns:2,seed:8008});
  });

  /** Dirty provider output and a changed head after static analysis both prevent terminal completion. */
  it('HeadMovesBeforeCompletion_NoStanding',async()=>{
    for(const mode of ['dirty','head']){
      const f=await preparedRun();
      if(mode==='dirty')f.profile.staticAnalysis={state:'resolved',checks:[{name:'lint',command:{state:'resolved',argv:[process.execPath,'commands.cjs','dirty'],source:'config'}}],source:'config'};
      await f.publish();
      const handlers=mode==='dirty'?ACTION_HANDLERS:{...ACTION_HANDLERS,check_static_analysis:async(...args:Parameters<NonNullable<typeof ACTION_HANDLERS.check_static_analysis>>)=>{
        const result=await ACTION_HANDLERS.check_static_analysis!(...args);await git(f.tree,'commit','--allow-empty','-m','changed head');return result;
      }};
      await f.call(handlers);
      expect((await f.events.query(f.identity.workflowId)).filter(row=>row.type==='task.completed')).toEqual([]);
    }
  });

});
