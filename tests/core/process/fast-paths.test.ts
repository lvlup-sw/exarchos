/**
 * Pins the output and exit code of each fast path of the compiled binary.
 *
 * Each test spawns the binary that `ensureBinaryBuilt` builds from this tree.
 * Version and local test execution still have their own entry points. Retired hook
 * invocations are rejected.
 * A scratch home isolates each verdict from local machine configuration.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { makeTempDir, rmrfAsync } from '../../../tools/test-helpers/temp-dir.js';
import { spawnAsync } from '../../../tools/test-helpers/spawn.js';
import { ensureBinaryBuilt, findRepoRoot } from './_helpers.js';

const REPO_ROOT = findRepoRoot(fileURLToPath(new URL('.', import.meta.url)));

let binaryPath: string;
let scratch: string;
let stateDir: string;
let home: string;

beforeAll(async () => {
  ({ binaryPath } = await ensureBinaryBuilt(REPO_ROOT));
  scratch = makeTempDir('fast-paths-');
  stateDir = join(scratch, 'state');
  home = join(scratch, 'home');
  mkdirSync(stateDir, { recursive: true });
  mkdirSync(home, { recursive: true });
}, 120_000);

afterAll(async () => {
  await rmrfAsync(scratch);
});

/** Runs the binary with an isolated state directory and home directory, and returns its exit code and output. */
async function run(args: string[], options: { input?: string; cwd?: string } = {}) {
  const result = await spawnAsync(binaryPath, args, {
    cwd: options.cwd ?? scratch,
    env: { ...process.env, WORKFLOW_STATE_DIR: stateDir, HOME: home, USERPROFILE: home },
    input: options.input ?? '',
    timeout: 30_000,
  });
  return { status: result.status, stdout: result.stdout.trim(), stderr: result.stderr };
}

/** The `version` field of the root `package.json`, which the build embeds in the binary. */
function packageVersion(): string {
  return (JSON.parse(readFileSync(join(REPO_ROOT, 'package.json'), 'utf8')) as { version: string }).version;
}

describe('fast paths of the compiled binary', () => {
  /** `--version`, `-V` and a bare `version` all print the package version. */
  it('VersionForms_CompiledBinary_PrintPackageVersion', async () => {
    for (const args of [['--version'], ['-V'], ['version']]) {
      const result = await run(args);
      expect(result.status, args.join(' ')).toBe(0);
      expect(result.stdout, args.join(' ')).toBe(packageVersion());
    }
  });

  it('RetiredHooks_CompiledBinary_RejectsInvocations', async () => {
    for (const command of ['session-start', 'session-end', 'subagent-stop', 'verify-worktree-boundary']) {
      const result = await run([command], { input: '{}' });
      expect(result.status, command).toBe(1);
      expect(result.stderr).toContain(`unknown command '${command}'`);
      expect(result.stdout).toBe('');
    }
  });

  /**
   * `run-tests` runs the resolved command in the local executor and exits with the child exit code.
   * A working directory that is not a checkout root refuses with exit 77.
   * A program that does not start gives no verdict with exit 75.
   * No outcome exits 78.
   */
  it('RunTests_ResolvedCommand_RunsLocallyAndKeepsExits77And75', async () => {
    const project = join(scratch, 'project');
    mkdirSync(project, { recursive: true });
    const marker = join(scratch, 'ran');
    writeFileSync(join(project, 'exit3.mjs'), `import { writeFileSync } from 'node:fs';\nwriteFileSync(${JSON.stringify(marker)}, 'ran');\nprocess.exit(3);\n`);
    writeFileSync(join(project, '.exarchos.yml'), 'test: node exit3.mjs\n');
    const env = { ...process.env, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null', GIT_AUTHOR_NAME: 'Fixture', GIT_AUTHOR_EMAIL: 'fixture@example.invalid',
      GIT_COMMITTER_NAME: 'Fixture', GIT_COMMITTER_EMAIL: 'fixture@example.invalid' };

    const unregistered = await run(['run-tests'], { cwd: project });
    expect(unregistered.status).toBe(77);
    expect(existsSync(marker)).toBe(false);

    const git = async (...args: string[]) => {
      const result = await spawnAsync('git', args, { cwd: project, env });
      expect(result.status, result.stdout + result.stderr).toBe(0);
    };
    await git('init', '-q', '-b', 'main');
    await git('config', 'core.autocrlf', 'false');
    await git('add', '.');
    await git('commit', '-q', '-m', 'fixture');
    const ran = await run(['run-tests'], { cwd: project });
    expect(ran.status, ran.stderr).toBe(3);
    expect(existsSync(marker)).toBe(true);

    writeFileSync(join(project, '.exarchos.yml'), 'test: exarchos-fixture-missing-program\n');
    await git('commit', '-q', '-am', 'a missing program');
    const missing = await run(['run-tests'], { cwd: project });
    expect(missing.status).toBe(75);
    expect(missing.stderr).not.toContain('Provision the verifier');
  });
});
