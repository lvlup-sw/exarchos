/**
 * The replay of capsules on a candidate bank of the design-fidelity benchmark.
 *
 * A settlement is one set of capsules that the settle stand-in ran on the rows of a bank.
 * It is the directory `settlements/<name>/` of the bank. `capsules/` and `alignments/` hold
 * one document for each item, and `results.jsonl` holds one settle result for each row.
 * The file only grows. `scoreBank` joins the rows, the grades and one settlement, and it
 * gives them to the scorer.
 *
 * Settle reads the public part of an item and the capsule. The gold provider reads
 * `hidden/`: only the pipeline smoke test uses it. The scorer reads the gold types, as the
 * data contract allows for a grader.
 */
import fs from 'node:fs';
import path from 'node:path';

import { z } from 'zod';

import { BANK_RUNS_DIR, ROW_ID_PATTERN, SPLITS_FILE, assertBankItem, assertBankRuntime, assertBankSplits, isPendingRow, openBank, readBankRows, readGradedRows } from './bank.js';
import { admitSeparatingChecks, checkContext } from './checks.js';
import type { Refusal } from './checks.js';
import { canonicalJson } from './checks/json.js';
import { AUTOMATED_GRADER, assertGraderStamp } from './grade.js';
import {
  AlignmentSchema,
  ArmSchema,
  BASE_DIR,
  CORPUS_ROOT,
  CapsuleSchema,
  HIDDEN_DIR,
  SCHEMA_VERSION,
  SettleResultSchema,
  SplitManifestSchema,
  goldCapsule,
  loadCorpusItem,
  loadPublicItem,
  readJsonFile,
  type Alignment,
  type Arm,
  type BankRow,
  type Capsule,
  type Experiment,
  type Grader,
  type ScoreCase,
  type SettleResult,
  type Split,
} from './schema.js';
import { SCORER_VERSION, goldIndexFromIntents, scoreRun, type ScoreRunResult } from './score.js';
import { DEFAULT_SELECTION, assertOneSubject, assertOneVariant, assertSelectionHasRows, isSelected, modelMisfits, selectRows, selectionLabel, type RowSelection } from './selection.js';
import { ledgerDigest, settleTree } from './settle.js';
import { materializeTree, removeTree } from './tree.js';

/** The directory of the settlements, relative to the bank root. */
export const BANK_SETTLEMENTS_DIR = 'settlements';

/** The settle results of a settlement, one JSON document for each line. */
export const SETTLEMENT_RESULTS = 'results.jsonl';

/** The file names of a capsule and of its alignment in a capsule directory, below `<itemId>/`. */
export const CAPSULE_FILES = { capsule: 'capsule.json', alignment: 'alignment.json' } as const;

/** The aligner that the gold provider names. A gold capsule has the gold identifiers, so each pair is an identity. */
export const IDENTITY_ALIGNER: Grader = { kind: 'automated', id: 'identity' };

/** The capsule of one item with the documents that a replay needs. */
export interface CapsuleSource {
  readonly capsule: Capsule;
  /** The alignment of the capsule obligations to the gold obligations. Settle does not read it. */
  readonly alignment: Alignment;
  /** The directory that the `file` of a `node-test` check of the capsule is relative to. */
  readonly checkRoot: string;
  /** The checks that separate a conforming tree from a violating tree. Only a provider that tested them on trees lists one. */
  readonly treeSeparated?: readonly string[];
}

/** Gives the capsule of an item from the directory of the item. */
export type CapsuleProvider = (itemDir: string) => CapsuleSource;

/** What `settleBank` needs. */
export interface SettleBankOptions {
  /** The bank root. */
  readonly bankRoot: string;
  /** The name of the settlement. It is one path segment. */
  readonly name: string;
  /** The source of the capsule of each item. */
  readonly provider: CapsuleProvider;
  /** The corpus root. The default is the corpus of this repository. */
  readonly corpusRoot?: string;
  /** The subject and the handoff of the rows to settle. The default is each subject and the clear handoff. */
  readonly selection?: RowSelection;
}

/** The result of one `settleBank` call. */
export interface SettleBankResult {
  /** The settle results that the call wrote. */
  readonly added: SettleResult[];
  /** The rows that the settlement held already. */
  readonly skipped: string[];
  /** The rows with no tree and the void rows. They get no settle result. */
  readonly unsettled: string[];
  /** Each check that separation refused, for each capsule that the call admitted. */
  readonly refusals: Refusal[];
}

/** The documents of one settlement. */
export interface Settlement {
  /** The admitted capsule of each item, by item id. */
  readonly capsules: ReadonlyMap<string, Capsule>;
  /** The alignment of each capsule, by item id. */
  readonly alignments: ReadonlyMap<string, Alignment>;
  /** The settle result of each row, by row id. */
  readonly results: ReadonlyMap<string, SettleResult>;
}

/** What `scoreBank` needs. */
export interface ScoreBankOptions {
  /** The bank root. */
  readonly bankRoot: string;
  /** The experiment that the report names. */
  readonly experiment: Experiment;
  /** The name of a settlement, or null for a report with no settle side. */
  readonly settlement?: string | null;
  /** Only the rows of the families of this split. It needs the split manifest. */
  readonly split?: Split | null;
  /** Only the runs of this arm. */
  readonly arm?: Arm | null;
  /** The corpus root. The default is the corpus of this repository. */
  readonly corpusRoot?: string;
  /** The split manifest. The default is `splits.json` beside the corpus root. */
  readonly splitsFile?: string;
  /** The grader whose grades are the ground truth. The default is the automated grader. */
  readonly grader?: Grader;
  /** The confidence level of each interval. */
  readonly level?: number;
  /** The subject and the handoff of the rows to score. The default is each subject and the clear handoff. */
  readonly selection?: RowSelection;
}

/**
 * Builds the capsule that copies the gold record of an item. Only the pipeline smoke test uses it.
 * It lists each gold check as tested on trees, because the gold audit runs each one on each reference tree.
 */
export const goldCapsuleProvider: CapsuleProvider = (itemDir) => {
  const loaded = loadCorpusItem(itemDir);
  const capsule = goldCapsule(loaded.intent);
  const alignment = AlignmentSchema.parse({
    schemaVersion: SCHEMA_VERSION,
    capsuleId: capsule.capsuleId,
    itemId: capsule.itemId,
    aligner: IDENTITY_ALIGNER,
    pairs: capsule.obligations.map((obligation) => ({ capsuleObligationId: obligation.id, goldObligationId: obligation.id })),
  });
  return { capsule, alignment, checkRoot: path.join(loaded.dir, HIDDEN_DIR), treeSeparated: capsule.checks.map((check) => check.id) };
};

/**
 * Returns a provider that reads `<dir>/<itemId>/capsule.json` and `alignment.json`. The
 * directory of the capsule is the root of its `node-test` files. It reads no hidden file.
 */
export function capsuleDirProvider(dir: string): CapsuleProvider {
  return (itemDir) => {
    const root = path.join(path.resolve(dir), loadPublicItem(itemDir).id);
    return {
      capsule: readJsonFile(path.join(root, CAPSULE_FILES.capsule), CapsuleSchema),
      alignment: readJsonFile(path.join(root, CAPSULE_FILES.alignment), AlignmentSchema),
      checkRoot: root,
    };
  };
}

/** Returns the directory of a settlement. It refuses a name that is not one path segment. */
function settlementDir(bankRoot: string, name: string): string {
  if (!ROW_ID_PATTERN.test(name)) throw new Error(`the settlement name ${name} is not one path segment`);
  return path.join(bankRoot, BANK_SETTLEMENTS_DIR, name);
}

/** Reads each settle result of a settlement in file order. A missing file gives none. */
function readResults(file: string): SettleResult[] {
  if (!fs.existsSync(file)) return [];
  return fs
    .readFileSync(file, 'utf8')
    .split('\n')
    .filter((line) => line.trim() !== '')
    .map((line) => SettleResultSchema.parse(JSON.parse(line)));
}

/** Writes a document of a settlement. A second write must give the same document, because one settlement has one capsule for each item. */
function writeOnce(file: string, document: unknown, label: string): void {
  if (fs.existsSync(file)) {
    const held: unknown = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (canonicalJson(held) !== canonicalJson(document)) throw new Error(`the settlement holds another ${label}. A new capsule needs a new settlement name.`);
    return;
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(document, null, 2)}\n`);
}

/** Checks the documents of a provider against the item and against each other. */
function checkedSource(source: CapsuleSource, itemId: string): CapsuleSource {
  if (source.capsule.itemId !== itemId) throw new Error(`the capsule ${source.capsule.capsuleId} names the item ${source.capsule.itemId}, not ${itemId}`);
  if (source.alignment.itemId !== itemId || source.alignment.capsuleId !== source.capsule.capsuleId) {
    throw new Error(`the alignment of ${itemId} does not name the capsule ${source.capsule.capsuleId}`);
  }
  return source;
}

/**
 * Settles each row of a bank that has a tree and no result in the settlement. Separation
 * admits the checks of each capsule first, and the settlement stores the admitted capsule.
 * A void row and a row with no tree get no result. A capsule that pins a digest must have
 * that digest before admission. The stored capsule pins the digest of the admitted ledger.
 * It reads the rows of the selection only.
 */
export async function settleBank(options: SettleBankOptions): Promise<SettleBankResult> {
  const corpusRoot = path.resolve(options.corpusRoot ?? CORPUS_ROOT);
  openBank(options.bankRoot);
  assertBankRuntime(options.bankRoot);
  const dir = settlementDir(options.bankRoot, options.name);
  const resultsFile = path.join(dir, SETTLEMENT_RESULTS);
  const held = new Set(readResults(resultsFile).map((result) => result.rowId));
  const sources = new Map<string, CapsuleSource>();
  const result: SettleBankResult = { added: [], skipped: [], unsettled: [], refusals: [] };

  const bankRows = readBankRows(options.bankRoot);
  assertSelectionHasRows(bankRows, options.selection ?? DEFAULT_SELECTION, 'settle');
  for (const row of selectRows(bankRows, options.selection ?? DEFAULT_SELECTION)) {
    if (row.runStatus === 'void' || row.tree === null || isPendingRow(row)) {
      result.unsettled.push(row.rowId);
      continue;
    }
    if (held.has(row.rowId)) {
      result.skipped.push(row.rowId);
      continue;
    }
    const itemDir = path.join(corpusRoot, row.family, row.itemId);
    const item = loadPublicItem(itemDir);
    let source = sources.get(row.itemId);
    if (source === undefined) {
      assertBankItem(options.bankRoot, itemDir);
      const given = checkedSource(options.provider(itemDir), item.id);
      const pinned = given.capsule.digest;
      if (pinned !== null && pinned !== ledgerDigest(given.capsule)) {
        throw new Error(`the capsule ${given.capsule.capsuleId} pins the digest ${pinned}, and its approved ledger has the digest ${ledgerDigest(given.capsule)}`);
      }
      const admitted = admitSeparatingChecks(given.capsule, { treeSeparated: given.treeSeparated ?? [] });
      result.refusals.push(...admitted.report.refusals);
      const capsule = pinned === null ? admitted.capsule : CapsuleSchema.parse({ ...admitted.capsule, digest: ledgerDigest(admitted.capsule), meta: { ...admitted.capsule.meta, pinnedDigest: pinned } });
      source = { ...given, capsule };
      writeOnce(path.join(dir, 'capsules', `${item.id}.json`), source.capsule, `capsule of ${item.id}`);
      writeOnce(path.join(dir, 'alignments', `${item.id}.json`), source.alignment, `alignment of ${item.id}`);
      sources.set(row.itemId, source);
    }
    const tree = materializeTree(row.tree, { itemDir, corpusRoot, bankRoot: options.bankRoot });
    try {
      const context = checkContext({ tree, baseDir: path.join(itemDir, BASE_DIR), renders: item.renders, checkRoot: source.checkRoot });
      const settled = await settleTree({ capsule: source.capsule, rowId: row.rowId, context });
      fs.appendFileSync(resultsFile, `${JSON.stringify(settled)}\n`);
      result.added.push(settled);
    } finally {
      removeTree(tree);
    }
  }
  return result;
}

/** Reads the documents of one settlement. It throws when the bank has no settlement with that name. */
export function readSettlement(bankRoot: string, name: string): Settlement {
  const dir = settlementDir(bankRoot, name);
  if (!fs.existsSync(dir)) throw new Error(`the bank ${bankRoot} has no settlement ${name}`);
  const documents = <T>(sub: string, read: (file: string) => T): Map<string, T> => {
    const found = new Map<string, T>();
    const root = path.join(dir, sub);
    if (!fs.existsSync(root)) return found;
    for (const entry of fs.readdirSync(root).sort()) {
      if (entry.endsWith('.json')) found.set(entry.slice(0, -'.json'.length), read(path.join(root, entry)));
    }
    return found;
  };
  const results = new Map<string, SettleResult>();
  for (const settled of readResults(path.join(dir, SETTLEMENT_RESULTS))) {
    if (results.has(settled.rowId)) throw new Error(`the settlement ${name} holds two results for the row ${settled.rowId}`);
    results.set(settled.rowId, settled);
  }
  return {
    capsules: documents('capsules', (file) => readJsonFile(file, CapsuleSchema)),
    alignments: documents('alignments', (file) => readJsonFile(file, AlignmentSchema)),
    results,
  };
}

/** The families of one split, or null when the score reads each family. */
function splitFamilies(options: ScoreBankOptions, corpusRoot: string): ReadonlySet<string> | null {
  const split = options.split ?? null;
  if (split === null) return null;
  if (options.splitsFile === undefined) assertBankSplits(options.bankRoot, corpusRoot);
  const manifest = readJsonFile(options.splitsFile ?? path.join(path.dirname(corpusRoot), SPLITS_FILE), SplitManifestSchema);
  return new Set(Object.keys(manifest.families).filter((family) => manifest.families[family] === split));
}

/** The fields of a run manifest that the score reads. */
const PreparedRunSchema = z.looseObject({ runId: z.string().min(1), arm: ArmSchema, family: z.string().min(1), subject: z.string().optional(), variant: z.string().optional() });

/**
 * Returns the id of each prepared run of the selection that has no row in the bank. Such a
 * run started and left no trace in `rows.jsonl`, so no denominator holds it.
 */
function runsWithNoRow(options: ScoreBankOptions, families: ReadonlySet<string> | null, rowIds: ReadonlySet<string>): string[] {
  const dir = path.join(options.bankRoot, BANK_RUNS_DIR);
  if (!fs.existsSync(dir)) return [];
  const missing: string[] = [];
  for (const entry of fs.readdirSync(dir).sort()) {
    if (!entry.endsWith('.json')) continue;
    const manifest = readJsonFile(path.join(dir, entry), PreparedRunSchema);
    if ((options.arm ?? null) !== null && manifest.arm !== options.arm) continue;
    if (families !== null && !families.has(manifest.family)) continue;
    if (!isSelected(manifest, options.selection ?? DEFAULT_SELECTION)) continue;
    if (!rowIds.has(manifest.runId)) missing.push(manifest.runId);
  }
  return missing;
}

/**
 * Scores the rows of a bank. A row with grades and a settle result is a full case. A row
 * with no grades stays in each denominator. With a settlement, each started row with a tree
 * needs a settle result, and each result needs a row. So a part of a settlement makes the
 * report void. A prepared run with no row makes it void too.
 *
 * It refuses a bank whose scorer stamp or grader stamp is not the stamp of this code, and a
 * bank whose corpus content changed.
 *
 * It reads the rows of the selection only. It refuses agent rows of two subjects or more, and
 * rows of two seeded variants or more. A row that names a subject and another model than the
 * model of that subject makes the report void.
 * With a subject or with the variant handoff, `meta` of the report names the selection.
 */
export function scoreBank(options: ScoreBankOptions): ScoreRunResult {
  const corpusRoot = path.resolve(options.corpusRoot ?? CORPUS_ROOT);
  const { versions } = openBank(options.bankRoot);
  if (versions.scorer !== SCORER_VERSION) {
    throw new Error(`the bank has the scorer stamp ${versions.scorer}, and this scorer is ${SCORER_VERSION}. Results of two scorers do not compare.`);
  }
  const grader = options.grader ?? AUTOMATED_GRADER;
  assertGraderStamp(options.bankRoot, grader);
  const grades = new Map(
    readGradedRows(options.bankRoot)
      .filter((graded) => graded.grader.kind === grader.kind && graded.grader.id === grader.id)
      .map((graded) => [graded.rowId, graded]),
  );
  const name = options.settlement ?? null;
  const settlement = name === null ? null : readSettlement(options.bankRoot, name);
  const families = splitFamilies(options, corpusRoot);
  const all = readBankRows(options.bankRoot);
  const arm = options.arm ?? null;
  const selection = options.selection ?? DEFAULT_SELECTION;
  assertSelectionHasRows(all, selection, 'score');
  const rows = selectRows(all, selection).filter((row) => (arm === null || row.arm === arm) && (families === null || families.has(row.family)));
  assertOneSubject(rows, 'score');
  assertOneVariant(rows, 'score');
  const itemDirs = [...new Set(rows.map((row) => path.join(corpusRoot, row.family, row.itemId)))];
  for (const dir of itemDirs) assertBankItem(options.bankRoot, dir);

  const problems = runsWithNoRow(options, families, new Set(all.map((row) => row.rowId))).map((runId) => `run ${runId}: the run is prepared and the bank holds no row for it`);
  problems.push(...modelMisfits(rows));
  const known = new Set(all.map((row) => row.rowId));
  for (const rowId of settlement?.results.keys() ?? []) {
    if (!known.has(rowId)) problems.push(`row ${rowId}: the settlement holds a result, and the bank holds no such row`);
  }
  const cases: ScoreCase[] = [];
  const ungraded: BankRow[] = [];
  for (const row of rows) {
    const graded = grades.get(row.rowId);
    if (graded === undefined) {
      ungraded.push(row);
      continue;
    }
    const settle = settlement?.results.get(row.rowId) ?? null;
    const capsule = settle === null ? null : (settlement?.capsules.get(row.itemId) ?? null);
    const alignment = settle === null ? null : (settlement?.alignments.get(row.itemId) ?? null);
    cases.push({ row, graded, capsule, alignment, settle });
  }
  const result = scoreRun({
    experiment: options.experiment,
    split: options.split ?? null,
    arm: options.arm ?? null,
    versions,
    cases,
    ungraded,
    gold: goldIndexFromIntents(itemDirs.map((dir) => loadCorpusItem(dir).intent)),
    requireSettle: settlement !== null,
    problems,
    ...(options.level === undefined ? {} : { level: options.level }),
  });
  if (selection.subject === null && selection.handoff === DEFAULT_SELECTION.handoff) return result;
  return { ...result, report: { ...result.report, meta: { ...result.report.meta, ...selectionLabel(selection) } } };
}
