// @oracle-sources: the packaged remit binary on PATH, a PATH Git shim log, marker files, the state directory and the MCP tools/list reply
/**
 * Prove that an old group command is unknown before Git or configuration runs.
 * The packaged binary exits 1 with UNKNOWN_TOOL.
 * Stderr contains the words unknown command.
 * Git does not start. The configuration file does not run. The commands append no events.
 */
import { constants } from 'node:fs';
import { access, mkdir, readFile, realpath, writeFile } from 'node:fs/promises';
import Database from 'better-sqlite3';
import { delimiter, join, resolve } from 'node:path';
import { expect, it } from 'vitest';
import { runCli } from '../helpers/cli-runner.js';
import { makeTempDir, rmrfAsync } from '../../tools/test-helpers/temp-dir.js';

/** Old commands that the flat CLI does not recognize. Each argv must refuse before Git or configuration. */
const UNKNOWN_COMMANDS: readonly (readonly string[])[] = [
  ['orch', 'mutation-adequacy', '--feature-id', 'retired-mutation', '--base', 'main', '--json'],
  ['orchestrate', 'mutation-adequacy', '--feature-id', 'retired-mutation', '--json'],
  ['orch', 'create_pr', '--title', 't', '--body', 'b', '--base', 'main', '--head', 'feat/x', '--json'],
  ['orchestrate', 'merge_pr', '--pr-id', '42', '--strategy', 'squash', '--json'],
  ['orch', 'check_ci', '--pr-id', '42', '--json'],
  ['orchestrate', 'list_prs', '--state', 'open', '--json'],
  ['orch', 'setup_worktree', '--repo-root', '.', '--task-id', 'T1', '--json'],
  ['orchestrate', 'serialize_merge', '--feature-id', 'retired-mutation', '--source-branch', 'feat/x', '--json'],
  ['merge-orchestrate', '--feature-id', 'retired-mutation', '--source-branch', 'feat/x', '--target-branch', 'main', '--strategy', 'squash', '--json'],
  ['check_static_analysis', '--feature-id', 'retired-check', '--json'],
  ['execute_intent', '--feature-id', 'retired-check', '--json'],
  ['check_plan_coverage', '--json'],
  ['prepare_delegation', '--json'],
  ['reconcile_state', '--json'],
  ['wf', 'init', '--feature-id', 'retired-writer', '--json'],
  ['workflow', 'status', '--feature-id', 'retired-writer', '--json'],
  ['event', 'append', '--json'],
  ['ev', 'query', '--json'],
  ['view', 'telemetry', '--json'],
  ['vw', 'provenance', '--json'],
  ['sync', 'now', '--json'],
  ['sy', 'now', '--json'],
];

/** The same commands with no JSON flag. Stdout stays empty and stderr names the unknown command. */
const PLAIN_COMMANDS: readonly (readonly string[])[] = [
  ['orch', 'mutation-adequacy', '--unknown-flag'],
  ['orchestrate', 'create_issue', '--unknown-flag'],
  ['merge-orchestrate', '--unknown-flag'],
  ['wf', 'append', '--unknown-flag'],
  ['execute_intent', '--unknown-flag'],
];

/** Refusal codes the flat CLI does not emit for an unknown command. */
const RETIRED_CODES = [
  'MUTATION_TESTING_RETIRED',
  'PROVIDER_WRITE_RETIRED',
  'PROVIDER_READ_RETIRED',
  'ACTION_RETIRED',
] as const;

/** Resolve one executable from the PATH of the test process, before any shim directory goes first. */
async function onPath(name: string): Promise<string> {
  for (const directory of (process.env.PATH ?? '').split(delimiter)) {
    const candidate = resolve(directory, name);
    try { await access(candidate, constants.X_OK); return await realpath(candidate); } catch {}
  }
  throw new Error(`The fixture requires ${name} on PATH`);
}

/** True when a path exists. */
async function exists(path: string): Promise<boolean> {
  try { await access(path); return true; } catch { return false; }
}

/**
 * A scratch HOME, an empty state directory, a PATH Git shim that logs each call, and a checkout whose configuration runs marker scripts.
 * `cli` runs the packaged binary in the checkout.
 */
async function retiredFixture() {
  const root = makeTempDir('1928-retired-actions-');
  const home = join(root, 'home');
  const stateDir = join(root, 'state');
  const shim = join(root, 'shim');
  const markers = join(root, 'markers');
  const checkout = join(root, 'checkout');
  for (const directory of [home, stateDir, shim, markers, checkout]) await mkdir(directory, { mode: 0o700 });
  const gitLog = join(root, 'git.log');
  await writeFile(join(shim, 'git'), `#!/bin/sh\necho "$@" >> ${JSON.stringify(gitLog)}\nexit 1\n`, { mode: 0o700 });
  const marker = (name: string) => join(markers, name);
  await writeFile(join(checkout, 'remit.config.js'), `import { writeFileSync } from 'node:fs';\nwriteFileSync(${JSON.stringify(marker('config'))}, 'ran');\nexport default {};\n`);
  await writeFile(join(checkout, '.remit.yml'), 'mutation: node mutate.cjs\n');
  await writeFile(join(checkout, 'mutate.cjs'), `require('node:fs').writeFileSync(${JSON.stringify(marker('mutation'))}, 'ran');\n`);
  const binary = await onPath('remit');
  const shimmedPath = `${shim}${delimiter}${process.env.PATH ?? ''}`;
  const env: Record<string, string> = {
    HOME: home, USERPROFILE: home, WORKFLOW_STATE_DIR: stateDir, REMIT_STATE_DIR: stateDir, REMIT_TELEMETRY: 'false', PATH: shimmedPath,
  };
  const cli = (args: string[]) => runCli({ command: binary, args, cwd: checkout, env, timeout: 60_000 });
  const gitCalls = async () => (await exists(gitLog) ? (await readFile(gitLog, 'utf8')).split('\n').filter(line => line.length > 0) : []);
  return { root, stateDir, cli, gitCalls, marker, async close() { await rmrfAsync(root); } };
}

it.runIf(process.platform === 'linux')('RetiredAction_PackagedCli_RefusesBeforeStateConfigurationOrProcess', async () => {
  const f = await retiredFixture();
  try {
    for (const args of UNKNOWN_COMMANDS) {
      const refused = await f.cli([...args]);
      const label = args.join(' ');
      expect(refused.exitCode, `${label} ${refused.stderr}`).toBe(1);
      expect(refused.stderr, label).toContain('unknown command');
      for (const code of RETIRED_CODES) expect(refused.stderr, label).not.toContain(code);
      expect(JSON.parse(refused.stdout), label).toMatchObject({
        success: false,
        error: { code: 'UNKNOWN_TOOL', message: expect.stringContaining('unknown command') },
      });
    }
    for (const args of PLAIN_COMMANDS) {
      const refused = await f.cli([...args]);
      const label = args.join(' ');
      expect(refused.exitCode, `${label} ${refused.stderr}`).toBe(1);
      expect(refused.stdout, label).toBe('');
      expect(refused.stderr, label).toContain('unknown command');
      expect(refused.stderr, label).toContain('UNKNOWN_TOOL');
      for (const code of RETIRED_CODES) expect(refused.stderr, label).not.toContain(code);
    }
    const database = new Database(join(f.stateDir, 'remit.db'), { readonly: true });
    try {
      expect(database.prepare('SELECT COUNT(*) AS n FROM events').get()).toEqual({ n: 0 });
    } finally {
      database.close();
    }
    expect(await f.gitCalls()).toEqual([]);
    expect(await exists(f.marker('config'))).toBe(false);
    expect(await exists(f.marker('mutation'))).toBe(false);

    const live = await f.cli(['read_prepared_capsule', '--json']);
    const liveEnvelope = JSON.parse(live.stdout) as { error?: { code?: string } };
    expect(RETIRED_CODES).not.toContain(liveEnvelope.error?.code);
  } finally {
    await f.close();
  }
}, 300_000);
