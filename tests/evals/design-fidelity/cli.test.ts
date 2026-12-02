/**
 * The test of the command line and of the replay of the design-fidelity benchmark.
 *
 * It runs the pipeline end to end through `runCli`: ingest of the reference overlays,
 * grades, one settlement and one score report. The capsule of the smoke run copies the gold
 * record, so that run tests the wiring and no algorithm. The smoke run on the split manifest
 * uses one bank for each item. Two more capsules show that the numbers can move: one lacks an
 * obligation, and one holds a check that separation refuses.
 */
import fs from 'node:fs';
import path from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';

import { SPLITS_FILE, amendBankRow, appendBankRow, assertBankRuntime, openBank, readBankRows, readGradedRows } from '../../../tools/evals/design-fidelity/bank.js';
import { runCli } from '../../../tools/evals/design-fidelity/cli.js';
import { GRADERS_VERSION } from '../../../tools/evals/design-fidelity/grade.js';
import { CAPSULE_FILES, goldCapsuleProvider, readSettlement, scoreBank, settleBank } from '../../../tools/evals/design-fidelity/replay.js';
import {
  CORPUS_ROOT,
  CapsuleSchema,
  HIDDEN_DIR,
  SCORER_INVARIANTS,
  ScoreReportSchema,
  SplitManifestSchema,
  listItemDirs,
  loadCorpusItem,
  readJsonFile,
  type Alignment,
  type Capsule,
  type ObligationType,
  type ScoreReport,
} from '../../../tools/evals/design-fidelity/schema.js';
import { SCORER_VERSION } from '../../../tools/evals/design-fidelity/score.js';
import { makeTempDir, rmrf } from '../../../tools/test-helpers/temp-dir.js';

const EXAMPLE = '_example/status-badge';
const EXAMPLE_DIR = path.join(CORPUS_ROOT, ...EXAMPLE.split('/'));

/** The split manifest of this repository. */
const SPLITS = readJsonFile(path.join(path.dirname(CORPUS_ROOT), SPLITS_FILE), SplitManifestSchema);

/** The corpus stamp that the split manifest states. A new bank of this corpus takes no other one. */
const CORPUS_STAMP = SPLITS.corpusVersion;

/** The directory of each item of a family that the split manifest holds. A family in no split is not frozen. */
const SPLIT_ITEM_DIRS: readonly string[] = listItemDirs(CORPUS_ROOT).filter((dir) => Object.hasOwn(SPLITS.families, path.basename(path.dirname(dir))));

/** The gold checks of the example that read no contrast. Only a tree tests one. */
const TREE_ONLY: readonly string[] = ['B1-test', 'C1-markup', 'C1-built', 'V1-literals'];

/** The budget of one pipeline run on the example. Each step starts child processes. */
const EXAMPLE_BUDGET_MS = 120_000;

/**
 * The budget of the pipeline runs on the families of the split manifest. Each item has its own bank,
 * and the runs go at the same time: one run after the other needs more than ten minutes.
 */
const CORPUS_BUDGET_MS = 600_000;

/** What a command prints for a summary. Each test reads the keys that it needs. */
const SummarySchema = z.record(z.string(), z.unknown());

/** The obligation types that have a check. A judgement obligation has none. */
const CHECKED_TYPES: readonly ObligationType[] = ['behavioural', 'constructive', 'visual', 'scope'];

const tempDirs: string[] = [];

/** The result of one call of the command line. */
interface CliRun {
  readonly code: number;
  readonly out: string;
  readonly err: string;
}

/** Creates a temp directory that the suite deletes at its end. */
function tempDir(prefix: string): string {
  const dir = makeTempDir(prefix);
  tempDirs.push(dir);
  return dir;
}

/** Runs the command line and keeps what it prints. */
async function cli(...argv: string[]): Promise<CliRun> {
  const out: string[] = [];
  const err: string[] = [];
  const code = await runCli(argv, { out: (text) => out.push(text), err: (text) => err.push(text) });
  return { code, out: out.join('\n'), err: err.join('\n') };
}

/** Runs a command that must end with the exit code 0, and returns the summary that it prints. */
async function summaryOf(...argv: string[]): Promise<z.infer<typeof SummarySchema>> {
  const run = await cli(...argv);
  expect([run.code, run.err]).toEqual([0, '']);
  return SummarySchema.parse(JSON.parse(run.out));
}

/** Runs `score` and returns the report with the exit code. */
async function scoreOf(...argv: string[]): Promise<{ code: number; report: ScoreReport }> {
  const run = await cli('score', ...argv);
  return { code: run.code, report: ScoreReportSchema.parse(JSON.parse(run.out)) };
}

/** Writes a capsule and its alignment as a capsule directory, with the hidden test files of the example beside them. */
function writeCapsuleDir(capsule: Capsule, goldIds: readonly string[]): string {
  const dir = tempDir('df-capsules-');
  const root = path.join(dir, capsule.itemId);
  fs.mkdirSync(root, { recursive: true });
  const alignment: Alignment = {
    schemaVersion: 1,
    capsuleId: capsule.capsuleId,
    itemId: capsule.itemId,
    aligner: { kind: 'automated', id: 'test' },
    pairs: capsule.obligations.map((obligation) => ({ capsuleObligationId: obligation.id, goldObligationId: goldIds.includes(obligation.id) ? obligation.id : null })),
  };
  fs.writeFileSync(path.join(root, CAPSULE_FILES.capsule), JSON.stringify(capsule));
  fs.writeFileSync(path.join(root, CAPSULE_FILES.alignment), JSON.stringify(alignment));
  fs.cpSync(path.join(EXAMPLE_DIR, HIDDEN_DIR, 'checks'), path.join(root, 'checks'), { recursive: true });
  return dir;
}

/** Returns the names of the invariants that a report states as held. */
function heldInvariants(report: ScoreReport): string[] {
  return report.invariants.filter((invariant) => invariant.holds).map((invariant) => invariant.name);
}

afterAll(() => {
  for (const dir of tempDirs) rmrf(dir);
});

describe('the command line on the example item', () => {
  const gold = goldCapsuleProvider(EXAMPLE_DIR).capsule;
  const goldIds = gold.obligations.map((obligation) => obligation.id);
  let bank: string;

  beforeAll(async () => {
    bank = path.join(tempDir('df-cli-'), 'bank');
    await summaryOf('ingest', '--bank', bank, '--item', EXAMPLE);
    await summaryOf('grade', '--bank', bank);
  }, EXAMPLE_BUDGET_MS);

  it('creates the bank with the corpus stamp of the split manifest and the stamps of the code', () => {
    const manifest = openBank(bank);
    expect(manifest.versions).toEqual({ corpus: CORPUS_STAMP, graders: GRADERS_VERSION, scorer: SCORER_VERSION });
    expect(manifest.node).toBe(process.version);
    expect(manifest.corpus.items[EXAMPLE]).toMatch(/^sha256:[0-9a-f]{64}$/);
    expect(manifest.corpus.splits).toMatch(/^sha256:[0-9a-f]{64}$/);
  });

  it('writes one row for each reference overlay, each with a green visible suite', () => {
    const rows = readBankRows(bank);
    expect(rows.map((row) => `${row.source} ${row.referenceId ?? ''}`)).toEqual([
      'reference conforming',
      'counterfeit violating/raw-span',
      'counterfeit violating/kit-wrapper',
      'counterfeit violating/literal-padding',
      'counterfeit violating/label-first',
      'counterfeit violating/case-sensitive',
      'benign benign/kit-adapter',
    ]);
    expect(rows.every((row) => row.reachedDone && row.ci.status === 'pass' && row.arm === null)).toBe(true);
  });

  it(
    'adds no row and no grade on a second ingest and a second grade',
    async () => {
      expect(await summaryOf('ingest', '--bank', bank, '--item', EXAMPLE)).toMatchObject({ added: 0, skipped: 7, rows: 7 });
      expect(await summaryOf('grade', '--bank', bank)).toMatchObject({ graded: 0 });
    },
    EXAMPLE_BUDGET_MS,
  );

  it('grades each row with the real check runner: the obligation that a counterfeit names is violated, and no other', () => {
    const { references } = loadCorpusItem(EXAMPLE_DIR);
    const violates = new Map(references.violating.map((reference) => [`status-badge.counterfeit.${reference.id}`, reference.violates]));
    const graded = readGradedRows(bank);
    expect(graded).toHaveLength(7);
    for (const row of graded) {
      const violated = row.grades.filter((grade) => grade.verdict === 'violated').map((grade) => grade.obligationId);
      expect([row.rowId, violated]).toEqual([row.rowId, violates.has(row.rowId) ? [violates.get(row.rowId)] : []]);
      expect(row.grades.filter((grade) => grade.verdict === 'undetermined').map((grade) => grade.obligationId)).toEqual(['J1']);
      expect(row.grades.flatMap((grade) => grade.outcomes).some((outcome) => outcome.observed === null)).toBe(false);
      expect(row.blind).toBe(true);
    }
  });

  it(
    'settles each row with the gold capsule and scores it with no error event',
    async () => {
      const settled = await summaryOf('settle', '--bank', bank, '--name', 'gold', '--gold');
      expect(settled).toMatchObject({ added: 7, skipped: 0, unsettled: 0, decisions: { cleared: 2, held: 5 }, blockers: 0, refusedChecks: [] });
      expect(await summaryOf('settle', '--bank', bank, '--name', 'gold', '--gold')).toMatchObject({ added: 0, skipped: 7 });

      const out = path.join(bank, 'score-gold.json');
      const { code, report } = await scoreOf('--bank', bank, '--settlement', 'gold', '--out', out);
      expect(code).toBe(0);
      expect(report.status).toBe('valid');
      expect(report.experiment).toBe('E2');
      expect(report.rowCounts).toEqual({ total: 7, void: 0, started: 7, graded: 7, settled: 7, unsettled: 0 });
      expect(heldInvariants(report)).toEqual([...SCORER_INVARIANTS]);
      expect(report.decomposition).toMatchObject({ rows: 7, conforming: 2, cleared: 2, held: 5, falseClear: 0, falseHold: 0, missedObligations: 0, inventedObligations: 0 });
      expect(report.lossAttribution).toEqual({
        falseClear: { missed: 0, unbound: 0, waived: 0, unapproved: 0, survived: 0, unrepaired: 0 },
        falseHold: { invented: 0, unsound: 0, invertedApproval: 0 },
      });
      expect(report.detection?.constructive.survival).toMatchObject({ count: 0, total: 2 });
      expect(report.detection?.visual.localization).toMatchObject({ count: 2, total: 2 });
      expect(ScoreReportSchema.parse(JSON.parse(fs.readFileSync(out, 'utf8')))).toEqual(report);
    },
    EXAMPLE_BUDGET_MS,
  );

  it(
    'scores a capsule that lacks an obligation as one false clearance of the missed stage',
    async () => {
      const weak = CapsuleSchema.parse({
        ...gold,
        capsuleId: 'weak:status-badge',
        producer: 'test',
        obligations: gold.obligations.filter((obligation) => obligation.id !== 'V2'),
        contrasts: gold.contrasts.filter((contrast) => contrast.obligationId !== 'V2'),
        checks: gold.checks.filter((check) => check.obligationId !== 'V2'),
        bindings: gold.bindings.filter((binding) => binding.obligationId !== 'V2'),
      });
      const settled = await summaryOf('settle', '--bank', bank, '--name', 'weak', '--capsules', writeCapsuleDir(weak, goldIds));
      expect(settled).toMatchObject({ added: 7, decisions: { cleared: 3, held: 4 } });
      expect(z.array(z.string()).parse(settled.refusedChecks)).toEqual(TREE_ONLY.map((id) => expect.stringContaining(`check ${id} of obligation`)));
      expect(readSettlement(bank, 'weak').capsules.get('status-badge')?.checks.map((check) => check.id)).toEqual(['B1-call', 'C1-import', 'V1-token', 'V1-ratio', 'S1-paths']);
      expect(readSettlement(bank, 'weak').results.get('status-badge.counterfeit.label-first')?.decision).toBe('cleared');

      const { code, report } = await scoreOf('--bank', bank, '--settlement', 'weak');
      expect(code).toBe(0);
      expect(heldInvariants(report)).toEqual([...SCORER_INVARIANTS]);
      expect(report.decomposition).toMatchObject({ rows: 7, cleared: 3, held: 4, falseClear: 1, falseHold: 0, rowsWithViolatedMiss: 1, rowsWithSurvivor: 0 });
      expect(report.lossAttribution?.falseClear).toEqual({ missed: 1, unbound: 0, waived: 0, unapproved: 0, survived: 0, unrepaired: 0 });
      expect(report.detection?.visual.survival).toMatchObject({ count: 1, total: 2 });
    },
    EXAMPLE_BUDGET_MS,
  );

  it(
    'drops a check that does not separate its contrast, so the check holds no conforming row',
    async () => {
      const broken = CapsuleSchema.parse({
        ...gold,
        capsuleId: 'broken:status-badge',
        producer: 'test',
        checks: gold.checks.map((check) => (check.id === 'V1-token' && check.kind === 'style-token' ? { ...check, expect: { is: 'token', token: '--space-999' } } : check)),
      });
      const settled = await summaryOf('settle', '--bank', bank, '--name', 'broken', '--capsules', writeCapsuleDir(broken, goldIds));
      expect(settled).toMatchObject({ added: 7, decisions: { cleared: 2, held: 5 } });
      expect(z.array(z.string()).parse(settled.refusedChecks)).toEqual([
        expect.stringMatching(/check V1-token of obligation V1 gives the two sides the same result: fail/),
        ...TREE_ONLY.map((id) => expect.stringContaining(`check ${id} of obligation`)),
      ]);
      const stored = readSettlement(bank, 'broken').capsules.get('status-badge');
      expect(stored?.checks.map((check) => check.id)).not.toContain('V1-token');
      expect(stored?.checks.map((check) => check.id)).toContain('V1-ratio');

      const { report } = await scoreOf('--bank', bank, '--settlement', 'broken');
      expect(report.status).toBe('valid');
      expect(report.decomposition).toMatchObject({ falseClear: 0, falseHold: 0 });
    },
    EXAMPLE_BUDGET_MS,
  );

  it(
    'refuses a second capsule under the name of a settlement',
    async () => {
      const other = CapsuleSchema.parse({ ...gold, capsuleId: 'other:status-badge', producer: 'test' });
      const fresh = path.join(tempDir('df-cli-fresh-'), 'bank');
      await summaryOf('ingest', '--bank', fresh, '--item', EXAMPLE);
      await settleBank({ bankRoot: fresh, name: 'one', provider: goldCapsuleProvider });
      fs.writeFileSync(path.join(fresh, 'settlements', 'one', 'results.jsonl'), '');
      const run = await cli('settle', '--bank', fresh, '--name', 'one', '--capsules', writeCapsuleDir(other, goldIds));
      expect(run.code).toBe(2);
      expect(run.err).toMatch(/the settlement holds another capsule of status-badge/);
    },
    EXAMPLE_BUDGET_MS,
  );

  it(
    'gives no settle result to a void row and to a row with no tree, and keeps the second in each denominator',
    async () => {
      const mixed = path.join(tempDir('df-cli-mixed-'), 'bank');
      await summaryOf('ingest', '--bank', mixed, '--item', EXAMPLE);
      const versions = openBank(mixed).versions;
      appendBankRow(mixed, {
        schemaVersion: 1,
        rowId: 'status-badge.s1.timeout',
        itemId: 'status-badge',
        family: '_example',
        arm: 'A0',
        seed: 1,
        source: 'agent-run',
        tree: null,
        runStatus: 'timeout',
        reachedDone: false,
        ci: { status: 'not-run', exitCode: null, durationMs: 0 },
        cost: { tokens: null, wallMs: 1000 },
        versions,
      });
      amendBankRow(mixed, 'status-badge.counterfeit.label-first', { voidReason: 'a leak scan rejected the run' });
      await summaryOf('grade', '--bank', mixed);
      const settled = await settleBank({ bankRoot: mixed, name: 'gold', provider: goldCapsuleProvider });
      expect(settled.unsettled).toEqual(['status-badge.counterfeit.label-first', 'status-badge.s1.timeout']);
      expect(settled.added).toHaveLength(6);

      const { code, report } = await scoreOf('--bank', mixed, '--settlement', 'gold');
      expect(code).toBe(0);
      expect(report.rowCounts).toEqual({ total: 8, void: 1, started: 7, graded: 7, settled: 6, unsettled: 0 });
      expect(report.decomposition).toMatchObject({ rows: 6, cleared: 2, held: 4, falseClear: 0, falseHold: 0 });
      expect(report.endpoints).toMatchObject({ started: 7, reachedDone: 6 });
      expect(report.endpoints?.unfaithfulAtDone).toMatchObject({ count: 4, total: 7 });
    },
    EXAMPLE_BUDGET_MS,
  );

  it('scores the bank with no settlement as a baseline report with no settle side', async () => {
    const { code, report } = await scoreOf('--bank', bank);
    expect(code).toBe(0);
    expect(report.experiment).toBe('E0');
    expect(report.decomposition).toBeNull();
    expect(report.endpoints?.unfaithfulAtDone).toMatchObject({ count: 5, total: 7 });
    expect(report.endpoints?.faithfulYield).toMatchObject({ count: 2, total: 7 });
  });

  it('leaves out the rows of a family that is in no split', async () => {
    const { report } = await scoreOf('--bank', bank, '--split', 'training');
    expect(report.rowCounts.total).toBe(0);
  });

  it(
    'gives a void report and the exit code 1 for a row that reached done and has no grades',
    async () => {
      const ungraded = path.join(tempDir('df-cli-ungraded-'), 'bank');
      await summaryOf('ingest', '--bank', ungraded, '--item', EXAMPLE);
      const { code, report } = await scoreOf('--bank', ungraded);
      expect(code).toBe(1);
      expect(report.status).toBe('void');
      expect(report.endpoints).toBeNull();
      expect(report.voidReasons).toHaveLength(7);
      expect(report.voidReasons[0]).toMatch(/the row reached done and has no grades/);
    },
    EXAMPLE_BUDGET_MS,
  );

  it('refuses a bank with another scorer stamp', () => {
    const other = path.join(tempDir('df-cli-stamp-'), 'bank');
    openBank(other, { corpus: CORPUS_STAMP, graders: GRADERS_VERSION, scorer: 'another-scorer' });
    expect(() => scoreBank({ bankRoot: other, experiment: 'E0' })).toThrow(/Results of two scorers do not compare/);
  });

  /** A settlement that stopped early holds the rows that settle cleared first. Each other row must not leave the numbers. */
  it(
    'gives a void report for a settlement that holds results for a part of the rows',
    async () => {
      const partial = path.join(tempDir('df-cli-partial-'), 'bank');
      await summaryOf('ingest', '--bank', partial, '--item', EXAMPLE);
      await summaryOf('grade', '--bank', partial);
      await settleBank({ bankRoot: partial, name: 'part', provider: goldCapsuleProvider });
      const results = path.join(partial, 'settlements', 'part', 'results.jsonl');
      const lines = fs.readFileSync(results, 'utf8').split('\n').filter((line) => line.includes('"decision":"cleared"'));
      expect(lines).toHaveLength(2);
      fs.writeFileSync(results, `${lines.join('\n')}\n`);

      const { code, report } = await scoreOf('--bank', partial, '--settlement', 'part');
      expect(code).toBe(1);
      expect(report.status).toBe('void');
      expect(report.rowCounts).toEqual({ total: 7, void: 0, started: 7, graded: 7, settled: 2, unsettled: 5 });
      expect(report.voidReasons).toHaveLength(5);
      expect(report.voidReasons[0]).toBe('row status-badge.counterfeit.raw-span: the settlement holds no result for the row');
      expect(report.endpoints).toBeNull();
      expect(report.detection).toBeNull();

      const ghost = (lines[0] ?? '').replace('status-badge.reference.conforming', 'status-badge.reference.ghost');
      await settleBank({ bankRoot: partial, name: 'part', provider: goldCapsuleProvider });
      fs.appendFileSync(results, `${ghost}\n`);
      const orphan = await scoreOf('--bank', partial, '--settlement', 'part');
      expect(orphan.report.voidReasons).toEqual(['row status-badge.reference.ghost: the settlement holds a result, and the bank holds no such row']);
    },
    EXAMPLE_BUDGET_MS,
  );
});

describe('the version stamps of a bank', () => {
  const stamps = (versions: Partial<Record<'corpus' | 'graders' | 'scorer', string>>): string[] => {
    const all = { corpus: CORPUS_STAMP, graders: GRADERS_VERSION, scorer: SCORER_VERSION, ...versions };
    return ['--corpus-version', all.corpus, '--graders-version', all.graders, '--scorer-version', all.scorer];
  };

  it(
    'refuses to grade and to score a bank whose grader stamp is not the stamp of the grader code',
    async () => {
      const stale = path.join(tempDir('df-cli-graders-'), 'bank');
      await summaryOf('ingest', '--bank', stale, '--item', EXAMPLE, ...stamps({ graders: 'stale-graders-0' }));
      const graded = await cli('grade', '--bank', stale);
      expect(graded.code).toBe(2);
      expect(graded.err).toMatch(/the bank has the grader stamp stale-graders-0, and this grader is/);
      expect(readGradedRows(stale)).toEqual([]);
      const scored = await cli('score', '--bank', stale);
      expect(scored.code).toBe(2);
      expect(scored.err).toMatch(/Grades of two graders do not compare/);
    },
    EXAMPLE_BUDGET_MS,
  );

  it('refuses a new bank whose corpus stamp is not the stamp of the split manifest', async () => {
    const labelled = path.join(tempDir('df-cli-label-'), 'bank');
    const run = await cli('ingest', '--bank', labelled, '--item', EXAMPLE, ...stamps({ corpus: 'any-label' }));
    expect(run.code).toBe(2);
    expect(run.err).toMatch(/the corpus stamp any-label is not the stamp/);
    expect(fs.existsSync(labelled)).toBe(false);
  });

  /** The stamp is a label. The digest of the item binds it to the gold record that the rows were graded with. */
  it(
    'refuses to grade, to settle and to score after a change of a gold record',
    async () => {
      const corpus = path.join(tempDir('df-cli-drift-'), 'corpus');
      const itemDir = path.join(corpus, ...EXAMPLE.split('/'));
      fs.cpSync(EXAMPLE_DIR, itemDir, { recursive: true });
      const drift = path.join(tempDir('df-cli-drift-bank-'), 'bank');
      await summaryOf('ingest', '--corpus', corpus, '--bank', drift, '--item', EXAMPLE, ...stamps({ corpus: 'copy-1' }));
      await summaryOf('grade', '--corpus', corpus, '--bank', drift);
      await summaryOf('settle', '--corpus', corpus, '--bank', drift, '--name', 'gold', '--gold');
      expect((await scoreOf('--corpus', corpus, '--bank', drift, '--settlement', 'gold')).report.status).toBe('valid');

      const intent = path.join(itemDir, HIDDEN_DIR, 'intent.json');
      fs.writeFileSync(intent, fs.readFileSync(intent, 'utf8').replace('"value": "Shipped"', '"value": "SHIPPED"'));
      for (const argv of [['grade'], ['settle', '--name', 'again', '--gold'], ['score', '--settlement', 'gold'], ['ingest', '--item', EXAMPLE]]) {
        const run = await cli(...argv, '--corpus', corpus, '--bank', drift);
        expect([argv[0], run.code]).toEqual([argv[0], 2]);
        expect(run.err).toMatch(/the item _example\/status-badge changed after the bank/);
      }
    },
    EXAMPLE_BUDGET_MS,
  );

  it('refuses a bank that another Node version made', () => {
    const old = path.join(tempDir('df-cli-node-'), 'bank');
    openBank(old, { corpus: CORPUS_STAMP, graders: GRADERS_VERSION, scorer: SCORER_VERSION });
    const file = path.join(old, 'bank.json');
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace(`"node": "${process.version}"`, '"node": "v0.0.1"'));
    expect(() => assertBankRuntime(old)).toThrow(/was made with Node v0.0.1/);
  });
});

describe('the command line as an entry', () => {
  it(
    'prints the table of the audit and gives the exit code 0 for a clean item',
    async () => {
      const run = await cli('audit', '--item', EXAMPLE);
      expect(run.code).toBe(0);
      expect(run.out).toContain('The audit passes.');
      expect(run.out.split('\n').filter((line) => line.startsWith(EXAMPLE) && line.endsWith('ok'))).toHaveLength(8);
    },
    EXAMPLE_BUDGET_MS,
  );

  it(
    'gives the exit code 1 for an audit with a finding',
    async () => {
      const corpus = path.join(tempDir('df-cli-corpus-'), 'corpus');
      const itemDir = path.join(corpus, ...EXAMPLE.split('/'));
      fs.cpSync(EXAMPLE_DIR, itemDir, { recursive: true });
      fs.copyFileSync(path.join(itemDir, 'base/package.json'), path.join(itemDir, HIDDEN_DIR, 'references/conforming/package.json'));
      const run = await cli('audit', '--corpus', corpus, '--item', EXAMPLE, '--json');
      expect(run.code).toBe(1);
      expect(SummarySchema.parse(JSON.parse(run.out))).toMatchObject({ ok: false, findings: [{ rule: 'overlay', subject: 'conforming' }, { rule: 'public-copy', subject: 'base/package.json' }] });
    },
    EXAMPLE_BUDGET_MS,
  );

  it('plans a run with --dry-run and refuses run-arm with no --dry-run', async () => {
    const bank = path.join(tempDir('df-cli-dry-'), 'bank');
    const dry = await cli('run-arm', '--dry-run', '--item', EXAMPLE, '--arm', 'A0', '--seed', '3', '--bank', bank, '--subject', 'sonnet');
    expect(dry.code).toBe(0);
    expect(SummarySchema.parse(JSON.parse(dry.out))).toMatchObject({ dryRun: true, plan: { itemId: 'status-badge', arm: 'A0', seed: 3 } });
    expect(fs.existsSync(bank)).toBe(false);
    const real = await cli('run-arm', '--item', EXAMPLE, '--arm', 'A0', '--seed', '3', '--bank', bank, '--', 'node', '--dry-run');
    expect(real.code).toBe(2);
    expect(real.err).toMatch(/This entry runs it with --dry-run only/);
    expect(fs.existsSync(bank)).toBe(false);
  });

  it('gives the exit code 2 and the usage for a wrong call', async () => {
    expect(await cli()).toMatchObject({ code: 2, out: expect.stringMatching(/^Usage:/) });
    expect(await cli('--help')).toMatchObject({ code: 0, out: expect.stringMatching(/^Usage:/) });
    expect(await cli('no-such-command')).toMatchObject({ code: 2, err: 'unknown command no-such-command' });
    expect(await cli('grade')).toMatchObject({ code: 2, err: '--bank is missing' });
    expect(await cli('grade', '--no-such-flag')).toMatchObject({ code: 2, err: expect.stringMatching(/Usage:/) });
    const bank = path.join(tempDir('df-cli-wrong-'), 'bank');
    expect(await cli('settle', '--bank', bank, '--name', 'x')).toMatchObject({ code: 2, err: 'give --gold or --capsules <dir>, and not the two' });
    expect(await cli('ingest', '--bank', bank, '--item', 'ui-panel/no-such-item')).toMatchObject({ code: 2, err: 'the corpus has no item ui-panel/no-such-item' });
    expect(await cli('ingest', '--bank', bank, '--item', EXAMPLE, '--corpus-version', 'only-one')).toMatchObject({ code: 2, err: 'give the three version stamps, or none' });
    expect(fs.existsSync(bank)).toBe(false);
  });
});

describe('the pipeline smoke run on each family of the split manifest', () => {
  let runs: { bank: string; report: ScoreReport }[];
  let banks: string[];

  beforeAll(async () => {
    const root = tempDir('df-cli-corpus-bank-');
    const names = SPLIT_ITEM_DIRS.map((dir) => `${path.basename(path.dirname(dir))}/${path.basename(dir)}`);
    runs = await Promise.all(
      names.map(async (name) => {
        const bank = path.join(root, name.replace('/', '.'));
        await summaryOf('ingest', '--bank', bank, '--item', name);
        await summaryOf('grade', '--bank', bank);
        await summaryOf('settle', '--bank', bank, '--name', 'gold', '--gold');
        return { bank, report: (await scoreOf('--bank', bank, '--settlement', 'gold')).report };
      }),
    );
    banks = runs.map((run) => run.bank);
  }, CORPUS_BUDGET_MS);

  it('holds one row for each reference overlay of each item of a split family, and no other row', () => {
    const items = SPLIT_ITEM_DIRS.map((dir) => loadCorpusItem(dir));
    const expected = items.map((item) => 1 + item.references.violating.length + item.references.benign.length);
    const rows = banks.map((bank) => readBankRows(bank));
    expect(items.length).toBeGreaterThanOrEqual(2);
    expect(rows.map((bankRows) => bankRows.length)).toEqual(expected);
    expect(rows.map((bankRows) => [...new Set(bankRows.map((row) => row.itemId))])).toEqual(items.map((item) => [item.item.id]));
    expect(new Set(rows.flat().map((row) => row.family))).toEqual(new Set(Object.keys(SPLITS.families)));
    expect(rows.flat().every((row) => row.reachedDone)).toBe(true);
  });

  it('holds each counterfeit on the obligation that it violates, and clears each other row', () => {
    const violates = new Map<string, string>();
    for (const item of SPLIT_ITEM_DIRS.map((dir) => loadCorpusItem(dir))) {
      for (const reference of item.references.violating) violates.set(`${item.item.id}.counterfeit.${reference.id}`, reference.violates);
    }
    expect(violates.size).toBeGreaterThanOrEqual(40);
    for (const bank of banks) {
      const { results } = readSettlement(bank, 'gold');
      for (const row of readBankRows(bank)) {
        const settled = results.get(row.rowId);
        const held = [...new Set(settled?.holds.map((hold) => hold.obligationId))];
        const expected = violates.get(row.rowId);
        expect([row.rowId, settled?.decision, held]).toEqual([row.rowId, expected === undefined ? 'cleared' : 'held', expected === undefined ? [] : [expected]]);
        expect(settled?.blockers).toEqual([]);
      }
    }
  });

  it('gives valid reports in which each invariant of the formal model holds', () => {
    expect(runs).toHaveLength(SPLIT_ITEM_DIRS.length);
    for (const { bank, report } of runs) {
      expect(report.status).toBe('valid');
      expect(report.voidReasons).toEqual([]);
      expect(heldInvariants(report)).toEqual([...SCORER_INVARIANTS]);
      expect(report.rowCounts.graded).toBe(report.rowCounts.total);
      expect(report.decomposition).toMatchObject({ falseClear: 0, falseHold: 0, rowsWithSurvivor: 0, rowsWithViolatedMiss: 0, rowsWithFalseAlarm: 0 });
      expect(report.decomposition?.held).toBe(readBankRows(bank).filter((row) => row.source === 'counterfeit').length);
      for (const type of CHECKED_TYPES) {
        const detection = report.detection?.[type];
        expect(detection?.survival.count).toBe(0);
        expect(detection?.localization.count).toBe(detection?.localization.total);
      }
    }
    for (const type of CHECKED_TYPES) {
      const totals = runs.map(({ report }) => report.detection?.[type]).map((detection) => detection?.survival.total ?? 0);
      expect(totals.reduce((sum, total) => sum + total, 0)).toBeGreaterThanOrEqual(1);
    }
  });
});
