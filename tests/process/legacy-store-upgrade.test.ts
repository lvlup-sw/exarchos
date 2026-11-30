import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import Database from 'better-sqlite3';
import { describe, expect, it, vi } from 'vitest';
import { RunBundleStore } from '../../src/events/bundle/run-bundle-store.js';
import { runCli } from '../helpers/cli-runner.js';
import { withHermeticEnv, type HermeticEnv } from '../helpers/hermetic.js';
import { storedRows } from '../helpers/replay/stored-rows.js';
import { seedWorkflowStart, withSeedStore } from '../helpers/seed-workflow.js';

vi.mock('bun:sqlite', () => import('../../src/storage/__shims__/bun-sqlite-node.js'));

const FEATURE = 'legacy-upgrade-feature';

function stores(env: HermeticEnv) {
  return {
    legacy: path.join(env.homeDir, '.claude', 'workflow-state'),
    canonical: path.join(env.homeDir, '.exarchos', 'state'),
  };
}

async function seed(dir: string, featureId: string): Promise<void> {
  await mkdir(dir, { recursive: true });
  await withSeedStore(dir, async (store) => {
    await seedWorkflowStart(store, featureId, { workflowType: 'feature' });
  });
}

async function cli(env: HermeticEnv, args: string[], stateDir = '') {
  const result = await runCli({
    args: [...args, '--json'],
    cwd: env.gitDir,
    env: {
      HOME: env.homeDir,
      USERPROFILE: env.homeDir,
      XDG_STATE_HOME: '',
      CLAUDE_PLUGIN_ROOT: '/old/plugin',
      WORKFLOW_STATE_DIR: stateDir,
      EXARCHOS_ALLOW_STORE_DIVERGENCE: '',
    },
  });
  return { ...result, envelope: JSON.parse(result.stdout) };
}

describe('legacy state upgrade through the packaged CLI', () => {
  it('moves the history and bundle store together, then safely retries and exports', async () => {
    await withHermeticEnv(async (env) => {
      const { legacy, canonical } = stores(env);
      await seed(legacy, FEATURE);
      await withSeedStore(legacy, async (store) => {
        await store.append(FEATURE, {
          type: 'subagent.tokens_used',
          data: { agentId: 'old-worker', outputTokens: 22 },
        });
      });
      const events = storedRows(legacy, FEATURE);
      expect(events).toMatchObject([{ type: 'workflow.started' }, { type: 'subagent.tokens_used' }]);
      const sidecar = `${FEATURE}.hook-events.jsonl`;
      await writeFile(path.join(legacy, sidecar), 'legacy sidecar bytes\n');
      const evidence = Buffer.from('legacy evidence');
      const digest = await RunBundleStore.forStateDir(legacy).put(evidence);

      const refused = await cli(env, ['describe', '-f', FEATURE]);
      expect(refused.envelope).toMatchObject({ success: false, error: { code: 'LEGACY_STORE_MIGRATION_REQUIRED' } });
      await expect(stat(canonical)).rejects.toMatchObject({ code: 'ENOENT' });

      const migration = await cli(env, ['doctor', '--migrate-store']);
      expect(migration.exitCode, migration.stdout).toBe(0);
      expect(migration.envelope).toMatchObject({ data: { status: 'migrated' } });
      expect(storedRows(canonical, FEATURE)).toEqual(events);
      await expect(RunBundleStore.forStateDir(canonical).resolve(digest)).resolves.toEqual(evidence);
      await expect(stat(legacy)).rejects.toMatchObject({ code: 'ENOENT' });

      const retry = await cli(env, ['doctor', '--migrate-store']);
      expect(retry.envelope).toMatchObject({ success: true, data: { status: 'no-legacy-store' } });
      expect(storedRows(canonical, FEATURE)).toEqual(events);

      const show = await cli(env, ['describe', '-f', FEATURE]);
      expect(show.envelope).toMatchObject({ success: true, data: { workflowExists: true, featureId: FEATURE } });
      const output = path.join(env.gitDir, 'history.zip');
      const exported = await cli(env, ['export', '-f', FEATURE, '-o', output]);
      expect(exported.exitCode, exported.stdout).toBe(0);
      expect((await readFile(output)).includes(Buffer.from('events.jsonl'))).toBe(true);
      expect(storedRows(canonical, FEATURE).slice(0, events.length)).toEqual(events);
      expect(await readFile(path.join(canonical, sidecar), 'utf8')).toBe('legacy sidecar bytes\n');
    });
  }, 30_000);

  it('refuses conflicting stores and respects an explicit override', async () => {
    await withHermeticEnv(async (env) => {
      const { legacy, canonical } = stores(env);
      await seed(legacy, FEATURE);
      await seed(canonical, 'canonical-feature');
      const legacyRows = storedRows(legacy, FEATURE);
      const canonicalRows = storedRows(canonical, 'canonical-feature');

      const refused = await cli(env, ['doctor', '--migrate-store']);
      expect(refused.envelope).toMatchObject({ success: false, error: { code: 'LEGACY_STORE_MIGRATION_REQUIRED' } });
      expect(storedRows(legacy, FEATURE)).toEqual(legacyRows);
      expect(storedRows(canonical, 'canonical-feature')).toEqual(canonicalRows);

      const explicit = await cli(env, ['doctor', '--migrate-store'], legacy);
      expect(explicit.envelope).toMatchObject({ success: true, data: { status: 'explicit-store' } });
      const show = await cli(env, ['describe', '-f', FEATURE], legacy);
      expect(show.envelope).toMatchObject({ success: true, data: { workflowExists: true } });
    });
  }, 30_000);

  it('uses the canonical path on a clean home under plugin environment variables', async () => {
    await withHermeticEnv(async (env) => {
      const { legacy, canonical } = stores(env);
      const report = await cli(env, ['doctor', '--migrate-store']);
      expect(report.envelope).toMatchObject({ success: true, data: { status: 'no-legacy-store' } });
      const show = await cli(env, ['describe', '-f', FEATURE]);
      expect(show.envelope).toMatchObject({ success: true, data: { workflowExists: false } });
      await expect(stat(path.join(canonical, 'exarchos.db'))).resolves.toBeDefined();
      await expect(stat(legacy)).rejects.toMatchObject({ code: 'ENOENT' });
    });
  }, 30_000);

  it('leaves an open legacy SQLite store in place', async () => {
    await withHermeticEnv(async (env) => {
      const { legacy, canonical } = stores(env);
      await seed(legacy, FEATURE);
      const database = new Database(path.join(legacy, 'exarchos.db'));
      try {
        database.exec('BEGIN IMMEDIATE');
        const migration = await cli(env, ['doctor', '--migrate-store']);
        expect(migration.envelope).toMatchObject({ success: false, error: { code: 'LEGACY_STORE_MIGRATION_REQUIRED' } });
        await expect(stat(canonical)).rejects.toMatchObject({ code: 'ENOENT' });
      } finally {
        database.close();
      }
      expect(storedRows(legacy, FEATURE)).toMatchObject([{ type: 'workflow.started' }]);
    });
  }, 30_000);
});
