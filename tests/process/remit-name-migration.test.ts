import { chmod, copyFile, lstat, mkdir, readFile, realpath, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import Database from 'better-sqlite3';
import { expect, it } from 'vitest';
import { runCli } from '../helpers/cli-runner.js';
import { withHermeticEnv } from '../helpers/hermetic.js';

it('previews and retries the name migration and restores committed WAL data with its evidence', async () => {
  await withHermeticEnv(async ({ homeDir }) => {
    const legacy = path.join(homeDir, '.exarchos');
    const remit = path.join(homeDir, '.remit');
    const state = path.join(legacy, 'state');
    await mkdir(state, { recursive: true });
    const file = path.join(state, 'exarchos.db');
    const db = new Database(file);
    const run = async (args: string[], overrides: Record<string, string> = {}) => {
      const result = await runCli({
        args: ['doctor', '--migrate-name', ...args, '--json'],
        env: {
          HOME: homeDir, USERPROFILE: homeDir, WORKFLOW_STATE_DIR: '', XDG_STATE_HOME: '',
          REMIT_CACHE_DIR: '', REMIT_TASKS_DIR: '', REMIT_TEAMS_DIR: '', REMIT_INSTALL_STATE_DIR: '',
          ...overrides,
        },
      });
      return JSON.parse(result.stdout);
    };
    try {
      db.pragma('journal_mode = WAL');
      db.exec('CREATE TABLE proof (value TEXT); INSERT INTO proof VALUES (\'prior receipt\')');
      await writeFile(path.join(state, 'evidence.txt'), 'pinned bytes');
      await chmod(file, 0o600);
      expect((await run(['--dry-run'])).data.status).toBe('would-link');
      await expect(lstat(remit)).rejects.toMatchObject({ code: 'ENOENT' });
      expect((await run([], { WORKFLOW_STATE_DIR: path.join(homeDir, 'custom') })).data.status).toBe('explicit-paths');
      db.exec('BEGIN IMMEDIATE');
      expect((await run([])).success).toBe(false);
      db.exec('ROLLBACK');
      const first = (await run([])).data;
      expect(first.status).toBe('migrated');
      expect(await realpath(remit)).toBe(await realpath(legacy));
      expect((await run([])).data.status).toBe('already-migrated');
      const archived = path.join(first.backup, 'state', 'exarchos.db');
      const restore = path.join(homeDir, 'restored.db');
      await copyFile(archived, restore);
      const restored = new Database(restore, { readonly: true });
      try { expect(restored.prepare('SELECT value FROM proof').pluck().get()).toBe('prior receipt'); }
      finally { restored.close(); }
      expect(await readFile(path.join(first.backup, 'state', 'evidence.txt'), 'utf8')).toBe('pinned bytes');
      if (process.platform !== 'win32') expect((await stat(archived)).mode & 0o777).toBe(0o600);
    } finally { db.close(); }
  });
});
