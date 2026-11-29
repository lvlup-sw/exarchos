/**
 * Test-only read of the stored rows of one stream, straight from the SQLite store of a state directory.
 *
 * The generic event query action is retired, so a process test reads the rows that the packaged binary wrote with this module.
 * It opens the database read-only with better-sqlite3, because the process tier runs under Node, and closes it before it returns.
 * A row with a payload reads as that payload. A row with no payload reads as its columns, as the backend reads it.
 */
import { existsSync } from 'node:fs';
import path from 'node:path';

import Database from 'better-sqlite3';

import { STORE_DB_FILENAME } from '../../../src/utils/paths.js';

/** One stored row: its type, its sequence and the other fields of its payload. */
export type StoredRow = Readonly<Record<string, unknown>> & { readonly type: string; readonly sequence: number };

/** The columns of one row of the events table that this module reads. */
interface EventRow {
  readonly streamId: string;
  readonly sequence: number;
  readonly type: string;
  readonly timestamp: string;
  readonly data: string | null;
  readonly payload: string | null;
}

/** The stored rows of `streamId` in sequence order. With `type`, only the rows of that type. A directory with no store has no rows. */
export function storedRows(stateDir: string, streamId: string, type?: string): StoredRow[] {
  const file = path.join(stateDir, STORE_DB_FILENAME);
  if (!existsSync(file)) return [];
  const database = new Database(file, { readonly: true });
  try {
    const rows = (type === undefined
      ? database.prepare('SELECT streamId, sequence, type, timestamp, data, payload FROM events WHERE streamId = ? ORDER BY sequence').all(streamId)
      : database.prepare('SELECT streamId, sequence, type, timestamp, data, payload FROM events WHERE streamId = ? AND type = ? ORDER BY sequence').all(streamId, type)) as EventRow[];
    return rows.map((row) => {
      if (row.payload !== null && row.payload !== '') return JSON.parse(row.payload) as StoredRow;
      return {
        streamId: row.streamId,
        sequence: row.sequence,
        type: row.type,
        timestamp: row.timestamp,
        ...(row.data !== null ? { data: JSON.parse(row.data) as unknown } : {}),
      };
    });
  } finally {
    database.close();
  }
}
