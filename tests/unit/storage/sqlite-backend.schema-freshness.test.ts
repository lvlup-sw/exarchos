import { describe, it, expect, afterEach, vi } from 'vitest';
import { Database } from 'bun:sqlite';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { SqliteBackend, OlderRemitStateError, SCHEMA_VERSION } from '../../../src/storage/sqlite-backend.js';
import { SCHEMA_DDL, STORE_REMOVAL_MESSAGE } from '../../../src/storage/sqlite/schema.js';
import { rmrfAsync } from '../../../tools/test-helpers/temp-dir.js';

/**
 * A binary opens a fresh store from the DDL and accepts only the v3 stamp.
 * Any other stamp is refused with one message. The refused handle is closed.
 *
 * `stampSchemaVersion` rewrites the ledger through the live driver handle.
 */
describe('SqliteBackend schema-identity freshness (P05-04)', () => {
  const dirs: string[] = [];

  afterEach(async () => {
    await Promise.all(dirs.splice(0).map((d) => rmrfAsync(d)));
  });

  async function tempDbPath(prefix: string): Promise<string> {
    const dir = await mkdtemp(path.join(tmpdir(), prefix));
    dirs.push(dir);
    return path.join(dir, 'schema-freshness.db');
  }

  function stampSchemaVersion(backend: SqliteBackend, version: number): void {
    const db = (backend as unknown as { db: { exec(sql: string): void } }).db;
    db.exec('DELETE FROM schema_version');
    db.exec(
      `INSERT INTO schema_version (version, appliedAt) VALUES (${version}, '2024-01-01T00:00:00.000Z')`,
    );
  }

  it('FreshStore_OpensWithoutError', async () => {
    const dbPath = await tempDbPath('schema-fresh-');
    const backend = new SqliteBackend(dbPath);
    const interrupt = new Error('Interrupted before stamping the schema');
    const exec = Database.prototype.exec;
    const spy = vi.spyOn(Database.prototype, 'exec').mockImplementation(function (this: Database, sql) {
      const result = exec.call(this, sql);
      if (sql === SCHEMA_DDL) throw interrupt;
      return result;
    });
    try {
      expect(() => backend.initialize()).toThrow(interrupt);
    } finally {
      spy.mockRestore();
    }

    const observer = new Database(dbPath, { readonly: true });
    try {
      expect(observer.prepare("SELECT name FROM sqlite_master WHERE name IN ('events', 'schema_version')").all()).toEqual([]);
    } finally {
      observer.close();
    }
    try {
      expect(() => backend.initialize()).not.toThrow();
    } finally {
      backend.close();
    }
  });

  /** The first `initialize()` stamps `SCHEMA_VERSION` in the ledger. */
  it('EqualSchemaStore_Reopens_WithoutError', async () => {
    const dbPath = await tempDbPath('schema-equal-');
    const first = new SqliteBackend(dbPath);
    first.initialize();
    first.close();

    const reopened = new SqliteBackend(dbPath);
    expect(() => reopened.initialize()).not.toThrow();
    reopened.close();
  });

  /** A fresh store has the v3 tables and no outbox. */
  it('FreshStore_HasV3DdlAndNoOutbox', async () => {
    const dbPath = await tempDbPath('schema-ddl-');
    const backend = new SqliteBackend(dbPath);
    backend.initialize();
    const db = new Database(dbPath, { readonly: true });
    try {
      const names = (db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[]).map((row) => row.name);
      expect(names).toContain('streams');
      expect(names).toContain('events');
      expect(names).not.toContain('outbox');
      const columns = db.prepare('PRAGMA table_info(events)').all() as { name: string }[];
      expect(columns).toContainEqual(expect.objectContaining({ name: 'writer_epoch' }));
      expect(db.prepare('SELECT version FROM schema_version').get()).toEqual({ version: SCHEMA_VERSION });
    } finally {
      db.close();
      backend.close();
    }
  });

  /**
   * The guard closes the refused handle, so the file stays unlocked. The backend
   * refuses a second open in the same way.
   */
  it('NewerSchemaStore_Refused_WithTypedError', async () => {
    const dbPath = await tempDbPath('schema-newer-');
    const first = new SqliteBackend(dbPath);
    first.initialize();
    stampSchemaVersion(first, SCHEMA_VERSION + 1);
    first.close();

    const reopened = new SqliteBackend(dbPath);
    let caught: unknown;
    try {
      reopened.initialize();
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(OlderRemitStateError);
    const typed = caught as OlderRemitStateError;
    expect(typed.code).toBe('STORE_REMOVAL');
    expect(typed.message).toBe(STORE_REMOVAL_MESSAGE);
    const retry = new SqliteBackend(dbPath);
    expect(() => retry.initialize()).toThrow(OlderRemitStateError);
  });
});
