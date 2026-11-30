/**
 * Integration tests for `tools/release/build-binary.ts`.
 * The suite builds the host binary into a sandbox, then runs that binary with `--version`.
 * The build takes about 30 seconds, and the 3-minute timeout allows for a cold bun cache.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { closeSync, copyFileSync, existsSync, openSync, readSync, statSync, readFileSync, writeFileSync, writeSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeRepoSandbox, type RepoSandbox } from '../../tools/test-helpers/repo-sandbox.js';

import { spawnAsync } from '../../tools/test-helpers/spawn.js';

/** Pure ESM does not define `__dirname`, so this file derives it from `import.meta.url`. */
const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const REPO_ROOT = resolve(__dirname, '../..');
const BUILD_SCRIPT = join(REPO_ROOT, 'tools', 'release', 'build-binary.ts');

/**
 * The build writes into an empty sandbox through `--outdir`, never into the
 * live `dist/bin` that other suites read (#2030). An empty directory also
 * means the binary found afterwards is the one this build made.
 */
let output: RepoSandbox | undefined;
let DIST_BIN_DIR = '';

function hostOs(): 'linux' | 'darwin' | 'windows' {
  if (process.platform === 'darwin') return 'darwin';
  if (process.platform === 'win32') return 'windows';
  return 'linux';
}

function hostArch(): 'x64' | 'arm64' {
  return process.arch === 'arm64' ? 'arm64' : 'x64';
}

function expectedBinaryPath(): string {
  const o = hostOs();
  const a = hostArch();
  const ext = o === 'windows' ? '.exe' : '';
  return join(DIST_BIN_DIR, `exarchos-${o}-${a}${ext}`);
}

describe('tools/release/build-binary.ts', () => {
  let builtBinary: string;

  beforeAll(async () => {
    output = await makeRepoSandbox({ prefix: 'build-binary' });
    DIST_BIN_DIR = output.path('dist/bin');

    if (!existsSync(BUILD_SCRIPT)) {
      throw new Error(
        `build script missing: ${BUILD_SCRIPT}. ` +
          `Expected tools/release/build-binary.ts to exist.`,
      );
    }

    const result = await spawnAsync('bun', ['run', BUILD_SCRIPT, '--outdir', DIST_BIN_DIR], {
      cwd: REPO_ROOT,
      env: process.env,
      timeout: 180_000,
    });

    if (result.status !== 0) {
      throw new Error(
        `build-binary.ts exited with status=${result.status}\n` +
          `stdout:\n${result.stdout}\n` +
          `stderr:\n${result.stderr}`,
      );
    }

    builtBinary = expectedBinaryPath();
  }, 200_000);

  afterAll(() => {
    output?.remove();
  });

  /**
   * A size of zero shows a build that failed without an error.
   * Windows gives the mode bits a different meaning, so the owner-executable check runs on POSIX only.
   */
  it('BuildBinary_HostTarget_ProducesExecutable', () => {
    expect(existsSync(builtBinary)).toBe(true);

    const st = statSync(builtBinary);
    expect(st.isFile()).toBe(true);

    expect(st.size).toBeGreaterThan(0);

    if (hostOs() !== 'windows') {
      expect(st.mode & 0o100).toBeGreaterThan(0);
    }
  });

  it('reads skill resources offline and requires explicit verified Testgen installation', async () => {
    const home = output!.path('home');
    const state = output!.path('state');
    const binaryOptions = { env: { ...process.env, HOME: home, USERPROFILE: home, EXARCHOS_STATE_DIR: state } };
    const invoke = (args: string[]) => spawnAsync(builtBinary, args, binaryOptions);
    const reference = await invoke(['skills', 'get', 'test-campaign', 'references/generation.md']);
    expect(reference.status).toBe(0);
    expect(reference.stdout).toBe(readFileSync(join(
      REPO_ROOT, 'rendered/skills/standard/test-campaign/references/generation.md',
    ), 'utf8'));
    const shared = await invoke(['skills', 'get', '_shared', 'references/verification.md']);
    expect(shared.status).toBe(0);
    expect(shared.stdout).toBe(readFileSync(join(REPO_ROOT, 'content/_shared/references/verification.md'), 'utf8'));
    expect((await invoke(['skills', 'list'])).stdout).not.toContain('_shared');
    expect((await invoke(['skills', 'get', 'test-campaign', '../plan/SKILL.md'])).status).toBe(2);

    const missing = await invoke(['testgen', 'describe', '--json']);
    expect(missing.status).toBe(3);
    expect(missing.stderr).toContain('exarchos testgen get');
    expect(existsSync(home)).toBe(false);
    const badHelper = output!.path('incorrect-helper');
    writeFileSync(badHelper, 'incorrect bytes');
    const refused = await invoke(['testgen', 'get', '--from', badHelper]);
    expect(refused.status).toBe(1);
    expect(refused.stderr).toContain('does not match');
    const suffix = hostOs() === 'windows' ? '.exe' : '';
    const helper = output!.path(`dist/bin-testgen/testgen-${hostOs()}-${hostArch()}${suffix}`);
    copyFileSync(helper, badHelper);
    const damaged = openSync(badHelper, 'r+');
    try {
      const first = Buffer.alloc(1);
      readSync(damaged, first, 0, 1, 0);
      first[0] = first[0]! ^ 0xff;
      writeSync(damaged, first, 0, 1, 0);
    } finally {
      closeSync(damaged);
    }
    expect((await invoke(['testgen', 'get', '--from', badHelper])).status).toBe(1);
    const optedIn = await invoke(['testgen', 'get', '--from', helper]);
    expect(optedIn.status).toBe(0);
    expect((await invoke(['testgen', 'get'])).stdout).toBe(optedIn.stdout);
    const description = await invoke(['testgen', 'describe', '--json']);
    expect(description.status).toBe(0);
    expect(JSON.parse(description.stdout).capabilities.frameworks).toContainEqual({ framework: 'vitest', version: '3.2.7' });
    expect(existsSync(state)).toBe(false);
  }, 30_000);

  /**
   * The binary must exit 0 and print text that starts with a `N.N.N` version.
   * The test reads `package.json` but does not compare the output with that version.
   */
  it('BuildBinary_CompiledBinary_RespondsToVersionFlag', async () => {
    const pkgJson = JSON.parse(
      readFileSync(join(REPO_ROOT, 'package.json'), 'utf-8'),
    ) as { version: string };
    void pkgJson.version;

    const result = await spawnAsync(builtBinary, ['--version'], {
      timeout: 30_000,
    });

    expect(result.status).toBe(0);

    const stdout = result.stdout ?? '';
    expect(stdout.trim().length).toBeGreaterThan(0);
    expect(stdout).toMatch(/^\s*\d+\.\d+\.\d+/);
  });
});
