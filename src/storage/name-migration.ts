import { Database } from 'bun:sqlite';
import { chmodSync, cpSync, existsSync, lstatSync, mkdtempSync, realpathSync, rmSync, statSync, symlinkSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { atomicWriteFile } from '../utils/atomic-write.js';
import type { ToolResult } from '../format.js';
import { expandTilde, installationRoots, STORE_DB_FILENAME, STORE_LOCATION_ENV_KEYS } from '../utils/paths.js';

/** Copy one closed installation into a private staging directory. SQLite supplies a consistent WAL-aware snapshot. */
function backupInstallation(root: string, backupParent: string): string {
  const state = lstatSync(path.join(root, 'state'), { throwIfNoEntry: false });
  if (state && !state.isDirectory()) throw new Error('Select the real state directory before taking its backup.');
  const files = [STORE_DB_FILENAME, 'events.db'].map(name => path.join(root, 'state', name)).filter(existsSync);
  const omit = new Set(files.flatMap(file => [file, file + '-wal', file + '-shm', file + '-journal']));
  const staging = mkdtempSync(path.join(backupParent, '.remit-upgrade-'));
  const copy = path.join(staging, 'backup');
  const locks: Database[] = [];
  try {
    for (const database of files) {
      if (!lstatSync(database).isFile()) throw new Error(`Select the real database location for ${database}.`);
      const lock = new Database(database, { readwrite: true, create: false });
      locks.push(lock);
      lock.exec('BEGIN IMMEDIATE');
    }
    cpSync(root, copy, { recursive: true, preserveTimestamps: true, verbatimSymlinks: true, filter: file => !omit.has(file) });
    for (const database of files) {
      const reader = new Database(database, { readonly: true });
      const target = path.join(copy, path.relative(root, database));
      try {
        reader.query('VACUUM INTO ?').run(target);
        chmodSync(target, statSync(database).mode & 0o777);
      } finally { reader.close(); }
    }
    atomicWriteFile(path.join(staging, 'complete'), 'backup\n');
    return copy;
  } catch (error) {
    rmSync(staging, { recursive: true, force: true });
    throw error;
  } finally {
    for (const lock of locks.reverse()) lock.close();
  }
}

/**
 * Add the new directory name to the existing installation. Old binaries still use its original path.
 * A repeated invocation is harmless and a concurrent invocation cannot replace a different destination.
 */
export function migrateInstallationName(preview: boolean): ToolResult {
  const { legacy, remit } = installationRoots(process.env, homedir());
  const externalPaths: Record<string, string> = {};
  for (const [location, key] of Object.entries(STORE_LOCATION_ENV_KEYS)) {
    const override = process.env[key.replace(/^EXARCHOS_/, 'REMIT_')] ?? process.env[key];
    if (!override) continue;
    const resolved = path.resolve(expandTilde(override));
    const relative = path.relative(legacy, resolved);
    if (relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative)) externalPaths[location] = resolved;
    if (location === 'state' && resolved !== path.join(legacy, 'state')) externalPaths[location] = resolved;
  }
  if (Object.keys(externalPaths).length > 0) {
    return { success: true, data: { status: 'explicit-paths', externalPaths,
      next: 'Back up the listed overrides separately. Both command names honor them. No directories were changed.' } };
  }
  try {
    const oldRoot = lstatSync(legacy, { throwIfNoEntry: false });
    const newRoot = lstatSync(remit, { throwIfNoEntry: false });
    if (!oldRoot) return { success: true, data: { status: 'no-legacy-installation', legacy, remit } };
    if (newRoot) {
      if (realpathSync(remit) !== realpathSync(legacy)) throw new Error(`Both ${legacy} and ${remit} exist separately.`);
      return { success: true, data: { status: 'already-migrated', legacy, remit } };
    }
    if (!oldRoot.isDirectory()) throw new Error(`Expected a local directory at ${legacy}.`);
    if (preview) return { success: true, data: { status: 'would-link', legacy, remit } };
    const backup = backupInstallation(legacy, path.dirname(legacy));
    try {
      symlinkSync(path.resolve(legacy), remit, process.platform === 'win32' ? 'junction' : 'dir');
    } catch (error) {
      if (!existsSync(remit) || realpathSync(remit) !== realpathSync(legacy)) throw error;
    }
    return { success: true, data: { status: 'migrated', legacy, remit, backup } };
  } catch (error) {
    return { success: false, error: { code: 'INVALID_INPUT', message: `Installation rename failed. ${error instanceof Error ? error.message : String(error)}` } };
  }
}
