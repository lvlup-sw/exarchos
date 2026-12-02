/**
 * The move of agent runs from an earlier bank into the bank of the current corpus version.
 *
 * A subject agent reads the public part of an item and nothing else. So its run fits a later
 * corpus version when that public part did not change. `migrateBank` moves such a row with its
 * tree, its run record, its transcript extract, its cost line and its independent grades.
 * It moves no reference row and no grade of the automated grader. The ingest writes each
 * reference again, and `grade` gives each moved row grades of the current grader.
 *
 * The earlier bank pins a digest of each item directory. A bank of this code also pins the
 * public part and the obligation texts of each item. For a bank with no such digest, the
 * caller names the git commit that the bank was made at. The module reads `hidden/intent.json`
 * for the obligation texts only. It reads the earlier bank and never writes to it.
 *
 * A run with a variant handoff read the documents of one seeded variant. Its run record pins
 * their digest, and the row moves only when the variant still has those documents.
 */
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

import { z } from 'zod';

import { CONFIRMED_GRADER } from './agreement.js';
import {
  BANK_GRADED,
  BANK_RUNS_DIR,
  appendBankRow,
  appendGradedRow,
  assertBankItem,
  assertBankRuntime,
  captureTree,
  digestOfEntries,
  isPendingRow,
  isPublicItemPath,
  itemDigest,
  itemName,
  itemObligationsDigest,
  obligationTextsDigest,
  openBank,
  publicItemDigest,
  readBankRows,
  readGradedRows,
  variantDigest,
  type BankManifest,
  type DigestEntry,
} from './bank.js';
import { CORPUS_ROOT, GradedRowSchema, INTENT_FILE, ITEM_MANIFEST, variantDir, type BankRow, type GradedRow, type VersionStamps } from './schema.js';

/** The key in `meta` of a row and of a graded row that names the bank that it came from. */
export const MIGRATED_META_KEY = 'migratedFrom';

/** The cost file of a bank, relative to the bank root. `transcripts --costs` writes it there. */
export const BANK_COSTS_FILE = 'run-costs.jsonl';

/** The directory of the transcript extracts of a bank, relative to the bank root. */
export const BANK_TRANSCRIPTS_DIR = 'transcripts';

/** The end of the name of the transcript extract of a run. The run id comes before it. */
export const EXTRACT_SUFFIX = '.extract.jsonl';

/** The ends of the names of the files of one run in `runs/`: the manifest and the agent log. */
const RUN_FILE_SUFFIXES: readonly string[] = ['.json', '.agent.log'];

/** The most bytes that one git command can print. An item is far below it. */
const GIT_OUTPUT_LIMIT_BYTES = 268_435_456;

/** The mode of a symbolic link in a git tree. */
const GIT_LINK_MODE = '120000';

/** The mode of a file in a git tree that its owner can execute. */
const GIT_EXECUTABLE_MODE = '100755';

/** The part of a cost line that names its run. Each other key is copied as it is. */
const CostLineSchema = z.looseObject({ runId: z.string().min(1) });

/** What `migrateBank` needs. */
export interface MigrateOptions {
  /** The root of the earlier bank. The module never writes to it. */
  readonly fromBank: string;
  /** The root of the bank of the current corpus version. It exists already. */
  readonly bankRoot: string;
  /** The corpus root. The default is the corpus of this repository. */
  readonly corpusRoot?: string;
  /** The git commit that the earlier bank was made at. A bank that pins no public digest needs it for a changed item. */
  readonly commit?: string;
  /** Files with graded rows of an independent grader of the earlier bank, one JSON document for each line. */
  readonly gradesFiles?: readonly string[];
  /** The cost file of the earlier bank. The default is `run-costs.jsonl` of that bank. */
  readonly costsFile?: string;
  /** The directory of the transcript extracts of the earlier bank. The default is `transcripts/` of that bank. */
  readonly transcriptsDir?: string;
}

/** One row that did not move, with the reason. */
export interface RefusedRow {
  readonly rowId: string;
  readonly item: string;
  readonly reason: string;
}

/** One set of independent grades that did not move, with the reason. */
export interface LeftGrades {
  readonly rowId: string;
  readonly grader: string;
  readonly reason: string;
}

/** What `migrateBank` did. Each list holds row ids in the order of the earlier bank. */
export interface MigrateResult {
  /** The mark that each moved row carries in `meta`. */
  readonly from: MigrationMark;
  /** The rows that this call moved. */
  readonly moved: string[];
  /** The rows that an earlier call moved. This call moved no part of them a second time. */
  readonly already: string[];
  /** The agent rows that did not move. */
  readonly refused: RefusedRow[];
  /** The number of reference rows of the earlier bank. No call moves one. */
  readonly references: number;
  /** The parts that this call copied. */
  readonly copied: { readonly trees: number; readonly runFiles: number; readonly extracts: number; readonly costs: number; readonly grades: number };
  /** The independent grades that this call left in the earlier bank. */
  readonly gradesLeft: LeftGrades[];
}

/** The mark of a moved row: the directory name, the stamps and the creation time of the earlier bank. */
export interface MigrationMark {
  readonly bank: string;
  readonly corpus: string;
  readonly graders: string;
  readonly scorer: string;
  readonly createdAt: string;
}

/** The two digests of an item that decide what moves: the public part and the obligation texts. */
interface ItemPins {
  readonly publicPart: string;
  readonly obligations: string;
}

/** What the module decided for the rows of one item. */
type ItemFit = { readonly moves: true; readonly gradesFit: boolean } | { readonly moves: false; readonly reason: string };

/**
 * Runs git in a directory and returns its standard output as bytes. Git reads each path as it
 * is written. A command that fails throws. A git command that reads no input can end before
 * the write to its input ends. The pipe then gives an error, which has a listener here, so the
 * result of the command alone decides.
 */
export function git(cwd: string, args: readonly string[], input = ''): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const env = { ...process.env, GIT_LITERAL_PATHSPECS: '1' };
    const child = execFile('git', [...args], { cwd, env, encoding: 'buffer', maxBuffer: GIT_OUTPUT_LIMIT_BYTES }, (error, stdout, stderr) => {
      if (error === null) resolve(stdout);
      else reject(new Error(`git ${args[0] ?? ''} failed: ${stderr.toString().trim() || error.message}`));
    });
    child.stdin?.on('error', () => undefined);
    if (input === '') child.stdin?.end();
    else child.stdin?.end(input);
  });
}

/** Returns each object of the output of `git cat-file --batch`, in the order of the request. */
function batchObjects(output: Buffer, count: number): Buffer[] {
  const objects: Buffer[] = [];
  let offset = 0;
  for (let index = 0; index < count; index += 1) {
    const lineEnd = output.indexOf(0x0a, offset);
    const size = Number(/^[0-9a-f]+ blob (\d+)$/.exec(output.subarray(offset, lineEnd === -1 ? offset : lineEnd).toString())?.[1] ?? Number.NaN);
    if (lineEnd === -1 || !Number.isInteger(size)) throw new Error('git cat-file gave an object that is no blob');
    objects.push(output.subarray(lineEnd + 1, lineEnd + 1 + size));
    offset = lineEnd + 1 + size + 1;
  }
  return objects;
}

/**
 * Returns each file of an item directory as one git commit holds it, with paths relative to
 * the item. The entries have the form that `itemDigest` reads from the working tree, so the
 * two digests compare. `executable` comes from the file mode that the commit holds.
 */
async function itemEntriesAt(itemDir: string, commit: string): Promise<DigestEntry[]> {
  if (!/^[A-Za-z0-9][A-Za-z0-9._/~^-]*$/.test(commit)) throw new Error(`${commit} is no name of a git commit`);
  const top = fs.realpathSync((await git(itemDir, ['rev-parse', '--show-toplevel'])).toString().trim());
  const prefix = path.relative(top, fs.realpathSync(itemDir)).split(path.sep).join('/');
  if (prefix === '' || prefix.startsWith('..')) throw new Error(`${itemDir} is not below the git checkout ${top}`);
  const sha = (await git(top, ['rev-parse', '--verify', '--quiet', `${commit}^{commit}`])).toString().trim();
  const listing = (await git(top, ['ls-tree', '-r', '-z', '--full-tree', sha, '--', prefix])).toString();
  const records = listing
    .split('\0')
    .filter((record) => record !== '')
    .map((record) => {
      const match = /^(\d+) (\w+) ([0-9a-f]+)\t(.*)$/s.exec(record);
      if (match === null || match[2] !== 'blob') throw new Error(`the commit ${commit} holds an entry below ${prefix} that is no file`);
      return { mode: match[1] ?? '', object: match[3] ?? '', path: (match[4] ?? '').slice(prefix.length + 1) };
    });
  if (records.length === 0) return [];
  const contents = batchObjects(await git(top, ['cat-file', '--batch'], `${records.map((record) => record.object).join('\n')}\n`), records.length);
  return records.map((record, index) => {
    const content = contents[index] ?? Buffer.alloc(0);
    return { path: record.path, content: record.mode === GIT_LINK_MODE ? `link:${content.toString()}` : content, executable: record.mode === GIT_EXECUTABLE_MODE };
  });
}

/**
 * Returns the two digests of an item as it was when the earlier bank was made, or the reason
 * why they are not known. The digests come from the manifest of the earlier bank. For a bank
 * with none, they come from the named commit, which counts only when its item has the digest
 * that the earlier bank pins. With no commit, they come from the item itself when its content
 * did not change. That last route cannot see a change of the execute bit of a file alone.
 */
async function earlierPins(earlier: BankManifest, itemDir: string, commit: string | undefined): Promise<ItemPins | string> {
  const name = itemName(itemDir);
  const pinned = earlier.corpus.items[name];
  if (pinned === undefined) return `the earlier bank pins no digest of the item ${name}`;
  const publicPart = earlier.corpus.public?.[name];
  const obligations = earlier.corpus.obligations?.[name];
  if (publicPart !== undefined && obligations !== undefined) return { publicPart, obligations };
  if (commit === undefined) {
    if (pinned === itemDigest(itemDir)) return { publicPart: publicItemDigest(itemDir), obligations: itemObligationsDigest(itemDir) };
    return `the item ${name} changed, and the earlier bank pins no digest of its public part. Name the commit that the bank was made at.`;
  }
  const entries = await itemEntriesAt(itemDir, commit);
  if (digestOfEntries(entries) !== pinned) return `the item ${name} at the commit ${commit} is not the item that the earlier bank pins`;
  const intent = entries.find((entry) => entry.path === INTENT_FILE);
  return { publicPart: digestOfEntries(entries.filter((entry) => isPublicItemPath(entry.path)), true), obligations: obligationTextsDigest(intent?.content ?? null) };
}

/** Decides if the rows of one item move, and if their independent grades move with them. */
async function fitOf(earlier: BankManifest, bankRoot: string, itemDir: string, commit: string | undefined): Promise<ItemFit> {
  const name = itemName(itemDir);
  if (!fs.existsSync(path.join(itemDir, ITEM_MANIFEST))) return { moves: false, reason: `the corpus has no item ${name}` };
  assertBankItem(bankRoot, itemDir);
  const pins = await earlierPins(earlier, itemDir, commit);
  if (typeof pins === 'string') return { moves: false, reason: pins };
  if (pins.publicPart !== publicItemDigest(itemDir)) {
    return { moves: false, reason: `the public part of the item ${name} changed after the earlier bank was made. An agent run reads that part, so the run does not fit the item.` };
  }
  return { moves: true, gradesFit: pins.obligations === itemObligationsDigest(itemDir) };
}

/** The field of a run record that pins the documents of a variant handoff. */
const HandoffPinSchema = z.looseObject({ handoffDigest: z.string().min(1).optional() });

/**
 * Returns the reason why a row with a variant handoff does not move, or null when it moves.
 * The row moves when its run record pins the digest that the variant has now.
 */
function variantMisfit(fromBank: string, row: BankRow, itemDir: string): string | null {
  if (row.variant === undefined) return null;
  const record = path.join(fromBank, BANK_RUNS_DIR, `${row.rowId}.json`);
  const pinned = fs.existsSync(record) ? HandoffPinSchema.parse(JSON.parse(fs.readFileSync(record, 'utf8'))).handoffDigest : undefined;
  if (pinned === undefined) return `the run got the seeded variant ${row.variant}, and its run record pins no digest of the documents of the variant`;
  const documents = path.join(itemDir, ...variantDir(row.variant).split('/'));
  if (!fs.existsSync(documents) || variantDigest(itemDir, row.variant) !== pinned) {
    return `the documents of the seeded variant ${row.variant} changed after the run. The run read them, so it does not fit the item.`;
  }
  return null;
}

/** Copies one file when the source exists and the target does not. It tells if it copied the file. */
function copyNew(source: string, target: string): boolean {
  if (!fs.existsSync(source) || fs.existsSync(target)) return false;
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.copyFileSync(source, target);
  return true;
}

/** Returns each line of a JSON Lines file as text with its parsed document. A missing file gives no line. */
function jsonLines(file: string): { text: string; document: unknown }[] {
  if (!fs.existsSync(file)) return [];
  return fs
    .readFileSync(file, 'utf8')
    .split('\n')
    .filter((line) => line.trim() !== '')
    .map((text) => {
      const document: unknown = JSON.parse(text);
      return { text, document };
    });
}

/** Returns the run id of each cost line of a file. */
function costRunIds(file: string): Set<string> {
  return new Set(jsonLines(file).map((line) => CostLineSchema.parse(line.document).runId));
}

/** Tells if a row of the current bank carries the mark of the earlier bank. */
function isMovedFrom(row: BankRow, mark: MigrationMark): boolean {
  const held = row.meta?.[MIGRATED_META_KEY];
  return typeof held === 'object' && held !== null && !Array.isArray(held) && held.corpus === mark.corpus && held.createdAt === mark.createdAt;
}

/** Returns the absolute directory of the tree of a row of the earlier bank, or null for a row with no tree. A tree outside the bank throws. */
function treeDirOf(fromBank: string, row: BankRow): string | null {
  if (row.tree === null) return null;
  const dir = path.resolve(fromBank, ...row.tree.dir.split('/'));
  const relative = path.relative(fromBank, dir);
  if (row.tree.kind !== 'snapshot' || row.tree.root !== 'bank' || relative === '' || relative.startsWith('..') || path.isAbsolute(relative)) {
    throw new Error(`the tree of the agent row ${row.rowId} is no snapshot inside the earlier bank`);
  }
  return dir;
}

/** Reads the independent graded rows that the caller named and those of the earlier bank. A grade that comes from the automated grader is refused. */
function independentGrades(fromBank: string, files: readonly string[]): GradedRow[] {
  const named = files.flatMap((file) => {
    if (!fs.existsSync(file)) throw new Error(`the grades file ${file} is absent`);
    return jsonLines(file).map((line) => GradedRowSchema.parse(line.document));
  });
  for (const graded of named) {
    if (graded.grader.kind === 'automated' || graded.grader.id === CONFIRMED_GRADER.id) {
      throw new Error(`the grades of ${graded.grader.id} for ${graded.rowId} come from the automated grader. Give the grades of an independent grader only.`);
    }
  }
  const held = fs.existsSync(path.join(fromBank, BANK_GRADED)) ? readGradedRows(fromBank) : [];
  return [...held.filter((graded) => graded.grader.kind !== 'automated' && graded.grader.id !== CONFIRMED_GRADER.id), ...named];
}

/**
 * Moves the agent rows of an earlier bank into the bank of the current corpus version. A row
 * moves only when the public part of its item has the content that the earlier bank saw. Each
 * moved row gets the stamps of the current bank and the mark of the earlier bank. Its
 * independent grades move with it when the obligation texts of the item did not change. A
 * second call copies no part a second time. The two banks must have one Node version.
 */
export async function migrateBank(options: MigrateOptions): Promise<MigrateResult> {
  const corpusRoot = path.resolve(options.corpusRoot ?? CORPUS_ROOT);
  const fromBank = path.resolve(options.fromBank);
  const bankRoot = path.resolve(options.bankRoot);
  const earlier = openBank(fromBank);
  const current = openBank(bankRoot);
  if (fs.realpathSync(fromBank) === fs.realpathSync(bankRoot)) throw new Error('the earlier bank and the current bank are one directory');
  assertBankRuntime(bankRoot);
  if (earlier.node !== current.node) {
    throw new Error(`the earlier bank ran its trees with Node ${earlier.node}, and the current bank is of Node ${current.node}. One bank has one runtime.`);
  }
  const mark: MigrationMark = { bank: path.basename(fromBank), ...earlier.versions, createdAt: earlier.createdAt };
  const versions: VersionStamps = current.versions;
  const rows = readBankRows(fromBank);
  const grades = independentGrades(fromBank, options.gradesFiles ?? []);
  const costLines = jsonLines(options.costsFile ?? path.join(fromBank, BANK_COSTS_FILE));
  const extracts = options.transcriptsDir ?? path.join(fromBank, BANK_TRANSCRIPTS_DIR);
  const result: MigrateResult = {
    from: mark,
    moved: [],
    already: [],
    refused: [],
    references: rows.filter((row) => row.source !== 'agent-run').length,
    copied: { trees: 0, runFiles: 0, extracts: 0, costs: 0, grades: 0 },
    gradesLeft: [],
  };
  const copied = { trees: 0, runFiles: 0, extracts: 0, costs: 0, grades: 0 };
  const fits = new Map<string, ItemFit>();
  const heldRows = new Map(readBankRows(bankRoot).map((row) => [row.rowId, row]));
  const costsFile = path.join(bankRoot, BANK_COSTS_FILE);
  const heldCosts = costRunIds(costsFile);
  for (const row of rows.filter((candidate) => candidate.source === 'agent-run')) {
    const itemDir = path.join(corpusRoot, row.family, row.itemId);
    const item = `${row.family}/${row.itemId}`;
    const held = heldRows.get(row.rowId);
    if (held !== undefined && !isMovedFrom(held, mark)) {
      result.refused.push({ rowId: row.rowId, item, reason: 'the current bank holds another row with this id' });
      continue;
    }
    if (isPendingRow(row)) {
      result.refused.push({ rowId: row.rowId, item, reason: 'the run is prepared and not finalized' });
      continue;
    }
    let fit = fits.get(item);
    if (fit === undefined) {
      fit = await fitOf(earlier, bankRoot, itemDir, options.commit);
      fits.set(item, fit);
    }
    if (!fit.moves) {
      result.refused.push({ rowId: row.rowId, item, reason: fit.reason });
      continue;
    }
    const misfit = variantMisfit(fromBank, row, itemDir);
    if (misfit !== null) {
      result.refused.push({ rowId: row.rowId, item, reason: misfit });
      continue;
    }
    if (held === undefined) {
      const source = treeDirOf(fromBank, row);
      const tree = source === null ? null : captureTree(bankRoot, row.rowId, source).tree;
      copied.trees += tree === null ? 0 : 1;
      for (const suffix of RUN_FILE_SUFFIXES) {
        const name = `${row.rowId}${suffix}`;
        copied.runFiles += copyNew(path.join(fromBank, BANK_RUNS_DIR, name), path.join(bankRoot, BANK_RUNS_DIR, name)) ? 1 : 0;
      }
      const extract = `${row.rowId}${EXTRACT_SUFFIX}`;
      copied.extracts += copyNew(path.join(extracts, extract), path.join(bankRoot, BANK_TRANSCRIPTS_DIR, extract)) ? 1 : 0;
      appendBankRow(bankRoot, { ...row, tree, versions, meta: { ...row.meta, [MIGRATED_META_KEY]: { ...mark } } });
      result.moved.push(row.rowId);
    } else {
      result.already.push(row.rowId);
    }
    for (const line of costLines) {
      if (CostLineSchema.parse(line.document).runId !== row.rowId || heldCosts.has(row.rowId)) continue;
      fs.appendFileSync(costsFile, `${line.text}\n`);
      heldCosts.add(row.rowId);
      copied.costs += 1;
    }
    for (const graded of grades.filter((candidate) => candidate.rowId === row.rowId)) {
      if (!fit.gradesFit) {
        result.gradesLeft.push({ rowId: row.rowId, grader: graded.grader.id, reason: `the obligation texts of the item ${item} changed after the earlier bank was made` });
        continue;
      }
      const same = (other: GradedRow): boolean => other.rowId === graded.rowId && other.grader.kind === graded.grader.kind && other.grader.id === graded.grader.id;
      if (readGradedRows(bankRoot).some(same)) continue;
      appendGradedRow(bankRoot, { ...graded, versions, meta: { ...graded.meta, [MIGRATED_META_KEY]: { ...mark } } });
      copied.grades += 1;
    }
  }
  return { ...result, copied };
}
