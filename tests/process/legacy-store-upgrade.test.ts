/**
 * An older state directory is refused. There is no migration.
 * The envelope code is STORE_REMOVAL and the message is one fixed sentence.
 * A fresh directory still opens and receives the current stamp.
 */
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import Database from 'better-sqlite3';
import { describe, expect, it, vi } from 'vitest';
import { SCHEMA_VERSION } from '../../src/storage/sqlite/schema.js';
import { STORE_DB_FILENAME } from '../../src/utils/paths.js';
import { runCli } from '../helpers/cli-runner.js';
import { withHermeticEnv, type HermeticEnv } from '../helpers/hermetic.js';
import { storedRows } from '../helpers/replay/stored-rows.js';
import { seedWorkflowStart, withSeedStore } from '../helpers/seed-workflow.js';

vi.mock('bun:sqlite', () => import('../../src/storage/__shims__/bun-sqlite-node.js'));

const STORE_REMOVAL_MESSAGE = 'This state directory is from an older Remit. Remove it and start again.';
const FEATURE = 'legacy-upgrade-feature';

function stores(env: HermeticEnv) {
  return {
    legacy: path.join(env.homeDir, '.claude', 'workflow-state'),
    canonical: path.join(env.homeDir, '.remit', 'state'),
  };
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
      REMIT_ALLOW_STORE_DIVERGENCE: '',
    },
  });
  return { ...result, envelope: JSON.parse(result.stdout) as { success: boolean; error?: { code: string; message: string }; data?: unknown } };
}

/** Write a database whose schema stamp is not the current stamp. The file has one history row. */
function writeOlderStamp(dir: string): void {
  const database = new Database(path.join(dir, STORE_DB_FILENAME));
  database.exec(`
    CREATE TABLE events (streamId TEXT, sequence INTEGER, type TEXT, timestamp TEXT, payload TEXT);
    CREATE TABLE schema_version (version INTEGER PRIMARY KEY, appliedAt TEXT);
    INSERT INTO schema_version VALUES (1, '2020-01-01T00:00:00.000Z');
    INSERT INTO events VALUES ('${FEATURE}', 1, 'workflow.started', '2020-01-01T00:00:00.000Z', '{}');
  `);
  database.close();
}

function expectRemoval(result: Awaited<ReturnType<typeof cli>>): void {
  expect(result.exitCode, result.stdout + result.stderr).toBe(2);
  expect(result.envelope.success).toBe(false);
  expect(result.envelope.error).toEqual({ code: 'STORE_REMOVAL', message: STORE_REMOVAL_MESSAGE });
}

describe('older state directories through the packaged CLI', () => {
  it('refuses a database whose schema stamp is not current and leaves the file in place', async () => {
    await withHermeticEnv(async (env) => {
      const older = path.join(env.homeDir, 'older-stamp');
      await mkdir(older);
      writeOlderStamp(older);

      expectRemoval(await cli(env, ['inspect', '-f', FEATURE], older));
      expectRemoval(await cli(env, ['doctor'], older));
      const after = new Database(path.join(older, STORE_DB_FILENAME), { readonly: true });
      try {
        expect(after.prepare('SELECT MAX(version) AS version FROM schema_version').get()).toEqual({ version: 1 });
        expect(after.prepare('SELECT type FROM events WHERE streamId = ?').pluck().get(FEATURE)).toBe('workflow.started');
      } finally {
        after.close();
      }
      await expect(stat(stores(env).canonical)).rejects.toMatchObject({ code: 'ENOENT' });

      const database = new Database(path.join(older, STORE_DB_FILENAME));
      try {
        database.exec('BEGIN IMMEDIATE');
        database.prepare('SELECT type FROM events WHERE streamId = ?').get(FEATURE);
        expectRemoval(await cli(env, ['inspect', '-f', FEATURE], older));
        database.exec('ROLLBACK');
        expect(database.prepare('SELECT type FROM events WHERE streamId = ?').pluck().get(FEATURE)).toBe('workflow.started');
      } finally {
        database.close();
      }
    });
  }, 30_000);

  it('refuses an older layout file and does not open it as a store', async () => {
    await withHermeticEnv(async (env) => {
      const jsonlDir = path.join(env.homeDir, 'jsonl-store');
      const eventsDbDir = path.join(env.homeDir, 'events-db-store');
      await mkdir(jsonlDir);
      await mkdir(eventsDbDir);
      await writeFile(path.join(jsonlDir, `${FEATURE}.events.jsonl`), '{"type":"workflow.started"}\n');
      await writeFile(path.join(eventsDbDir, 'events.db'), 'older layout bytes');

      expectRemoval(await cli(env, ['inspect', '-f', FEATURE], jsonlDir));
      expectRemoval(await cli(env, ['inspect', '-f', FEATURE], eventsDbDir));
      expect(await readFile(path.join(jsonlDir, `${FEATURE}.events.jsonl`), 'utf8')).toBe('{"type":"workflow.started"}\n');
      expect(await readFile(path.join(eventsDbDir, 'events.db'), 'utf8')).toBe('older layout bytes');
      await expect(stat(path.join(jsonlDir, STORE_DB_FILENAME))).rejects.toMatchObject({ code: 'ENOENT' });
      await expect(stat(path.join(eventsDbDir, STORE_DB_FILENAME))).rejects.toMatchObject({ code: 'ENOENT' });
    });
  }, 30_000);

  it('refuses the legacy state directory and does not copy its history', async () => {
    await withHermeticEnv(async (env) => {
      const { legacy, canonical } = stores(env);
      await withSeedStore(legacy, async (store) => {
        await seedWorkflowStart(store, FEATURE, { workflowType: 'feature' });
      });
      const legacyRows = storedRows(legacy, FEATURE);
      expect(legacyRows).toMatchObject([{ type: 'workflow.started' }]);

      expectRemoval(await cli(env, ['inspect', '-f', FEATURE]));
      expect(storedRows(legacy, FEATURE)).toEqual(legacyRows);
      await expect(stat(canonical)).rejects.toMatchObject({ code: 'ENOENT' });
    });
  }, 30_000);

  it('opens a fresh store and reads a current stamp', async () => {
    await withHermeticEnv(async (env) => {
      const { legacy, canonical } = stores(env);
      const opened = await cli(env, ['inspect', '-f', FEATURE]);
      expect(opened.exitCode, opened.stdout).toBe(0);
      expect(opened.envelope).toMatchObject({ success: true, data: { workflowExists: false, featureId: FEATURE } });
      const database = new Database(path.join(canonical, STORE_DB_FILENAME), { readonly: true });
      try {
        expect(database.prepare('SELECT MAX(version) AS version FROM schema_version').get()).toEqual({ version: SCHEMA_VERSION });
      } finally {
        database.close();
      }

      await withSeedStore(canonical, async (store) => {
        await seedWorkflowStart(store, FEATURE, { workflowType: 'feature' });
      });
      const show = await cli(env, ['inspect', '-f', FEATURE]);
      expect(show.exitCode, show.stdout).toBe(0);
      expect(show.envelope).toMatchObject({ success: true, data: { workflowExists: true, featureId: FEATURE } });
      await expect(stat(legacy)).rejects.toMatchObject({ code: 'ENOENT' });
    });
  }, 30_000);
});
