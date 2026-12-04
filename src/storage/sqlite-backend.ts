/**
 * SqliteBackend: the SQLite implementation of `StorageBackend`.
 *
 * This file holds the storage behavior only. The wire types, the DDL, the
 * error family, and the driver predicates live beside it under `sqlite/`. This
 * module re-exports them, so the `./sqlite-backend.js` import path still works.
 */
import { Database, type Statement } from 'bun:sqlite';
import { realpathSync } from 'node:fs';
import { dirname, join, basename, resolve, relative, isAbsolute } from 'node:path';
import type { WorkflowEvent } from '../events/schemas.js';
import type { WorkflowState } from '../workflow/types.js';
import type { QueryFilters } from '../events/store.js';
import type {
  StorageBackend,
  ViewCacheEntry,
  WorkflowSummary,
  WorkflowSummaryFilter,
  StoredStateIdentity,
} from './backend.js';
import { deriveWorkflowStatus, matchesWorkflowSummaryFilter, matchesStoredStateIdentity, StoredStateIdentityConflictError } from './backend.js';
import { VersionConflictError } from './memory-backend.js';
import type { SnapshotRecord } from '../projections/snapshot-schema.js';
import { resolveMaxRecords } from './snapshot-retention.js';
import { storeLogger } from '../logger.js';
import { computeRowHash, GENESIS_ROW_HASH } from '../utils/row-hash.js';

import type {
  AtomicAppendEvent,
  PublicPersistedEventLike,
  AtomicDecideOnceDecision,
  AtomicDecideOnceOutcome,
} from './sqlite/wire-types.js';
import { SCHEMA_VERSION, SCHEMA_DDL } from './sqlite/schema.js';
import {
  readDesignUnitFoldPosition,
  readIncompleteDesignUnitFolds,
  readDesignUnitLinksTo,
  readDesignUnitLinksUnder,
  readDesignUnitRows,
  readDesignUnitStatesOfReference,
  replaceDesignUnitRows,
  searchDesignUnitText,
  syncDesignUnitText,
  writeDesignUnitFoldPosition,
  type CommittedRow,
  type DesignUnitFold,
  type DesignUnitFoldOfStream,
  type DesignUnitFoldPosition,
  type DesignUnitLinkOfStream,
  type DesignUnitRowSet,
  type DesignUnitStateOfStream,
  type DesignUnitTextHit,
} from './sqlite/design-unit-rows.js';
import type { Statements } from './sqlite/statements.js';
import type { EventChainRow } from './backend.js';
import {
  WORKFLOW_TYPE_EXPR,
  SQLITE_BUSY_RETRY_POLICY,
  DECIDE_ONCE_CLAIM_STREAM,
  SEGMENT_INPUT_CLAIM_STREAM,
} from './sqlite/constants.js';
import {
  SqliteBusyExhaustedError,
  SequenceGateConflictError,
  OperationDigestConflictError,
  SqliteImmediateUnsupportedError,
  SqliteCorruptError,
  OlderRemitStateError,
} from './sqlite/errors.js';
import type { SequenceRepair, SequenceRepairReport } from './sqlite/repair-types.js';
import { SEQUENCE_REPAIR_LOG_CAP } from './sqlite/repair-types.js';
import {
  hasImmediateTransaction,
  isSqliteBusy,
  isSqliteCorrupt,
  sleep,
} from './sqlite/driver-predicates.js';

export type {
  AtomicAppendEvent,
  PublicPersistedEventLike,
  AtomicDecideOnceDecision,
  AtomicDecideOnceOutcome,
  SequenceRepair,
  SequenceRepairReport,
};
export {
  SCHEMA_VERSION,
  SqliteBusyExhaustedError,
  SequenceGateConflictError,
  OperationDigestConflictError,
  SqliteImmediateUnsupportedError,
  SqliteCorruptError,
  OlderRemitStateError,
};

/** One event row with its index columns, ready for the chained insert. */
interface ChainedInsert {
  readonly sequence: number;
  readonly type: string;
  readonly timestamp: string;
  readonly data: string | null;
  readonly payload: string;
  readonly operationId?: string | undefined;
  readonly correlationId?: string | undefined;
  readonly causationId?: string | undefined;
}

/** The row hash of a selected row, or undefined when no row was selected. */
function rowHashOf(row: unknown): string | undefined {
  if (row === null || row === undefined) return undefined;
  if (typeof row !== 'object' || !('row_hash' in row) || typeof row.row_hash !== 'string') throw new Error('A stored event row has no row hash.');
  return row.row_hash;
}

/** One selected chain row in the backend shape. */
function chainRowOf(row: unknown): EventChainRow {
  if (typeof row !== 'object' || row === null || !('sequence' in row) || typeof row.sequence !== 'number'
    || !('row_hash' in row) || typeof row.row_hash !== 'string' || !('payload' in row)) {
    throw new Error('A stored event row does not have the chain columns.');
  }
  return { sequence: row.sequence, payload: typeof row.payload === 'string' ? row.payload : '', rowHash: row.row_hash };
}

/** Maps a row that the appender built to the chained insert shape. */
function toChainRow(event: AtomicAppendEvent): ChainedInsert {
  return {
    sequence: event.sequence,
    type: event.type,
    timestamp: event.timestamp,
    data: event.data !== undefined ? JSON.stringify(event.data) : null,
    payload: event.payload,
    operationId: event.operationId,
    correlationId: event.correlationId,
    causationId: event.causationId,
  };
}

/**
 * Tells whether a prepared statement has a `finalize()` method. A bun:sqlite
 * statement has it, and a better-sqlite3 statement does not, so the shared
 * `Statement` type cannot describe both.
 */
function hasFinalize(value: unknown): value is { finalize: () => void } {
  return (
    typeof value === 'object' &&
    value !== null &&
    'finalize' in value &&
    typeof value.finalize === 'function'
  );
}

/**
 * Returns the path in the form that the filesystem uses, to compare two paths
 * that can name one file differently.
 *
 * `resolve()` keeps aliases, such as an 8.3 short name and its long form, or a
 * symlink and its target. `closeOpenUnder` tests containment by prefix, so an
 * alias makes a contained handle look outside. That handle stays open, and
 * NTFS then refuses the unlink with `EBUSY`. For an absent file, the function
 * resolves the parent, because the alias is there. It never throws.
 */
function canonicalPath(p: string): string {
  try {
    return realpathSync.native(p);
  } catch {
    try {
      return join(realpathSync.native(dirname(p)), basename(p));
    } catch {
      return resolve(p);
    }
  }
}

/** The SQLite implementation of `StorageBackend`, on bun:sqlite in WAL mode. */
export class SqliteBackend implements StorageBackend {
  private db!: Database;
  private stmts!: Statements;

  /**
   * Whether {@link close} succeeded. A second `db.close()` throws on the
   * driver, so this flag makes `close()` idempotent.
   */
  private closed = false;

  /**
   * The backends with an open handle. A backend adds itself in
   * {@link initialize} and removes itself in {@link close}.
   * {@link closeOpenUnder} uses it to close a handle that a test never named,
   * because NTFS cannot delete a file with an open handle.
   */
  private static readonly openInstances = new Set<SqliteBackend>();

  /**
   * Closes every open backend whose database file is under `dir`. The `rmrf()`
   * test helper calls it before it removes a temp dir.
   */
  static closeOpenUnder(dir: string): void {
    const root = canonicalPath(dir);
    for (const backend of [...SqliteBackend.openInstances]) {
      const rel = relative(root, canonicalPath(backend.dbPath));
      if (rel === '' || (!rel.startsWith('..') && !isAbsolute(rel))) {
        backend.close();
      }
    }
  }

  /** The number of open backends, for leak checks. */
  static openHandleCount(): number {
    return SqliteBackend.openInstances.size;
  }

  /** The prepared statements of `queryEvents` and `queryEventsByType`, keyed by SQL text. */
  private queryStmtCache: Map<string, Statement> = new Map();

  /**
   * Counts the queries that filter on `operation_id`, `correlation_id`, or
   * `causation_id`, once for each query. A lost index still returns correct
   * rows through a full scan, so {@link getStats} exposes this counter to make
   * that regression visible.
   */
  private correlationFilteredQueries = 0;

  /**
   * Counts the {@link listWorkflowSummaries} calls that put the
   * `workflow_type` filter in the SQL WHERE and not in a JavaScript scan.
   * {@link getStats} exposes it, because both paths return the same rows.
   */
  private workflowTypePushdownQueries = 0;

  /**
   * The `PRAGMA synchronous` value. `'normal'`, the default, survives a
   * process crash, but an OS crash or a power loss can lose the last commits.
   * The crash-recovery design accepts that tail loss. `'full'` syncs each
   * commit to disk and survives a power loss, with lower throughput.
   */
  private readonly synchronous: 'normal' | 'full';

  constructor(
    private readonly dbPath: string,
    opts: { synchronous?: 'normal' | 'full' } = {},
  ) {
    if (
      opts.synchronous !== undefined &&
      opts.synchronous !== 'normal' &&
      opts.synchronous !== 'full'
    ) {
      throw new Error(
        `invalid storage.synchronous: ${String(opts.synchronous)} (expected 'normal' | 'full')`,
      );
    }
    this.synchronous = opts.synchronous ?? 'normal';
  }

  /**
   * Opens and prepares the database. A failed initialization releases its
   * connection so the caller can retry. A fresh file receives the DDL and the v3 stamp.
   *
   * If the file is corrupt, init closes the handle and throws
   * {@link SqliteCorruptError}. Init never rebuilds the file, because a rebuild
   * destroys the evidence of the fault.
   */
  initialize(): void {
    this.assertOpen();
    try {
      this.db = new Database(this.dbPath);
      SqliteBackend.openInstances.add(this);
      this.applyConnectionPragmas();
      this.assertImmediateSupported();
      this.acceptV3StoreOrRefuse();

      this.stmts = this.prepareStatements();

      this.repairSequenceHighWaterMarks();
    } catch (err) {
      if (err instanceof OlderRemitStateError) {
        this.close();
        throw err;
      }
      if (isSqliteCorrupt(err)) {
        this.close();
        throw new SqliteCorruptError(
          this.dbPath,
          err instanceof Error ? err : new Error(String(err)),
        );
      }
      this.releaseHandle();
      throw err;
    }
  }

  /** Refuse to open a handle on a backend whose {@link close} has run (#2026). */
  private assertOpen(): void {
    if (this.closed) {
      throw new Error(`SqliteBackend for ${this.dbPath} is closed; it does not open the file again`);
    }
  }

  /**
   * Finalizes every prepared statement and then closes the connection,
   * because bun:sqlite can refuse to close with live statements. The method
   * ignores a finalize error. `stmts` and `db` can be undefined after a
   * partial init.
   *
   * If `db.close()` fails, the OS handle stays open. The backend then stays
   * registered, so a later {@link closeOpenUnder} sweep tries again.
   */
  close(): void {
    if (this.closed) return;
    this.closed = this.releaseHandle();
  }

  /** Release a failed connection without closing the backend to a later initialization. */
  private releaseHandle(): boolean {
    if (!SqliteBackend.openInstances.has(this)) return true;
    const prepared = this.stmts === undefined ? [] : Object.values(this.stmts);
    for (const statement of [...prepared, ...this.queryStmtCache.values()]) {
      if (hasFinalize(statement)) {
        try {
          statement.finalize();
        } catch {
        }
      }
    }
    this.queryStmtCache.clear();
    try {
      this.db.close();
    } catch {
      return false;
    }
    SqliteBackend.openInstances.delete(this);
    return true;
  }

  /**
   * Sets busy_timeout, WAL, synchronous, and mmap_size, in that order.
   * `busy_timeout` comes first, because without a busy handler the WAL switch
   * fails at once with SQLITE_BUSY against a concurrent opener.
   *
   * BUSY recovery has two tiers. The 5-second `busy_timeout` absorbs short
   * contention in C. `SQLITE_BUSY_RETRY_POLICY` then retries in JavaScript,
   * where each retry is visible. Without the timeout, noise exhausts the
   * retries. Without the retries, a 5-second stall looks like a healthy write.
   */
  private applyConnectionPragmas(): void {
    this.db.exec('PRAGMA busy_timeout = 5000');
    this.db.exec('PRAGMA journal_mode = WAL');
    this.db.exec(
      `PRAGMA synchronous = ${this.synchronous === 'full' ? 'FULL' : 'NORMAL'}`,
    );
    this.db.exec('PRAGMA mmap_size = 268435456');
  }

  /**
   * Throws {@link SqliteImmediateUnsupportedError} when the driver has no
   * `transaction(fn).immediate()`. The sequence gate needs `BEGIN IMMEDIATE`,
   * and a deferred `BEGIN` is not a safe fallback.
   */
  private assertImmediateSupported(): void {
    if (!hasImmediateTransaction(this.db.transaction(() => {}))) {
      throw new SqliteImmediateUnsupportedError();
    }
  }

  /**
   * Checks the schema stamp in one snapshot. An older store can be refused while a writer holds a lock.
   * A database without either schema table is a fresh store.
   */
  private hasV3Stamp(): boolean {
    const table = this.db.prepare(
      "SELECT 1 AS present FROM sqlite_master WHERE type = 'table' AND name = ?",
    );
    const hasEvents = table.get('events') != null;
    const hasLedger = table.get('schema_version') != null;
    if (!hasEvents && !hasLedger) return false;

    const row = hasLedger
      ? this.db.prepare('SELECT MAX(version) AS version FROM schema_version').get() as { version: number | null }
      : undefined;
    if (row?.version !== SCHEMA_VERSION) throw new OlderRemitStateError(this.dbPath);
    return true;
  }

  /**
   * Refuses older stores before taking a write lock. The write transaction checks the
   * stamp again because another opener can initialize the database between the two transactions.
   */
  private acceptV3StoreOrRefuse(): void {
    this.db.transaction(() => this.hasV3Stamp())();

    const accept = this.db.transaction(() => {
      const existing = this.hasV3Stamp();
      this.db.exec(SCHEMA_DDL);
      if (!existing) {
        this.db.prepare('INSERT INTO schema_version (version, appliedAt) VALUES (?, ?)')
          .run(SCHEMA_VERSION, new Date().toISOString());
        const stamped = this.db.prepare('SELECT MAX(version) AS version FROM schema_version')
          .get() as { version: number | null };
        if (stamped?.version !== SCHEMA_VERSION) throw new OlderRemitStateError(this.dbPath);
      }
    });
    if (!hasImmediateTransaction(accept)) throw new SqliteImmediateUnsupportedError();
    accept.immediate();
  }

  /**
   * Prepares the fixed statements. `insertEvent` ignores a duplicate.
   * `insertEventStrict` and `insertIdempotencyClaim` raise on a collision, so
   * the transaction rolls back. `upsertSequenceMonotonic` serves the startup
   * repair only, and it can raise a gate but never lower it.
   */
  private prepareStatements(): Statements {
    return {
      insertEvent: this.db.prepare(
        'INSERT OR IGNORE INTO events (streamId, sequence, type, timestamp, data, payload, operation_id, correlation_id, causation_id, writer_epoch, row_hash) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 7, ?)',
      ),
      upsertSequence: this.db.prepare(
        'INSERT INTO sequences (streamId, sequence) VALUES (?, ?) ON CONFLICT(streamId) DO UPDATE SET sequence = excluded.sequence',
      ),
      upsertSequenceMonotonic: this.db.prepare(
        'INSERT INTO sequences (streamId, sequence) VALUES (?, ?) ON CONFLICT(streamId) DO UPDATE SET sequence = MAX(sequence, excluded.sequence)',
      ),
      selectSequence: this.db.prepare(
        'SELECT sequence FROM sequences WHERE streamId = ?',
      ),
      selectEvents: this.db.prepare(
        'SELECT streamId, sequence, type, timestamp, data, payload FROM events WHERE streamId = ? ORDER BY sequence',
      ),
      selectPreviousRowHash: this.db.prepare(
        'SELECT row_hash FROM events WHERE streamId = ? AND sequence < ? ORDER BY sequence DESC LIMIT 1',
      ),
      selectChain: this.db.prepare(
        'SELECT sequence, payload, row_hash FROM events WHERE streamId = ? ORDER BY sequence',
      ),
      getState: this.db.prepare(
        'SELECT state, version FROM workflow_state WHERE featureId = ?',
      ),
      upsertState: this.db.prepare(
        `INSERT INTO workflow_state (featureId, state, version, updatedAt) VALUES (?, ?, ?, ?)
         ON CONFLICT(featureId) DO UPDATE SET state = excluded.state, version = excluded.version, updatedAt = excluded.updatedAt`,
      ),
      selectAllStates: this.db.prepare(
        'SELECT featureId, state FROM workflow_state',
      ),
      getStateVersion: this.db.prepare(
        'SELECT version FROM workflow_state WHERE featureId = ?',
      ),
      getViewCache: this.db.prepare(
        'SELECT state, highWaterMark FROM view_cache WHERE streamId = ? AND viewName = ?',
      ),
      upsertViewCache: this.db.prepare(
        `INSERT INTO view_cache (streamId, viewName, state, highWaterMark, savedAt) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(streamId, viewName) DO UPDATE SET state = excluded.state, highWaterMark = excluded.highWaterMark, savedAt = excluded.savedAt`,
      ),
      insertSchemaVersion: this.db.prepare(
        'INSERT OR IGNORE INTO schema_version (version, appliedAt) VALUES (?, ?)',
      ),
      selectIdempotencyClaim: this.db.prepare(
        'SELECT eventIds, sequences, timestamps, events_json FROM idempotency_claims WHERE streamId = ? AND idempotencyKey = ?',
      ),
      insertIdempotencyClaim: this.db.prepare(
        'INSERT INTO idempotency_claims (streamId, idempotencyKey, eventIds, sequences, timestamps, events_json, claimedAt) VALUES (?, ?, ?, ?, ?, ?, ?)',
      ),
      insertEventStrict: this.db.prepare(
        'INSERT INTO events (streamId, sequence, type, timestamp, data, payload, operation_id, correlation_id, causation_id, writer_epoch, row_hash) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 7, ?)',
      ),
    };
  }

  /**
   * Inserts the event and sets the stream sequence in one transaction. The
   * payload JSON is the record, and the correlation columns only index it.
   */
  appendEvent(streamId: string, event: WorkflowEvent): void {
    if (streamId === SEGMENT_INPUT_CLAIM_STREAM) throw new Error('Reserved input binding namespace');
    const data = event.data ? JSON.stringify(event.data) : null;
    const payload = JSON.stringify(event);

    const insertFn = this.db.transaction(() => {
      this.insertChainedRows(this.stmts.insertEvent, streamId, [{
        sequence: event.sequence,
        type: event.type,
        timestamp: event.timestamp,
        data,
        payload,
        operationId: event.operationId,
        correlationId: event.correlationId,
        causationId: event.causationId,
      }]);
      this.stmts.upsertSequence.run(streamId, event.sequence);
    });

    insertFn();
  }

  /**
   * Inserts rows in sequence order and chains each row hash to the row before it.
   * It reads the previous hash once, inside the write transaction of the caller.
   */
  private insertChainedRows(statement: Statement, streamId: string, rows: readonly ChainedInsert[]): void {
    const first = rows[0];
    if (first === undefined) return;
    let previous = rowHashOf(this.stmts.selectPreviousRowHash.get(streamId, first.sequence)) ?? GENESIS_ROW_HASH;
    for (const row of rows) {
      const rowHash = computeRowHash(previous, row.payload);
      statement.run(
        streamId,
        row.sequence,
        row.type,
        row.timestamp,
        row.data,
        row.payload,
        row.operationId ?? null,
        row.correlationId ?? null,
        row.causationId ?? null,
        rowHash,
      );
      previous = rowHash;
    }
  }

  /** Reads the stored payload and row hash of every row of one stream, in sequence order. */
  readEventChain(streamId: string): EventChainRow[] {
    return this.stmts.selectChain.all(streamId).map(chainRowOf);
  }

  /**
   * Reads the events of a stream with optional filters. A correlation filter
   * uses its indexed column and counts once in `correlationFilteredQueries`.
   * Statements are cached by SQL text, so each filter shape gets its own entry.
   */
  queryEvents(streamId: string, filters?: QueryFilters): WorkflowEvent[] {
    const conditions: string[] = ['streamId = ?'];
    const params: unknown[] = [streamId];

    if (filters?.sinceSequence !== undefined) {
      conditions.push('sequence > ?');
      params.push(filters.sinceSequence);
    }

    if (filters?.type) {
      conditions.push('type = ?');
      params.push(filters.type);
    }

    if (filters?.since) {
      conditions.push('timestamp >= ?');
      params.push(filters.since);
    }

    if (filters?.until) {
      conditions.push('timestamp <= ?');
      params.push(filters.until);
    }

    if (
      filters?.operationId !== undefined ||
      filters?.correlationId !== undefined ||
      filters?.causationId !== undefined
    ) {
      this.correlationFilteredQueries++;
    }
    if (filters?.operationId !== undefined) {
      conditions.push('operation_id = ?');
      params.push(filters.operationId);
    }
    if (filters?.correlationId !== undefined) {
      conditions.push('correlation_id = ?');
      params.push(filters.correlationId);
    }
    if (filters?.causationId !== undefined) {
      conditions.push('causation_id = ?');
      params.push(filters.causationId);
    }

    let sql = `SELECT streamId, sequence, type, timestamp, data, payload FROM events WHERE ${conditions.join(' AND ')} ORDER BY sequence`;

    if (filters?.limit !== undefined && filters?.offset !== undefined) {
      sql += ` LIMIT ? OFFSET ?`;
      params.push(filters.limit, filters.offset);
    } else if (filters?.limit !== undefined) {
      sql += ` LIMIT ?`;
      params.push(filters.limit);
    } else if (filters?.offset !== undefined) {
      sql += ` LIMIT -1 OFFSET ?`;
      params.push(filters.offset);
    }

    let stmt = this.queryStmtCache.get(sql);
    if (!stmt) {
      stmt = this.db.prepare(sql);
      this.queryStmtCache.set(sql, stmt);
    }

    const rows = stmt.all(...params) as Array<{
      streamId: string;
      sequence: number;
      type: string;
      timestamp: string;
      data: string | null;
      payload: string | null;
    }>;

    return rows.map((row) => this.rowToEvent(row));
  }

  getSequence(streamId: string): number {
    const row = this.stmts.selectSequence.get(streamId) as { sequence: number } | undefined;
    return row ? row.sequence : 0;
  }

  /**
   * Returns `PRAGMA data_version`, the change token of the poll floor (see
   * {@link StorageBackend.dataVersion}). The value changes only when another
   * connection commits, and the caller compares two reads.
   *
   * The pragma runs inline and not as a kept statement. A kept statement can
   * pin a read snapshot that hides the foreign commit.
   */
  dataVersion(): number {
    const row = this.db.query('PRAGMA data_version').get() as
      | Record<string, number | string>
      | undefined;
    if (!row) return 0;
    const raw = row.data_version ?? row[''];
    const value = typeof raw === 'number' ? raw : Number(raw ?? 0);
    return Number.isFinite(value) ? value : 0;
  }

  listStreams(): string[] {
    const rows = this.db
      .prepare('SELECT DISTINCT streamId FROM sequences ORDER BY streamId')
      .all() as Array<{ streamId: string }>;
    return rows.map((row) => row.streamId);
  }

  /**
   * Returns the backend counters. The plain-number shape matches
   * `ViewMaterializer.getStats()`, so callers can combine the snapshots.
   */
  getStats(): { correlationFilteredQueries: number; workflowTypePushdownQueries: number } {
    return {
      correlationFilteredQueries: this.correlationFilteredQueries,
      workflowTypePushdownQueries: this.workflowTypePushdownQueries,
    };
  }

  /**
   * Reads the events of one type on the `streamPrefix` stream and on its
   * `<streamPrefix>/<segment>` descendants. The LIKE pattern needs a literal
   * `/` after the prefix, so a lookalike such as `<streamPrefix>-extra` never
   * matches. The other filters work as in `queryEvents`.
   */
  queryEventsByType(
    eventType: string,
    streamPrefix: string,
    filters?: QueryFilters,
  ): WorkflowEvent[] {
    const conditions: string[] = ['type = ?', "(streamId LIKE ? || '/%' OR streamId = ?)"];
    const params: unknown[] = [eventType, streamPrefix, streamPrefix];

    if (filters?.sinceSequence !== undefined) {
      conditions.push('sequence > ?');
      params.push(filters.sinceSequence);
    }
    if (filters?.since) {
      conditions.push('timestamp >= ?');
      params.push(filters.since);
    }
    if (filters?.until) {
      conditions.push('timestamp <= ?');
      params.push(filters.until);
    }
    if (
      filters?.operationId !== undefined ||
      filters?.correlationId !== undefined ||
      filters?.causationId !== undefined
    ) {
      this.correlationFilteredQueries++;
    }
    if (filters?.operationId !== undefined) {
      conditions.push('operation_id = ?');
      params.push(filters.operationId);
    }
    if (filters?.correlationId !== undefined) {
      conditions.push('correlation_id = ?');
      params.push(filters.correlationId);
    }
    if (filters?.causationId !== undefined) {
      conditions.push('causation_id = ?');
      params.push(filters.causationId);
    }

    let sql = `SELECT streamId, sequence, type, timestamp, data, payload FROM events WHERE ${conditions.join(' AND ')} ORDER BY timestamp, streamId, sequence`;

    if (filters?.limit !== undefined && filters?.offset !== undefined) {
      sql += ` LIMIT ? OFFSET ?`;
      params.push(filters.limit, filters.offset);
    } else if (filters?.limit !== undefined) {
      sql += ` LIMIT ?`;
      params.push(filters.limit);
    } else if (filters?.offset !== undefined) {
      sql += ` LIMIT -1 OFFSET ?`;
      params.push(filters.offset);
    }

    let stmt = this.queryStmtCache.get(sql);
    if (!stmt) {
      stmt = this.db.prepare(sql);
      this.queryStmtCache.set(sql, stmt);
    }

    const rows = stmt.all(...params) as Array<{
      streamId: string;
      sequence: number;
      type: string;
      timestamp: string;
      data: string | null;
      payload: string | null;
    }>;

    return rows.map((row) => this.rowToEvent(row));
  }

  /**
   * Returns the events stored under a `(streamId, idempotencyKey)` claim, or
   * `undefined`. The appender calls it before `BEGIN IMMEDIATE`, so a
   * cache-hit never takes the write lock.
   */
  lookupIdempotencyClaim(
    streamId: string,
    idempotencyKey: string,
  ):
    | {
        eventIds: string[];
        sequences: number[];
        timestamps: string[];
        events: PublicPersistedEventLike[];
      }
    | undefined {
    if (streamId === SEGMENT_INPUT_CLAIM_STREAM) throw new Error('Reserved input binding namespace');
    const row = this.stmts.selectIdempotencyClaim.get(streamId, idempotencyKey) as
      | { eventIds: string; sequences: string; timestamps: string; events_json: string }
      | undefined;
    if (!row) return undefined;
    return {
      eventIds: JSON.parse(row.eventIds) as string[],
      sequences: JSON.parse(row.sequences) as number[],
      timestamps: JSON.parse(row.timestamps) as string[],
      events: JSON.parse(row.events_json) as PublicPersistedEventLike[],
    };
  }

  /** Read opaque input custody without interpreting it as an event or terminal claim. */
  lookupSegmentInput(operationId: string): string | undefined {
    const row = this.stmts.selectIdempotencyClaim.get(SEGMENT_INPUT_CLAIM_STREAM, operationId);
    if (row === undefined || row === null) return undefined;
    if (typeof row !== 'object' || row === null || !('events_json' in row) || typeof row.events_json !== 'string'
      || !('eventIds' in row) || row.eventIds !== '[]' || !('sequences' in row) || row.sequences !== '[]'
      || !('timestamps' in row) || row.timestamps !== '[]') throw new Error('Invalid zero-row input binding');
    return row.events_json;
  }

  /** The validated producer publishes durable input bytes first. This transaction returns the immutable winner. */
  bindSegmentInput(operationId: string, payload: string): string {
    if (Buffer.byteLength(payload, 'utf8') > 4096) throw new Error('Input binding exceeds its storage bound');
    let winner: string | undefined;
    const transaction = this.db.transaction(() => {
      const existing = this.lookupSegmentInput(operationId);
      if (existing !== undefined) { winner = existing; return; }
      this.stmts.insertIdempotencyClaim.run(SEGMENT_INPUT_CLAIM_STREAM, operationId, '[]', '[]', '[]', payload, new Date().toISOString());
      winner = payload;
    });
    if (!hasImmediateTransaction(transaction)) throw new SqliteImmediateUnsupportedError();
    transaction.immediate();
    if (winner === undefined) throw new Error('Input publication produced no winner');
    return winner;
  }

  /**
   * Read a completed decideOnce claim by its globally unique operation ID.
   * The canonical result is deserialized at the storage boundary so callers
   * see the same value on the committing call and every later retry.
   */
  lookupOperationClaim<TResult = unknown>(
    operationId: string,
  ):
    | {
        streamId: string;
        requestDigest: string;
        result: TResult;
        eventIds: string[];
        sequences: number[];
        timestamps: string[];
      }
    | undefined {
    const row = this.stmts.selectIdempotencyClaim.get(
      DECIDE_ONCE_CLAIM_STREAM,
      operationId,
    ) as
      | {
          eventIds: string;
          sequences: string;
          timestamps: string;
          events_json: string;
        }
      | undefined;
    if (!row) return undefined;
    const envelope = JSON.parse(row.events_json) as {
      streamId: string;
      requestDigest: string;
      result: TResult;
    };
    return {
      streamId: envelope.streamId,
      requestDigest: envelope.requestDigest,
      result: envelope.result,
      eventIds: JSON.parse(row.eventIds) as string[],
      sequences: JSON.parse(row.sequences) as number[],
      timestamps: JSON.parse(row.timestamps) as string[],
    };
  }

  /**
   * Returns the sequence high-water mark of a stream, or 0 when the stream has
   * no `sequences` row. `allocateSequence` calls it inside the write
   * transaction. The appender also calls it outside a transaction, to find a
   * concurrent append after an empty decision.
   */
  readSequenceHighWaterMark(streamId: string): number {
    const row = this.stmts.selectSequence.get(streamId) as { sequence: number } | undefined;
    return row ? row.sequence : 0;
  }

  /**
   * Repairs the gate of each stream, its `sequences` row, against its durable
   * event tail. A gate below the tail makes the next append reuse a stored
   * sequence, so the repair raises it to the tail. A gate above the tail is a gap from a rolled-back or
   * pruned append. It stays, because sequences must stay monotonic.
   *
   * The SELECT and the upserts share one `BEGIN IMMEDIATE` transaction, so a
   * concurrent process cannot move the tail between them. The upsert is also
   * monotonic. Both cases log a warning, because a silent fix looks healthy.
   */
  private repairSequenceHighWaterMarks(): SequenceRepairReport {
    const divergenceQuery = this.db.prepare(
      `SELECT e.streamId AS streamId,
              MAX(e.sequence) AS tail,
              COALESCE(s.sequence, 0) AS gate
         FROM events e
         LEFT JOIN sequences s ON s.streamId = e.streamId
        GROUP BY e.streamId
       HAVING MAX(e.sequence) <> COALESCE(s.sequence, 0)`,
    );

    const repaired: SequenceRepair[] = [];
    const gaps: SequenceRepair[] = [];
    const repair = this.db.transaction(() => {
      const rows = divergenceQuery.all() as {
        streamId: string;
        tail: number;
        gate: number;
      }[];
      for (const row of rows) {
        (row.gate < row.tail ? repaired : gaps).push({
          streamId: row.streamId,
          gate: row.gate,
          tail: row.tail,
        });
      }
      for (const entry of repaired) {
        this.stmts.upsertSequenceMonotonic.run(entry.streamId, entry.tail);
      }
    });
    if (!hasImmediateTransaction(repair)) {
      throw new SqliteImmediateUnsupportedError();
    }
    repair.immediate();

    if (repaired.length > 0) {
      storeLogger.warn(
        {
          repaired: repaired.length,
          streams: repaired.slice(0, SEQUENCE_REPAIR_LOG_CAP),
          dbPath: this.dbPath,
        },
        'stream-version gate trailed the durable event tail; raised to the tail before serving traffic (EFF-001)',
      );
    }

    if (gaps.length > 0) {
      storeLogger.warn(
        {
          gaps: gaps.length,
          streams: gaps.slice(0, SEQUENCE_REPAIR_LOG_CAP),
          dbPath: this.dbPath,
        },
        'stream-version gate leads the durable event tail (rolled-back or pruned append); left monotonic, not lowered (EFF-001)',
      );
    }

    return { repaired, gaps };
  }

  /**
   * The sequence gate. Inside the `BEGIN IMMEDIATE` transaction of the caller,
   * it reads the high-water mark, compares it with `expected`, and advances it
   * by `n`. It returns the base, and the events take `base + 1` to `base + n`.
   *
   * The write lock makes the read and the advance race-free. A mismatch throws
   * {@link SequenceGateConflictError}, so the whole append rolls back. This
   * upsert is the only sequence update, because a second update counts twice.
   */
  private allocateSequence(
    streamId: string,
    n: number,
    expected?: number,
  ): number {
    const current = this.readSequenceHighWaterMark(streamId);
    if (expected !== undefined && current !== expected) {
      throw new SequenceGateConflictError(expected, current);
    }
    this.stmts.upsertSequence.run(streamId, current + n);
    return current;
  }

  /**
   * Runs the sequence gate, the idempotency claim, and the event INSERTs in
   * one `BEGIN IMMEDIATE` transaction. `finalize(base)` builds the rows inside
   * it. It must be fast and free of I/O, because it runs under the write lock
   * and a busy retry runs it again.
   *
   * A gate mismatch throws {@link SequenceGateConflictError}, and a strict
   * INSERT throws on a claim race or an `events` collision. SQLITE_BUSY
   * retries with backoff, then throws {@link SqliteBusyExhaustedError}. A
   * deferred `BEGIN` is never used, because it reopens the lock-upgrade
   * deadlock.
   */
  async atomicAppend(args: {
    streamId: string;
    idempotencyKey: string | null;
    n: number;
    expectedSequence?: number;
    finalize: (base: number) => {
      events: AtomicAppendEvent[];
      claim?: {
        eventIds: string[];
        sequences: number[];
        timestamps: string[];
        events_json: string;
      };
    };
  }): Promise<{ base: number; sequences: number[] }> {
    if (args.streamId === SEGMENT_INPUT_CLAIM_STREAM) throw new Error('Reserved input binding namespace');
    if (args.n <= 0) {
      throw new Error('atomicAppend requires n >= 1');
    }

    let assignedBase = 0;
    let assignedSequences: number[] = [];

    const txn = this.db.transaction(() => {
      const base = this.allocateSequence(
        args.streamId,
        args.n,
        args.expectedSequence,
      );
      const { events, claim } = args.finalize(base);

      if (args.idempotencyKey !== null && claim) {
        this.stmts.insertIdempotencyClaim.run(
          args.streamId,
          args.idempotencyKey,
          JSON.stringify(claim.eventIds),
          JSON.stringify(claim.sequences),
          JSON.stringify(claim.timestamps),
          claim.events_json,
          new Date().toISOString(),
        );
      }

      this.insertChainedRows(this.stmts.insertEventStrict, args.streamId, events.map(toChainRow));
      const seqs = events.map((evt) => evt.sequence);

      assignedBase = base;
      assignedSequences = seqs;
    });

    if (!hasImmediateTransaction(txn)) {
      throw new SqliteImmediateUnsupportedError();
    }
    const runOnce = (): void => {
      txn.immediate();
    };

    let lastErr: Error | undefined;
    for (let attempt = 1; attempt <= SQLITE_BUSY_RETRY_POLICY.maxAttempts; attempt++) {
      try {
        runOnce();
        return { base: assignedBase, sequences: assignedSequences };
      } catch (err) {
        if (!isSqliteBusy(err)) {
          throw err;
        }
        lastErr = err instanceof Error ? err : new Error(String(err));
        if (attempt < SQLITE_BUSY_RETRY_POLICY.maxAttempts) {
          const delay = Math.min(
            SQLITE_BUSY_RETRY_POLICY.baseDelayMs * Math.pow(2, attempt - 1),
            SQLITE_BUSY_RETRY_POLICY.maxDelayMs,
          );
          await sleep(delay);
        }
      }
    }
    throw new SqliteBusyExhaustedError(
      SQLITE_BUSY_RETRY_POLICY.maxAttempts,
      lastErr ?? new Error('SQLITE_BUSY (no captured cause)'),
    );
  }

  /**
   * Claims an operation, runs its synchronous decision closure, allocates the
   * sequences, and appends the events in one `BEGIN IMMEDIATE` transaction.
   * The claim lookup comes first, so a racing retry returns before the closure
   * runs. The closure runs under the write lock, so its reads share one
   * snapshot. The committing call also parses the stored result JSON, so
   * every caller gets the same shape.
   */
  async atomicDecideOnce<TResult>(args: {
    operationId: string;
    requestDigest: string;
    decide: () => AtomicDecideOnceDecision<TResult>;
  }): Promise<AtomicDecideOnceOutcome<TResult>> {
    let outcome: AtomicDecideOnceOutcome<TResult> | undefined;

    const txn = this.db.transaction((): void => {
      const existing = this.lookupOperationClaim<TResult>(args.operationId);
      if (existing) {
        if (existing.requestDigest !== args.requestDigest) {
          throw new OperationDigestConflictError(
            args.operationId,
            existing.requestDigest,
            args.requestDigest,
          );
        }
        outcome = {
          kind: 'cache-hit',
          streamId: existing.streamId,
          result: existing.result,
          sequences: existing.sequences,
          eventIds: existing.eventIds,
          timestamps: existing.timestamps,
        };
        return;
      }

      const decision = args.decide();
      if (decision.streamId === SEGMENT_INPUT_CLAIM_STREAM) throw new Error('Reserved input binding namespace');
      if (!decision.streamId) {
        throw new Error('decideOnce decision requires streamId');
      }
      if (decision.n <= 0) {
        throw new Error('decideOnce decision requires at least one event');
      }

      const base = this.allocateSequence(
        decision.streamId,
        decision.n,
        decision.expectedSequence,
      );
      const finalized = decision.finalize(base);
      if (finalized.events.length !== decision.n) {
        throw new Error(
          `decideOnce finalized ${finalized.events.length} events; expected ${decision.n}`,
        );
      }

      const sequences = finalized.events.map((event) => event.sequence);
      const resultJson = JSON.stringify(decision.result);
      if (resultJson === undefined) {
        throw new Error('decideOnce result must be JSON-serializable');
      }

      this.stmts.insertIdempotencyClaim.run(
        DECIDE_ONCE_CLAIM_STREAM,
        args.operationId,
        JSON.stringify(finalized.eventIds),
        JSON.stringify(sequences),
        JSON.stringify(finalized.timestamps),
        JSON.stringify({
          version: 1,
          streamId: decision.streamId,
          requestDigest: args.requestDigest,
          result: JSON.parse(resultJson) as TResult,
          events: JSON.parse(finalized.events_json) as PublicPersistedEventLike[],
        }),
        new Date().toISOString(),
      );

      this.insertChainedRows(this.stmts.insertEventStrict, decision.streamId, finalized.events.map(toChainRow));
      this.foldCommittedDesignUnits(decision.streamId, finalized.events, decision.designUnits);

      outcome = {
        kind: 'committed',
        streamId: decision.streamId,
        result: JSON.parse(resultJson) as TResult,
        sequences,
        eventIds: finalized.eventIds,
        timestamps: finalized.timestamps,
      };
    });

    if (!hasImmediateTransaction(txn)) {
      throw new SqliteImmediateUnsupportedError();
    }
    let lastErr: Error | undefined;
    for (let attempt = 1; attempt <= SQLITE_BUSY_RETRY_POLICY.maxAttempts; attempt++) {
      try {
        txn.immediate();
        if (!outcome) {
          throw new Error('decideOnce transaction completed without an outcome');
        }
        return outcome;
      } catch (err) {
        if (!isSqliteBusy(err)) throw err;
        lastErr = err instanceof Error ? err : new Error(String(err));
        if (attempt < SQLITE_BUSY_RETRY_POLICY.maxAttempts) {
          const delay = Math.min(
            SQLITE_BUSY_RETRY_POLICY.baseDelayMs * Math.pow(2, attempt - 1),
            SQLITE_BUSY_RETRY_POLICY.maxDelayMs,
          );
          await sleep(delay);
        }
      }
    }
    throw new SqliteBusyExhaustedError(
      SQLITE_BUSY_RETRY_POLICY.maxAttempts,
      lastErr ?? new Error('SQLITE_BUSY (no captured cause)'),
    );
  }

  /**
   * Adds a stream to the registry. `INSERT OR IGNORE` keeps the first
   * `workflow_type`, because that column never changes after the insert. The
   * workflow init handler calls it once for each new stream.
   */
  registerStream(streamId: string, workflowType: string): void {
    if (streamId === SEGMENT_INPUT_CLAIM_STREAM) throw new Error('Reserved input binding namespace');
    this.db
      .prepare(
        `INSERT OR IGNORE INTO streams (streamId, workflow_type, createdAt)
         VALUES (?, ?, ?)`,
      )
      .run(streamId, workflowType, new Date().toISOString());
  }

  /**
   * Returns the snapshot with the highest sequence for the
   * `(streamId, projectionId, projectionVersion)` coordinate, or `undefined`.
   * The `idx_projection_snapshots_latest` index serves the LIMIT 1 read.
   */
  readLatestProjectionSnapshot(
    streamId: string,
    projectionId: string,
    projectionVersion: string,
  ): SnapshotRecord | undefined {
    const row = this.db
      .prepare(
        `SELECT payload FROM projection_snapshots
         WHERE stream_id = ? AND projection_id = ? AND projection_version = ?
         ORDER BY sequence DESC
         LIMIT 1`,
      )
      .get(streamId, projectionId, projectionVersion) as { payload: string } | undefined;

    if (!row) return undefined;
    return JSON.parse(row.payload) as SnapshotRecord;
  }

  /**
   * Appends a snapshot and deletes the oldest rows of its coordinate until
   * `opts.maxRecords` rows remain. The limit defaults to `resolveMaxRecords()`.
   * A snapshot at a stored sequence is ignored, because the fold is
   * deterministic and the first row stays.
   */
  appendProjectionSnapshot(
    streamId: string,
    record: SnapshotRecord,
    opts?: {
      maxRecords?: number;
      onPrune?: (prunedCount: number) => void;
    },
  ): void {
    const payload = JSON.stringify(record);
    const createdAt = new Date().toISOString();

    const max =
      opts?.maxRecords !== undefined && Number.isInteger(opts.maxRecords) && opts.maxRecords > 0
        ? opts.maxRecords
        : resolveMaxRecords();

    let prunedCount = 0;

    const txn = this.db.transaction(() => {
      this.db
        .prepare(
          `INSERT OR IGNORE INTO projection_snapshots
             (stream_id, projection_id, projection_version, sequence, payload, created_at)
           VALUES (?, ?, ?, ?, ?, ?)`,
        )
        .run(
          streamId,
          record.projectionId,
          record.projectionVersion,
          record.sequence,
          payload,
          createdAt,
        );

      const countRow = this.db
        .prepare(
          `SELECT COUNT(*) AS cnt FROM projection_snapshots
           WHERE stream_id = ? AND projection_id = ? AND projection_version = ?`,
        )
        .get(streamId, record.projectionId, record.projectionVersion) as { cnt: number };

      const excess = countRow.cnt - max;
      if (excess > 0) {
        this.db
          .prepare(
            `DELETE FROM projection_snapshots
             WHERE rowid IN (
               SELECT rowid FROM projection_snapshots
               WHERE stream_id = ? AND projection_id = ? AND projection_version = ?
               ORDER BY sequence ASC
               LIMIT ?
             )`,
          )
          .run(streamId, record.projectionId, record.projectionVersion, excess);
        prunedCount = excess;
      }
    });

    txn();

    if (prunedCount > 0) {
      opts?.onPrune?.(prunedCount);
    }
  }

  hasState(featureId: string): boolean {
    return this.stmts.getStateVersion.get(featureId) != null;
  }

  getState(featureId: string): WorkflowState | null {
    const row = this.stmts.getState.get(featureId) as { state: string; version: number } | undefined;
    if (!row) return null;
    return JSON.parse(row.state) as WorkflowState;
  }

  /**
   * Writes the state and increments its version. A mismatch with
   * `expectedVersion` throws {@link VersionConflictError}. A first write
   * without `expectedVersion` takes `state._version`, so the version matches
   * the persisted counter.
   */
  setState(featureId: string, state: WorkflowState, expectedVersion?: number, expectedIdentity?: StoredStateIdentity): void {
    const setFn = this.db.transaction(() => {
      const statement = expectedIdentity === undefined ? this.stmts.getStateVersion : this.stmts.getState;
      const existing = statement.get(featureId) as { version: number; state?: string } | undefined;
      const currentVersion = existing ? existing.version : 0;

      if (expectedVersion !== undefined && currentVersion !== expectedVersion) {
        throw new VersionConflictError(featureId, expectedVersion, currentVersion);
      }
      if (expectedIdentity !== undefined) {
        const stored = existing?.state === undefined ? undefined : JSON.parse(existing.state) as unknown;
        if (!matchesStoredStateIdentity(stored, expectedIdentity)) throw new StoredStateIdentityConflictError();
      }

      let newVersion: number;
      if (!existing && expectedVersion === undefined) {
        const stateVersion = (state as Record<string, unknown>)._version;
        newVersion = typeof stateVersion === 'number' ? stateVersion : currentVersion + 1;
      } else {
        newVersion = currentVersion + 1;
      }
      this.stmts.upsertState.run(
        featureId,
        JSON.stringify(state),
        newVersion,
        new Date().toISOString(),
      );
    });

    if (expectedIdentity === undefined) {
      setFn();
    } else {
      if (!hasImmediateTransaction(setFn)) throw new SqliteImmediateUnsupportedError();
      setFn.immediate();
    }
  }

  listStates(): Array<{ featureId: string; state: WorkflowState }> {
    const rows = this.stmts.selectAllStates.all() as Array<{ featureId: string; state: string }>;
    return rows.map((row) => ({
      featureId: row.featureId,
      state: JSON.parse(row.state) as WorkflowState,
    }));
  }

  /**
   * Lists workflow summaries with the `workflowType` filter in the SQL WHERE.
   * The filter uses the `WORKFLOW_TYPE_EXPR` of the SELECT, so it also matches
   * a row with no `streams` entry by the type in its state JSON. The
   * LEFT JOIN keeps those rows, because init ignores `registerStream` errors
   * and the in-memory backend lists the same rows.
   *
   * The lifecycle filters run in {@link matchesWorkflowSummaryFilter}, as in
   * the in-memory backend. `createdAt` is the earliest event timestamp.
   */
  listWorkflowSummaries(filter: WorkflowSummaryFilter = {}): WorkflowSummary[] {
    const conditions: string[] = [];
    const params: unknown[] = [];

    if (filter.workflowType !== undefined) {
      conditions.push(`${WORKFLOW_TYPE_EXPR} = ?`);
      params.push(filter.workflowType);
      this.workflowTypePushdownQueries++;
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const sql = `
      SELECT ws.featureId AS featureId,
             ${WORKFLOW_TYPE_EXPR} AS workflowType,
             json_extract(ws.state, '$.phase') AS phase,
             (SELECT MIN(e.timestamp) FROM events e WHERE e.streamId = ws.featureId) AS createdAt
        FROM workflow_state ws
        LEFT JOIN streams s ON s.streamId = ws.featureId
        ${where}
        ORDER BY ws.featureId ASC`;

    const rows = this.db.prepare(sql).all(...params) as Array<{
      featureId: string;
      workflowType: string;
      phase: string | null;
      createdAt: string | null;
    }>;

    const summaries: WorkflowSummary[] = rows.map((row) => {
      const phase = row.phase ?? '';
      return {
        featureId: row.featureId,
        workflowType: row.workflowType,
        phase,
        status: deriveWorkflowStatus(phase),
        createdAt: row.createdAt ?? null,
      };
    });

    const lifecycleFilter: WorkflowSummaryFilter = { ...filter, workflowType: undefined };
    return summaries.filter((summary) => matchesWorkflowSummaryFilter(summary, lifecycleFilter));
  }

  getViewCache(streamId: string, viewName: string): ViewCacheEntry | null {
    const row = this.stmts.getViewCache.get(streamId, viewName) as {
      state: string;
      highWaterMark: number;
    } | undefined;

    if (!row) return null;

    return {
      state: JSON.parse(row.state),
      highWaterMark: row.highWaterMark,
    };
  }

  setViewCache(streamId: string, viewName: string, state: unknown, hwm: number): void {
    this.stmts.upsertViewCache.run(
      streamId,
      viewName,
      JSON.stringify(state),
      hwm,
      new Date().toISOString(),
    );
  }

  /**
   * Runs the design unit fold of a commit and moves the fold position of the stream to the last committed row.
   * The commit folds only when the stored position is the row just before the commit, or the commit starts the stream.
   * Otherwise the ledger holds rows that the store did not fold, and the next fold of the ledger reads them and this commit together.
   * A commit with no fold holds no row that changes a unit, so it moves the position on its own.
   */
  private foldCommittedDesignUnits(streamId: string, committed: readonly CommittedRow[], fold: DesignUnitFold | undefined): void {
    const first = committed[0]?.sequence;
    const last = committed.at(-1)?.sequence;
    if (first === undefined || last === undefined) return;
    const stored = readDesignUnitFoldPosition(this.db, streamId);
    const before = stored ?? (first === 1 ? { sequence: 0, complete: true } : undefined);
    if (before === undefined || before.sequence !== first - 1) return;
    if (fold !== undefined) replaceDesignUnitRows(this.db, streamId, fold(readDesignUnitRows(this.db, streamId), committed));
    writeDesignUnitFoldPosition(this.db, streamId, { ...before, sequence: last });
  }

  /** Reads the design unit rows of one stream in their stored order. */
  readDesignUnits(streamId: string): DesignUnitRowSet {
    return readDesignUnitRows(this.db, streamId);
  }

  /** Reads each state row of one unit reference in every stream, in the order of time. */
  readDesignUnitStatesOf(reference: string): DesignUnitStateOfStream[] {
    return readDesignUnitStatesOfReference(this.db, reference);
  }

  /** Reads each link row of one kind whose target is one of `targets`, in every stream. */
  readDesignUnitLinksTo(kind: string, targets: readonly string[]): DesignUnitLinkOfStream[] {
    return readDesignUnitLinksTo(this.db, kind, targets);
  }

  /** Reads each link row of one kind whose target is under the path `prefix`, in every stream. */
  readDesignUnitLinksUnder(kind: string, prefix: string): DesignUnitLinkOfStream[] {
    return readDesignUnitLinksUnder(this.db, kind, prefix);
  }

  /** The units whose title or text holds each term, best match first. The search first fills the full-text rows that a store lacks. */
  searchDesignUnits(terms: readonly string[], limit: number, streamId?: string): DesignUnitTextHit[] {
    syncDesignUnitText(this.db);
    return searchDesignUnitText(this.db, terms, limit, streamId);
  }

  /** Reads the fold position of one stream, or `undefined` when the store never folded it. */
  readDesignUnitFoldPosition(streamId: string): DesignUnitFoldPosition | undefined {
    return readDesignUnitFoldPosition(this.db, streamId);
  }

  /** Reads the fold position of each stream whose fold is not complete. */
  readIncompleteDesignUnitFolds(): DesignUnitFoldOfStream[] {
    return readIncompleteDesignUnitFolds(this.db);
  }

  /**
   * Replaces the design unit rows and the fold position of one stream in one transaction.
   * With no `position`, the store forgets the position, and the next fold reads the whole ledger of the stream again.
   */
  replaceDesignUnits(streamId: string, rows: DesignUnitRowSet, position?: DesignUnitFoldPosition): void {
    this.db.transaction(() => {
      replaceDesignUnitRows(this.db, streamId, rows);
      writeDesignUnitFoldPosition(this.db, streamId, position);
    })();
  }

  /**
   * Writes the rows and the fold position of one stream in one transaction, only when the stored position is still `expected`.
   * `undefined` expects a stream that the store never folded. With no `rows`, the stored rows stay. True when it wrote.
   */
  advanceDesignUnits(
    streamId: string, expected: number | undefined, rows: DesignUnitRowSet | undefined, position: DesignUnitFoldPosition,
  ): boolean {
    let wrote = false;
    this.db.transaction(() => {
      if (readDesignUnitFoldPosition(this.db, streamId)?.sequence !== expected) return;
      if (rows !== undefined) replaceDesignUnitRows(this.db, streamId, rows);
      writeDesignUnitFoldPosition(this.db, streamId, position);
      wrote = true;
    })();
    return wrote;
  }

  deleteState(featureId: string): void {
    this.db.prepare('DELETE FROM workflow_state WHERE featureId = ?').run(featureId);
  }

  /**
   * Runs `PRAGMA integrity_check` and returns the verdict of the first row.
   * The Promise lets `EventStore.runIntegrityCheck` apply a timeout. A
   * pre-aborted `signal` rejects before the pragma runs. An abort during the
   * pragma rejects after it ends, because SQLite cannot cancel synchronous
   * work.
   *
   * bun:sqlite returns the verdict column with an empty-string key, and
   * better-sqlite3 uses the key `integrity_check`. The code reads both keys.
   */
  async runIntegrityPragma(signal?: AbortSignal): Promise<string> {
    if (signal?.aborted) {
      const err = new Error('aborted');
      err.name = 'AbortError';
      throw err;
    }

    return new Promise<string>((resolve, reject) => {
      const onAbort = () => {
        const err = new Error('aborted');
        err.name = 'AbortError';
        reject(err);
      };
      if (signal) {
        signal.addEventListener('abort', onAbort, { once: true });
      }

      try {
        const rows = this.db.query('PRAGMA integrity_check').all() as Array<Record<string, string>>;
        if (signal) {
          signal.removeEventListener('abort', onAbort);
        }
        if (signal?.aborted) {
          onAbort();
          return;
        }
        const firstRow = rows[0];
        const verdict =
          firstRow?.integrity_check ??
          firstRow?.[''] ??
          '';
        resolve(verdict);
      } catch (err) {
        if (signal) {
          signal.removeEventListener('abort', onAbort);
        }
        reject(err instanceof Error ? err : new Error(String(err)));
      }
    });
  }

  /**
   * Parses the payload JSON, which holds every field. A row from before the
   * payload column has no payload, so the event comes from the columns.
   */
  private rowToEvent(row: {
    streamId: string;
    sequence: number;
    type: string;
    timestamp: string;
    data: string | null;
    payload: string | null;
  }): WorkflowEvent {
    if (row.payload) {
      return JSON.parse(row.payload) as WorkflowEvent;
    }

    return {
      streamId: row.streamId,
      sequence: row.sequence,
      type: row.type,
      timestamp: row.timestamp,
      ...(row.data ? { data: JSON.parse(row.data) } : {}),
    } as WorkflowEvent;
  }
}
