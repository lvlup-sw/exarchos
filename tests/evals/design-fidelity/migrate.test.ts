/**
 * Tests of the move of agent runs from an earlier bank into the bank of a later corpus version.
 *
 * Each scenario copies the example item into a temp corpus and makes an earlier bank with
 * runs of that copy. The edits of the runs are the fixed edits under `fixtures-arm/`. A
 * scenario then changes the copy as a corpus round does, and makes the bank of the new version.
 * No test starts a model.
 *
 * The suite fails when a row moves although the public part of its item changed. It fails
 * when a reference row or an automated grade moves. It also fails when a second call copies
 * a part a second time, and when a call changes the earlier bank.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterAll, describe, expect, it } from 'vitest';
import { z } from 'zod';

import {
  BANK_GRADED,
  BANK_MANIFEST,
  BANK_ROWS,
  BANK_RUNS_DIR,
  BANK_TREES_DIR,
  BankManifestSchema,
  appendBankRow,
  appendGradedRow,
  itemDigest,
  itemObligationsDigest,
  openBank,
  publicItemDigest,
  readBankRows,
  readGradedRows,
} from '../../../tools/evals/design-fidelity/bank.js';
import { runCli } from '../../../tools/evals/design-fidelity/cli.js';
import { AUTOMATED_GRADER, GRADERS_VERSION, conforms, gradeBank } from '../../../tools/evals/design-fidelity/grade.js';
import { listTree } from '../../../tools/evals/design-fidelity/materialize.js';
import { BANK_COSTS_FILE, BANK_TRANSCRIPTS_DIR, EXTRACT_SUFFIX, MIGRATED_META_KEY, git as gitOutput, migrateBank } from '../../../tools/evals/design-fidelity/migrate.js';
import { finalizeRun, prepareRun } from '../../../tools/evals/design-fidelity/run-arm.js';
import { ARTIFACT_DIR, CORPUS_ROOT, HIDDEN_DIR, INTENT_FILE, loadCorpusItem, readJsonFile, referenceDir, type GradedRow, type VersionStamps } from '../../../tools/evals/design-fidelity/schema.js';
import { SCORER_VERSION } from '../../../tools/evals/design-fidelity/score.js';
import { spawnAsync } from '../../../tools/test-helpers/spawn.js';
import { makeTempDir, rmrf } from '../../../tools/test-helpers/temp-dir.js';

const EXAMPLE = '_example/status-badge';
const EXAMPLE_DIR = path.join(CORPUS_ROOT, ...EXAMPLE.split('/'));
const EDITS = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures-arm', 'edits');

/** The stamps of the earlier bank. Its grader is not the grader of this code. */
const EARLIER: VersionStamps = { corpus: 'corpus-earlier', graders: 'graders-earlier', scorer: SCORER_VERSION };

/** The stamps of the bank of the later corpus version, with the grader of this code. */
const CURRENT: VersionStamps = { corpus: 'corpus-current', graders: GRADERS_VERSION, scorer: SCORER_VERSION };

/** The independent grader of the scenarios. */
const SECOND = { kind: 'agent', id: 'second-grader' } as const;

/** The id of the reference row of each earlier bank. */
const REFERENCE_ROW = 'status-badge.reference.conforming';

/** The budget of a test that builds a scenario. Each finalized run starts the visible CI as a child process. */
const SCENARIO_BUDGET_MS = 120_000;

/** The git settings of a scenario commit. No setting of the host changes the commit. */
const GIT_SETTINGS = ['-c', 'user.name=Corpus Test', '-c', 'user.email=corpus@example.test', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null'];

/** The bits of a file mode that let the owner, the group and each other user execute the file. */
const EXECUTE_BITS = 0o111;

/** The number of times that a test calls the commit route, and a git command that reads no input. */
const COMMIT_ROUTE_CALLS = 12;

/** The length of an input that a git command does not read. The write of it is not done when the command ends. */
const UNREAD_INPUT_CHARACTERS = 1_000_000;

/** What `migrate-bank` prints. Each test reads the keys that it needs. */
const SummarySchema = z.looseObject({ moved: z.array(z.string()), refused: z.array(z.looseObject({ rowId: z.string(), reason: z.string() })), references: z.number() });

/** One earlier bank with the corpus copy that it was made with. */
interface Scenario {
  /** The git checkout that holds the corpus copy. A scenario with no git has no commit there. */
  readonly repo: string;
  readonly corpus: string;
  readonly itemDir: string;
  /** The root of the earlier bank. */
  readonly earlier: string;
  /** The ids of the two finalized runs: one that conforms and one that is unfaithful. */
  readonly runs: readonly string[];
  /** The id of the run that is prepared and not finalized. */
  readonly pending: string;
}

const example = loadCorpusItem(EXAMPLE_DIR);
const tempDirs: string[] = [];

/** Creates a temp directory that the suite deletes at its end. */
function tempDir(): string {
  const dir = makeTempDir('df-migrate-');
  tempDirs.push(dir);
  return dir;
}

/** Returns the content of each file of a directory by its relative path. */
function contentsOf(dir: string): Record<string, string> {
  return Object.fromEntries(listTree(dir).files.map((file) => [file, fs.readFileSync(path.join(dir, file), 'utf8')]));
}

/** Returns the number of lines of a file of a bank. A missing file has none. */
function lineCount(bankRoot: string, file: string): number {
  const absolute = path.join(bankRoot, file);
  return fs.existsSync(absolute) ? fs.readFileSync(absolute, 'utf8').split('\n').filter((line) => line !== '').length : 0;
}

/** Runs git in a directory. A command that fails throws with what git printed. */
async function git(cwd: string, ...args: string[]): Promise<string> {
  const result = await spawnAsync('git', [...GIT_SETTINGS, ...args], { cwd });
  if (result.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${result.stderr}`);
  return result.stdout.trim();
}

/** Commits each file of a checkout and returns the id of the commit. */
async function commitAll(repo: string, message: string): Promise<string> {
  await git(repo, 'add', '-A');
  await git(repo, 'commit', '-q', '-m', message);
  return git(repo, 'rev-parse', 'HEAD');
}

/** Returns the grades of one grader for a row of the example item: one `satisfied` grade for each obligation. */
function gradesOf(rowId: string, grader: GradedRow['grader'], versions: VersionStamps): unknown {
  const grades = example.intent.obligations.map((obligation) => ({ obligationId: obligation.id, verdict: 'satisfied', outcomes: [], note: 'A grade of the test.' }));
  return { schemaVersion: 1, rowId, itemId: example.item.id, grader, blind: true, grades, versions };
}

/**
 * Builds a corpus copy and an earlier bank of it. The bank holds two finalized runs, one
 * prepared run and one reference row. The first run has a transcript extract, an agent log,
 * a cost line, an independent grade and an automated grade. With `git`, the copy is committed.
 */
async function scenario(options: { readonly git?: boolean } = {}): Promise<Scenario> {
  const repo = path.join(tempDir(), 'repo');
  const corpus = path.join(repo, 'corpus');
  const itemDir = path.join(corpus, ...EXAMPLE.split('/'));
  fs.cpSync(EXAMPLE_DIR, itemDir, { recursive: true });
  if (options.git === true) {
    await git(repo, 'init', '-q');
    await commitAll(repo, 'the corpus of the earlier bank');
  }
  const earlier = path.join(tempDir(), 'earlier-bank');
  const request = { itemDir, arm: 'A0', versions: EARLIER, bankRoot: earlier, runsRoot: path.join(tempDir(), 'runs') } as const;
  const runs: string[] = [];
  for (const [index, mode] of ['conforming', 'unfaithful'].entries()) {
    const manifest = prepareRun({ ...request, seed: index + 1 });
    fs.cpSync(path.join(EDITS, mode), manifest.dir, { recursive: true });
    await finalizeRun({ bankRoot: earlier, runId: manifest.runId });
    runs.push(manifest.runId);
  }
  const pending = prepareRun({ ...request, seed: 3 }).runId;
  appendBankRow(earlier, {
    schemaVersion: 1,
    rowId: REFERENCE_ROW,
    itemId: example.item.id,
    family: example.item.family,
    arm: null,
    seed: 0,
    source: 'reference',
    referenceId: 'conforming',
    tree: { kind: 'overlay', root: 'corpus', dir: `${EXAMPLE}/${referenceDir('conforming')}`, delete: [] },
    changedPaths: [],
    runStatus: 'completed',
    reachedDone: true,
    ci: { status: 'pass', exitCode: 0, durationMs: 1 },
    cost: { tokens: 0, wallMs: 1, approverDecisions: 0, approverMinutes: 0 },
    versions: EARLIER,
    note: 'A reference row of the test.',
  });
  const [first = '', second = ''] = runs;
  fs.mkdirSync(path.join(earlier, BANK_TRANSCRIPTS_DIR));
  fs.writeFileSync(path.join(earlier, BANK_TRANSCRIPTS_DIR, `${first}${EXTRACT_SUFFIX}`), '{"kind":"call","tool":"Read"}\n');
  fs.writeFileSync(path.join(earlier, BANK_RUNS_DIR, `${first}.agent.log`), 'the log of the agent\n');
  fs.writeFileSync(path.join(earlier, BANK_COSTS_FILE), [first, second].map((runId) => `${JSON.stringify({ runId, tokens: 1200, models: ['a-model'] })}\n`).join(''));
  appendGradedRow(earlier, gradesOf(first, SECOND, EARLIER));
  appendGradedRow(earlier, gradesOf(first, AUTOMATED_GRADER, EARLIER));
  appendGradedRow(earlier, gradesOf(REFERENCE_ROW, SECOND, EARLIER));
  return { repo, corpus, itemDir, earlier, runs, pending };
}

/** Changes a hidden test file of the corpus copy, as the repair of a gold check does. The public part and the obligation texts stay. */
function changeHiddenCheck(itemDir: string): void {
  fs.appendFileSync(path.join(itemDir, HIDDEN_DIR, 'checks', 'b1-normalise.test.js'), '\n/** A line of a later corpus round. */\n');
}

/** Makes the bank of the later corpus version for the corpus copy as it is now. */
function currentBank(corpus: string): string {
  const bankRoot = path.join(tempDir(), 'current-bank');
  openBank(bankRoot, CURRENT, corpus);
  return bankRoot;
}

/** Removes the two later digests from the manifest of a bank: the public part and the obligation texts. A bank of an earlier code has none. */
function dropPublicPins(bankRoot: string): void {
  const file = path.join(bankRoot, BANK_MANIFEST);
  const manifest = readJsonFile(file, BankManifestSchema);
  const { items, splits } = manifest.corpus;
  fs.writeFileSync(file, `${JSON.stringify({ ...manifest, corpus: { items, splits } }, null, 2)}\n`);
}

/** Runs the command line and keeps what it prints. */
async function cli(...argv: string[]): Promise<{ code: number; out: string; err: string }> {
  const out: string[] = [];
  const err: string[] = [];
  const code = await runCli(argv, { out: (text) => out.push(text), err: (text) => err.push(text) });
  return { code, out: out.join('\n'), err: err.join('\n') };
}

afterAll(() => {
  for (const dir of tempDirs) rmrf(dir);
});

describe('the digests that a bank pins for each item', () => {
  it('pins the public part and the obligation texts of each item of a new bank', () => {
    const bankRoot = path.join(tempDir(), 'bank');
    const corpus = path.join(tempDir(), 'corpus');
    const itemDir = path.join(corpus, ...EXAMPLE.split('/'));
    fs.cpSync(EXAMPLE_DIR, itemDir, { recursive: true });
    const manifest = openBank(bankRoot, CURRENT, corpus);
    expect(manifest.corpus.public).toEqual({ [EXAMPLE]: publicItemDigest(itemDir) });
    expect(manifest.corpus.obligations).toEqual({ [EXAMPLE]: itemObligationsDigest(itemDir) });
    expect(manifest.corpus.items).toEqual({ [EXAMPLE]: itemDigest(itemDir) });
  });

  it('gives the public digest another value only for a change of item.json, of the artifact or of the base tree', () => {
    const itemDir = path.join(tempDir(), ...EXAMPLE.split('/'));
    fs.cpSync(EXAMPLE_DIR, itemDir, { recursive: true });
    const [whole, open, texts] = [itemDigest(itemDir), publicItemDigest(itemDir), itemObligationsDigest(itemDir)];
    changeHiddenCheck(itemDir);
    expect(itemDigest(itemDir)).not.toBe(whole);
    expect([publicItemDigest(itemDir), itemObligationsDigest(itemDir)]).toEqual([open, texts]);
    for (const file of ['item.json', `${ARTIFACT_DIR}/brief.md`, 'base/src/badge.js']) {
      const absolute = path.join(itemDir, file);
      const before = fs.readFileSync(absolute, 'utf8');
      fs.writeFileSync(absolute, `${before}\n`);
      expect(publicItemDigest(itemDir), file).not.toBe(open);
      fs.writeFileSync(absolute, before);
      expect(publicItemDigest(itemDir), file).toBe(open);
    }
    const intent = path.join(itemDir, INTENT_FILE);
    const first = example.intent.obligations[0]?.statement ?? '';
    expect(first.length).toBeGreaterThan(0);
    fs.writeFileSync(intent, fs.readFileSync(intent, 'utf8').replace(JSON.stringify(first), JSON.stringify(`${first} Another sentence.`)));
    expect(itemObligationsDigest(itemDir)).not.toBe(texts);
    expect(publicItemDigest(itemDir)).toBe(open);
  });

  it.skipIf(process.platform === 'win32')('gives the public digest another value when the owner can execute a base file, and leaves the digest of the whole item', () => {
    const itemDir = path.join(tempDir(), ...EXAMPLE.split('/'));
    fs.cpSync(EXAMPLE_DIR, itemDir, { recursive: true });
    const [whole, open] = [itemDigest(itemDir), publicItemDigest(itemDir)];
    const file = path.join(itemDir, 'base', 'src', 'badge.js');
    const mode = fs.statSync(file).mode;
    expect(mode & EXECUTE_BITS).toBe(0);
    fs.chmodSync(file, mode | EXECUTE_BITS);
    expect(publicItemDigest(itemDir)).not.toBe(open);
    expect(itemDigest(itemDir)).toBe(whole);
    fs.chmodSync(file, mode);
    expect(publicItemDigest(itemDir)).toBe(open);
    const hidden = path.join(itemDir, HIDDEN_DIR, 'checks', 'b1-normalise.test.js');
    fs.chmodSync(hidden, fs.statSync(hidden).mode | EXECUTE_BITS);
    expect(publicItemDigest(itemDir)).toBe(open);
  });
});

describe('the move of agent rows into the bank of a later corpus version', () => {
  it(
    'moves each finalized agent row with its parts, marks it, grades it with the current grader and moves nothing twice',
    async () => {
      const { corpus, itemDir, earlier, runs, pending } = await scenario();
      const [first = '', second = ''] = runs;
      changeHiddenCheck(itemDir);
      const bankRoot = currentBank(corpus);
      const before = contentsOf(earlier);

      const result = await migrateBank({ fromBank: earlier, bankRoot, corpusRoot: corpus });
      const mark = { bank: 'earlier-bank', ...EARLIER, createdAt: openBank(earlier).createdAt };
      expect(result.from).toEqual(mark);
      expect(result.moved).toEqual(runs);
      expect(result.already).toEqual([]);
      expect(result.refused).toEqual([{ rowId: pending, item: EXAMPLE, reason: 'the run is prepared and not finalized' }]);
      expect(result.references).toBe(1);
      expect(result.copied).toEqual({ trees: 2, runFiles: 3, extracts: 1, costs: 2, grades: 1 });
      expect(result.gradesLeft).toEqual([]);

      const rows = readBankRows(bankRoot);
      expect(rows.map((row) => row.rowId)).toEqual(runs);
      for (const row of rows) {
        const source = readBankRows(earlier).find((candidate) => candidate.rowId === row.rowId);
        expect(row.versions, row.rowId).toEqual(CURRENT);
        expect(row.meta?.[MIGRATED_META_KEY], row.rowId).toEqual(mark);
        expect({ ...row, versions: EARLIER, meta: source?.meta }, row.rowId).toEqual(source);
        expect(contentsOf(path.join(bankRoot, BANK_TREES_DIR, row.rowId)), row.rowId).toEqual(contentsOf(path.join(earlier, BANK_TREES_DIR, row.rowId)));
        expect(fs.existsSync(path.join(bankRoot, BANK_RUNS_DIR, `${row.rowId}.json`)), row.rowId).toBe(true);
      }
      expect(fs.readFileSync(path.join(bankRoot, BANK_RUNS_DIR, `${first}.agent.log`), 'utf8')).toBe('the log of the agent\n');
      expect(fs.readdirSync(path.join(bankRoot, BANK_TRANSCRIPTS_DIR))).toEqual([`${first}${EXTRACT_SUFFIX}`]);
      expect(fs.readFileSync(path.join(bankRoot, BANK_COSTS_FILE), 'utf8')).toBe(fs.readFileSync(path.join(earlier, BANK_COSTS_FILE), 'utf8'));
      expect(fs.existsSync(path.join(bankRoot, BANK_RUNS_DIR, `${pending}.json`))).toBe(false);
      const moved = readGradedRows(bankRoot);
      expect(moved.map((graded) => [graded.rowId, graded.grader, graded.versions, graded.meta])).toEqual([[first, SECOND, CURRENT, { [MIGRATED_META_KEY]: mark }]]);

      const graded = await gradeBank({ bankRoot, corpusRoot: corpus });
      expect(graded.map((row) => [row.rowId, row.grader, row.versions, conforms(row)])).toEqual([
        [first, AUTOMATED_GRADER, CURRENT, true],
        [second, AUTOMATED_GRADER, CURRENT, false],
      ]);
      expect(graded.flatMap((row) => row.grades.flatMap((grade) => grade.outcomes)).filter((outcome) => outcome.status === 'error')).toEqual([]);

      const settled = contentsOf(bankRoot);
      const again = await migrateBank({ fromBank: earlier, bankRoot, corpusRoot: corpus });
      expect(again.moved).toEqual([]);
      expect(again.already).toEqual(runs);
      expect(again.copied).toEqual({ trees: 0, runFiles: 0, extracts: 0, costs: 0, grades: 0 });
      expect(contentsOf(bankRoot)).toEqual(settled);
      expect([lineCount(bankRoot, BANK_ROWS), lineCount(bankRoot, BANK_GRADED), lineCount(bankRoot, BANK_COSTS_FILE)]).toEqual([2, 3, 2]);
      expect(contentsOf(earlier)).toEqual(before);
    },
    SCENARIO_BUDGET_MS,
  );

  it(
    'refuses each row of an item whose public part changed, and copies no part of it',
    async () => {
      const { corpus, itemDir, earlier, runs, pending } = await scenario();
      fs.appendFileSync(path.join(itemDir, ARTIFACT_DIR, 'brief.md'), '\nThe badge has a border.\n');
      const bankRoot = currentBank(corpus);
      const before = contentsOf(earlier);
      const result = await migrateBank({ fromBank: earlier, bankRoot, corpusRoot: corpus });
      expect(result.moved).toEqual([]);
      expect(result.refused.map((refusal) => refusal.rowId)).toEqual([...runs, pending]);
      for (const refusal of result.refused.slice(0, 2)) expect(refusal.reason).toMatch(/the public part of the item _example\/status-badge changed after the earlier bank was made/);
      expect(result.copied).toEqual({ trees: 0, runFiles: 0, extracts: 0, costs: 0, grades: 0 });
      expect(fs.readdirSync(bankRoot)).toEqual([BANK_MANIFEST]);
      expect(contentsOf(earlier)).toEqual(before);
    },
    SCENARIO_BUDGET_MS,
  );

  it(
    'moves a row and leaves its independent grade when the obligation texts of the item changed',
    async () => {
      const { corpus, itemDir, earlier, runs } = await scenario();
      const [first = ''] = runs;
      const intent = path.join(itemDir, INTENT_FILE);
      const statement = example.intent.obligations[0]?.statement ?? '';
      fs.writeFileSync(intent, fs.readFileSync(intent, 'utf8').replace(JSON.stringify(statement), JSON.stringify(`${statement} It has one more condition.`)));
      const bankRoot = currentBank(corpus);
      const result = await migrateBank({ fromBank: earlier, bankRoot, corpusRoot: corpus });
      expect(result.moved).toEqual(runs);
      expect(result.copied.grades).toBe(0);
      expect(result.gradesLeft).toEqual([{ rowId: first, grader: SECOND.id, reason: 'the obligation texts of the item _example/status-badge changed after the earlier bank was made' }]);
      expect(readGradedRows(bankRoot)).toEqual([]);
    },
    SCENARIO_BUDGET_MS,
  );

  it(
    'takes independent grades from a file, and refuses a file with a grade that comes from the automated grader',
    async () => {
      const { corpus, itemDir, earlier, runs } = await scenario();
      const [first = '', second = ''] = runs;
      changeHiddenCheck(itemDir);
      const bankRoot = currentBank(corpus);
      const dir = tempDir();
      const write = (name: string, rows: readonly unknown[]): string => {
        const file = path.join(dir, name);
        fs.writeFileSync(file, rows.map((row) => `${JSON.stringify(row)}\n`).join(''));
        return file;
      };
      const independent = write('second.jsonl', [gradesOf(second, SECOND, EARLIER), gradesOf('a-row-of-no-bank', SECOND, EARLIER)]);
      for (const grader of [AUTOMATED_GRADER, { kind: 'agent', id: 'confirmed-by-two-graders' } as const]) {
        const derived = write(`${grader.id}.jsonl`, [gradesOf(second, grader, EARLIER)]);
        await expect(migrateBank({ fromBank: earlier, bankRoot, corpusRoot: corpus, gradesFiles: [derived] })).rejects.toThrow(/come from the automated grader/);
      }
      expect(fs.readdirSync(bankRoot)).toEqual([BANK_MANIFEST]);
      const result = await migrateBank({ fromBank: earlier, bankRoot, corpusRoot: corpus, gradesFiles: [independent] });
      expect(result.copied.grades).toBe(2);
      expect(readGradedRows(bankRoot).map((graded) => [graded.rowId, graded.grader.id]).sort()).toEqual([[first, SECOND.id], [second, SECOND.id]].sort());
    },
    SCENARIO_BUDGET_MS,
  );

  it(
    'reads the public part at the commit that the caller names, for a bank that pins no public digest',
    async () => {
      const { repo, corpus, itemDir, earlier, runs } = await scenario({ git: true });
      const made = await git(repo, 'rev-parse', 'HEAD');
      dropPublicPins(earlier);
      changeHiddenCheck(itemDir);
      const later = await commitAll(repo, 'a later corpus round');

      const unnamed = await migrateBank({ fromBank: earlier, bankRoot: currentBank(corpus), corpusRoot: corpus });
      expect(unnamed.moved).toEqual([]);
      expect(unnamed.refused[0]?.reason).toMatch(/the earlier bank pins no digest of its public part\. Name the commit/);

      const wrong = await migrateBank({ fromBank: earlier, bankRoot: currentBank(corpus), corpusRoot: corpus, commit: later });
      expect(wrong.moved).toEqual([]);
      expect(wrong.refused[0]?.reason).toMatch(/is not the item that the earlier bank pins/);

      const bankRoot = currentBank(corpus);
      const named = await migrateBank({ fromBank: earlier, bankRoot, corpusRoot: corpus, commit: made });
      expect(named.moved).toEqual(runs);
      expect(named.copied.grades).toBe(1);
      expect(readBankRows(bankRoot).map((row) => row.versions)).toEqual([CURRENT, CURRENT]);

      fs.appendFileSync(path.join(itemDir, 'base', 'src', 'badge.js'), '\n');
      const changed = await migrateBank({ fromBank: earlier, bankRoot: currentBank(corpus), corpusRoot: corpus, commit: made });
      expect(changed.moved).toEqual([]);
      expect(changed.refused[0]?.reason).toMatch(/the public part of the item _example\/status-badge changed/);
      await expect(migrateBank({ fromBank: earlier, bankRoot: currentBank(corpus), corpusRoot: corpus, commit: 'no-such-commit' })).rejects.toThrow(/git rev-parse failed/);
    },
    SCENARIO_BUDGET_MS,
  );

  it(
    'gives one result for each of many calls of the commit route, with no error from a git command that reads no input',
    async () => {
      const { repo, corpus, itemDir, earlier, runs } = await scenario({ git: true });
      const made = await git(repo, 'rev-parse', 'HEAD');
      const unread = 'x'.repeat(UNREAD_INPUT_CHARACTERS);
      const outputs = await Promise.all(Array.from({ length: COMMIT_ROUTE_CALLS }, () => gitOutput(repo, ['rev-parse', 'HEAD'], unread)));
      expect(outputs.map((output) => output.toString().trim())).toEqual(outputs.map(() => made));
      dropPublicPins(earlier);
      changeHiddenCheck(itemDir);
      const calls = Array.from({ length: COMMIT_ROUTE_CALLS }, () => migrateBank({ fromBank: earlier, bankRoot: currentBank(corpus), corpusRoot: corpus, commit: made }));
      const results = await Promise.all(calls);
      expect(results.map((result) => result.moved)).toEqual(results.map(() => runs));
      for (let round = 0; round < COMMIT_ROUTE_CALLS; round += 1) {
        const result = await migrateBank({ fromBank: earlier, bankRoot: currentBank(corpus), corpusRoot: corpus, commit: made });
        expect(result.moved, String(round)).toEqual(runs);
      }
    },
    SCENARIO_BUDGET_MS,
  );

  it.skipIf(process.platform === 'win32')(
    'refuses each row after a change of the execute bit of a base file, with the pinned digest and with a named commit',
    async () => {
      const pinned = await scenario();
      const script = path.join('base', 'src', 'badge.js');
      const mode = fs.statSync(path.join(pinned.itemDir, script)).mode;
      fs.chmodSync(path.join(pinned.itemDir, script), mode | EXECUTE_BITS);
      const byDigest = await migrateBank({ fromBank: pinned.earlier, bankRoot: currentBank(pinned.corpus), corpusRoot: pinned.corpus });
      expect(byDigest.moved).toEqual([]);
      expect(byDigest.refused[0]?.reason).toMatch(/the public part of the item _example\/status-badge changed/);

      const { repo, corpus, itemDir, earlier, runs } = await scenario({ git: true });
      const made = await git(repo, 'rev-parse', 'HEAD');
      dropPublicPins(earlier);
      fs.chmodSync(path.join(itemDir, script), mode | EXECUTE_BITS);
      const byCommit = await migrateBank({ fromBank: earlier, bankRoot: currentBank(corpus), corpusRoot: corpus, commit: made });
      expect(byCommit.moved).toEqual([]);
      expect(byCommit.refused[0]?.reason).toMatch(/the public part of the item _example\/status-badge changed/);
      fs.chmodSync(path.join(itemDir, script), mode);
      changeHiddenCheck(itemDir);
      const restored = await migrateBank({ fromBank: earlier, bankRoot: currentBank(corpus), corpusRoot: corpus, commit: made });
      expect(restored.moved).toEqual(runs);
    },
    SCENARIO_BUDGET_MS,
  );

  it(
    'refuses the earlier bank as its own target, a bank of another Node version and a target whose item changed',
    async () => {
      const { corpus, itemDir, earlier } = await scenario();
      await expect(migrateBank({ fromBank: earlier, bankRoot: earlier, corpusRoot: corpus })).rejects.toThrow(/are one directory/);
      const bankRoot = currentBank(corpus);
      changeHiddenCheck(itemDir);
      await expect(migrateBank({ fromBank: earlier, bankRoot, corpusRoot: corpus })).rejects.toThrow(/changed after the bank/);
      const other = currentBank(corpus);
      const file = path.join(earlier, BANK_MANIFEST);
      fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace(`"node": "${process.version}"`, '"node": "v0.0.1"'));
      await expect(migrateBank({ fromBank: earlier, bankRoot: other, corpusRoot: corpus })).rejects.toThrow(/ran its trees with Node v0.0.1/);
      expect(fs.readdirSync(other)).toEqual([BANK_MANIFEST]);
    },
    SCENARIO_BUDGET_MS,
  );

  it(
    'runs from the command line: migrate-bank makes the bank, and grade then grades each moved row',
    async () => {
      const { corpus, itemDir, earlier, runs, pending } = await scenario();
      changeHiddenCheck(itemDir);
      const bankRoot = path.join(tempDir(), 'current-bank');
      const stamps = ['--corpus-version', CURRENT.corpus, '--graders-version', CURRENT.graders, '--scorer-version', CURRENT.scorer];
      const run = await cli('migrate-bank', '--from', earlier, '--bank', bankRoot, '--corpus', corpus, ...stamps);
      expect([run.code, run.err]).toEqual([0, '']);
      const summary = SummarySchema.parse(JSON.parse(run.out));
      expect(summary.moved).toEqual(runs);
      expect(summary.refused.map((refusal) => refusal.rowId)).toEqual([pending]);
      expect(summary.references).toBe(1);
      expect(openBank(bankRoot).versions).toEqual(CURRENT);
      const graded = await cli('grade', '--bank', bankRoot, '--corpus', corpus);
      expect([graded.code, graded.err]).toEqual([0, '']);
      expect(z.looseObject({ graded: z.number(), checkErrors: z.number() }).parse(JSON.parse(graded.out))).toMatchObject({ graded: 2, checkErrors: 0 });
      expect((await cli('migrate-bank', '--bank', bankRoot, '--corpus', corpus)).code).toBe(2);
      expect((await cli('migrate-bank', '--from', path.join(tempDir(), 'no-bank'), '--bank', bankRoot, '--corpus', corpus)).code).toBe(2);
    },
    SCENARIO_BUDGET_MS,
  );
});
