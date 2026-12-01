/**
 * Tests of the candidate bank and of the automated grader.
 *
 * The bank suites ingest the reference overlays of the example item and prove that the row
 * file only grows. The grader suites give the grader a fake check runner, because the real
 * runner is another module. One suite proves that the grader does not read the arm of a row.
 */
import fs from 'node:fs';
import path from 'node:path';

import ts from 'typescript';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import {
  BANK_GRADED,
  BANK_MANIFEST,
  BANK_ROWS,
  SPLITS_FILE,
  amendBankRow,
  appendBankRow,
  appendGradedRow,
  captureTree,
  getBankRow,
  ingestReferences,
  openBank,
  readBankHistory,
  readBankRows,
  readGradedRows,
  sampleRowIds,
} from '../../../tools/evals/design-fidelity/bank.js';
import { AUTOMATED_GRADER, GRADERS_VERSION, conforms, gradeBank, gradeRow, gradeTree, type GradeTree } from '../../../tools/evals/design-fidelity/grade.js';
import { REPO_ROOT } from '../../../tools/evals/design-fidelity/materialize.js';
import {
  BASE_DIR,
  CORPUS_ROOT,
  GradedRowSchema,
  HIDDEN_DIR,
  SplitManifestSchema,
  loadCorpusItem,
  readJsonFile,
  type BankRow,
  type VersionStamps,
} from '../../../tools/evals/design-fidelity/schema.js';
import { makeTempDir, rmrf } from '../../../tools/test-helpers/temp-dir.js';
import { scriptedRunner, type RunnerCall } from './fixtures-arm/fake-runner.js';

const EXAMPLE_DIR = path.join(CORPUS_ROOT, '_example', 'status-badge');
const GRADER_SOURCE = path.join(REPO_ROOT, 'tools', 'evals', 'design-fidelity', 'grade.ts');
const VERSIONS: VersionStamps = {
  corpus: readJsonFile(path.join(path.dirname(CORPUS_ROOT), SPLITS_FILE), SplitManifestSchema).corpusVersion,
  graders: GRADERS_VERSION,
  scorer: 'test-1',
};

/** The budget of a test that runs the visible suite of each reference in a child process. */
const INGEST_BUDGET_MS = 120_000;

/** The gold obligations of the example, in the order of its intent record. */
const GOLD_IDS = ['B1', 'C1', 'V1', 'V2', 'S1', 'J1'];

/** The gold checks of the example, in the order in which the grader runs them. */
const GOLD_CHECK_IDS = ['B1-call', 'B1-test', 'C1-import', 'C1-markup', 'C1-built', 'V1-token', 'V1-ratio', 'V1-literals', 'V2-order', 'S1-paths'];

const CONFORMING = 'status-badge.reference.conforming';
const example = loadCorpusItem(EXAMPLE_DIR);
const tempDirs: string[] = [];

/** Creates a temp directory that the suite deletes at its end. */
function tempDir(): string {
  const dir = makeTempDir('df-grade-');
  tempDirs.push(dir);
  return dir;
}

/** Returns the verdict of each obligation of a graded row, by obligation id. */
function verdictsOf(graded: { grades: readonly { obligationId: string; verdict: string }[] }): Record<string, string> {
  return Object.fromEntries(graded.grades.map((grade) => [grade.obligationId, grade.verdict]));
}

/** Returns an agent-run row with a snapshot tree. The test states the arm and the row id. */
function agentRow(bankRoot: string, rowId: string, arm: BankRow['arm'], treeSource: string): BankRow {
  const { tree } = captureTree(bankRoot, rowId, treeSource);
  return appendBankRow(bankRoot, {
    schemaVersion: 1,
    rowId,
    itemId: 'status-badge',
    family: '_example',
    arm,
    seed: 1,
    source: 'agent-run',
    referenceId: null,
    tree,
    changedPaths: [],
    runStatus: 'completed',
    reachedDone: true,
    ci: { status: 'pass', exitCode: 0, durationMs: 1 },
    cost: { tokens: null, wallMs: 1 },
    versions: VERSIONS,
  });
}

/** Returns each name in a TypeScript source that reads or states an arm. Comments are not names. */
function armNames(source: string): string[] {
  const found: string[] = [];
  const visit = (node: ts.Node): void => {
    if ((ts.isIdentifier(node) || ts.isStringLiteralLike(node)) && /^arm$/i.test(node.text)) found.push(node.text);
    ts.forEachChild(node, visit);
  };
  visit(ts.createSourceFile('grade.ts', source, ts.ScriptTarget.ES2022, true));
  return found;
}

afterAll(() => {
  for (const dir of tempDirs) rmrf(dir);
});

describe('the candidate bank', () => {
  const bankRoot = path.join(tempDir(), 'bank');

  it('is created with three version stamps, and refuses other stamps later', () => {
    expect(() => openBank(bankRoot)).toThrow(/is not a bank/);
    expect(openBank(bankRoot, VERSIONS).versions).toEqual(VERSIONS);
    expect(openBank(bankRoot).versions).toEqual(VERSIONS);
    expect(fs.existsSync(path.join(bankRoot, BANK_MANIFEST))).toBe(true);
    expect(() => openBank(bankRoot, { ...VERSIONS, scorer: 'test-2' })).toThrow(/other version stamps/);
  });

  it('ingests each reference overlay of an item as a row with its source', { timeout: INGEST_BUDGET_MS }, async () => {
    const { added, skipped } = await ingestReferences({ bankRoot, itemDir: EXAMPLE_DIR });
    expect(skipped).toEqual([]);
    expect(added.map((row) => [row.rowId, row.source, row.referenceId])).toEqual([
      [CONFORMING, 'reference', 'conforming'],
      ...example.references.violating.map((reference) => [`status-badge.counterfeit.${reference.id}`, 'counterfeit', `violating/${reference.id}`]),
      ...example.references.benign.map((reference) => [`status-badge.benign.${reference.id}`, 'benign', `benign/${reference.id}`]),
    ]);
    expect(added).toHaveLength(1 + example.references.violating.length + example.references.benign.length);
    for (const row of added) {
      expect(row, row.rowId).toMatchObject({ arm: null, seed: 0, family: '_example', runStatus: 'completed', reachedDone: true });
      expect(row.ci, row.rowId).toMatchObject({ status: 'pass', exitCode: 0 });
      expect(row.versions).toEqual(VERSIONS);
      expect(row.tree, row.rowId).toMatchObject({ kind: 'overlay', root: 'corpus', delete: [] });
      expect(fs.existsSync(path.join(CORPUS_ROOT, row.tree?.dir ?? 'absent')), row.rowId).toBe(true);
      expect(row.changedPaths.length, row.rowId).toBeGreaterThan(0);
    }
    expect(getBankRow(bankRoot, CONFORMING).changedPaths).toEqual([
      { path: 'src/badge.css', change: 'modified' },
      { path: 'src/badge.js', change: 'modified' },
    ]);
    expect(getBankRow(bankRoot, 'status-badge.counterfeit.kit-wrapper').changedPaths).toContainEqual({ path: 'src/label-kit.js', change: 'added' });
  });

  it('leaves the rows as they are on a second ingest', { timeout: INGEST_BUDGET_MS }, async () => {
    const before = fs.readFileSync(path.join(bankRoot, BANK_ROWS), 'utf8');
    const { added, skipped } = await ingestReferences({ bankRoot, itemDir: EXAMPLE_DIR });
    expect(added).toEqual([]);
    expect(skipped).toHaveLength(readBankRows(bankRoot).length);
    expect(fs.readFileSync(path.join(bankRoot, BANK_ROWS), 'utf8')).toBe(before);
  });

  it('refuses a second row with a known id, a row with other stamps and a row that breaks the schema', () => {
    const row = getBankRow(bankRoot, CONFORMING);
    const before = fs.readFileSync(path.join(bankRoot, BANK_ROWS), 'utf8');
    expect(() => appendBankRow(bankRoot, row)).toThrow(/holds the row .* already/);
    expect(() => appendBankRow(bankRoot, { ...row, rowId: 'other', versions: { ...VERSIONS, corpus: 'test-2' } })).toThrow(/other version stamps/);
    expect(() => appendBankRow(bankRoot, { ...row, rowId: 'other/row' })).toThrow(/not one path segment/);
    expect(() => appendBankRow(bankRoot, { ...row, rowId: 'other', arm: 'A0' })).toThrow();
    expect(fs.readFileSync(path.join(bankRoot, BANK_ROWS), 'utf8')).toBe(before);
  });

  it('amends a row with a new line, and keeps the earlier line', () => {
    const rowId = 'status-badge.benign.kit-adapter';
    const before = fs.readFileSync(path.join(bankRoot, BANK_ROWS), 'utf8');
    const count = readBankRows(bankRoot).length;
    const costed = amendBankRow(bankRoot, rowId, { tokens: 4100, wallMs: 90_000, meta: { transcript: 't-1' } });
    expect(costed.cost).toMatchObject({ tokens: 4100, wallMs: 90_000 });
    expect(costed.meta).toEqual({ transcript: 't-1', amendments: 1 });
    const voided = amendBankRow(bankRoot, rowId, { voidReason: 'the transcript shows a read of the corpus' });
    expect(voided).toMatchObject({ runStatus: 'void', reachedDone: false, cost: { tokens: 4100 }, meta: { amendments: 2 } });
    expect(voided.note).toContain('Void: the transcript shows a read of the corpus');
    expect(fs.readFileSync(path.join(bankRoot, BANK_ROWS), 'utf8').startsWith(before)).toBe(true);
    expect(readBankHistory(bankRoot).filter((line) => line.rowId === rowId).map((line) => line.runStatus)).toEqual(['completed', 'completed', 'void']);
    expect(readBankRows(bankRoot)).toHaveLength(count);
    expect(getBankRow(bankRoot, rowId).runStatus).toBe('void');
    expect(() => amendBankRow(bankRoot, 'no-such-row', { tokens: 1 })).toThrow(/has no row/);
  });

  it('refuses a tree of an agent in a bank under a linted root of the repository', () => {
    const inside = path.join(REPO_ROOT, 'tests', 'evals', 'design-fidelity', 'never-created-bank');
    expect(() => captureTree(inside, 'r1', path.join(EXAMPLE_DIR, BASE_DIR))).toThrow(/outside src\/, tools\/ and tests\//);
    expect(fs.existsSync(inside)).toBe(false);
    expect(() => captureTree(bankRoot, '../r1', path.join(EXAMPLE_DIR, BASE_DIR))).toThrow(/not one path segment/);
  });

  it('draws the same sample of row ids for the same seed', () => {
    const ids = Array.from({ length: 40 }, (_, index) => `row-${String(index).padStart(2, '0')}`);
    const sample = sampleRowIds(ids, 0.15, 7);
    expect(sample).toHaveLength(6);
    expect(sampleRowIds([...ids].reverse(), 0.15, 7)).toEqual(sample);
    expect(sampleRowIds(ids, 0.15, 8)).not.toEqual(sample);
    expect(sample.every((id) => ids.includes(id))).toBe(true);
    expect(sampleRowIds(['only'], 0.15, 1)).toEqual(['only']);
    expect(sampleRowIds([], 0.15, 1)).toEqual([]);
    expect(() => sampleRowIds(ids, 0, 1)).toThrow();
  });
});

describe('the automated grader', () => {
  const bankRoot = path.join(tempDir(), 'bank');

  beforeAll(async () => {
    openBank(bankRoot, VERSIONS);
    await ingestReferences({ bankRoot, itemDir: EXAMPLE_DIR });
  }, INGEST_BUDGET_MS);

  it('gives one grade for each gold obligation, in the order of the gold record', async () => {
    const calls: RunnerCall[] = [];
    const graded = await gradeRow({ bankRoot, rowId: CONFORMING, runCheck: scriptedRunner({}, calls) });
    expect(GradedRowSchema.parse(graded)).toEqual(graded);
    expect(graded).toMatchObject({ rowId: CONFORMING, itemId: 'status-badge', grader: AUTOMATED_GRADER, blind: true, versions: VERSIONS });
    expect(graded.grades.map((grade) => grade.obligationId)).toEqual(GOLD_IDS);
    expect(example.intent.obligations.map((obligation) => obligation.id)).toEqual(GOLD_IDS);
    expect(verdictsOf(graded)).toEqual({ B1: 'satisfied', C1: 'satisfied', V1: 'satisfied', V2: 'satisfied', S1: 'satisfied', J1: 'undetermined' });
    expect(calls.map((call) => call.check.id)).toEqual(GOLD_CHECK_IDS);
    expect(graded.grades.flatMap((grade) => grade.outcomes.map((outcome) => outcome.checkId))).toEqual(GOLD_CHECK_IDS);
    expect(conforms(graded)).toBe(true);
  });

  it('gives the runner the complete tree of the row, and removes it after the grade', async () => {
    const calls: RunnerCall[] = [];
    let seen: { badge: string; kit: boolean; gold: boolean } | undefined;
    const runner = scriptedRunner({}, calls);
    await gradeRow({
      bankRoot,
      rowId: 'status-badge.counterfeit.kit-wrapper',
      runCheck: (check, tree) => {
        seen ??= {
          badge: fs.readFileSync(path.join(tree.dir, 'src/badge.js'), 'utf8'),
          kit: fs.existsSync(path.join(tree.dir, 'vendor/label-kit/index.js')),
          gold: fs.existsSync(path.join(tree.checkFileRoot, 'checks/b1-normalise.test.js')),
        };
        return runner(check, tree);
      },
    });
    const tree: GradeTree | undefined = calls[0]?.tree;
    expect(seen?.badge).toContain("from './label-kit.js'");
    expect(seen).toMatchObject({ kit: true, gold: true });
    expect(tree?.checkFileRoot).toBe(path.join(EXAMPLE_DIR, HIDDEN_DIR));
    expect(tree?.item.renders).toHaveProperty('shipped');
    expect(tree?.changedPaths).toContainEqual({ path: 'src/label-kit.js', change: 'added' });
    expect(tree === undefined || fs.existsSync(tree.dir)).toBe(false);
  });

  it('reads a failed check as violated, also beside an error of another check', async () => {
    const one = await gradeRow({ bankRoot, rowId: CONFORMING, runCheck: scriptedRunner({ 'V1-ratio': 'fail' }) });
    expect(verdictsOf(one)).toMatchObject({ V1: 'violated', V2: 'satisfied', C1: 'satisfied' });
    expect(conforms(one)).toBe(false);
    const both = await gradeRow({ bankRoot, rowId: CONFORMING, runCheck: scriptedRunner({ 'C1-import': 'error', 'C1-markup': 'fail' }) });
    expect(verdictsOf(both)).toMatchObject({ C1: 'violated' });
    const outcomes = both.grades.find((grade) => grade.obligationId === 'C1')?.outcomes ?? [];
    expect(outcomes.map((outcome) => [outcome.checkId, outcome.status])).toEqual([
      ['C1-import', 'error'],
      ['C1-markup', 'fail'],
      ['C1-built', 'pass'],
    ]);
  });

  it('reads an error with no failed check as undetermined, never as satisfied or violated', async () => {
    const errored = await gradeRow({ bankRoot, rowId: CONFORMING, runCheck: scriptedRunner({ 'B1-test': 'error' }) });
    expect(verdictsOf(errored)).toMatchObject({ B1: 'undetermined', C1: 'satisfied' });
    expect(conforms(errored)).toBe(true);
    const thrown = await gradeRow({ bankRoot, rowId: CONFORMING, runCheck: scriptedRunner({ 'S1-paths': 'throw' }) });
    expect(verdictsOf(thrown)).toMatchObject({ S1: 'undetermined' });
    const outcome = thrown.grades.find((grade) => grade.obligationId === 'S1')?.outcomes[0];
    expect(outcome).toMatchObject({ checkId: 'S1-paths', status: 'error', observed: null });
    expect(outcome?.message).toContain('no decision for S1-paths');
  });

  it('keeps the observation and the message of the runner in each outcome', async () => {
    const observed = { kind: 'changed-paths' as const, paths: [{ path: 'docs/a.md', change: 'added' as const }] };
    const grades = await gradeTree(
      example.intent,
      { dir: EXAMPLE_DIR, item: example.item, changedPaths: observed.paths, checkFileRoot: path.join(EXAMPLE_DIR, HIDDEN_DIR) },
      (check) => (check.kind === 'changed-paths' ? { status: 'fail', observed, message: 'docs/a.md is not allowed' } : { status: 'pass' }),
    );
    const scope = grades.find((grade) => grade.obligationId === 'S1');
    expect(scope?.verdict).toBe('violated');
    expect(scope?.outcomes).toEqual([{ checkId: 'S1-paths', obligationId: 'S1', status: 'fail', observed, message: 'docs/a.md is not allowed' }]);
    expect(grades.find((grade) => grade.obligationId === 'J1')).toMatchObject({ verdict: 'undetermined', outcomes: [] });
  });

  it('grades a row with no tree as undetermined, and calls no check', async () => {
    const row = getBankRow(bankRoot, CONFORMING);
    const timedOut = { ...row, rowId: 'status-badge.s9.timeout', source: 'agent-run', arm: 'A0', referenceId: null, tree: null };
    appendBankRow(bankRoot, { ...timedOut, runStatus: 'timeout', reachedDone: false, ci: { status: 'not-run', exitCode: null, durationMs: 0 } });
    const calls: RunnerCall[] = [];
    const graded = await gradeRow({ bankRoot, rowId: 'status-badge.s9.timeout', runCheck: scriptedRunner({}, calls) });
    expect(calls).toEqual([]);
    expect(graded.grades.map((grade) => grade.verdict)).toEqual(GOLD_IDS.map(() => 'undetermined'));
  });

  it('refuses a void row and an unknown row', async () => {
    amendBankRow(bankRoot, 'status-badge.counterfeit.label-first', { voidReason: 'a test makes this row void' });
    const runCheck = scriptedRunner({});
    await expect(gradeRow({ bankRoot, rowId: 'status-badge.counterfeit.label-first', runCheck })).rejects.toThrow(/is void/);
    await expect(gradeRow({ bankRoot, rowId: 'no-such-row', runCheck })).rejects.toThrow(/has no row/);
  });

  it('grades each row of the bank that is not void one time, and adds the grades to the bank', async () => {
    const gradable = readBankRows(bankRoot).filter((row) => row.runStatus !== 'void');
    const first = await gradeBank({ bankRoot, runCheck: scriptedRunner({ 'V2-order': 'fail' }) });
    expect(first.map((graded) => graded.rowId)).toEqual(gradable.map((row) => row.rowId));
    expect(gradable.length).toBeGreaterThanOrEqual(6);
    expect(first.every((graded) => verdictsOf(graded).V2 === 'violated' || graded.rowId.endsWith('.timeout'))).toBe(true);
    expect(readGradedRows(bankRoot)).toEqual(first);
    const before = fs.readFileSync(path.join(bankRoot, BANK_GRADED), 'utf8');
    expect(await gradeBank({ bankRoot, runCheck: scriptedRunner({}) })).toEqual([]);
    expect(fs.readFileSync(path.join(bankRoot, BANK_GRADED), 'utf8')).toBe(before);
    expect(() => appendGradedRow(bankRoot, first[0])).toThrow(/graded the row .* already/);
    const second = await gradeBank({ bankRoot, runCheck: scriptedRunner({}), grader: { kind: 'agent', id: 'second-grader' } });
    expect(second).toHaveLength(gradable.length);
  });
});

describe('the blindness of the grader', () => {
  const bankRoot = path.join(tempDir(), 'bank');
  const treeSource = path.join(tempDir(), 'tree');

  beforeAll(() => {
    openBank(bankRoot, VERSIONS);
    fs.cpSync(path.join(EXAMPLE_DIR, BASE_DIR), treeSource, { recursive: true });
    fs.cpSync(path.join(EXAMPLE_DIR, HIDDEN_DIR, 'references/conforming'), treeSource, { recursive: true });
  });

  it('gives the same grades and the same runner inputs for two rows that differ in the arm only', async () => {
    agentRow(bankRoot, 'row-one', 'A0', treeSource);
    agentRow(bankRoot, 'row-two', 'A3', treeSource);
    const grade = async (rowId: string): Promise<{ grades: unknown; inputs: unknown }> => {
      const calls: RunnerCall[] = [];
      const graded = await gradeRow({ bankRoot, rowId, runCheck: scriptedRunner({ 'V1-token': 'fail', 'B1-call': 'error' }, calls) });
      const inputs = calls.map((call) => ({ check: call.check, item: call.tree.item, changedPaths: call.tree.changedPaths, root: call.tree.checkFileRoot }));
      expect(JSON.stringify([graded, inputs])).not.toMatch(/"arm"|"A0"|"A3"|"seed"|"source"/);
      expect(Object.keys(graded).sort()).toEqual(['blind', 'grader', 'grades', 'itemId', 'rowId', 'schemaVersion', 'versions']);
      return { grades: graded.grades, inputs };
    };
    const one = await grade('row-one');
    const two = await grade('row-two');
    expect(one.inputs).toHaveLength(GOLD_CHECK_IDS.length);
    expect(two).toEqual(one);
  });

  it('has a source that names no arm', () => {
    const source = fs.readFileSync(GRADER_SOURCE, 'utf8');
    expect(source.length).toBeGreaterThan(2000);
    expect(armNames(source)).toEqual([]);
  });

  it('has a source scan that finds a read of the arm', () => {
    expect(armNames('export const leak = (row: { arm: string }): string => row.arm;')).toEqual(['arm', 'arm']);
    expect(armNames("export const leak = (row: Record<string, string>): string | undefined => row['arm'];")).toEqual(['arm']);
    expect(armNames('/** The grader never reads the arm. */\nexport const clean = 1;')).toEqual([]);
  });
});
