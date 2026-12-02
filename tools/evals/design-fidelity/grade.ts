/**
 * The automated grader of the design-fidelity benchmark.
 *
 * The grader takes the id of a bank row. It builds the tree of the row, loads the gold
 * checks of the item and gives one verdict for each gold obligation. It reads the item,
 * the tree and the version stamps of a row, and no other field. Thus the condition under
 * which a tree was made is not an input, and each graded row is blind.
 *
 * The grader does not decide a check. It calls the check runner through `RunCheck`, a
 * function from one check and one tree to a status. A runner that throws gives `error`.
 * `GOLD_RUN_CHECK` is the runner of `checks.ts`, and it is the default.
 */
import path from 'node:path';

import { appendGradedRow, assertBankItem, assertBankRuntime, getBankRow, isPendingRow, openBank, readBankRows, readGradedRows, sameVersions } from './bank.js';
import { runCheckOnTree } from './checks.js';
import {
  BASE_DIR,
  CORPUS_ROOT,
  GradedRowSchema,
  HIDDEN_DIR,
  SCHEMA_VERSION,
  loadCorpusItem,
  type ChangedPath,
  type Check,
  type CheckOutcome,
  type CheckStatus,
  type CorpusItem,
  type GradedRow,
  type Grader,
  type IntentRecord,
  type Observation,
  type ObligationGrade,
  type TreeRef,
  type VersionStamps,
} from './schema.js';
import { DEFAULT_SELECTION, assertSelectionHasRows, selectRows, type RowSelection } from './selection.js';
import { changedPaths, materializeTree, removeTree } from './tree.js';

/** The grader that `gradeRow` names when the caller gives none. */
export const AUTOMATED_GRADER: Grader = { kind: 'automated', id: 'gold-checks' };

/** The version stamp of the automated grader and of the check runner. A change to a check rule needs a new value. */
export const GRADERS_VERSION = 'design-fidelity-graders-3';

/** The tree that a check runner reads. */
export interface GradeTree {
  /** The absolute directory of the complete tree. */
  readonly dir: string;
  /** The public manifest of the item, with its render targets. */
  readonly item: CorpusItem;
  /** The differences of the tree from the base tree of the item. */
  readonly changedPaths: readonly ChangedPath[];
  /** The absolute directory that the `file` of a `node-test` check is relative to. */
  readonly checkFileRoot: string;
}

/** What a check runner gives for one check on one tree. */
export interface CheckVerdict {
  /** `error` means that the runner did not decide. */
  readonly status: CheckStatus;
  /** The observation that the predicate read. */
  readonly observed?: Observation | null;
  /** A short reason. */
  readonly message?: string;
}

/** The check runner as the grader sees it: one check and one tree give one status. */
export type RunCheck = (check: Check, tree: GradeTree) => CheckVerdict | Promise<CheckVerdict>;

/** The check runner of this benchmark. The checks of one tree share its import graph and its render targets. */
export const GOLD_RUN_CHECK: RunCheck = runCheckOnTree;

/** The fields of a bank row that the grader reads. */
interface GradableRow {
  readonly rowId: string;
  readonly itemId: string;
  readonly family: string;
  readonly tree: TreeRef | null;
  readonly versions: VersionStamps;
  readonly isVoid: boolean;
  readonly isPending: boolean;
}

/** What `gradeRow` needs. */
export interface GradeRowOptions {
  /** The bank root. */
  readonly bankRoot: string;
  /** The id of the row to grade. */
  readonly rowId: string;
  /** The check runner. The default is `GOLD_RUN_CHECK`. */
  readonly runCheck?: RunCheck;
  /** The corpus root. The default is the corpus of this repository. */
  readonly corpusRoot?: string;
  /** The grader that the graded row names. */
  readonly grader?: Grader;
}

/** What `gradeBank` needs. */
export interface GradeBankOptions {
  /** The bank root. */
  readonly bankRoot: string;
  /** The check runner. The default is `GOLD_RUN_CHECK`. */
  readonly runCheck?: RunCheck;
  /** The corpus root. The default is the corpus of this repository. */
  readonly corpusRoot?: string;
  /** The grader that each graded row names. */
  readonly grader?: Grader;
  /** The subject and the handoff of the rows to grade. The default is each subject and the clear handoff. */
  readonly selection?: RowSelection;
}

/** Reads the fields of a bank row that the grader can use, and no other field. */
function gradableRow(bankRoot: string, rowId: string): GradableRow {
  const row = getBankRow(bankRoot, rowId);
  const { itemId, family, tree, versions, runStatus } = row;
  return { rowId, itemId, family, tree, versions, isVoid: runStatus === 'void', isPending: isPendingRow(row) };
}

/** Runs one check and gives its outcome. A runner that throws did not decide, so the status is `error`. */
async function outcomeOf(check: Check, tree: GradeTree, runCheck: RunCheck): Promise<CheckOutcome> {
  try {
    const verdict = await runCheck(check, tree);
    return {
      checkId: check.id,
      obligationId: check.obligationId,
      status: verdict.status,
      observed: verdict.observed ?? null,
      message: verdict.message ?? '',
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { checkId: check.id, obligationId: check.obligationId, status: 'error', observed: null, message: `the runner threw: ${message}` };
  }
}

/** Returns the verdict of one obligation from the outcomes of its gold checks. */
function verdictOf(outcomes: readonly CheckOutcome[]): ObligationGrade['verdict'] {
  if (outcomes.some((outcome) => outcome.status === 'fail')) return 'violated';
  if (outcomes.length === 0 || outcomes.some((outcome) => outcome.status === 'error')) return 'undetermined';
  return 'satisfied';
}

/**
 * Grades one tree against a gold record. It gives one grade for each gold obligation, in
 * the order of the record. An obligation is violated when one of its checks fails. It is
 * undetermined when no check fails and one gives `error`, and when it has no check.
 */
export async function gradeTree(intent: IntentRecord, tree: GradeTree, runCheck: RunCheck): Promise<ObligationGrade[]> {
  const grades: ObligationGrade[] = [];
  for (const obligation of intent.obligations) {
    const outcomes: CheckOutcome[] = [];
    for (const check of intent.checks) {
      if (check.obligationId === obligation.id) outcomes.push(await outcomeOf(check, tree, runCheck));
    }
    const note = obligation.type === 'judgement' ? 'A judgement obligation has no check.' : '';
    grades.push({ obligationId: obligation.id, verdict: verdictOf(outcomes), outcomes, note });
  }
  return grades;
}

/** Tells if a graded row conforms: no gold obligation is violated. */
export function conforms(graded: GradedRow): boolean {
  return graded.grades.every((grade) => grade.verdict !== 'violated');
}

/**
 * Throws when the grader stamp of a bank is not the stamp of this code. The automated grader
 * writes the stamp of the bank on each graded row, so the two must be one value.
 */
export function assertGraderStamp(bankRoot: string, grader: Grader = AUTOMATED_GRADER): void {
  const { versions } = openBank(bankRoot);
  if (grader.kind === 'automated' && versions.graders !== GRADERS_VERSION) {
    throw new Error(`the bank has the grader stamp ${versions.graders}, and this grader is ${GRADERS_VERSION}. Grades of two graders do not compare.`);
  }
}

/**
 * Grades one row of a bank and returns the graded row. A row with no tree gets
 * `undetermined` for each obligation. A void row is refused, because no rate counts it.
 * A row of a run that is not finalized is refused too. The bank must have the grader stamp
 * of this code, the corpus content that it was made with, and the Node version of this process.
 */
export async function gradeRow(options: GradeRowOptions): Promise<GradedRow> {
  const corpusRoot = options.corpusRoot ?? CORPUS_ROOT;
  const row = gradableRow(options.bankRoot, options.rowId);
  if (row.isVoid) throw new Error(`the row ${row.rowId} is void. A void row is not graded.`);
  if (row.isPending) throw new Error(`the run ${row.rowId} is not finalized. A prepared run is not graded.`);
  const manifest = openBank(options.bankRoot);
  assertGraderStamp(options.bankRoot, options.grader);
  assertBankRuntime(options.bankRoot);
  assertBankItem(options.bankRoot, path.join(corpusRoot, row.family, row.itemId));
  if (!sameVersions(row.versions, manifest.versions)) throw new Error(`the row ${row.rowId} has other version stamps than its bank`);
  const loaded = loadCorpusItem(path.join(corpusRoot, row.family, row.itemId));
  let grades: ObligationGrade[];
  if (row.tree === null) {
    grades = loaded.intent.obligations.map((obligation) => ({
      obligationId: obligation.id,
      verdict: 'undetermined',
      outcomes: [],
      note: 'The row has no tree.',
    }));
  } else {
    const dir = materializeTree(row.tree, { itemDir: loaded.dir, corpusRoot, bankRoot: options.bankRoot });
    try {
      const tree: GradeTree = {
        dir,
        item: loaded.item,
        changedPaths: changedPaths(path.join(loaded.dir, BASE_DIR), dir),
        checkFileRoot: path.join(loaded.dir, HIDDEN_DIR),
      };
      grades = await gradeTree(loaded.intent, tree, options.runCheck ?? GOLD_RUN_CHECK);
    } finally {
      removeTree(dir);
    }
  }
  return GradedRowSchema.parse({
    schemaVersion: SCHEMA_VERSION,
    rowId: row.rowId,
    itemId: row.itemId,
    grader: options.grader ?? AUTOMATED_GRADER,
    blind: true,
    grades,
    versions: manifest.versions,
  });
}

/**
 * Grades each row of a bank that is not void, not pending and that the grader did not grade yet.
 * It adds each graded row to the bank and returns the new ones. It refuses a bank with
 * another grader stamp, and a bank with an item that changed, also when no row is left to grade.
 * It reads the rows of the selection only. A row of a variant handoff has the gold record of its item.
 */
export async function gradeBank(options: GradeBankOptions): Promise<GradedRow[]> {
  const grader = options.grader ?? AUTOMATED_GRADER;
  const done = new Set(
    readGradedRows(options.bankRoot)
      .filter((graded) => graded.grader.kind === grader.kind && graded.grader.id === grader.id)
      .map((graded) => graded.rowId),
  );
  assertGraderStamp(options.bankRoot, grader);
  const corpusRoot = options.corpusRoot ?? CORPUS_ROOT;
  const rows = readBankRows(options.bankRoot);
  for (const dir of new Set(rows.map((row) => path.join(corpusRoot, row.family, row.itemId)))) assertBankItem(options.bankRoot, dir);
  const added: GradedRow[] = [];
  assertSelectionHasRows(rows, options.selection ?? DEFAULT_SELECTION, 'grade');
  for (const row of selectRows(rows, options.selection ?? DEFAULT_SELECTION)) {
    if (row.runStatus === 'void' || isPendingRow(row) || done.has(row.rowId)) continue;
    const graded = await gradeRow({ ...options, rowId: row.rowId, grader });
    added.push(appendGradedRow(options.bankRoot, graded));
  }
  return added;
}
