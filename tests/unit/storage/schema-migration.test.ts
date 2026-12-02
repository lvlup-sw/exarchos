/**
 * A store from an older Remit is refused.
 * The test builds a database that already has an events table and a stamp other than the v3 stamp.
 * Open throws the one removal message.
 */

import { describe, it, expect, afterEach } from 'vitest';
import { Database } from 'bun:sqlite';
import { mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { SqliteBackend, OlderRemitStateError } from '../../../src/storage/sqlite-backend.js';
import { STORE_REMOVAL_MESSAGE } from '../../../src/storage/sqlite/schema.js';
import { rmrf } from '../../../tools/test-helpers/temp-dir.js';

describe('schema migration refusal', () => {
  const dirs: string[] = [];

  afterEach(() => {
    for (const dir of dirs.splice(0)) rmrf(dir);
  });

  /**
   * An events table with stamp 1 is an older store.
   * The open throws the removal message and does not add the v3 tables.
   */
  it('OlderStamp_RefusesWithTheRemovalMessage', () => {
    const dir = mkdtempSync(join(tmpdir(), 'schema-old-'));
    dirs.push(dir);
    const dbPath = join(dir, 'remit.db');
    const db = new Database(dbPath);
    db.exec(`
      CREATE TABLE events (
        streamId TEXT NOT NULL,
        sequence INTEGER NOT NULL,
        type TEXT NOT NULL,
        timestamp TEXT NOT NULL,
        data TEXT,
        PRIMARY KEY (streamId, sequence)
      );
      CREATE TABLE schema_version (
        version INTEGER PRIMARY KEY,
        appliedAt TEXT NOT NULL
      );
      INSERT INTO schema_version (version, appliedAt) VALUES (1, '2020-01-01T00:00:00.000Z');
    `);
    db.close();

    const backend = new SqliteBackend(dbPath);
    let thrown: unknown;
    try {
      backend.initialize();
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBeInstanceOf(OlderRemitStateError);
    expect(thrown).toMatchObject({ message: STORE_REMOVAL_MESSAGE });

    const check = new Database(dbPath, { readonly: true });
    const names = (check.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[]).map((row) => row.name);
    check.close();
    expect(names).not.toContain('streams');
  });
});
