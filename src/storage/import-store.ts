import { recordImportedCustody } from './imported-custody.js';
import { Database } from 'bun:sqlite';
import { chmodSync, cpSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync } from 'node:fs';
import path from 'node:path';
import type { ToolResult } from '../format.js';
import { publishTempFileSync } from '../utils/atomic-write.js';
import { expandTilde, resolveStateDir, STORE_DB_FILENAME } from '../utils/paths.js';

/** Resolve a destination through its nearest existing parent, including parent symlinks. */
function resolveDestination(dir: string): string {
  if (lstatSync(dir, { throwIfNoEntry: false })) return realpathSync(dir);
  return path.join(resolveDestination(path.dirname(dir)), path.basename(dir));
}

function contains(parent: string, child: string): boolean {
  const relative = path.relative(parent, child);
  return relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative);
}

/** Import an operator-selected store and its custody files into a new Remit state directory. */
export function importStore(file: string, preview: boolean): ToolResult {
  let staging: string | undefined;
  let lock: Database | undefined;
  let reader: Database | undefined;
  try {
    const source = realpathSync(path.resolve(expandTilde(file)));
    const sourceDir = path.dirname(source);
    const destination = resolveDestination(path.resolve(resolveStateDir()));
    if (!lstatSync(source).isFile()) throw new Error('Select a SQLite database file.');
    if (lstatSync(destination, { throwIfNoEntry: false })) throw new Error(`Destination already exists: ${destination}. Select a new WORKFLOW_STATE_DIR to import another copy.`);
    if (contains(sourceDir, destination)) throw new Error('Choose a destination outside the source state directory.');
    const ignored = new Set([source, source + '-shm', source + '-wal', source + '-journal']);
    for (const entry of readdirSync(sourceDir)) {
      if (!ignored.has(path.join(sourceDir, entry)) && [STORE_DB_FILENAME, 'events.db'].includes(entry)) {
        throw new Error('The source directory contains a second event database. Select an unambiguous backup.');
      }
    }
    reader = new Database(source, { readonly: true });
    reader.query('SELECT streamId, sequence, type FROM events LIMIT 0').all();
    if (preview) return { success: true, data: { status: 'would-import', source, destination } };

    // Hold writers while copying the evidence and taking a WAL-aware SQLite snapshot.
    lock = new Database(source, { readwrite: true, create: false });
    lock.exec('BEGIN IMMEDIATE');
    mkdirSync(path.dirname(destination), { recursive: true, mode: 0o700 });
    staging = mkdtempSync(path.join(path.dirname(destination), '.remit-import-'));
    const snapshot = path.join(staging, 'state');
    cpSync(sourceDir, snapshot, { recursive: true, preserveTimestamps: true, filter: entry => {
      if (ignored.has(entry)) return false;
      const info = lstatSync(entry);
      if (!info.isFile() && !info.isDirectory()) throw new Error(`Store contains a link or special file: ${entry}`);
      return true;
    } });
    const target = path.join(snapshot, STORE_DB_FILENAME);
    reader.query('VACUUM INTO ?').run(target);
    chmodSync(target, lstatSync(source).mode & 0o777);
    recordImportedCustody(reader, snapshot);
    publishTempFileSync(snapshot, destination);
    return { success: true, data: { status: 'imported', source, destination } };
  } catch (error) {
    return { success: false, error: { code: 'INVALID_INPUT', message: `Store import failed. ${error instanceof Error ? error.message : String(error)}` } };
  } finally {
    reader?.close();
    lock?.close();
    if (staging) rmSync(staging, { recursive: true, force: true });
  }
}
