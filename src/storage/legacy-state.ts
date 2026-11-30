import { Database, constants } from 'bun:sqlite';
import { lstatSync, mkdirSync, renameSync } from 'node:fs';
import path from 'node:path';
import type { ToolResult } from '../format.js';
import { isSqliteBusy } from './sqlite/driver-predicates.js';
import { resolveLegacyStateDir, STORE_DB_FILENAME, STORE_LOCATION_ENV_KEYS } from '../utils/paths.js';

function statIfPresent(file: string) {
  return lstatSync(file, { throwIfNoEntry: false });
}

function databaseAt(dir: string): string | undefined {
  return [STORE_DB_FILENAME, 'events.db']
    .map((filename) => path.join(dir, filename))
    .find((filename) => {
      const entry = statIfPresent(filename);
      return entry?.isFile() || entry?.isSymbolicLink();
    });
}

function refusal(message: string): ToolResult {
  return { success: false, error: { code: 'LEGACY_STORE_MIGRATION_REQUIRED', message } };
}

/** Before an action opens SQLite, protect a legacy-only store from an empty canonical database. */
export function legacyStorePreflight(stateDir: string): ToolResult | undefined {
  if (process.env[STORE_LOCATION_ENV_KEYS.state] || statIfPresent(stateDir)) return undefined;
  const legacyDir = resolveLegacyStateDir();
  if (!databaseAt(legacyDir)) return undefined;
  return refusal(
    `A legacy store exists at ${legacyDir}. Close old Exarchos sessions and run exarchos doctor --migrate-store, ` +
    'or set WORKFLOW_STATE_DIR to use the legacy directory directly.',
  );
}

/**
 * The last connection can close with WAL sidecars still present, especially on macOS.
 * Disable persistent WAL for the recovery connection so SQLite can remove the sidecars
 * after a complete checkpoint. SQLite keeps the sidecars if another connection holds them.
 */
function legacyDatabaseClosed(database: string): boolean {
  if (!statIfPresent(`${database}-shm`) && !statIfPresent(`${database}-wal`)) return true;
  const connection = new Database(database, { readwrite: true, create: false });
  try {
    const status = connection.fileControl?.(constants.SQLITE_FCNTL_PERSIST_WAL, 0);
    if (status !== undefined && status !== 0) {
      throw new Error(`SQLite could not disable persistent WAL (status ${status}).`);
    }
    const checkpoint = connection.query<{ busy: number }>('PRAGMA main.wal_checkpoint(TRUNCATE)').get();
    if (checkpoint?.busy !== 0) return false;
  } catch (error) {
    if (isSqliteBusy(error)) return false;
    throw error;
  } finally {
    connection.close();
  }
  return statIfPresent(`${database}-shm`) === undefined && statIfPresent(`${database}-wal`) === undefined;
}

/** Moves the database and all of its referenced files together in a single directory rename. */
export function migrateLegacyState(stateDir: string): ToolResult {
  const legacyDir = resolveLegacyStateDir();
  const locations = { stateDir, legacyDir };
  if (process.env[STORE_LOCATION_ENV_KEYS.state]) {
    return { success: true, data: { ...locations, status: 'explicit-store' } };
  }
  try {
    const database = databaseAt(legacyDir);
    if (!database) return { success: true, data: { ...locations, status: 'no-legacy-store' } };
    if (!statIfPresent(legacyDir)?.isDirectory() || !statIfPresent(database)?.isFile()) {
      return refusal(`The legacy state path ${legacyDir} must be a directory. Use WORKFLOW_STATE_DIR to select its actual location.`);
    }
    if (statIfPresent(stateDir)) {
      return refusal(`The canonical path ${stateDir} already exists. Use WORKFLOW_STATE_DIR to select a store. Both stores were preserved.`);
    }
    if (!legacyDatabaseClosed(database)) {
      return refusal(`SQLite may still be open at ${database}. Close old Exarchos sessions before moving the store.`);
    }
    mkdirSync(path.dirname(stateDir), { recursive: true });
    renameSync(legacyDir, stateDir);
    return { success: true, data: { ...locations, status: 'migrated' } };
  } catch (error) {
    if (!statIfPresent(legacyDir) && databaseAt(stateDir)) {
      return { success: true, data: { ...locations, status: 'no-legacy-store' } };
    }
    const detail = error instanceof Error ? error.message : String(error);
    return refusal(`Could not move ${legacyDir} to ${stateDir}: ${detail}. Use WORKFLOW_STATE_DIR to select the legacy store.`);
  }
}
