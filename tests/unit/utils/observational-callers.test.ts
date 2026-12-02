// @oracle-sources: real git rev-parse run outside the PATH shim, the PATH shim invocation log and observable marker files
/**
 * The observational callers read Git only through the constrained reader with the process-wide Git path.
 * The standalone test host runs its approved leg in the local executor and reads Git only through that path.
 * A failed mock-boundary diff read fails closed. The repository key walk starts no Git process.
 * A PATH Git shim logs every plain Git start and then runs the real Git, so the fixtures stay real.
 */

import { afterEach, describe, expect, it } from 'vitest';
import { accessSync, constants, realpathSync } from 'node:fs';
import { chmod, mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join, resolve } from 'node:path';

import type { DispatchContext } from '../../../src/dispatch/core/dispatch.js';
import { EventStore } from '../../../src/events/store.js';
import type { ToolResult } from '../../../src/format.js';
import { handleOrchestrate } from '../../../src/verbs/composite.js';
import { resetMaterializerCache } from '../../../src/projections/views/tools.js';
import { standaloneTestHost } from '../../../src/verbs/verification/lifecycle-check.js';
import { deriveRepoKey, resetRepoKeyMemo } from '../../../src/utils/paths.js';
import { execFileAsync } from '../../../tools/test-helpers/spawn.js';
import { rmrfAsync } from '../../../tools/test-helpers/temp-dir.js';
import { runAsTrustedCaller, seedActivePhaseAttempt } from '../../../tools/test-helpers/trusted-context.js';
import { primeObservationalGitPath } from '../../../src/utils/git-tree.js';

/** The absolute real path of the Git executable on the test process PATH, read before any shim. */
function gitExecutable(): string {
  for (const directory of (process.env.PATH ?? '').split(delimiter)) {
    const candidate = resolve(directory, process.platform === 'win32' ? 'git.exe' : 'git');
    try { accessSync(candidate, constants.X_OK); return realpathSync(candidate); } catch {}
  }
  throw new Error('The fixture needs Git on PATH');
}

const GIT = gitExecutable();

const ORIGINAL_PATH = process.env.PATH;
const FEATURE = 'wf-observational-callers';

/** The fixture Git environment: no global or system configuration and a fixed identity. */
const GIT_ENV: NodeJS.ProcessEnv = {
  ...process.env, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_AUTHOR_NAME: 'Fixture', GIT_AUTHOR_EMAIL: 'fixture@example.invalid',
  GIT_COMMITTER_NAME: 'Fixture', GIT_COMMITTER_EMAIL: 'fixture@example.invalid',
};

/** Fixture Git through the absolute executable, so a shim never sees a fixture write. */
async function git(cwd: string, ...args: string[]): Promise<string> {
  return (await execFileAsync(GIT, ['-C', cwd, ...args], { env: GIT_ENV, timeout: 30_000 })).trim();
}

const cleanups: (() => Promise<void>)[] = [];

afterEach(async () => {
  process.env.PATH = ORIGINAL_PATH;
  resetRepoKeyMemo();
  resetMaterializerCache();
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

/** A fresh canonical temporary root that the teardown removes. */
async function tempRoot(prefix: string): Promise<string> {
  const root = realpathSync(await mkdtemp(join(tmpdir(), prefix)));
  cleanups.push(() => rmrfAsync(root));
  return root;
}

/** Write each file under `root`, with its directories. */
async function writeFiles(root: string, files: Readonly<Record<string, string>>): Promise<void> {
  for (const [name, text] of Object.entries(files)) {
    await mkdir(dirname(join(root, name)), { recursive: true });
    await writeFile(join(root, name), text);
  }
}

/** A main checkout on `main` with one base commit of `files`. */
async function repository(root: string, files: Readonly<Record<string, string>>): Promise<{ readonly main: string; readonly base: string }> {
  const main = join(root, 'main');
  await mkdir(main);
  await git(main, 'init', '-q', '-b', 'main');
  await writeFiles(main, files);
  await git(main, 'add', '-A');
  await git(main, 'commit', '-q', '-m', 'base');
  return { main, base: await git(main, 'rev-parse', 'HEAD') };
}

/** Commit `files` and the removal of `removed` in `checkout`, and return the new head. */
async function commitIn(checkout: string, message: string, files: Readonly<Record<string, string>>, removed: readonly string[] = []): Promise<string> {
  await writeFiles(checkout, files);
  for (const path of removed) await git(checkout, 'rm', '-q', path);
  await git(checkout, 'add', '-A');
  await git(checkout, 'commit', '-q', '-m', message);
  return git(checkout, 'rev-parse', 'HEAD');
}

/** A PATH shim that logs each plain Git start and runs the real Git. It goes first on PATH until the teardown. */
async function pathShim(root: string): Promise<() => Promise<string[]>> {
  const directory = join(root, 'shim');
  const log = join(root, 'shim.log');
  await mkdir(directory);
  await writeFile(join(directory, 'git'), `#!/bin/sh\nprintf '%s\\n' "$*" >> '${log}'\nexec '${GIT}' "$@"\n`);
  await chmod(join(directory, 'git'), 0o755);
  process.env.PATH = `${directory}${delimiter}${ORIGINAL_PATH ?? ''}`;
  return async () => {
    try { return (await readFile(log, 'utf8')).split('\n').filter(Boolean); } catch { return []; }
  };
}

/** A marker program that appends one line to `marker` each time something runs it. */
async function markerProgram(root: string): Promise<{ readonly program: string; readonly marker: string }> {
  const marker = join(root, 'marker.log');
  const program = join(root, 'marker.sh');
  await writeFile(program, `#!/bin/sh\necho "called $0 $*" >> '${marker}'\nexit 0\n`);
  await chmod(program, 0o755);
  return { program, marker };
}

/** A fresh event store with an active phase attempt of `stream`. A `checkout` names the repository of the workflow at its start. */
async function storeWith(stream: string, phase: string, checkout?: string): Promise<{ readonly stateDir: string; readonly store: EventStore }> {
  const stateDir = await tempRoot('observational-state-');
  const store = new EventStore(stateDir);
  await store.initialize();
  cleanups.push(async () => { store.close(); });
  await seedActivePhaseAttempt(store, stream, { phase, ...(checkout === undefined ? {} : { repoRoot: deriveRepoKey(checkout) }) });
  return { stateDir, store };
}

/** Run one orchestrate action through the composite action table as a trusted caller. */
function orchestrate(stateDir: string, store: EventStore, args: Record<string, unknown>, extra: Partial<DispatchContext> = {}): Promise<ToolResult> {
  return runAsTrustedCaller(stateDir, () => handleOrchestrate(args, { stateDir, eventStore: store, enableTelemetry: false, ...extra }));
}

/** The mock targets of a mock-boundary result. */
function mockTargets(result: ToolResult): string[] {
  const data = result.data as { findings?: { mockedTarget: string }[] } | undefined;
  return (data?.findings ?? []).map((finding) => finding.mockedTarget);
}

/** The key that real Git gives for `dir`, outside any shim: the common dir, or its parent when it is named `.git`. */
async function gitKey(dir: string): Promise<string> {
  try {
    const common = realpathSync(await git(dir, 'rev-parse', '--path-format=absolute', '--git-common-dir'));
    return common.endsWith('/.git') ? dirname(common) : common;
  } catch {
    return realpathSync(dir);
  }
}

/** The number of runs that the marker program recorded. */
async function markerRuns(marker: string): Promise<number> {
  try { return (await readFile(marker, 'utf8')).split('\n').filter(Boolean).length; } catch { return 0; }
}

describe('converted reads of the lifecycle and team routes', () => {
  /**
   * The standalone test host stores no record, so it reads no clean-tree listing and runs the test leg in a clean or a dirty tree.
   * A test leg that changes the checkout still gives its exit code. A directory that is not the root of its checkout refuses before any run.
   */
  it('StandaloneHost_ProcessGitPath_RunsInADirtyTreeAndRefusesANonRootDirectory', async ({ skip }) => {
    if (process.platform === 'win32') return skip();
    const root = await tempRoot('observational-listing-');
    const { program, marker } = await markerProgram(root);
    const { main } = await repository(root, { 'src/a.ts': 'export {};\n' });
    const writer = join(root, 'writer.sh');
    await writeFile(writer, `#!/bin/sh\necho "called $0 $*" >> '${marker}'\necho changed > '${join(main, 'written.txt')}'\nexit 4\n`);
    await chmod(writer, 0o755);
    const testHost = standaloneTestHost();
    primeObservationalGitPath(GIT);
    const shimCalls = await pathShim(root);

    const clean = await testHost.run(main, [program, 'test']);
    await writeFile(join(main, 'untracked.txt'), 'dirty\n');
    await writeFile(join(main, 'src', 'a.ts'), 'export const edited = 1;\n');
    const dirty = await testHost.run(main, [program, 'test']);
    const changing = await testHost.run(main, [writer, 'test']);
    const nested = await testHost.run(join(main, 'src'), [program, 'test']);
    await git(main, 'checkout', '--', 'src/a.ts');
    await git(main, 'clean', '-fdq');

    expect(clean).toMatchObject({ kind: 'exited', exitCode: 0 });
    expect(dirty).toMatchObject({ kind: 'exited', exitCode: 0 });
    expect(changing).toMatchObject({ kind: 'exited', exitCode: 4 });
    expect(nested).toMatchObject({ kind: 'refused', message: expect.stringContaining('not the root of its checkout') });
    expect(await markerRuns(marker)).toBe(3);
    expect(await shimCalls()).toHaveLength(0);
  });
});

/** A main checkout with a task branch that adds one test file with an unowned mock. */
async function convertedFixture(root: string): Promise<string> {
  const { main } = await repository(root, { 'package.json': '{}' });
  await git(main, 'checkout', '-q', '-b', 'task');
  await commitIn(main, 'task mock', { 'src/t.test.ts': "vi.mock('axios');\ntest('t', () => {});\n" });
  return main;
}

describe('the mock-boundary diff read', () => {
  /**
   * A failed mock-boundary read gives DIFF_ERROR and never zero findings.
   * A base named `HEAD`, a base that no ref names and a directory that no checkout holds refuse. The control with base `main` reports the task mock.
   */
  it('ConvertedCallers_FailedMockBoundaryRead_GivesDiffError', async () => {
    const root = await tempRoot('observational-converted-refused-');
    const main = await convertedFixture(root);
    const outside = join(root, 'outside');
    await mkdir(outside);
    const { stateDir, store } = await storeWith(FEATURE, 'review');
    const call = (repoRoot: string, baseBranch: string) =>
      orchestrate(stateDir, store, { action: 'check_mock_boundary', featureId: FEATURE, taskId: 'task', repoRoot, baseBranch });

    const control = await call(main, 'main');
    const refused = [await call(main, 'HEAD'), await call(main, 'no-such-branch'), await call(outside, 'main')];

    expect(mockTargets(control)).toEqual(['axios']);
    for (const result of refused) {
      expect(result.success, JSON.stringify(result)).toBe(false);
      expect(result.error?.code).toBe('DIFF_ERROR');
    }
  });
});

/** A main checkout with a subdirectory, a linked worktree with a subdirectory, a separate Git directory and a path outside Git. */
async function layouts(root: string) {
  const { main } = await repository(root, { 'src/a.ts': 'export {};\n' });
  const linked = join(root, 'linked');
  await git(main, 'worktree', 'add', '-q', '-b', 'linked', linked);
  const separate = join(root, 'separate');
  await mkdir(separate);
  await git(separate, 'init', '-q', '-b', 'main', `--separate-git-dir=${join(root, 'separate.git')}`);
  const outside = join(root, 'outside');
  await mkdir(outside);
  return { main, mainSub: join(main, 'src'), linked, linkedSub: join(linked, 'src'), separate, outside };
}

describe('process-free repository walks', () => {

  /** Each key under the PATH shim equals the key of real `git rev-parse --git-common-dir` outside the shim, and no Git process starts. */
  it('DeriveRepoKey_UnderPathShim_MatchesGitAtEveryLayout', async () => {
    const root = await tempRoot('observational-keys-');
    const dirs = await layouts(root);
    const expected = new Map<string, string>();
    for (const dir of Object.values(dirs)) expected.set(dir, await gitKey(dir));
    expect(expected.get(dirs.linkedSub)).toBe(realpathSync(dirs.main));
    const shimCalls = await pathShim(root);

    for (const [dir, key] of expected) {
      resetRepoKeyMemo();
      expect(deriveRepoKey(dir), dir).toBe(key);
    }
    expect(await shimCalls()).toHaveLength(0);
  });
});
