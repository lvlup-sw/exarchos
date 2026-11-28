// @oracle-sources: real dispatch of the lifecycle and team actions, real Git worktrees, the local approved-check executor, real check children and marker files outside each checkout
/** Prove that the standalone test verb and the lifecycle legs run only in the local approved-check executor. */
import { mkdir, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { deriveMcpCallerIdentity, snapshotCallerAuthorization } from '../../src/dispatch/caller-identity.js';
import { mintDispatchContext, runWithDispatchContext } from '../../src/dispatch/dispatch-context.js';
import { EventStore } from '../../src/events/store.js';
import { handleRunTests } from '../../src/lifecycle/run-tests.js';
import { HostedAdequacyPending } from '../../src/verbs/gates/gate-runner.js';
import { runApprovedCheck, type CheckExecutor } from '../../src/verbs/verification/check-executor.js';
import { admitLifecycleLegs, standaloneTestHost, type LifecycleLeg } from '../../src/verbs/verification/lifecycle-check.js';
import { createInMemoryResolver } from '../../src/workflow/capabilities/resolver.js';
import { scopedRepository } from '../helpers/scoped-repository.js';
import { execFileAsync } from '../../tools/test-helpers/spawn.js';
import { makeTempDir, rmrfAsync } from '../../tools/test-helpers/temp-dir.js';

vi.mock('bun:sqlite', () => import('../../src/storage/__shims__/bun-sqlite-node.js'));

/** The capabilities of the trusted fixture caller. */
const CAPABILITIES = ['fs:read', 'fs:write', 'shell:exec', 'isolation:worktree', 'mcp:exarchos', 'admission:issue-gate-evidence'];

/** A trusted caller context with a fresh operation identity. */
function correlation() {
  return mintDispatchContext(undefined, snapshotCallerAuthorization(deriveMcpCallerIdentity({ sessionId: 'local-lifecycle-fixture' }),
    createInMemoryResolver(CAPABILITIES)));
}

/** A script that appends a marker outside the checkout, then runs its body. */
function markerScript(marker: string, body: string): string {
  return `require('node:fs').appendFileSync(${JSON.stringify(marker)}, 'ran\\n');\n${body}\n`;
}

/** The number of runs that a marker records. */
async function runsOf(marker: string): Promise<number> {
  return existsSync(marker) ? (await readFile(marker, 'utf8')).split('\n').filter(Boolean).length : 0;
}

/** The tracked and untracked changes of one checkout. */
async function status(checkout: string): Promise<string> {
  return execFileAsync('git', ['-C', checkout, 'status', '--porcelain']);
}

/** The test leg and the typecheck leg of the fixture configuration. */
const BOTH_LEGS: readonly LifecycleLeg[] = [{ kind: 'command', argv: ['node', 'test.cjs'] }, { kind: 'typecheck', argv: ['node', 'typecheck.cjs'] }];

/**
 * Build a repository on the integration branch, two task worktrees, a slow worktree and a worktree whose test program lies inside it.
 * Each check script appends a marker outside its checkout.
 */
async function lifecycleFixture() {
  const root = makeTempDir('1928-lifecycle-');
  const markers = join(root, 'markers');
  await mkdir(markers);
  const marker = (name: string) => join(markers, name);
  const repo = await scopedRepository({ integrationBranch: 'integration', files: {
    '.exarchos.yml': 'test: node test.cjs\ntypecheck: node typecheck.cjs\n',
    'test.cjs': markerScript(marker('main-test'), "process.stdout.write('tests ok\\n');"),
    'typecheck.cjs': markerScript(marker('main-typecheck'), "process.stdout.write('types ok\\n');"),
  } });
  const taskA = await repo.worktreeFor('a', { 'test.cjs': markerScript(marker('a-test'), "process.stdout.write('a ok\\n');") });
  const taskB = await repo.worktreeFor('b', { 'test.cjs': markerScript(marker('b-test'), "process.stderr.write('b red\\n'); process.exit(1);") });
  const slow = await repo.worktreeFor('slow', { 'test.cjs': markerScript(marker('slow-test'), 'setTimeout(() => {}, 60000);') });
  const inside = await repo.worktreeFor('inside', { '.exarchos.yml': 'test: ./inside.sh\n', 'inside.sh': `#!/bin/sh\necho ran >> '${marker('inside')}'\n` });
  const missing = await repo.worktreeFor('missing', { '.exarchos.yml': 'test: exarchos-fixture-missing-program\n' });
  const stateDir = join(root, 'state');
  const events = new EventStore(stateDir);
  await events.initialize();
  const runTests = async (cwd: string) => {
    const out: string[] = [];
    const err: string[] = [];
    const code = await handleRunTests([], { cwd, host: standaloneTestHost(), stdout: s => out.push(s), stderr: s => err.push(s) });
    return { code, out: out.join('\n'), err: err.join('\n') };
  };
  return {
    root, repo, taskA, taskB, slow, inside, missing, events, marker, runTests,
    async close() { events.close(); await rmrfAsync(root); await rmrfAsync(repo.root); },
  };
}

it.runIf(process.platform === 'linux')('LocalLifecycle_ApprovedOperationsRunInTheLocalExecutor', async () => {
  const f = await lifecycleFixture();
  try {
    const standalone = await f.runTests(f.repo.checkout);
    expect(standalone, JSON.stringify(standalone)).toMatchObject({ code: 0 });
    expect(standalone.out).toContain('tests ok');
    expect(await runsOf(f.marker('main-test'))).toBe(1);

  } finally { await f.close(); }
}, 400000);

it.runIf(process.platform === 'linux')('LocalLifecycle_StopAfterTestFailureTimeCapAndMissingProgram_GiveNoFalseVerdict', async () => {
  const f = await lifecycleFixture();
  try {
    const legs = await runWithDispatchContext(correlation(), async () => ({
      stopped: await admitLifecycleLegs({ eventStore: f.events, checkout: f.taskB, legs: BOTH_LEGS, stopAfterTestFailure: true }),
      both: await admitLifecycleLegs({ eventStore: f.events, checkout: f.taskB, legs: BOTH_LEGS }),
    }));
    expect(Array.isArray(legs.stopped) ? legs.stopped.map(leg => [leg.name, leg.run.exitCode]) : legs.stopped).toEqual([['test', 1]]);
    expect(Array.isArray(legs.both) ? legs.both.map(leg => [leg.name, leg.run.exitCode]) : legs.both).toEqual([['test', 1], ['typecheck', 0]]);
    expect(await runsOf(f.marker('main-typecheck'))).toBe(1);

    const capped: CheckExecutor = (request, body) => runApprovedCheck({ ...request, legTimeoutMs: 500 }, body);
    const slow = await runWithDispatchContext(correlation(), () =>
      admitLifecycleLegs({ eventStore: f.events, checkout: f.slow, legs: [{ kind: 'command', argv: ['node', 'test.cjs'] }], executor: capped })
        .catch((error: unknown) => error));
    expect(slow).toBeInstanceOf(HostedAdequacyPending);
    expect(String(slow)).toContain('time cap');
    expect(await runsOf(f.marker('slow-test'))).toBe(1);

    const missing = await f.runTests(f.missing);
    expect(missing.code).toBe(75);
    expect(missing.err).toContain('gave no result');
    expect(missing.err).not.toContain('Provision the verifier');
    for (const checkout of [f.taskB, f.slow, f.missing]) expect(await status(checkout)).toBe('');
  } finally { await f.close(); }
}, 400000);

