import { chmod, lstat, mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import Database from 'better-sqlite3';
import { expect, it } from 'vitest';
import { runCli } from '../helpers/cli-runner.js';
import { withHermeticEnv } from '../helpers/hermetic.js';

it('imports committed WAL data and evidence together and refuses an occupied destination', async () => {
  await withHermeticEnv(async ({ homeDir }) => {
    const source = path.join(homeDir, 'archive');
    const destination = path.join(homeDir, '.remit', 'state');
    await mkdir(source);
    const file = path.join(source, 'previous.db');
    const db = new Database(file);
    const run = async (...args: string[]) => {
      const result = await runCli({ args: ['doctor', '--import-store', file, ...args, '--json'],
        env: { HOME: homeDir, USERPROFILE: homeDir, WORKFLOW_STATE_DIR: '', XDG_STATE_HOME: '' } });
      return JSON.parse(result.stdout);
    };
    try {
      db.pragma('journal_mode = WAL');
      db.exec("CREATE TABLE events (streamId TEXT, sequence INTEGER, type TEXT); INSERT INTO events VALUES ('demo', 1, 'workflow.started')");
      await writeFile(path.join(source, 'evidence.txt'), 'pinned bytes');
      await chmod(file, 0o600);
      expect((await run('--dry-run')).data.status).toBe('would-import');
      await expect(lstat(destination)).rejects.toMatchObject({ code: 'ENOENT' });
      db.exec('BEGIN IMMEDIATE');
      expect((await run()).success).toBe(false);
      db.exec('ROLLBACK');
      expect((await run()).data.status).toBe('imported');
      expect((await run()).success).toBe(false);
      const imported = path.join(destination, 'remit.db');
      const restored = new Database(imported, { readonly: true });
      try { expect(restored.prepare('SELECT type FROM events').pluck().get()).toBe('workflow.started'); }
      finally { restored.close(); }
      expect(await readFile(path.join(destination, 'evidence.txt'), 'utf8')).toBe('pinned bytes');
      if (process.platform !== 'win32') expect((await stat(imported)).mode & 0o777).toBe(0o600);
    } finally { db.close(); }
  });
});
