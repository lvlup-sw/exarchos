/**
 * Proves that `npm publish` sends this package to npmjs.org.
 *
 * The test reads the registry that an npm dry run reports with isolated npm config.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { copyFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnAsync } from '../../tools/test-helpers/spawn.js';
import { makeTempDir, rmrf } from '../../tools/test-helpers/temp-dir.js';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const NPMJS = 'https://registry.npmjs.org/';

let scratch: string;

beforeAll(() => {
  scratch = makeTempDir('npm-publish-target-');
  copyFileSync(join(REPO_ROOT, 'package.json'), join(scratch, 'package.json'));
  writeFileSync(join(scratch, 'empty-user-npmrc'), '');
  writeFileSync(join(scratch, 'empty-global-npmrc'), '');
});

afterAll(() => {
  rmrf(scratch);
});

/** The registry a dry-run publish reports, with no lifecycle scripts and no ambient npm config. */
async function dryRunPublishTarget(): Promise<string | undefined> {
  const isWin = process.platform === 'win32';
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([key]) => !/^npm_config_/i.test(key)),
  );
  const run = await spawnAsync(
    isWin ? 'npm.cmd' : 'npm',
    [
      'publish',
      '--dry-run',
      '--ignore-scripts',
      '--offline',
      '--cache',
      join(scratch, 'npm-cache'),
      '--tag',
      'rc',
      '--userconfig',
      join(scratch, 'empty-user-npmrc'),
      '--globalconfig',
      join(scratch, 'empty-global-npmrc'),
    ],
    { cwd: scratch, env, timeout: 60_000, shell: isWin },
  );
  expect(run.status, `${String(run.error)}\n${run.stderr}`).toBe(0);
  return /Publishing to (\S+) with tag/.exec(`${run.stdout}\n${run.stderr}`)?.[1];
}

describe('npm publish target', () => {
  it('NpmPublish_WithoutRegistryCredentials_TargetsNpmjs', async () => {
    expect(await dryRunPublishTarget()).toBe(NPMJS);
  }, 90_000);
});
