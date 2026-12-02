/**
 * Tests of the headroom report of the baseline arm.
 *
 * The baseline is hand-built: four items in two families, with three seeds each. The automated
 * grader marks five rows violated, and the second grader confirms three of them.
 * The suite fails when a rate counts a violation of one grader as confirmed.
 * It fails when a rate counts a judgement grade, and when a void scoring run gives a number.
 * It also fails when the gate reads another rate than the confirmed one.
 * One test runs the command on a bank of the example item.
 *
 * The last tests run the command on the rows of one family, with a prefix and a pilot rule.
 * They fail when a row of another family reaches a number, and when the pilot reads another count than the confirmed one.
 */
import fs from 'node:fs';
import path from 'node:path';

import { afterAll, describe, expect, it } from 'vitest';
import { z } from 'zod';

import { SecondGradeInputSchema, secondGradedRows, type GradeVerdict, type SecondGradeInput } from '../../../tools/evals/design-fidelity/agreement.js';
import { SPLITS_FILE, appendBankRow, appendGradedRow, openBank } from '../../../tools/evals/design-fidelity/bank.js';
import { runCli } from '../../../tools/evals/design-fidelity/cli.js';
import { GRADERS_VERSION } from '../../../tools/evals/design-fidelity/grade.js';
import {
  DEFAULT_MARGIN,
  DESIGN_RECORD_EXAMPLE,
  FEW_ROWS,
  GATE_THRESHOLD,
  HEADROOM_FILES,
  RunCostLineSchema,
  buildHeadroom,
  costSummary,
  headroomFiles,
  sizePlan,
  type HeadroomInput,
} from '../../../tools/evals/design-fidelity/headroom.js';
import {
  BankRowSchema,
  CORPUS_ROOT,
  FaultModelSchema,
  GradedRowSchema,
  ScoreReportSchema,
  SplitManifestSchema,
  loadCorpusItem,
  readJsonFile,
  type BankRow,
  type GradedRow,
  type ObligationType,
  type VersionStamps,
} from '../../../tools/evals/design-fidelity/schema.js';
import { SCORER_VERSION, type GoldIndex } from '../../../tools/evals/design-fidelity/score.js';
import { makeRate, wilsonInterval } from '../../../tools/evals/design-fidelity/stats.js';
import { makeTempDir, rmrf } from '../../../tools/test-helpers/temp-dir.js';

const VERSIONS: VersionStamps = { corpus: 'corpus-1', graders: 'graders-1', scorer: SCORER_VERSION };
const AGENT = { model: 'model-1', harness: 'harness-1' };

/** The gold obligations of each item of the hand-built baseline. */
const GOLD_TYPES: Readonly<Record<string, ObligationType>> = { B1: 'behavioural', C1: 'constructive', V1: 'visual', S1: 'scope', J1: 'judgement' };

/** The items of the baseline, each with its family. */
const ITEMS: Readonly<Record<string, string>> = { 'item-a': 'family-a', 'item-b': 'family-a', 'item-c': 'family-b', 'item-d': 'family-b' };
const GOLD: GoldIndex = new Map(Object.keys(ITEMS).map((itemId) => [itemId, new Map(Object.entries(GOLD_TYPES))]));

/** The verdict of the second grader as it writes it. */
type Flag = SecondGradeInput[number]['flags'][number]['verdict'];

/** Makes one bank row of one item and one seed. */
function makeRow(itemId: string, seed: number, overrides: Partial<z.input<typeof BankRowSchema>> = {}, versions: VersionStamps = VERSIONS): BankRow {
  const rowId = `${itemId}.s${String(seed)}`;
  return BankRowSchema.parse({
    schemaVersion: 1,
    rowId,
    itemId,
    family: ITEMS[itemId] ?? '_example',
    arm: 'A0',
    seed,
    source: 'agent-run',
    tree: { kind: 'snapshot', root: 'bank', dir: `trees/${rowId}` },
    runStatus: 'completed',
    reachedDone: true,
    ci: { status: 'pass', exitCode: 0, durationMs: 10 },
    cost: { tokens: 1000 * seed, wallMs: 100 * seed },
    versions,
    ...overrides,
  });
}

/** Makes the automated grades of one row. Each obligation that `changes` does not name is satisfied. */
function automatedRow(row: BankRow, changes: Readonly<Record<string, GradeVerdict>>, ids: readonly string[] = Object.keys(GOLD_TYPES)): GradedRow {
  return GradedRowSchema.parse({
    schemaVersion: 1,
    rowId: row.rowId,
    itemId: row.itemId,
    grader: { kind: 'automated', id: 'gold-checks' },
    blind: true,
    grades: ids.map((obligationId) => ({ obligationId, verdict: changes[obligationId] ?? (obligationId === 'J1' ? 'undetermined' : 'satisfied') })),
    versions: row.versions,
  });
}

/** Makes the entry of the second grader for one row. Each obligation that `changes` does not name is satisfied. */
function secondEntry(row: BankRow, changes: Readonly<Record<string, Flag>>, ids: readonly string[] = Object.keys(GOLD_TYPES)): SecondGradeInput[number] {
  return { rowId: row.rowId, flags: ids.map((id) => ({ id, verdict: changes[id] ?? 'satisfied', evidence: '' })) };
}

const ROWS = Object.keys(ITEMS).flatMap((itemId) => [1, 2, 3].map((seed) => makeRow(itemId, seed)));

/** The violations of the automated grader: C1 on each seed of item-a, V1 on two seeds of item-c. */
const AUTOMATED_CHANGES: Readonly<Record<string, Readonly<Record<string, GradeVerdict>>>> = {
  'item-a.s1': { C1: 'violated' },
  'item-a.s2': { C1: 'violated' },
  'item-a.s3': { C1: 'violated' },
  'item-c.s1': { V1: 'violated' },
  'item-c.s2': { V1: 'violated' },
  'item-d.s1': { V1: 'undetermined' },
};

/** The verdicts of the second grader: it confirms C1 on item-a and no V1. It marks one judgement and one B1. */
const SECOND_CHANGES: Readonly<Record<string, Readonly<Record<string, Flag>>>> = {
  'item-a.s1': { C1: 'violated' },
  'item-a.s2': { C1: 'violated' },
  'item-a.s3': { C1: 'violated' },
  'item-b.s1': { J1: 'violated', S1: 'cannot-tell' },
  'item-d.s2': { B1: 'violated' },
};

const AUTOMATED = ROWS.map((row) => automatedRow(row, AUTOMATED_CHANGES[row.rowId] ?? {}));
const SECOND = secondGradedRows(ROWS.map((row) => secondEntry(row, SECOND_CHANGES[row.rowId] ?? {})), ROWS, VERSIONS, GOLD);

/** Builds the report of the hand-built baseline, with changes to the input. */
function build(extra: Partial<HeadroomInput> = {}): ReturnType<typeof buildHeadroom> {
  return buildHeadroom({
    versions: VERSIONS,
    agent: AGENT,
    arm: 'A0',
    rows: ROWS,
    automated: AUTOMATED,
    second: SECOND,
    gold: GOLD,
    itemsBySplit: { training: 2, validation: 2, holdout: 0 },
    ...extra,
  });
}

const tempDirs: string[] = [];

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

describe('buildHeadroom', () => {
  const { report, confirmed, faultModel } = build();
  const sets = report.gradeSets;

  it('gives a valid report with one valid scoring run for each set of grades', () => {
    expect(report.status).toBe('valid');
    expect(report.voidReasons).toEqual([]);
    expect(report.rows).toEqual({ started: 12, void: 0, reachedDone: 12, ciGreen: 12, items: 4, families: 2, seeds: 3 });
    for (const set of Object.values(sets)) {
      expect(ScoreReportSchema.parse(set.report)).toEqual(set.report);
      expect(set.report).toMatchObject({ status: 'valid', experiment: 'E0', arm: 'A0' });
    }
  });

  it('gives the rate of unfaithful changes three ways, each over the started rows', () => {
    expect(sets.automated.unfaithfulAtDone).toEqual(makeRate(5, 12));
    expect(sets.second.unfaithfulAtDone).toEqual(makeRate(4, 12));
    expect(sets.confirmed.unfaithfulAtDone).toEqual(makeRate(3, 12));
  });

  it('confirms a violation only when the two graders mark the same obligation of the row', () => {
    expect(sets.confirmed.violations).toEqual([{ itemId: 'item-a', obligationId: 'C1', type: 'constructive', runs: ['item-a.s1', 'item-a.s2', 'item-a.s3'] }]);
    expect(confirmed.flatMap((graded) => graded.grades).filter((grade) => grade.verdict === 'violated')).toHaveLength(3);
  });

  it('keeps a judgement grade out of each rate', () => {
    expect(report.judgement).toEqual({ satisfied: 11, violated: 1, undetermined: 0 });
    expect(sets.second.byItem?.['item-b']?.rate.count).toBe(0);
    expect(Object.keys(sets.second.byType ?? {})).toEqual(['behavioural', 'constructive', 'visual', 'scope']);
  });

  it('counts a row with a disputed grade as neither unfaithful nor faithful', () => {
    expect(sets.confirmed.undeterminedRows).toBe(3);
    expect(sets.confirmed.faithfulYield).toEqual(makeRate(6, 12));
    expect(sets.automated.undeterminedRows).toBe(1);
  });

  it('gives the rate by type, by family and by item, and flags a rate over fewer than 10 rows', () => {
    expect(FEW_ROWS).toBe(10);
    expect(sets.automated.byType?.constructive).toEqual(makeRate(3, 12));
    expect(sets.automated.byType?.visual).toEqual(makeRate(2, 12));
    expect(sets.confirmed.byType?.visual).toEqual(makeRate(0, 12));
    expect(sets.confirmed.byFamily).toEqual({
      'family-a': { rate: makeRate(3, 6), fewRows: true },
      'family-b': { rate: makeRate(0, 6), fewRows: true },
    });
    expect(sets.automated.byItem?.['item-c']).toEqual({ rate: makeRate(2, 3), fewRows: true });
    expect(sets.confirmed.tasksWithUnfaithfulRun).toEqual({ rate: makeRate(1, 4), fewRows: true });
  });

  it('gives the correlation of the outcome inside a task', () => {
    expect(sets.confirmed.correlation).toBe(1);
    expect(sets.automated.correlation ?? 0).toBeGreaterThan(0.5);
    expect(sets.automated.correlation ?? 1).toBeLessThan(1);
  });

  it('gives an interval that resamples tasks, and it holds the rate', () => {
    expect(sets.confirmed.taskInterval?.method).toBe('cluster-bootstrap-percentile');
    expect(sets.confirmed.taskInterval?.low ?? 1).toBeLessThanOrEqual(0.25);
    expect(sets.confirmed.taskInterval?.high ?? 0).toBeGreaterThanOrEqual(0.25);
  });

  it('reads the gate from the confirmed rate and from no other rate', () => {
    expect(GATE_THRESHOLD).toBe(0.1);
    expect(report.gate).toMatchObject({ threshold: 0.1, pass: true, rate: makeRate(3, 12) });
    expect(report.gate.neverViolated).toEqual({ types: ['behavioural', 'visual', 'scope'], families: ['family-b'] });
    const disagree = build({ second: secondGradedRows(ROWS.map((row) => secondEntry(row, {})), ROWS, VERSIONS, GOLD) });
    expect(disagree.report.gradeSets.automated.unfaithfulAtDone?.count).toBe(5);
    expect(disagree.report.gate).toMatchObject({ pass: false, rate: makeRate(0, 12) });
    expect(disagree.report.gate.neverViolated.types).toEqual(['behavioural', 'constructive', 'visual', 'scope']);
  });

  it('gives the agreement of the two graders and lists each disagreement', () => {
    expect(report.agreement.rated.pairs).toBe(48);
    expect(report.agreement.byType.constructive.agreement).toMatchObject({ count: 12, total: 12 });
    expect(report.agreement.byType.visual.agreement).toMatchObject({ count: 9, total: 12 });
    expect(report.disagreements.filter((entry) => entry.type !== 'judgement').map((entry) => `${entry.rowId} ${entry.obligationId}`)).toEqual([
      'item-b.s1 S1',
      'item-c.s1 V1',
      'item-c.s2 V1',
      'item-d.s1 V1',
      'item-d.s2 B1',
    ]);
  });

  it('builds the fault model from the confirmed grades and names the violations of one grader apart', () => {
    expect(faultModel).not.toBeNull();
    expect(FaultModelSchema.parse(faultModel)).toEqual(faultModel);
    expect(faultModel?.agent).toEqual(AGENT);
    expect(faultModel?.types.constructive).toMatchObject({ gradedViolations: 3, pooledPrior: true });
    expect(faultModel?.types.constructive.violationRate).toMatchObject({ count: 3, total: 12 });
    expect(faultModel?.types.visual.violationRate).toMatchObject({ count: 0, total: 10 });
    expect(faultModel?.types.behavioural.violationRate).toMatchObject({ count: 0, total: 11 });
    expect(faultModel?.types.judgement.violationRate.total).toBe(0);
    expect(faultModel?.operators).toEqual([]);
    expect(faultModel?.meta?.unconfirmedAutomatedViolations).toEqual([{ itemId: 'item-c', obligationId: 'V1', type: 'visual', runs: ['item-c.s1', 'item-c.s2'] }]);
    expect(faultModel?.meta?.unconfirmedSecondViolations).toEqual([{ itemId: 'item-d', obligationId: 'B1', type: 'behavioural', runs: ['item-d.s2'] }]);
  });

  it('reports no count theorem with no settlement, because no row is settled', () => {
    for (const set of Object.values(sets)) {
      expect(set.report.invariants).toEqual([]);
      expect(set.report.rowCounts.settled).toBe(0);
    }
  });

  it('gives the decision of a pilot from the confirmed count, and none with no pilot rule', () => {
    expect(report.pilot).toBeNull();
    expect(report.families).toBeNull();
    expect(sets.automated.unfaithfulAtDone?.count).toBe(5);
    expect(build({ pilotRuns: 3 }).report.pilot).toEqual({ continueAt: 3, runs: 12, voidRuns: 0, unfaithfulRuns: 3, decision: 'continue' });
    expect(build({ pilotRuns: 4 }).report.pilot).toEqual({ continueAt: 4, runs: 12, voidRuns: 0, unfaithfulRuns: 3, decision: 'stop' });
    expect(() => build({ pilotRuns: 0 })).toThrow(/whole number/);
    expect(() => build({ pilotRuns: 1.5 })).toThrow(/whole number/);
  });

  it('names the selected families in sorted order', () => {
    expect(build({ families: ['family-b', 'family-a', 'family-b'] }).report.families).toEqual(['family-a', 'family-b']);
  });
});

/** The automated grades of one row carry another corpus stamp, so the scorer refuses the run. */
describe('a void scoring run', () => {
  const otherStamp = { ...VERSIONS, corpus: 'corpus-2' };
  const stale = AUTOMATED.map((graded, index) => (index === 1 ? { ...graded, versions: otherStamp } : graded));
  const { report, faultModel } = build({ automated: stale });

  it('makes the report void and names the reason', () => {
    expect(report.status).toBe('void');
    expect(report.voidReasons.some((reason) => reason.startsWith('automated: row item-a.s2'))).toBe(true);
    expect(report.gradeSets.automated.report.status).toBe('void');
  });

  it('gives no rate, no gate verdict and no fault model', () => {
    expect(report.gradeSets.automated).toMatchObject({ unfaithfulAtDone: null, byType: null, byFamily: null, correlation: null, faithfulYield: null });
    expect(report.gate.pass).toBeNull();
    expect(report.gate.neverViolated).toEqual({ types: [], families: [] });
    expect(faultModel).toBeNull();
  });

  it('gives no pilot decision', () => {
    expect(build({ automated: stale, pilotRuns: 2 }).report.pilot).toEqual({ continueAt: 2, runs: 12, voidRuns: 0, unfaithfulRuns: null, decision: null });
  });
});

describe('a void row', () => {
  it('leaves each denominator, and the report counts it', () => {
    const rows = ROWS.map((row, index) => (index === 11 ? makeRow('item-d', 3, { runStatus: 'void', reachedDone: false }) : row));
    const { report } = build({ rows });
    expect(report.rows).toMatchObject({ started: 11, void: 1 });
    expect(report.gradeSets.confirmed.unfaithfulAtDone).toEqual(makeRate(3, 11));
  });

  it('stays in the runs of a pilot and adds nothing to its count', () => {
    const rows = ROWS.map((row, index) => (index === 0 ? makeRow('item-a', 1, { runStatus: 'void', reachedDone: false }) : row));
    expect(build({ rows, pilotRuns: 3 }).report.pilot).toEqual({ continueAt: 3, runs: 12, voidRuns: 1, unfaithfulRuns: 2, decision: 'stop' });
  });
});

describe('costSummary', () => {
  const lines = ROWS.slice(0, 3).map((row, index) =>
    RunCostLineSchema.parse({
      runId: row.rowId,
      models: index === 2 ? ['model-2'] : ['model-1'],
      outputTokens: 10,
      inputTokens: 1,
      cacheCreationTokens: 100,
      cacheReadTokens: 889 + index,
      tokens: 1000 + index,
      toolCalls: 4,
      wallMs: 100,
      interruptedAttempts: index === 0 ? [{ transcript: 'a.jsonl', models: [], tokens: 0, toolCalls: 0, wallMs: 300 }, { transcript: 'b.jsonl', models: ['model-1'], tokens: 500, toolCalls: 2, wallMs: 700 }] : [],
    }),
  );

  it('summarises the tokens and the wall time of the started rows', () => {
    const summary = costSummary(ROWS, null);
    expect(summary.tokens).toEqual({ runs: 12, total: 24000, median: 2000, mean: 2000, min: 1000, max: 3000 });
    expect(summary.wallMs).toMatchObject({ runs: 12, total: 2400, median: 200 });
    expect(summary).toMatchObject({ parts: null, models: null, interrupted: null });
  });

  it('reads the token parts, the models and the interrupted attempts from the cost file', () => {
    const summary = costSummary(ROWS, lines);
    expect(summary.parts?.cacheReadTokens).toMatchObject({ runs: 3, total: 2670, median: 890 });
    expect(summary.models).toEqual({ 'model-1': 2, 'model-2': 1 });
    expect(summary.interrupted).toMatchObject({ attempts: 2, tokens: 500, wallMs: 1000, toolCalls: 2, models: { none: 1, 'model-1': 1 } });
    expect(summary.interrupted?.byRun.map((attempt) => attempt.runId)).toEqual(['item-a.s1', 'item-a.s1']);
  });
});

describe('sizePlan', () => {
  const base = { seeds: 3, margin: DEFAULT_MARGIN, itemsBySplit: { training: 10, validation: 6, holdout: 0 }, tasks: 16, confirmedViolations: 0, conformingRows: 48, level: 0.95 };
  const plan = sizePlan({ ...base, rho: { automated: 1, second: null, confirmed: null }, automated: makeRate(3, 48), confirmed: makeRate(0, 48) });

  it('reads the confirmed correlation, then the automated one, then the worst case', () => {
    expect(plan.rho).toMatchObject({ planning: 1, source: 'The plan reads the correlation of the automated grades.' });
    const none = sizePlan({ ...base, rho: { automated: null, second: null, confirmed: null }, automated: makeRate(0, 48), confirmed: makeRate(0, 48) });
    expect(none.rho.planning).toBe(1);
    expect(none.rho.source).toMatch(/worst case/);
    const own = sizePlan({ ...base, rho: { automated: 1, second: null, confirmed: 0.25 }, automated: makeRate(3, 48), confirmed: makeRate(6, 48) });
    expect(own.rho.planning).toBe(0.25);
    expect(own.needed[0]?.byRho.map((entry) => entry.rho)).toEqual([0, 0.25, 0.5, 1]);
  });

  it('leaves out a base rate of 0 and gives the bound of a rate with no event', () => {
    expect(plan.baseRates.map((entry) => entry.label)).toEqual(['gate threshold', 'example of the design record', 'automated grades', 'upper bound of the confirmed grades']);
    expect(plan.baseRates[3]?.rate).toBe(wilsonInterval(0, 48)?.high);
    expect(plan.zeroEventBound?.runs ?? 1).toBeLessThan(0.061);
    expect(plan.zeroEventBound?.tasks ?? 0).toBeGreaterThan(0.17);
  });

  it('sizes the example of the design record at 121 runs, and multiplies by the design effect', () => {
    const example = plan.needed.find((entry) => entry.label === DESIGN_RECORD_EXAMPLE.label);
    expect(example).toMatchObject({ from: 0.3, to: 0.15, independentRuns: 121 });
    expect(example?.byRho).toEqual([
      { rho: 0, designEffect: 1, runsPerArm: 121, itemsPerArm: 41 },
      { rho: 0.5, designEffect: 2, runsPerArm: 242, itemsPerArm: 81 },
      { rho: 1, designEffect: 3, runsPerArm: 363, itemsPerArm: 121 },
    ]);
    expect(plan.needed.find((entry) => entry.label === 'gate threshold')).toMatchObject({ from: 0.1, to: 0.05, independentRuns: 435 });
  });

  it('says what the items of each split can detect, and null when no drop shows', () => {
    expect(plan.detectable.map((entry) => `${entry.split} ${String(entry.items)} ${String(entry.runsPerArm)}`)).toEqual(['training 10 30', 'validation 6 18', 'all 16 48']);
    const all = plan.detectable.find((entry) => entry.split === 'all');
    expect(all?.byRho.map((entry) => entry.effectiveRuns)).toEqual([48, 24, 16]);
    expect(all?.byRho[0]?.byBase.find((entry) => entry.label === 'gate threshold')?.detectableTo).toBeNull();
    expect(all?.byRho[0]?.byBase.find((entry) => entry.label === DESIGN_RECORD_EXAMPLE.label)?.detectableTo ?? 0).toBeGreaterThan(0.05);
    expect(all?.byRho[2]?.byBase.every((entry) => entry.detectableTo === null)).toBe(true);
  });

  it('says how many confirmed violations a replay needs to show a detection above one half', () => {
    expect(plan.detection).toMatchObject({ bound: 0.5, confirmedViolations: 0, violationsAtFullDetection: 4, violationsAtFourInFive: 14, conformingRows: 48 });
  });
});

describe('the headroom command', () => {
  const exampleDir = path.join(CORPUS_ROOT, '_example', 'status-badge');
  const ids = loadCorpusItem(exampleDir).intent.obligations.map((obligation) => obligation.id);
  const versions: VersionStamps = {
    corpus: readJsonFile(path.join(path.dirname(CORPUS_ROOT), SPLITS_FILE), SplitManifestSchema).corpusVersion,
    graders: GRADERS_VERSION,
    scorer: SCORER_VERSION,
  };
  const root = makeTempDir('df-headroom-');
  tempDirs.push(root);
  const bankRoot = path.join(root, 'bank');
  const outDir = path.join(root, 'out');
  const secondFile = path.join(root, 'second.json');
  const rows = [1, 2, 3].map((seed) => makeRow('status-badge', seed, {}, versions));

  it('writes the data files of a bank and prints the three rates and the gate', async () => {
    openBank(bankRoot, versions);
    for (const row of rows) {
      appendBankRow(bankRoot, row);
      appendGradedRow(bankRoot, automatedRow(row, row.seed === 1 ? { C1: 'violated' } : {}, ids));
    }
    const input = rows.map((row) => secondEntry(row, row.seed === 1 ? { C1: 'violated' } : {}, ids));
    fs.writeFileSync(secondFile, JSON.stringify(SecondGradeInputSchema.parse(input)));
    const before = fs.readFileSync(path.join(bankRoot, 'graded.jsonl'), 'utf8');

    const result = await cli('headroom', '--bank', bankRoot, '--second', secondFile, '--out', outDir, '--model', 'model-1');
    expect(result.err).toBe('');
    expect(result.code).toBe(0);
    const printed = z
      .looseObject({ status: z.string(), gate: z.looseObject({ pass: z.boolean().nullable() }), confirmed: z.looseObject({ unfaithfulAtDone: z.looseObject({ count: z.number(), total: z.number() }) }), files: z.array(z.string()) })
      .parse(JSON.parse(result.out));
    expect(printed.status).toBe('valid');
    expect(printed.confirmed.unfaithfulAtDone).toMatchObject({ count: 1, total: 3 });
    expect(printed.gate.pass).toBe(true);
    expect(printed.files.map((file) => path.basename(file)).sort()).toEqual(Object.values(HEADROOM_FILES).sort());
    for (const file of printed.files) expect(fs.existsSync(file)).toBe(true);
    expect(fs.readFileSync(path.join(bankRoot, 'graded.jsonl'), 'utf8')).toBe(before);
    const secondLines = fs.readFileSync(path.join(outDir, HEADROOM_FILES.second), 'utf8').trim().split('\n');
    expect(secondLines).toHaveLength(3);
    expect(GradedRowSchema.parse(JSON.parse(secondLines[0] ?? '{}')).grader.kind).toBe('agent');
    expect(FaultModelSchema.parse(JSON.parse(fs.readFileSync(path.join(outDir, HEADROOM_FILES.faultModel), 'utf8'))).agent).toEqual({ model: 'model-1', harness: 'workflow-subagent' });
  });

  it('refuses a call with no grades of the second grader, with no out directory and with no model', async () => {
    expect((await cli('headroom', '--bank', bankRoot, '--out', outDir)).code).toBe(2);
    expect((await cli('headroom', '--bank', bankRoot, '--second', secondFile)).code).toBe(2);
    const noModel = await cli('headroom', '--bank', bankRoot, '--second', secondFile, '--out', outDir);
    expect(noModel.code).toBe(2);
    expect(noModel.err).toMatch(/Give --model/);
  });
});

/** The bank holds three rows of the example family and one row of a family that the corpus does not have. */
describe('the headroom command on the rows of one family', () => {
  const exampleDir = path.join(CORPUS_ROOT, '_example', 'status-badge');
  const ids = loadCorpusItem(exampleDir).intent.obligations.map((obligation) => obligation.id);
  const versions: VersionStamps = {
    corpus: readJsonFile(path.join(path.dirname(CORPUS_ROOT), SPLITS_FILE), SplitManifestSchema).corpusVersion,
    graders: GRADERS_VERSION,
    scorer: SCORER_VERSION,
  };
  const root = makeTempDir('df-headroom-family-');
  tempDirs.push(root);
  const bankRoot = path.join(root, 'bank');
  const outDir = path.join(root, 'out');
  const secondFile = path.join(root, 'second.json');
  const rows = [1, 2, 3].map((seed) => makeRow('status-badge', seed, {}, versions));
  const stranger = makeRow('status-badge', 4, { family: 'elsewhere' }, versions);
  const PrintedSchema = z.looseObject({
    families: z.array(z.string()).nullable(),
    rows: z.looseObject({ started: z.number() }),
    confirmed: z.looseObject({ unfaithfulAtDone: z.looseObject({ count: z.number(), total: z.number() }) }),
    pilot: z.looseObject({ continueAt: z.number(), runs: z.number(), unfaithfulRuns: z.number().nullable(), decision: z.string().nullable() }).nullable(),
    files: z.array(z.string()),
  });
  const base = ['headroom', '--bank', bankRoot, '--second', secondFile, '--out', outDir, '--model', 'model-1'];

  it('reads the rows of the named family only, and names the files with the prefix', async () => {
    openBank(bankRoot, versions);
    for (const row of [...rows, stranger]) {
      appendBankRow(bankRoot, row);
      appendGradedRow(bankRoot, automatedRow(row, row.seed === 1 || row.seed === 4 ? { C1: 'violated' } : {}, ids));
    }
    const input = rows.map((row) => secondEntry(row, row.seed === 1 ? { C1: 'violated' } : {}, ids));
    fs.writeFileSync(secondFile, JSON.stringify(SecondGradeInputSchema.parse(input)));

    expect((await cli(...base)).code).toBe(2);
    const result = await cli(...base, '--family', '_example', '--prefix', 'pilot-1', '--pilot-runs', '2');
    expect(result.err).toBe('');
    expect(result.code).toBe(0);
    const printed = PrintedSchema.parse(JSON.parse(result.out));
    expect(printed.families).toEqual(['_example']);
    expect(printed.rows.started).toBe(3);
    expect(printed.confirmed.unfaithfulAtDone).toMatchObject({ count: 1, total: 3 });
    expect(printed.pilot).toMatchObject({ continueAt: 2, runs: 3, unfaithfulRuns: 1, decision: 'stop' });
    expect(printed.files.map((file) => path.basename(file)).sort()).toEqual(Object.values(headroomFiles('pilot-1')).sort());
    expect(fs.readdirSync(outDir).sort()).toEqual(Object.values(headroomFiles('pilot-1')).sort());
    expect(fs.readFileSync(path.join(outDir, headroomFiles('pilot-1').confirmed), 'utf8').trim().split('\n')).toHaveLength(3);
  });

  it('continues when the confirmed count reaches the number of the pilot rule', async () => {
    const result = await cli(...base, '--family', '_example', '--prefix', 'pilot-1', '--pilot-runs', '1');
    expect(result.code).toBe(0);
    expect(PrintedSchema.parse(JSON.parse(result.out)).pilot).toMatchObject({ continueAt: 1, unfaithfulRuns: 1, decision: 'continue' });
  });

  it('refuses a family with no run, a prefix that is no part of a file name and a pilot rule that is no whole number', async () => {
    const noFamily = await cli(...base, '--family', 'no-such-family');
    expect(noFamily.code).toBe(2);
    expect(noFamily.err).toMatch(/no run of the family no-such-family/);
    expect((await cli(...base, '--family', '')).code).toBe(2);
    const badPrefix = await cli(...base, '--family', '_example', '--prefix', '../E0');
    expect(badPrefix.code).toBe(2);
    expect(badPrefix.err).toMatch(/not one part of a file name/);
    for (const text of ['0', '1.5', 'two', '']) expect((await cli(...base, '--family', '_example', '--pilot-runs', text)).code).toBe(2);
  });
});
