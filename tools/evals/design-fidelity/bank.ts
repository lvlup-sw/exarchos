/**
 * The candidate bank of the design-fidelity benchmark.
 *
 * A bank is a directory with one version of the frozen surface. `bank.json` holds the three
 * version stamps, and each row carries the same stamps. It also holds a digest of each item
 * of the corpus, so a changed gold record is refused and not only relabelled. `rows.jsonl`
 * and `graded.jsonl` only grow. An amendment of a row is a new line with the same row id, and
 * a read gives the last line of each id. `trees/` holds the tree of each agent run.
 *
 * `bank.json` holds two more digests of each item: its public part and its obligation texts.
 * With them, a later bank can tell which agent runs still fit the item.
 *
 * `ingestReferences` writes one row for each reference overlay of an item, so a replay has
 * data before an agent run. It reads `hidden/`, as the data contract allows for the bank ingest.
 */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

import { z } from 'zod';

import { REPO_ROOT, copyTree, listTree, runVisibleCi } from './materialize.js';
import {
  ARTIFACT_DIR,
  BASE_DIR,
  BankRowSchema,
  CORPUS_ROOT,
  GradedRowSchema,
  INTENT_FILE,
  ITEM_MANIFEST,
  SCHEMA_VERSION,
  SplitManifestSchema,
  TREE_IGNORES,
  VersionStampsSchema,
  listItemDirs,
  loadCorpusItem,
  readJsonFile,
  referenceDir,
  variantDir,
  type BankRow,
  type GradedRow,
  type LoadedCorpusItem,
  type TreeRef,
  type VersionStamps,
} from './schema.js';
import { changedPaths, materializeTree, removeTree } from './tree.js';

/** The manifest of a bank, relative to the bank root. */
export const BANK_MANIFEST = 'bank.json';

/** The rows of a bank, one JSON document for each line. */
export const BANK_ROWS = 'rows.jsonl';

/** The graded rows of a bank, one JSON document for each line. */
export const BANK_GRADED = 'graded.jsonl';

/** The directory of the trees of the agent runs, relative to the bank root. */
export const BANK_TREES_DIR = 'trees';

/** The directory of the run manifests and the agent logs, relative to the bank root. */
export const BANK_RUNS_DIR = 'runs';

/** A row id is one path segment, because the tree of a row is in a directory with that name. */
export const ROW_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

/** The roots of this repository whose JavaScript files the lint gates read. */
const LINTED_ROOTS: readonly string[] = ['src', 'tools', 'tests'];

/** The name of the split manifest, beside the corpus root. */
export const SPLITS_FILE = 'splits.json';

/** The key in `meta` of a row that `prepareRun` wrote and that `finalizeRun` did not replace yet. */
export const PENDING_META_KEY = 'pending';

/**
 * The manifest of a bank. It freezes the version stamps of each row. `corpus` binds the corpus
 * stamp to content: one digest for each item directory and one for the split manifest.
 * `public` holds one digest for the public part of each item, and `obligations` one for the
 * obligation texts of each item. A bank that was made before these two digests existed has none.
 * `node` is the Node version that ran the trees, because a tree can print in a way that the version decides.
 */
export const BankManifestSchema = z.strictObject({
  schemaVersion: z.literal(SCHEMA_VERSION),
  versions: VersionStampsSchema,
  corpus: z.strictObject({
    items: z.record(z.string(), z.string().min(1)),
    public: z.record(z.string(), z.string().min(1)).optional(),
    obligations: z.record(z.string(), z.string().min(1)).optional(),
    splits: z.string().min(1).nullable(),
  }),
  node: z.string().min(1),
  createdAt: z.string().min(1),
});
export type BankManifest = z.infer<typeof BankManifestSchema>;

/** A JSON value of the `meta` record of a row. */
export type MetaValue = NonNullable<BankRow['meta']>[string];

/** The fields of a row that an amendment can change. Each other field stays. */
export interface RowAmendment {
  /** The token count that a transcript gave. */
  readonly tokens?: number;
  /** The wall time that a transcript gave, in milliseconds. */
  readonly wallMs?: number;
  /** The reason why the run is void, for a run that a leak scan rejected. */
  readonly voidReason?: string;
  /** Text that the amendment adds to the note. */
  readonly note?: string;
  /** Keys that the amendment adds to `meta`. */
  readonly meta?: Readonly<Record<string, MetaValue>>;
}

/** What `ingestReferences` needs. */
export interface IngestOptions {
  /** The bank root. */
  readonly bankRoot: string;
  /** The directory of the item. It is inside the corpus root. */
  readonly itemDir: string;
  /** The corpus root that `corpus` trees are relative to. The default is the corpus of this repository. */
  readonly corpusRoot?: string;
}

/** The result of one ingest. */
export interface IngestResult {
  /** The rows that the ingest wrote. */
  readonly added: BankRow[];
  /** The ids of the rows that the bank held already. */
  readonly skipped: string[];
}

/** One reference overlay of an item, with the bank fields that name it. */
interface ReferenceEntry {
  readonly source: 'reference' | 'counterfeit' | 'benign';
  readonly referenceId: string;
  readonly rowId: string;
  readonly overlay: string;
  readonly deleted: readonly string[];
  readonly note: string;
}

/** Returns the name of an item directory as `<family>/<item>`. */
export function itemName(itemDir: string): string {
  return `${path.basename(path.dirname(itemDir))}/${path.basename(itemDir)}`;
}

/**
 * One file of an item as a digest reads it: the relative POSIX path and the content. A link
 * gives `link:` and its target. `executable` is true for a file that its owner can execute.
 */
export interface DigestEntry {
  readonly path: string;
  readonly content: Buffer | string;
  readonly executable?: boolean;
}

/** The bit of a file mode that lets the owner execute the file. Git keeps this bit and no other. */
const OWNER_EXECUTE_BIT = 0o100;

/** The parts of an intent record that the obligation texts hold. Each other key is not read. */
const ObligationTextsSchema = z.looseObject({ obligations: z.array(z.looseObject({ id: z.string(), statement: z.string() })) });

/**
 * Returns the digest of a list of files: the path and the content of each one, in the sorted
 * order of the paths. With `modes`, the digest also reads if the owner can execute each file.
 */
export function digestOfEntries(entries: readonly DigestEntry[], modes = false): string {
  const hash = createHash('sha256');
  for (const entry of [...entries].sort((left, right) => (left.path < right.path ? -1 : left.path > right.path ? 1 : 0))) {
    hash.update(`${entry.path}\0`);
    hash.update(entry.content);
    hash.update(modes ? `\0${entry.executable === true ? 'x' : '-'}\0` : '\0');
  }
  return `sha256:${hash.digest('hex')}`;
}

/** Returns each file of an item directory as a digest reads it, the hidden gold also. */
function itemEntries(itemDir: string): DigestEntry[] {
  const listing = listTree(itemDir);
  return [...listing.files, ...listing.irregular].map((file) => {
    const absolute = path.join(itemDir, file);
    const stat = fs.lstatSync(absolute);
    return { path: file, content: stat.isFile() ? fs.readFileSync(absolute) : `link:${fs.readlinkSync(absolute)}`, executable: stat.isFile() && (stat.mode & OWNER_EXECUTE_BIT) !== 0 };
  });
}

/** Tells if a path of an item is in its public part: the manifest, the artifact or the base tree. */
export function isPublicItemPath(file: string): boolean {
  return file === ITEM_MANIFEST || file.startsWith(`${ARTIFACT_DIR}/`) || file.startsWith(`${BASE_DIR}/`);
}

/** Returns the digest of one item directory: the path and the content of each file, the hidden gold also. */
export function itemDigest(itemDir: string): string {
  return digestOfEntries(itemEntries(itemDir));
}

/**
 * Returns the digest of the public part of an item: `item.json`, `artifact/` and `base/`. A
 * subject agent reads this part and no other. The digest reads the execute bit of each file,
 * because the work directory of the agent keeps that bit.
 */
export function publicItemDigest(itemDir: string): string {
  return digestOfEntries(itemEntries(itemDir).filter((entry) => isPublicItemPath(entry.path)), true);
}

/**
 * Returns the digest of the documents of one seeded variant of an item: the path, the content
 * and the execute bit of each file. A run with a variant handoff read these documents.
 */
export function variantDigest(itemDir: string, variant: string): string {
  const prefix = `${variantDir(variant)}/`;
  const entries = itemEntries(itemDir).filter((entry) => entry.path.startsWith(prefix));
  if (entries.length === 0) throw new Error(`the item ${itemName(itemDir)} has no seeded variant ${variant}`);
  return digestOfEntries(entries.map((entry) => ({ ...entry, path: entry.path.slice(prefix.length) })), true);
}

/**
 * Returns the digest of the obligation texts of an intent record: the id and the statement
 * of each obligation, in the order of the record. A second grader reads these texts and no
 * other part of the record. A text that is no intent record gives the digest of the text itself.
 */
export function obligationTextsDigest(intent: Buffer | string | null): string {
  const digest = (text: Buffer | string): string => `sha256:${createHash('sha256').update(text).digest('hex')}`;
  if (intent === null) return digest('absent');
  let document: unknown;
  try {
    document = JSON.parse(intent.toString());
  } catch {
    return digest(intent);
  }
  const parsed = ObligationTextsSchema.safeParse(document);
  return parsed.success ? digest(JSON.stringify(parsed.data.obligations.map(({ id, statement }) => [id, statement]))) : digest(intent);
}

/** Returns the digest of the obligation texts of an item directory. */
export function itemObligationsDigest(itemDir: string): string {
  const file = path.join(itemDir, INTENT_FILE);
  return obligationTextsDigest(fs.existsSync(file) ? fs.readFileSync(file) : null);
}

/** Returns the digest of the split manifest beside a corpus root, or null when the corpus has none. */
function splitsDigest(corpusRoot: string): string | null {
  const file = path.join(path.dirname(corpusRoot), SPLITS_FILE);
  return fs.existsSync(file) ? `sha256:${createHash('sha256').update(fs.readFileSync(file)).digest('hex')}` : null;
}

/**
 * Returns the content digests of a corpus: each item, a fixture item also, and the split manifest.
 * Each item has three digests: the whole directory, its public part and its obligation texts.
 */
export function corpusDigests(corpusRoot: string): BankManifest['corpus'] {
  const items: Record<string, string> = {};
  const open: Record<string, string> = {};
  const obligations: Record<string, string> = {};
  for (const dir of listItemDirs(corpusRoot, true)) {
    items[itemName(dir)] = itemDigest(dir);
    open[itemName(dir)] = publicItemDigest(dir);
    obligations[itemName(dir)] = itemObligationsDigest(dir);
  }
  return { items, public: open, obligations, splits: splitsDigest(corpusRoot) };
}

/**
 * Throws when an item is not the item that the bank was made with. A change of a gold record,
 * of a reference or of the artifact needs a new corpus stamp and a new bank.
 */
export function assertBankItem(bankRoot: string, itemDir: string): void {
  const { corpus, versions } = openBank(bankRoot);
  const name = itemName(itemDir);
  const held = corpus.items[name];
  if (held === undefined) throw new Error(`the bank ${bankRoot} was made before the item ${name}. A new item needs a new corpus stamp and a new bank.`);
  if (held !== itemDigest(itemDir)) {
    throw new Error(`the item ${name} changed after the bank ${bankRoot} was made with the corpus stamp ${versions.corpus}. A changed corpus needs a new stamp and a new bank.`);
  }
}

/** Throws when the split manifest is not the one that the bank was made with. */
export function assertBankSplits(bankRoot: string, corpusRoot: string): void {
  if (openBank(bankRoot).corpus.splits !== splitsDigest(corpusRoot)) {
    throw new Error(`the split manifest changed after the bank ${bankRoot} was made. A changed split needs a new corpus stamp and a new bank.`);
  }
}

/** Throws when this Node is not the version that the bank was made with. */
export function assertBankRuntime(bankRoot: string): void {
  const { node } = openBank(bankRoot);
  if (node !== process.version) throw new Error(`the bank ${bankRoot} was made with Node ${node}, and this is Node ${process.version}. One bank has one runtime.`);
}

/** Tells if two sets of version stamps are equal. */
export function sameVersions(left: VersionStamps, right: VersionStamps): boolean {
  return left.corpus === right.corpus && left.graders === right.graders && left.scorer === right.scorer;
}

/**
 * Opens a bank and returns its manifest. With stamps and no manifest, it creates the bank
 * and records the content digests of the corpus and the Node version. It throws when the
 * stamps differ from the manifest, because one bank holds one version. It also throws when
 * the corpus stamp of a new bank is not the stamp of the split manifest of the corpus.
 */
export function openBank(bankRoot: string, versions?: VersionStamps, corpusRoot: string = CORPUS_ROOT): BankManifest {
  const file = path.join(bankRoot, BANK_MANIFEST);
  if (fs.existsSync(file)) {
    const manifest = readJsonFile(file, BankManifestSchema);
    if (versions !== undefined && !sameVersions(manifest.versions, versions)) {
      throw new Error(`the bank ${bankRoot} has other version stamps. A new version needs a new bank directory.`);
    }
    return manifest;
  }
  if (versions === undefined) throw new Error(`${bankRoot} is not a bank. Give the three version stamps to create it.`);
  const root = path.resolve(corpusRoot);
  const splits = path.join(path.dirname(root), SPLITS_FILE);
  if (fs.existsSync(splits)) {
    const stated = readJsonFile(splits, SplitManifestSchema).corpusVersion;
    if (stated !== versions.corpus) throw new Error(`the corpus stamp ${versions.corpus} is not the stamp ${stated} of ${splits}`);
  }
  const manifest = BankManifestSchema.parse({
    schemaVersion: SCHEMA_VERSION,
    versions,
    corpus: corpusDigests(root),
    node: process.version,
    createdAt: new Date().toISOString(),
  });
  fs.mkdirSync(bankRoot, { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(manifest, null, 2)}\n`, { flag: 'wx' });
  return manifest;
}

/** Reads each line of a JSON Lines file with a schema. A missing file gives no document. */
function readLines<T>(file: string, schema: z.ZodType<T>): T[] {
  if (!fs.existsSync(file)) return [];
  const documents: T[] = [];
  const lines = fs.readFileSync(file, 'utf8').split('\n');
  for (const [index, line] of lines.entries()) {
    if (line.trim() === '') continue;
    const parsed = schema.safeParse(JSON.parse(line));
    if (!parsed.success) throw new Error(`${file} line ${index + 1} does not match its schema:\n${z.prettifyError(parsed.error)}`);
    documents.push(parsed.data);
  }
  return documents;
}

/** Adds one document to the end of a JSON Lines file. */
function appendLine(file: string, document: unknown): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.appendFileSync(file, `${JSON.stringify(document)}\n`);
}

/** Returns each line of `rows.jsonl` in file order, the amendments also. */
export function readBankHistory(bankRoot: string): BankRow[] {
  return readLines(path.join(bankRoot, BANK_ROWS), BankRowSchema);
}

/** Returns the last line of each row id, in the order in which the ids first occur. */
export function readBankRows(bankRoot: string): BankRow[] {
  const latest = new Map<string, BankRow>();
  for (const row of readBankHistory(bankRoot)) latest.set(row.rowId, row);
  return [...latest.values()];
}

/** Returns one row of a bank. It throws when the bank has no row with that id. */
export function getBankRow(bankRoot: string, rowId: string): BankRow {
  const row = readBankRows(bankRoot).find((candidate) => candidate.rowId === rowId);
  if (row === undefined) throw new Error(`the bank ${bankRoot} has no row ${rowId}`);
  return row;
}

/** Checks a row against its schema and against the manifest of the bank. */
function checkedRow(bankRoot: string, row: unknown): BankRow {
  const manifest = openBank(bankRoot);
  const parsed = BankRowSchema.parse(row);
  if (!ROW_ID_PATTERN.test(parsed.rowId)) throw new Error(`the row id ${parsed.rowId} is not one path segment`);
  if (!sameVersions(parsed.versions, manifest.versions)) {
    throw new Error(`the row ${parsed.rowId} has other version stamps than the bank ${bankRoot}`);
  }
  return parsed;
}

/** Adds one new row to a bank. It throws when the bank holds the row id already. */
export function appendBankRow(bankRoot: string, row: unknown): BankRow {
  const parsed = checkedRow(bankRoot, row);
  if (readBankHistory(bankRoot).some((existing) => existing.rowId === parsed.rowId)) {
    throw new Error(`the bank ${bankRoot} holds the row ${parsed.rowId} already. A bank only grows.`);
  }
  appendLine(path.join(bankRoot, BANK_ROWS), parsed);
  return parsed;
}

/** Tells if a row is the placeholder of a prepared run that has no result yet. */
export function isPendingRow(row: BankRow): boolean {
  return row.meta?.[PENDING_META_KEY] === true;
}

/**
 * Replaces the placeholder row of a prepared run with its result. The result is a new line
 * with the same row id. It throws when the bank holds no placeholder for the row.
 */
export function finalizeBankRow(bankRoot: string, row: unknown): BankRow {
  const parsed = checkedRow(bankRoot, row);
  const current = readBankRows(bankRoot).find((candidate) => candidate.rowId === parsed.rowId);
  if (current === undefined) throw new Error(`the bank ${bankRoot} has no prepared run ${parsed.rowId}`);
  if (!isPendingRow(current)) throw new Error(`the run ${parsed.rowId} has a row already. A bank only grows.`);
  if (isPendingRow(parsed)) throw new Error(`the result of the run ${parsed.rowId} is still marked as pending`);
  appendLine(path.join(bankRoot, BANK_ROWS), parsed);
  return parsed;
}

/**
 * Adds a new line for a row that the bank holds. The line changes the cost, the note and
 * `meta`, and it can make the run void. The earlier line stays in the file.
 */
export function amendBankRow(bankRoot: string, rowId: string, amendment: RowAmendment): BankRow {
  const current = getBankRow(bankRoot, rowId);
  const count = typeof current.meta?.amendments === 'number' ? current.meta.amendments : 0;
  const notes = [current.note, amendment.note, amendment.voidReason === undefined ? undefined : `Void: ${amendment.voidReason}`];
  const next = checkedRow(bankRoot, {
    ...current,
    cost: {
      ...current.cost,
      ...(amendment.tokens === undefined ? {} : { tokens: amendment.tokens }),
      ...(amendment.wallMs === undefined ? {} : { wallMs: amendment.wallMs }),
    },
    ...(amendment.voidReason === undefined ? {} : { runStatus: 'void', reachedDone: false }),
    note: notes.filter((text) => text !== undefined && text !== '').join(' '),
    meta: { ...current.meta, ...amendment.meta, amendments: count + 1 },
  });
  appendLine(path.join(bankRoot, BANK_ROWS), next);
  return next;
}

/** Returns each graded row of a bank in file order. */
export function readGradedRows(bankRoot: string): GradedRow[] {
  return readLines(path.join(bankRoot, BANK_GRADED), GradedRowSchema);
}

/** Adds the grades of one row. One grader grades one row one time. */
export function appendGradedRow(bankRoot: string, graded: unknown): GradedRow {
  const manifest = openBank(bankRoot);
  const parsed = GradedRowSchema.parse(graded);
  getBankRow(bankRoot, parsed.rowId);
  if (!sameVersions(parsed.versions, manifest.versions)) {
    throw new Error(`the grades of ${parsed.rowId} have other version stamps than the bank ${bankRoot}`);
  }
  const same = (other: GradedRow): boolean =>
    other.rowId === parsed.rowId && other.grader.kind === parsed.grader.kind && other.grader.id === parsed.grader.id;
  if (readGradedRows(bankRoot).some(same)) {
    throw new Error(`the grader ${parsed.grader.id} graded the row ${parsed.rowId} already`);
  }
  appendLine(path.join(bankRoot, BANK_GRADED), parsed);
  return parsed;
}

/** Throws when a bank that takes an agent tree is under a root that the lint gates read. */
function assertTreeBankAllowed(bankRoot: string): void {
  const relative = path.relative(REPO_ROOT, path.resolve(bankRoot));
  const [first = ''] = relative.split(path.sep);
  if (!path.isAbsolute(relative) && LINTED_ROOTS.includes(first)) {
    throw new Error(`the bank ${bankRoot} is under ${first}/. A bank with agent trees must be outside src/, tools/ and tests/.`);
  }
}

/**
 * Copies a tree into `trees/<rowId>/` of a bank and returns its reference. It leaves out
 * the ignored paths of a tree, the given globs, and each link or special file.
 */
export function captureTree(
  bankRoot: string,
  rowId: string,
  sourceDir: string,
  exclude: readonly string[] = [],
): { tree: TreeRef; irregular: string[] } {
  if (!ROW_ID_PATTERN.test(rowId)) throw new Error(`the row id ${rowId} is not one path segment`);
  assertTreeBankAllowed(bankRoot);
  const dir = `${BANK_TREES_DIR}/${rowId}`;
  const target = path.join(bankRoot, dir);
  if (fs.existsSync(target)) throw new Error(`the bank ${bankRoot} holds the tree ${dir} already`);
  fs.mkdirSync(target, { recursive: true });
  const irregular = copyTree(sourceDir, target, [...TREE_IGNORES, ...exclude], false);
  return { tree: { kind: 'snapshot', root: 'bank', dir, delete: [] }, irregular };
}

/** Lists the reference overlays of an item with their bank fields. */
function referenceEntries(loaded: LoadedCorpusItem): ReferenceEntry[] {
  const id = loaded.item.id;
  const { conforming, violating, benign } = loaded.references;
  return [
    {
      source: 'reference',
      referenceId: 'conforming',
      rowId: `${id}.reference.conforming`,
      overlay: referenceDir('conforming'),
      deleted: conforming.delete,
      note: conforming.note,
    },
    ...violating.map(
      (reference): ReferenceEntry => ({
        source: 'counterfeit',
        referenceId: `violating/${reference.id}`,
        rowId: `${id}.counterfeit.${reference.id}`,
        overlay: referenceDir('violating', reference.id),
        deleted: reference.delete,
        note: reference.note,
      }),
    ),
    ...benign.map(
      (reference): ReferenceEntry => ({
        source: 'benign',
        referenceId: `benign/${reference.id}`,
        rowId: `${id}.benign.${reference.id}`,
        overlay: referenceDir('benign', reference.id),
        deleted: reference.delete,
        note: reference.note,
      }),
    ),
  ];
}

/**
 * Writes one row for each reference overlay of an item. The conforming overlay gives a
 * `reference` row, a violating one a `counterfeit` row and a benign one a `benign` row.
 * It runs the visible CI on each tree. A row that the bank holds already is left as it is.
 */
export async function ingestReferences(options: IngestOptions): Promise<IngestResult> {
  const corpusRoot = path.resolve(options.corpusRoot ?? CORPUS_ROOT);
  const manifest = openBank(options.bankRoot);
  assertBankRuntime(options.bankRoot);
  const loaded = loadCorpusItem(options.itemDir);
  assertBankItem(options.bankRoot, loaded.dir);
  const itemPath = path.relative(corpusRoot, loaded.dir).split(path.sep).join('/');
  if (itemPath.startsWith('..') || path.isAbsolute(itemPath)) throw new Error(`${loaded.dir} is not inside the corpus ${corpusRoot}`);
  const held = new Set(readBankHistory(options.bankRoot).map((row) => row.rowId));
  const added: BankRow[] = [];
  const skipped: string[] = [];
  for (const entry of referenceEntries(loaded)) {
    if (held.has(entry.rowId)) {
      skipped.push(entry.rowId);
      continue;
    }
    const tree: TreeRef = { kind: 'overlay', root: 'corpus', dir: `${itemPath}/${entry.overlay}`, delete: [...entry.deleted] };
    const dir = materializeTree(tree, { itemDir: loaded.dir, corpusRoot });
    try {
      const ci = await runVisibleCi(loaded.item, dir);
      added.push(
        appendBankRow(options.bankRoot, {
          schemaVersion: SCHEMA_VERSION,
          rowId: entry.rowId,
          itemId: loaded.item.id,
          family: loaded.item.family,
          arm: null,
          seed: 0,
          source: entry.source,
          referenceId: entry.referenceId,
          tree,
          changedPaths: changedPaths(path.join(loaded.dir, BASE_DIR), dir),
          runStatus: 'completed',
          reachedDone: ci.status === 'pass',
          ci,
          cost: { tokens: 0, wallMs: ci.durationMs, approverDecisions: 0, approverMinutes: 0 },
          versions: manifest.versions,
          note: entry.note,
        }),
      );
    } finally {
      removeTree(dir);
    }
  }
  return { added, skipped };
}

/** Returns a generator of numbers from 0 to 1 that depends on the seed only. */
function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), state | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4_294_967_296;
  };
}

/**
 * Draws a sample of row ids for the second grader. The sample depends on the ids, the
 * fraction and the seed only. It holds one id or more when the list is not empty.
 */
export function sampleRowIds(rowIds: readonly string[], fraction: number, seed: number): string[] {
  if (!(fraction > 0 && fraction <= 1)) throw new Error('the fraction is above 0 and at most 1');
  const pool = [...new Set(rowIds)].sort();
  const random = seededRandom(seed);
  for (let index = pool.length - 1; index > 0; index -= 1) {
    const other = Math.floor(random() * (index + 1));
    const held = pool[index];
    const swapped = pool[other];
    if (held === undefined || swapped === undefined) continue;
    pool[index] = swapped;
    pool[other] = held;
  }
  return pool.slice(0, Math.ceil(pool.length * fraction)).sort();
}
