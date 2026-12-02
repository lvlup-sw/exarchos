/**
 * Import of an older store is refused. There is no import migration.
 * The envelope code is STORE_REMOVAL and the message is one fixed sentence.
 * A fresh directory still opens.
 */
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import Database from 'better-sqlite3';
import { expect, it } from 'vitest';
import { runCli } from '../helpers/cli-runner.js';
import { withHermeticEnv } from '../helpers/hermetic.js';

const STORE_REMOVAL_MESSAGE = 'This state directory is from an older Remit. Remove it and start again.';

it('refuses an older store and does not import it into the canonical directory', async () => {
  await withHermeticEnv(async ({ homeDir }) => {
    const source = path.join(homeDir, 'archive');
    const destination = path.join(homeDir, '.remit', 'state');
    const fresh = path.join(homeDir, 'fresh');
    await mkdir(source);
    const file = path.join(source, 'remit.db');
    const db = new Database(file);
    db.exec("CREATE TABLE events (streamId TEXT, sequence INTEGER, type TEXT); INSERT INTO events VALUES ('demo', 1, 'workflow.started')");
    db.exec("CREATE TABLE schema_version (version INTEGER PRIMARY KEY, appliedAt TEXT); INSERT INTO schema_version VALUES (1, '2020-01-01')");
    db.close();
    await writeFile(path.join(source, 'evidence.txt'), 'pinned bytes');

    const env = { HOME: homeDir, USERPROFILE: homeDir, WORKFLOW_STATE_DIR: source, XDG_STATE_HOME: '' };
    const refused = await runCli({ args: ['inspect', '-f', 'demo', '--json'], env });
    expect(refused.exitCode, refused.stdout + refused.stderr).toBe(2);
    const envelope = JSON.parse(refused.stdout) as { success: boolean; error?: { code: string; message: string } };
    expect(envelope.success).toBe(false);
    expect(envelope.error).toEqual({ code: 'STORE_REMOVAL', message: STORE_REMOVAL_MESSAGE });
    await expect(stat(destination)).rejects.toMatchObject({ code: 'ENOENT' });
    expect(await readFile(path.join(source, 'evidence.txt'), 'utf8')).toBe('pinned bytes');
    const restored = new Database(file, { readonly: true });
    try {
      expect(restored.prepare('SELECT type FROM events').pluck().get()).toBe('workflow.started');
    } finally {
      restored.close();
    }

    await mkdir(fresh);
    const opened = await runCli({
      args: ['inspect', '-f', 'demo', '--json'],
      env: { ...env, WORKFLOW_STATE_DIR: fresh },
    });
    expect(opened.exitCode, opened.stdout).toBe(0);
    expect(JSON.parse(opened.stdout)).toMatchObject({ success: true, data: { workflowExists: false, featureId: 'demo' } });
  });
});
