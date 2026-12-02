// @oracle-sources: the home directory that a spawned node child reports, and the static import closure of the process setup file
/** The scratch home of spawned test children, and the import closure of the setup chain of the `process` project. */
import { afterEach, describe, expect, it } from 'vitest';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { mkdtemp } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

import { parseModuleSpecifiers } from '../../tools/test-helpers/module-specifier-parser.js';
import { rmrfAsync } from '../../tools/test-helpers/temp-dir.js';
import { PATH_BINARY_PREFLIGHT } from '../../vitest.config.js';
import { runCli } from './cli-runner.js';

/** The repository root of this test file. */
const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

/**
 * Every repository module that a file loads through relative imports, static or dynamic, with the file itself.
 * A `.js` specifier names the `.ts` source when that source exists. A data file such as JSON is not parsed.
 */
function relativeImportClosure(entry: string): Set<string> {
  const seen = new Set<string>();
  const pending = [entry];
  while (pending.length > 0) {
    const file = pending.pop();
    if (file === undefined || seen.has(file) || !/\.[cm]?[jt]s$/.test(file) || !existsSync(file)) continue;
    seen.add(file);
    for (const { specifier } of parseModuleSpecifiers(readFileSync(file, 'utf8'), file)) {
      if (!specifier.startsWith('.')) continue;
      const target = resolve(dirname(file), specifier);
      const source = target.replace(/\.js$/, '.ts');
      pending.push(existsSync(source) ? source : target);
    }
  }
  return seen;
}
const cleanups: (() => Promise<void>)[] = [];

afterEach(async () => { for (const cleanup of cleanups.splice(0).reverse()) await cleanup(); });

/** A fresh canonical temporary root that the teardown removes. */
async function tempRoot(prefix: string): Promise<string> {
  const root = realpathSync(await mkdtemp(join(tmpdir(), prefix)));
  cleanups.push(() => rmrfAsync(root));
  return root;
}

describe('the home directory of spawned test children', () => {
  /**
   * `runCli` gives each child a fresh scratch `HOME`, so no packaged process reads the real home.
   * A caller `HOME` wins.
   */
  it('HomeScrub_RunCli_GivesTheChildAScratchHome', async () => {
    const root = await tempRoot('observational-home-');
    const script = 'process.stdout.write(require("node:os").homedir())';

    const scrubbed = await runCli({ command: process.execPath, args: ['-e', script] });
    const chosen = await runCli({ command: process.execPath, args: ['-e', script], env: { HOME: root } });

    expect(scrubbed.stdout).not.toBe(homedir());
    expect(scrubbed.stdout).toContain('remit-cli-home-');
    expect(chosen.stdout).toBe(root);
  });

  /**
   * The setup file of the `process` project loads `runCli` before a test file mocks `bun:sqlite`.
   * Thus that setup chain loads no temp-dir helper and no storage module.
   * Otherwise the storage backend does not load in a process test that mocks it.
   */
  it('HomeScrub_ProcessSetupChain_LoadsNoTempDirHelperOrStorageModule', () => {
    const closure = [...relativeImportClosure(resolve(REPO_ROOT, PATH_BINARY_PREFLIGHT))]
      .map(file => relative(REPO_ROOT, file).split(sep).join('/'));

    expect(closure).toContain('tests/helpers/cli-runner.ts');
    expect(closure).not.toContain('tools/test-helpers/temp-dir.ts');
    expect(closure.filter(file => file.startsWith('src/storage/'))).toEqual([]);
  });
});
