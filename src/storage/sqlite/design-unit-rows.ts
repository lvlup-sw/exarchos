/**
 * The rows of the design unit store of one stream: units, links, states, results and related rows.
 * Storage keeps each list in its given order and returns it in the same order.
 * The projection layer owns the meaning of the rows. Storage only reads and replaces them.
 */
import type { Database } from 'bun:sqlite';

/** One unit row. `unit` is the JSON text of the unit. */
export interface DesignUnitRow {
  readonly reference: string;
  readonly kind: string;
  readonly unitId: string;
  readonly designVersion: number;
  readonly title: string;
  readonly digest: string;
  readonly unit: string;
}

/** One link row from a unit reference to a unit reference or a file path. */
export interface DesignUnitLinkRow {
  readonly kind: string;
  readonly from: string;
  readonly to: string;
}

/** One state row, with the ledger row that set the state. */
export interface DesignUnitStateRow {
  readonly reference: string;
  readonly state: string;
  readonly sequence: number;
  readonly eventType: string;
  readonly timestamp: string;
}

/** One state row with the stream whose ledger row set it. */
export interface DesignUnitStateOfStream extends DesignUnitStateRow {
  readonly streamId: string;
}

/** One result row, with the ledger row that set the result. `result` is the JSON text of the result. */
export interface DesignUnitResultRow {
  readonly reference: string;
  readonly sequence: number;
  readonly eventType: string;
  readonly timestamp: string;
  readonly result: string;
}

/**
 * One related row: a ledger row that is part of the history of a unit and does not change its state.
 * A `deviation.decided` row and a `design.revised` row of a settle call give one for each task that they name.
 */
export interface DesignUnitRelatedRow {
  readonly reference: string;
  readonly sequence: number;
  readonly eventType: string;
  readonly timestamp: string;
}

/** The complete design unit rows of one stream. */
export interface DesignUnitRowSet {
  readonly units: readonly DesignUnitRow[];
  readonly links: readonly DesignUnitLinkRow[];
  readonly states: readonly DesignUnitStateRow[];
  readonly results: readonly DesignUnitResultRow[];
  readonly related: readonly DesignUnitRelatedRow[];
}

/** One ledger row of a commit, as a design unit fold reads it. `data` is the payload of the row. */
export interface CommittedRow {
  readonly sequence: number;
  readonly type: string;
  readonly timestamp: string;
  readonly data?: unknown;
}

/** A fold step that a commit runs in its write transaction: the current rows and the committed rows give the next rows. */
export type DesignUnitFold = (current: DesignUnitRowSet, committed: readonly CommittedRow[]) => DesignUnitRowSet;

/**
 * The fold position of one stream: the last ledger sequence that the store folded.
 * `complete` is false when the fold did not read a row, for example an older bundle with missing custody.
 * `reason` and `capsuleVersion` then name the first row that the fold did not read.
 */
export interface DesignUnitFoldPosition {
  readonly sequence: number;
  readonly complete: boolean;
  readonly reason?: string;
  readonly capsuleVersion?: number;
}

/** The row set of a stream with no unit. */
export const EMPTY_DESIGN_UNIT_ROWS: DesignUnitRowSet = Object.freeze({ units: [], links: [], states: [], results: [], related: [] });

/** Reads one result row as an object of columns, or throws on a value that is not one. */
function columns(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw new Error('A design unit query returned a row that is not an object.');
  return Object.fromEntries(Object.entries(value));
}

/** Reads each result row as an object of columns. */
function rowsOf(values: readonly unknown[]): Record<string, unknown>[] {
  return values.map(columns);
}

/** Reads a text column, or throws on a row that does not have it. */
function text(row: Record<string, unknown>, key: string): string {
  const value = row[key];
  if (typeof value !== 'string') throw new Error(`A design unit row has no text column '${key}'.`);
  return value;
}

/** Reads an integer column, or throws on a row that does not have it. */
function integer(row: Record<string, unknown>, key: string): number {
  const value = row[key];
  if (typeof value !== 'number' || !Number.isSafeInteger(value)) throw new Error(`A design unit row has no integer column '${key}'.`);
  return value;
}

/** Reads the rows of one stream in their stored order. */
export function readDesignUnitRows(db: Database, streamId: string): DesignUnitRowSet {
  const all = (sql: string) => rowsOf(db.prepare(sql).all(streamId));
  const units = all('SELECT reference, kind, unit_id, design_version, title, digest, unit FROM design_units WHERE streamId = ? ORDER BY position')
    .map(row => ({ reference: text(row, 'reference'), kind: text(row, 'kind'), unitId: text(row, 'unit_id'),
      designVersion: integer(row, 'design_version'), title: text(row, 'title'), digest: text(row, 'digest'), unit: text(row, 'unit') }));
  const links = all('SELECT kind, from_ref, to_ref FROM design_unit_links WHERE streamId = ? ORDER BY position')
    .map(row => ({ kind: text(row, 'kind'), from: text(row, 'from_ref'), to: text(row, 'to_ref') }));
  const states = all('SELECT reference, state, sequence, event_type, timestamp FROM design_unit_states WHERE streamId = ? ORDER BY position')
    .map(row => ({ reference: text(row, 'reference'), state: text(row, 'state'), sequence: integer(row, 'sequence'),
      eventType: text(row, 'event_type'), timestamp: text(row, 'timestamp') }));
  const results = all('SELECT reference, sequence, event_type, timestamp, result FROM design_unit_results WHERE streamId = ? ORDER BY position')
    .map(row => ({ reference: text(row, 'reference'), sequence: integer(row, 'sequence'), eventType: text(row, 'event_type'),
      timestamp: text(row, 'timestamp'), result: text(row, 'result') }));
  const related = all('SELECT reference, sequence, event_type, timestamp FROM design_unit_related WHERE streamId = ? ORDER BY position')
    .map(row => ({ reference: text(row, 'reference'), sequence: integer(row, 'sequence'), eventType: text(row, 'event_type'),
      timestamp: text(row, 'timestamp') }));
  return { units, links, states, results, related };
}

/**
 * Reads each state row of one unit reference in every stream, in the order of time.
 * A later workflow writes the `superseded` state of an earlier unit in its own rows, so one stream does not hold each state.
 */
export function readDesignUnitStatesOfReference(db: Database, reference: string): DesignUnitStateOfStream[] {
  const rows = rowsOf(db.prepare('SELECT streamId, reference, state, sequence, event_type, timestamp FROM design_unit_states WHERE reference = ? ORDER BY timestamp, streamId, position')
    .all(reference));
  return rows.map(row => ({ streamId: text(row, 'streamId'), reference: text(row, 'reference'), state: text(row, 'state'),
    sequence: integer(row, 'sequence'), eventType: text(row, 'event_type'), timestamp: text(row, 'timestamp') }));
}

/** Replaces the rows of one stream. The caller holds the transaction. */
export function replaceDesignUnitRows(db: Database, streamId: string, rows: DesignUnitRowSet): void {
  for (const table of ['design_units', 'design_unit_links', 'design_unit_states', 'design_unit_results', 'design_unit_related']) {
    db.prepare(`DELETE FROM ${table} WHERE streamId = ?`).run(streamId);
  }
  const unit = db.prepare('INSERT INTO design_units (streamId, position, reference, kind, unit_id, design_version, title, digest, unit) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
  rows.units.forEach((row, index) => unit.run(streamId, index, row.reference, row.kind, row.unitId, row.designVersion, row.title, row.digest, row.unit));
  const link = db.prepare('INSERT INTO design_unit_links (streamId, position, kind, from_ref, to_ref) VALUES (?, ?, ?, ?, ?)');
  rows.links.forEach((row, index) => link.run(streamId, index, row.kind, row.from, row.to));
  const state = db.prepare('INSERT INTO design_unit_states (streamId, position, reference, state, sequence, event_type, timestamp) VALUES (?, ?, ?, ?, ?, ?, ?)');
  rows.states.forEach((row, index) => state.run(streamId, index, row.reference, row.state, row.sequence, row.eventType, row.timestamp));
  const result = db.prepare('INSERT INTO design_unit_results (streamId, position, reference, sequence, event_type, timestamp, result) VALUES (?, ?, ?, ?, ?, ?, ?)');
  rows.results.forEach((row, index) => result.run(streamId, index, row.reference, row.sequence, row.eventType, row.timestamp, row.result));
  const related = db.prepare('INSERT INTO design_unit_related (streamId, position, reference, sequence, event_type, timestamp) VALUES (?, ?, ?, ?, ?, ?)');
  rows.related.forEach((row, index) => related.run(streamId, index, row.reference, row.sequence, row.eventType, row.timestamp));
  indexDesignUnitText(db, streamId);
}

/** Writes the full-text rows of one stream again from its unit rows. The caller holds the transaction. */
function indexDesignUnitText(db: Database, streamId: string): void {
  db.prepare('DELETE FROM design_unit_text WHERE streamId = ?').run(streamId);
  db.prepare("INSERT INTO design_unit_text (streamId, reference, title, text) SELECT streamId, reference, title, json_extract(unit, '$.text') FROM design_units WHERE streamId = ? ORDER BY position")
    .run(streamId);
}

/**
 * Writes the full-text table again from the unit rows when the two counts differ.
 * A store that got unit rows before the full-text table existed has no text rows. This fill makes the search see them.
 */
export function syncDesignUnitText(db: Database): void {
  const counts = columns(db.prepare('SELECT (SELECT count(*) FROM design_units) AS units, (SELECT count(*) FROM design_unit_text) AS texts')
    .get());
  if (integer(counts, 'units') === integer(counts, 'texts')) return;
  db.transaction(() => {
    db.prepare('DELETE FROM design_unit_text').run();
    db.prepare("INSERT INTO design_unit_text (streamId, reference, title, text) SELECT streamId, reference, title, json_extract(unit, '$.text') FROM design_units ORDER BY streamId, position")
      .run();
  })();
}

/** One hit of a full-text search: the stream and the reference of a unit, best match first. */
export interface DesignUnitTextHit {
  readonly streamId: string;
  readonly reference: string;
}

/**
 * The units whose title or text holds each term of `terms`, best match first by the BM25 rank of SQLite.
 * Each term is a quoted string of the FTS5 query language, so a term holds no operator.
 * With `streamId`, only the units of that stream count.
 */
export function searchDesignUnitText(db: Database, terms: readonly string[], limit: number, streamId?: string): DesignUnitTextHit[] {
  if (terms.length === 0) return [];
  const match = terms.map(term => `"${term.replaceAll('"', '""')}"`).join(' ');
  const sql = streamId === undefined
    ? 'SELECT streamId, reference FROM design_unit_text WHERE design_unit_text MATCH ? ORDER BY rank, streamId, reference LIMIT ?'
    : 'SELECT streamId, reference FROM design_unit_text WHERE design_unit_text MATCH ? AND streamId = ? ORDER BY rank, reference LIMIT ?';
  const rows = rowsOf(streamId === undefined ? db.prepare(sql).all(match, limit) : db.prepare(sql).all(match, streamId, limit));
  return rows.map(row => ({ streamId: text(row, 'streamId'), reference: text(row, 'reference') }));
}

/** One link row with the stream that holds it. */
export interface DesignUnitLinkOfStream extends DesignUnitLinkRow {
  readonly streamId: string;
}

/** Reads each link row of one kind whose target is one of `targets`, in every stream, in the stored order. */
export function readDesignUnitLinksTo(db: Database, kind: string, targets: readonly string[]): DesignUnitLinkOfStream[] {
  if (targets.length === 0) return [];
  const marks = targets.map(() => '?').join(', ');
  const rows = rowsOf(db.prepare(`SELECT streamId, kind, from_ref, to_ref FROM design_unit_links WHERE kind = ? AND to_ref IN (${marks}) ORDER BY streamId, position`)
    .all(kind, ...targets));
  return rows.map(row => ({ streamId: text(row, 'streamId'), kind: text(row, 'kind'), from: text(row, 'from_ref'), to: text(row, 'to_ref') }));
}

/** Reads the fold position of one stream, or `undefined` when the store never folded the stream. */
export function readDesignUnitFoldPosition(db: Database, streamId: string): DesignUnitFoldPosition | undefined {
  const row = db.prepare('SELECT sequence, complete, reason, capsule_version FROM design_unit_folds WHERE streamId = ?')
    .get(streamId) as Record<string, unknown> | null;
  if (row === null || row === undefined) return undefined;
  const reason = row['reason'];
  const capsuleVersion = row['capsule_version'];
  return {
    sequence: integer(row, 'sequence'),
    complete: integer(row, 'complete') === 1,
    ...(typeof reason === 'string' ? { reason } : {}),
    ...(typeof capsuleVersion === 'number' ? { capsuleVersion } : {}),
  };
}

/** One fold position with the stream that holds it. */
export interface DesignUnitFoldOfStream extends DesignUnitFoldPosition {
  readonly streamId: string;
}

/** Reads the fold position of each stream whose fold is not complete, in the order of the stream id. */
export function readIncompleteDesignUnitFolds(db: Database): DesignUnitFoldOfStream[] {
  const rows = rowsOf(db.prepare('SELECT streamId, sequence, reason, capsule_version FROM design_unit_folds WHERE complete = 0 ORDER BY streamId').all());
  return rows.map(row => {
    const reason = row['reason'];
    const capsuleVersion = row['capsule_version'];
    return {
      streamId: text(row, 'streamId'),
      sequence: integer(row, 'sequence'),
      complete: false,
      ...(typeof reason === 'string' ? { reason } : {}),
      ...(typeof capsuleVersion === 'number' ? { capsuleVersion } : {}),
    };
  });
}

/** Writes the fold position of one stream, or removes it when `position` is `undefined`. The caller holds the transaction. */
export function writeDesignUnitFoldPosition(db: Database, streamId: string, position: DesignUnitFoldPosition | undefined): void {
  if (position === undefined) {
    db.prepare('DELETE FROM design_unit_folds WHERE streamId = ?').run(streamId);
    return;
  }
  db.prepare('INSERT OR REPLACE INTO design_unit_folds (streamId, sequence, complete, reason, capsule_version) VALUES (?, ?, ?, ?, ?)')
    .run(streamId, position.sequence, position.complete ? 1 : 0, position.reason ?? null, position.capsuleVersion ?? null);
}

/**
 * Reads each link row of one kind whose target is under the path `prefix`, in every stream, in the stored order.
 * A prefix that ends with `/` names a directory. Another prefix names the file itself or a directory of that name.
 */
export function readDesignUnitLinksUnder(db: Database, kind: string, prefix: string): DesignUnitLinkOfStream[] {
  const directory = prefix.endsWith('/') ? prefix : `${prefix}/`;
  const rows = rowsOf(db.prepare('SELECT streamId, kind, from_ref, to_ref FROM design_unit_links WHERE kind = ? AND (to_ref = ? OR substr(to_ref, 1, ?) = ?) ORDER BY streamId, position')
    .all(kind, prefix, directory.length, directory));
  return rows.map(row => ({ streamId: text(row, 'streamId'), kind: text(row, 'kind'), from: text(row, 'from_ref'), to: text(row, 'to_ref') }));
}
