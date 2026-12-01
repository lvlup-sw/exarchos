/**
 * The tests of the scorer of the design-fidelity benchmark.
 *
 * A hand-built replay gives one row for each stage of the loss attribution, with counts by hand.
 * One hand-built sample breaks each invariant, and each such run is void with no endpoint number.
 * A settle stand-in of this file applies the policy of the contract to random samples.
 * Those samples are consistent, so no invariant breaks on them.
 * The last suite shows that two reports with different version stamps do not compare.
 */
import { describe, expect, it } from 'vitest';
import type { z } from 'zod';

import {
  AlignmentSchema,
  BankRowSchema,
  CapsuleSchema,
  GradedRowSchema,
  ObligationTypeSchema,
  SCORER_INVARIANTS,
  ScoreCaseSchema,
  ScoreReportSchema,
  SettleResultSchema,
  type Alignment,
  type BankRow,
  type Capsule,
  type CheckStatus,
  type GradedRow,
  type IntentRecord,
  type ObligationType,
  type ScoreCase,
  type ScoreReport,
  type SettleResult,
  type VersionStamps,
} from '../../../tools/evals/design-fidelity/schema.js';
import {
  ComparisonRefusedError,
  MAX_VOID_REASONS,
  SCORER_VERSION,
  assertComparable,
  compareRuns,
  comparisonProblems,
  goldIndexFromIntents,
  scoreRun,
  type GoldIndex,
  type ScoreRunInput,
  type ScoreRunResult,
} from '../../../tools/evals/design-fidelity/score.js';
import { createPrng, type Prng } from '../../../tools/evals/design-fidelity/stats.js';

const VERSIONS: VersionStamps = { corpus: 'corpus-1', graders: 'graders-1', scorer: SCORER_VERSION };

/** The verdict of a grader on one gold obligation. */
type Grade = GradedRow['grades'][number]['verdict'];

/** One capsule obligation of a test: its gold match, its policy flags, and if it has a check. */
interface ObligationDef {
  readonly id: string;
  readonly type: ObligationType;
  /** The gold obligation that it matches. Null makes it an invented obligation. */
  readonly gold: string | null;
  readonly approved?: boolean;
  readonly waived?: boolean;
  /** False gives a binding with no check. A judgement never has one. */
  readonly check?: boolean;
}

/** A capsule with its alignment and the definitions that made it. */
interface CapsuleKit {
  readonly defs: readonly ObligationDef[];
  readonly capsule: Capsule;
  readonly alignment: Alignment;
}

/** Tells if a definition has a check. */
function hasCheck(def: ObligationDef): boolean {
  return def.type !== 'judgement' && def.check !== false;
}

/** Makes the smallest check and contrast that the schema accepts for one obligation type. */
function ledgerOf(def: ObligationDef): { check: unknown; contrast: unknown } {
  const base = { id: `${def.id}-check`, obligationId: def.id };
  if (def.type === 'behavioural') {
    const call = { module: 'src/a.js', export: 'f', args: [] };
    return {
      check: { ...base, kind: 'behaviour-call', call, expect: { outcome: 'returns', value: 1 } },
      contrast: {
        obligationId: def.id,
        accepted: { kind: 'behaviour', call, result: { outcome: 'returned', value: 1 } },
        rejected: { kind: 'behaviour', call, result: { outcome: 'returned', value: 2 } },
      },
    };
  }
  if (def.type === 'constructive') {
    return {
      check: { ...base, kind: 'manifest', path: ['dependencies', 'kit'], expect: { is: 'present' } },
      contrast: {
        obligationId: def.id,
        accepted: { kind: 'manifest', content: { dependencies: { kit: '1.0.0' } } },
        rejected: { kind: 'manifest', content: {} },
      },
    };
  }
  if (def.type === 'visual') {
    const side = { kind: 'render', render: 'page', selections: {} };
    return {
      check: { ...base, kind: 'style-token', render: 'page', select: '.a', property: 'color', expect: { is: 'value', value: '#000000' } },
      contrast: { obligationId: def.id, accepted: side, rejected: side },
    };
  }
  return {
    check: { ...base, kind: 'changed-paths', allow: ['src/**'] },
    contrast: {
      obligationId: def.id,
      accepted: { kind: 'changed-paths', paths: [] },
      rejected: { kind: 'changed-paths', paths: [{ path: 'docs/x.md', change: 'added' }] },
    },
  };
}

/** Makes a capsule and its alignment from definitions. The two documents pass their schemas. */
function makeKit(itemId: string, defs: readonly ObligationDef[], capsuleId = `capsule-${itemId}`): CapsuleKit {
  const checked = defs.filter(hasCheck);
  const capsule = CapsuleSchema.parse({
    schemaVersion: 1,
    capsuleId,
    itemId,
    producer: 'test',
    obligations: defs.map((def) => ({ id: def.id, type: def.type, statement: `the ${def.id} rule`, source: null, origin: 'inferred' })),
    contrasts: checked.map((def) => ledgerOf(def).contrast),
    checks: checked.map((def) => ledgerOf(def).check),
    bindings: defs.map((def) => ({
      obligationId: def.id,
      checkIds: hasCheck(def) ? [`${def.id}-check`] : [],
      approved: def.approved ?? true,
    })),
    waivers: defs.filter((def) => def.waived === true).map((def) => ({ obligationId: def.id, riskScore: 0.01, reason: 'low risk' })),
  });
  const alignment = AlignmentSchema.parse({
    schemaVersion: 1,
    capsuleId,
    itemId,
    aligner: { kind: 'automated', id: 'test' },
    pairs: defs.map((def) => ({ capsuleObligationId: def.id, goldObligationId: def.gold })),
  });
  return { defs, capsule, alignment };
}

/**
 * The settle stand-in of this file. It applies the policy of the contract to the check statuses.
 * A check with no status passes. The result passes `SettleResultSchema`.
 */
function settleByPolicy(kit: CapsuleKit, rowId: string, statuses: Readonly<Record<string, CheckStatus>>): SettleResult {
  const verdicts = kit.defs.map((def) => {
    const status = hasCheck(def) ? (statuses[def.id] ?? 'pass') : null;
    const verdict = status === null || status === 'error' ? 'unwitnessed' : status;
    return {
      obligationId: def.id,
      type: def.type,
      verdict,
      approved: def.approved ?? true,
      waived: def.waived ?? false,
      outcomes: status === null ? [] : [{ checkId: `${def.id}-check`, obligationId: def.id, status, observed: null }],
    };
  });
  const required = verdicts.filter((verdict) => verdict.approved && !verdict.waived && verdict.type !== 'judgement');
  const failed = required.filter((verdict) => verdict.verdict === 'fail');
  const blocked = required.filter((verdict) => verdict.verdict === 'unwitnessed');
  const contrastOf = (id: string): unknown => kit.capsule.contrasts.find((contrast) => contrast.obligationId === id);
  return SettleResultSchema.parse({
    schemaVersion: 1,
    capsuleId: kit.capsule.capsuleId,
    itemId: kit.capsule.itemId,
    rowId,
    verdicts,
    decision: failed.length === 0 && blocked.length === 0 ? 'cleared' : 'held',
    holds: failed.map((verdict) => ({
      obligationId: verdict.obligationId,
      checkId: `${verdict.obligationId}-check`,
      contrast: contrastOf(verdict.obligationId),
      observed: null,
    })),
    blockers: blocked.map((verdict) => verdict.obligationId),
    waivers: kit.capsule.waivers,
    humanAudit: verdicts.filter((verdict) => verdict.type === 'judgement').map((verdict) => verdict.obligationId),
    decisionRequests: verdicts
      .filter((verdict) => !verdict.approved && verdict.verdict === 'fail')
      .map((verdict) => ({ obligationId: verdict.obligationId, checkId: `${verdict.obligationId}-check`, observed: null })),
  });
}

/** Makes a bank row. The default is a baseline agent run that reached done with a green CI. */
function makeRow(rowId: string, itemId: string, overrides: Partial<z.input<typeof BankRowSchema>> = {}): BankRow {
  return BankRowSchema.parse({
    schemaVersion: 1,
    rowId,
    itemId,
    family: 'family-a',
    arm: 'A0',
    seed: 0,
    source: 'agent-run',
    tree: { kind: 'snapshot', root: 'bank', dir: `trees/${rowId}` },
    runStatus: 'completed',
    reachedDone: true,
    ci: { status: 'pass', exitCode: 0, durationMs: 10 },
    cost: { tokens: 100, wallMs: 1000 },
    versions: VERSIONS,
    ...overrides,
  });
}

/** Makes a row that an error stopped before done. It has no tree. */
function makeStoppedRow(rowId: string, itemId: string): BankRow {
  return makeRow(rowId, itemId, {
    tree: null,
    runStatus: 'error',
    reachedDone: false,
    ci: { status: 'not-run', exitCode: null, durationMs: 0 },
  });
}

/** Makes the grades of one row from a map of gold obligation to verdict. */
function makeGraded(rowId: string, itemId: string, grades: Readonly<Record<string, Grade>>, versions: VersionStamps = VERSIONS): GradedRow {
  return GradedRowSchema.parse({
    schemaVersion: 1,
    rowId,
    itemId,
    grader: { kind: 'automated', id: 'gold-checks' },
    blind: true,
    grades: Object.entries(grades).map(([obligationId, verdict]) => ({ obligationId, verdict })),
    versions,
  });
}

/** Makes a baseline case: a row with grades and no settle documents. */
function baselineCase(row: BankRow, grades: Readonly<Record<string, Grade>>): ScoreCase {
  return ScoreCaseSchema.parse({ row, graded: makeGraded(row.rowId, row.itemId, grades) });
}

/** Makes a settled case with the settle stand-in. The case passes `ScoreCaseSchema`. */
function settledCase(
  kit: CapsuleKit,
  rowId: string,
  grades: Readonly<Record<string, Grade>>,
  statuses: Readonly<Record<string, CheckStatus>> = {},
  row: BankRow = makeRow(rowId, kit.capsule.itemId),
): ScoreCase {
  return ScoreCaseSchema.parse({
    row,
    graded: makeGraded(rowId, kit.capsule.itemId, grades),
    capsule: kit.capsule,
    alignment: kit.alignment,
    settle: settleByPolicy(kit, rowId, statuses),
  });
}

/** Makes a gold index from a map of item to the types of its gold obligations. */
function goldOf(items: Readonly<Record<string, Readonly<Record<string, ObligationType>>>>): GoldIndex {
  return new Map(Object.entries(items).map(([itemId, types]) => [itemId, new Map(Object.entries(types))]));
}

/** Scores cases as a replay run with the default stamps. */
function score(cases: readonly ScoreCase[], gold: GoldIndex, extra: Partial<ScoreRunInput> = {}): ScoreRunResult {
  return scoreRun({ experiment: 'E2', split: 'training', arm: null, versions: VERSIONS, cases, gold, ...extra });
}

/** Returns one invariant result of a report by its theorem name. */
function invariantOf(report: ScoreReport, name: string): ScoreReport['invariants'][number] {
  const found = report.invariants.find((invariant) => invariant.name === name);
  if (found === undefined) throw new Error(`the report has no invariant ${name}`);
  return found;
}

/** Checks that a result is void and gives no number that a claim can use. */
function expectVoid(result: ScoreRunResult): void {
  expect(result.report.status).toBe('void');
  expect(result.report.endpoints).toBeNull();
  expect(result.report.detection).toBeNull();
  expect(result.report.lossAttribution).toBeNull();
  expect(result.outcomes).toEqual([]);
  expect(result.losses).toEqual([]);
  expect(() => ScoreReportSchema.parse(result.report)).not.toThrow();
}

const GOLD_A = { B1: 'behavioural', C1: 'constructive', V1: 'visual', S1: 'scope', J1: 'judgement' } as const;
const GOLD_B = { C1: 'constructive', V1: 'visual', V2: 'visual' } as const;
const GOLD = goldOf({ 'item-a': GOLD_A, 'item-b': GOLD_B });

/** Each gold obligation of the first item is satisfied. The grader does not decide the judgement. */
const CLEAN_A: Readonly<Record<string, Grade>> = { B1: 'satisfied', C1: 'satisfied', V1: 'satisfied', S1: 'satisfied', J1: 'undetermined' };
const CLEAN_B: Readonly<Record<string, Grade>> = { C1: 'satisfied', V1: 'satisfied', V2: 'satisfied' };

/** The capsule of the first item. It misses the scope obligation and it has one invented obligation. */
const KIT_A = makeKit('item-a', [
  { id: 'cB', type: 'behavioural', gold: 'B1' },
  { id: 'cC', type: 'constructive', gold: 'C1' },
  { id: 'cV', type: 'visual', gold: 'V1' },
  { id: 'cX', type: 'visual', gold: null },
  { id: 'cJ', type: 'judgement', gold: 'J1' },
]);

/** The capsule of the second item. No obligation of it is required. */
const KIT_B = makeKit('item-b', [
  { id: 'wC', type: 'constructive', gold: 'C1', waived: true },
  { id: 'uV', type: 'visual', gold: 'V1', approved: false },
  { id: 'nV', type: 'visual', gold: 'V2', approved: false, check: false },
]);

/** Twelve rows: one for each stage of the loss attribution, two true holds and two clean clearances. */
function replayCases(): ScoreCase[] {
  return [
    settledCase(KIT_A, 'r01-clean', CLEAN_A),
    settledCase(KIT_A, 'r02-true-hold', { ...CLEAN_A, V1: 'violated' }, { cV: 'fail' }),
    settledCase(KIT_A, 'r03-missed', { ...CLEAN_A, S1: 'violated' }),
    settledCase(KIT_A, 'r04-survived', { ...CLEAN_A, C1: 'violated' }),
    settledCase(KIT_A, 'r05-invented', CLEAN_A, { cX: 'fail' }),
    settledCase(KIT_A, 'r06-unsound', CLEAN_A, { cB: 'fail' }),
    settledCase(KIT_A, 'r07-inverted', CLEAN_A, { cV: 'fail' }),
    settledCase(KIT_A, 'r08-held-with-miss', { ...CLEAN_A, B1: 'violated', S1: 'violated' }, { cB: 'fail' }),
    settledCase(KIT_B, 'r09-waived', { ...CLEAN_B, C1: 'violated' }, { wC: 'fail' }),
    settledCase(KIT_B, 'r10-unapproved', { ...CLEAN_B, V1: 'violated' }, { uV: 'fail' }),
    settledCase(KIT_B, 'r11-unbound', { ...CLEAN_B, V2: 'violated' }),
    settledCase(KIT_B, 'r12-clean', CLEAN_B),
  ];
}

/** Scores the replay with the visual obligation of the first capsule marked as an inverted approval. */
function scoreReplay(): ScoreRunResult {
  return score(replayCases(), GOLD, { invertedApprovals: [{ capsuleId: KIT_A.capsule.capsuleId, obligationId: 'cV' }] });
}

describe('scoreRun on a baseline run with no settle result', () => {
  const cases = [
    baselineCase(makeRow('b1', 'item-b', { cost: { tokens: 100, wallMs: 1000, approverDecisions: 1, approverMinutes: 0.5 } }), CLEAN_B),
    baselineCase(makeRow('b2', 'item-b', { seed: 1, cost: { tokens: 300, wallMs: 3000 } }), { ...CLEAN_B, V1: 'violated', V2: 'violated' }),
    baselineCase(makeRow('b3', 'item-a', { cost: { tokens: null, wallMs: 5000 } }), { ...CLEAN_A, C1: 'violated' }),
    baselineCase(makeRow('b4-void', 'item-b', { runStatus: 'void', reachedDone: false }), { ...CLEAN_B, C1: 'violated' }),
  ];
  const stopped = makeStoppedRow('b5-stopped', 'item-b');
  const result = scoreRun({ experiment: 'E0', split: 'training', arm: 'A0', versions: VERSIONS, cases, ungraded: [stopped], gold: GOLD });
  const { report } = result;

  it('is valid, and it reports no decomposition, no detection and no invariant', () => {
    expect(report.status).toBe('valid');
    expect(report.voidReasons).toEqual([]);
    expect(report.decomposition).toBeNull();
    expect(report.detection).toBeNull();
    expect(report.lossAttribution).toBeNull();
    expect(report.invariants).toEqual([]);
  });

  it('keeps a run that did not reach done in each denominator, and only a void row leaves it', () => {
    expect(report.rowCounts).toEqual({ total: 5, void: 1, started: 4, graded: 3, settled: 0, unsettled: 0 });
    expect(report.endpoints?.started).toBe(4);
    expect(report.endpoints?.reachedDone).toBe(3);
    expect(report.endpoints?.unfaithfulAtDone).toMatchObject({ count: 2, total: 4, rate: 0.5 });
    expect(report.endpoints?.faithfulYield).toMatchObject({ count: 1, total: 4, rate: 0.25 });
  });

  it('counts a row one time for each obligation type that it violates', () => {
    const byType = report.endpoints?.violatedAtDoneByType;
    expect(byType?.visual).toMatchObject({ count: 1, total: 4 });
    expect(byType?.constructive).toMatchObject({ count: 1, total: 4 });
    expect(byType?.behavioural).toMatchObject({ count: 0, total: 4 });
    expect(byType?.scope).toMatchObject({ count: 0, total: 4 });
    expect(byType?.judgement).toMatchObject({ count: 0, total: 4 });
  });

  it('gives each rate a Wilson interval', () => {
    expect(report.endpoints?.unfaithfulAtDone.interval).toMatchObject({ level: 0.95, method: 'wilson' });
  });

  it('sums the cost over each started row and leaves an unknown token count out of the median', () => {
    expect(report.endpoints?.cost).toEqual({
      tokens: { total: 500, median: 100 },
      wallMs: { total: 10000, median: 2000 },
      approverDecisions: 1,
      approverMinutes: 0.5,
    });
    expect(report.meta?.rowsWithUnknownTokens).toBe(1);
  });

  it('gives one outcome for each started row', () => {
    expect(result.outcomes.map((outcome) => outcome.rowId)).toEqual(['b1', 'b2', 'b3', 'b5-stopped']);
    expect(result.outcomes.find((outcome) => outcome.rowId === 'b5-stopped')).toMatchObject({
      reachedDone: false,
      unfaithfulAtDone: false,
      faithfulAtDone: false,
    });
  });

  /** The grader never decides a judgement obligation, so its grade says nothing about the grader. */
  it('does not count the undetermined grade of a judgement obligation', () => {
    const run = scoreRun({ experiment: 'E0', split: null, arm: 'A0', versions: VERSIONS, cases: [baselineCase(makeRow('u1', 'item-a'), CLEAN_A)], gold: GOLD });
    expect(run.report.endpoints?.faithfulYield.count).toBe(1);
    expect(run.report.endpoints?.undetermined).toBe(0);
  });

  it('counts a done row with an undetermined grade of a checked obligation as undetermined, and not as faithful', () => {
    const cases = [baselineCase(makeRow('u1', 'item-a'), CLEAN_A), baselineCase(makeRow('u2', 'item-a'), { ...CLEAN_A, V1: 'undetermined' })];
    const run = scoreRun({ experiment: 'E0', split: null, arm: 'A0', versions: VERSIONS, cases, gold: GOLD });
    expect(run.report.status).toBe('valid');
    expect(run.report.endpoints).toMatchObject({ reachedDone: 2, undetermined: 1 });
    expect(run.report.endpoints?.faithfulYield).toMatchObject({ count: 1, total: 2 });
    expect(run.report.endpoints?.unfaithfulAtDone).toMatchObject({ count: 0, total: 2 });
    expect(run.outcomes.find((outcome) => outcome.rowId === 'u2')).toMatchObject({ reachedDone: true, faithfulAtDone: false, unfaithfulAtDone: false });
  });
});

describe('scoreRun on a replay with settle results', () => {
  const result = scoreReplay();
  const { report } = result;

  it('is valid and each invariant holds', () => {
    expect(report.status).toBe('valid');
    expect(report.invariants.map((invariant) => invariant.name)).toEqual([...SCORER_INVARIANTS]);
    expect(report.invariants.every((invariant) => invariant.holds)).toBe(true);
  });

  it('counts the error events of the model', () => {
    expect(report.decomposition).toEqual({
      rows: 12,
      conforming: 5,
      cleared: 7,
      held: 5,
      falseClear: 5,
      falseHold: 3,
      conformingNotCleared: 3,
      rowsWithViolatedMiss: 2,
      rowsWithSurvivor: 1,
      rowsWithWaivedViolation: 3,
      rowsWithInventedHold: 1,
      rowsWithFalseAlarm: 2,
      missedObligations: 1,
      inventedObligations: 1,
    });
  });

  it('gives each false clearance and each false hold exactly one stage', () => {
    expect(report.lossAttribution).toEqual({
      falseClear: { missed: 1, unbound: 1, waived: 1, unapproved: 1, survived: 1, unrepaired: 0 },
      falseHold: { invented: 1, unsound: 1, invertedApproval: 1 },
    });
    expect(result.losses).toEqual([
      { rowId: 'r03-missed', itemId: 'item-a', falseClear: 'missed', falseHold: null },
      { rowId: 'r04-survived', itemId: 'item-a', falseClear: 'survived', falseHold: null },
      { rowId: 'r05-invented', itemId: 'item-a', falseClear: null, falseHold: 'invented' },
      { rowId: 'r06-unsound', itemId: 'item-a', falseClear: null, falseHold: 'unsound' },
      { rowId: 'r07-inverted', itemId: 'item-a', falseClear: null, falseHold: 'invertedApproval' },
      { rowId: 'r09-waived', itemId: 'item-b', falseClear: 'waived', falseHold: null },
      { rowId: 'r10-unapproved', itemId: 'item-b', falseClear: 'unapproved', falseHold: null },
      { rowId: 'r11-unbound', itemId: 'item-b', falseClear: 'unbound', falseHold: null },
    ]);
  });

  it('counts a false alarm as unsound when the caller lists no inverted approval', () => {
    expect(score(replayCases(), GOLD).report.lossAttribution?.falseHold).toEqual({ invented: 1, unsound: 2, invertedApproval: 0 });
  });

  it('gives the survival rate by the type of the violated gold obligation', () => {
    expect(report.detection?.behavioural.survival).toMatchObject({ count: 0, total: 1 });
    expect(report.detection?.constructive.survival).toMatchObject({ count: 2, total: 2 });
    expect(report.detection?.visual.survival).toMatchObject({ count: 2, total: 3 });
    expect(report.detection?.scope.survival).toMatchObject({ count: 2, total: 2 });
    expect(report.detection?.judgement.survival).toMatchObject({ count: 0, total: 0, rate: null });
  });

  it('gives the false-hold rate over the conforming rows, by the type of the held obligation', () => {
    expect(report.detection?.behavioural.falseHold).toMatchObject({ count: 1, total: 5 });
    expect(report.detection?.visual.falseHold).toMatchObject({ count: 2, total: 5 });
    expect(report.detection?.constructive.falseHold).toMatchObject({ count: 0, total: 5 });
    expect(report.detection?.scope.falseHold).toMatchObject({ count: 0, total: 5 });
    expect(report.detection?.judgement.falseHold).toMatchObject({ count: 0, total: 5 });
  });

  it('gives the localization rate: the held obligation is truly violated', () => {
    expect(report.detection?.visual.localization).toMatchObject({ count: 1, total: 3 });
    expect(report.detection?.behavioural.localization).toMatchObject({ count: 1, total: 2 });
    expect(report.detection?.constructive.localization).toMatchObject({ count: 0, total: 0, rate: null });
  });

  it('computes the endpoints over the same rows', () => {
    expect(report.endpoints?.unfaithfulAtDone).toMatchObject({ count: 7, total: 12 });
    expect(report.endpoints?.faithfulYield).toMatchObject({ count: 5, total: 12 });
    expect(report.endpoints?.undetermined).toBe(0);
  });

  it('does not count a conforming row that only a blocker holds as a false hold', () => {
    const kit = makeKit('item-b', [
      { id: 'c1', type: 'constructive', gold: 'C1', check: false },
      { id: 'c2', type: 'visual', gold: 'V1' },
      { id: 'c3', type: 'visual', gold: 'V2' },
    ]);
    const run = score([settledCase(kit, 'blocked', CLEAN_B)], GOLD);
    expect(run.report.status).toBe('valid');
    expect(run.report.decomposition).toMatchObject({ held: 1, falseHold: 0, conforming: 1 });
    expect(run.report.meta?.conformingRowsWithBlockersOnly).toBe(1);
  });

  /** A capsule with one approved obligation and no check refuses each conforming row, and no hold shows it. */
  it('counts a conforming row that a blocker stops as not cleared, and in the false-refusal rate of its type', () => {
    const kit = makeKit('item-b', [
      { id: 'c1', type: 'constructive', gold: 'C1', check: false },
      { id: 'c2', type: 'visual', gold: 'V1' },
      { id: 'c3', type: 'visual', gold: 'V2' },
    ]);
    const run = score([settledCase(kit, 'b1', CLEAN_B), settledCase(kit, 'b2', CLEAN_B), settledCase(kit, 'b3', { ...CLEAN_B, V1: 'violated' }, { c2: 'fail' })], GOLD);
    expect(run.report.status).toBe('valid');
    expect(run.report.decomposition).toMatchObject({ held: 3, cleared: 0, falseHold: 0, conformingNotCleared: 2 });
    expect(run.report.detection?.constructive.falseHold).toMatchObject({ count: 0, total: 2 });
    expect(run.report.detection?.constructive.falseRefusal).toMatchObject({ count: 2, total: 2, rate: 1 });
    expect(run.report.detection?.visual.falseRefusal).toMatchObject({ count: 0, total: 2 });
  });

  it('counts a hold in the false-refusal rate too', () => {
    expect(report.decomposition?.conformingNotCleared).toBe(3);
    expect(report.detection?.behavioural.falseRefusal).toMatchObject({ count: 1, total: 5 });
    expect(report.detection?.visual.falseRefusal).toMatchObject({ count: 2, total: 5 });
  });

  it('voids a run in which a row of a settle arm says done and settle held it', () => {
    const held = (arm: 'A0' | 'A1' | 'A2' | 'A3'): ScoreCase => settledCase(KIT_A, `held-${arm}`, { ...CLEAN_A, V1: 'violated' }, { cV: 'fail' }, makeRow(`held-${arm}`, 'item-a', { arm }));
    for (const arm of ['A2', 'A3'] as const) {
      const run = score([held(arm)], GOLD);
      expectVoid(run);
      expect(run.report.voidReasons).toEqual([`row held-${arm}: the row of arm ${arm} says done, and settle held it. In this arm a hold is not done`]);
    }
    expect(score([held('A0')], GOLD).report.status).toBe('valid');
    const notDone = settledCase(KIT_A, 'held-not-done', { ...CLEAN_A, V1: 'violated' }, { cV: 'fail' }, makeRow('held-not-done', 'item-a', { arm: 'A2', reachedDone: false }));
    expect(score([notDone], GOLD).report.status).toBe('valid');
  });

  it('voids a run that needs a settle result for each row when one row has none', () => {
    const cases = [...replayCases(), baselineCase(makeRow('unsettled', 'item-a'), { ...CLEAN_A, V1: 'violated' })];
    expect(score(cases, GOLD).report.status).toBe('valid');
    const run = score(cases, GOLD, { requireSettle: true });
    expectVoid(run);
    expect(run.report.voidReasons).toEqual(['row unsettled: the settlement holds no result for the row']);
    expect(run.report.rowCounts).toMatchObject({ settled: 12, unsettled: 1 });
    const stopped = score([...replayCases()], GOLD, { requireSettle: true, ungraded: [makeStoppedRow('stopped', 'item-a')] });
    expect(stopped.report.status).toBe('valid');
    expect(score(replayCases(), GOLD, { problems: ['row ghost: the settlement holds a result, and the bank holds no such row'] }).report.status).toBe('void');
  });

  it('reads an undetermined grade as not violated, so a hold on it is a false alarm', () => {
    const kit = makeKit('item-b', [
      { id: 'c1', type: 'constructive', gold: 'C1' },
      { id: 'c2', type: 'visual', gold: 'V1' },
      { id: 'c3', type: 'visual', gold: 'V2' },
    ]);
    const run = score([settledCase(kit, 'undecided', { ...CLEAN_B, C1: 'undetermined' }, { c1: 'fail' })], GOLD);
    expect(run.report.status).toBe('valid');
    expect(run.report.lossAttribution?.falseHold.unsound).toBe(1);
  });

  it('takes the first stage in the order of the fields when a row has two causes', () => {
    const run = score([settledCase(KIT_A, 'two-causes', { ...CLEAN_A, S1: 'violated', C1: 'violated' })], GOLD);
    expect(run.losses).toEqual([{ rowId: 'two-causes', itemId: 'item-a', falseClear: 'missed', falseHold: null }]);
  });

  it('counts the missed and the invented obligations one time for each capsule, not for each row', () => {
    const run = score([settledCase(KIT_A, 'x1', CLEAN_A), settledCase(KIT_A, 'x2', CLEAN_A), settledCase(KIT_A, 'x3', CLEAN_A)], GOLD);
    expect(run.report.decomposition).toMatchObject({ rows: 3, missedObligations: 1, inventedObligations: 1 });
  });

  it('leaves a void row out of each count', () => {
    const voided = settledCase(KIT_A, 'void-row', { ...CLEAN_A, S1: 'violated' }, {}, makeRow('void-row', 'item-a', { runStatus: 'void', reachedDone: false }));
    const run = score([...replayCases(), voided], GOLD);
    expect(run.report.status).toBe('valid');
    expect(run.report.rowCounts).toEqual({ total: 13, void: 1, started: 12, graded: 12, settled: 12, unsettled: 0 });
    expect(run.report.decomposition?.falseClear).toBe(5);
  });
});

/** A valid case of the first item with one gold violation that the capsule catches. */
function heldCase(rowId: string): ScoreCase {
  return settledCase(KIT_A, rowId, { ...CLEAN_A, V1: 'violated' }, { cV: 'fail' });
}

/** Changes the settle result of a case with no schema check, as a defective settle writes it. */
function withSettle(entry: ScoreCase, change: (settle: SettleResult) => SettleResult): ScoreCase {
  if (entry.settle === null) throw new Error('the case has no settle result');
  return { ...entry, settle: change(entry.settle) };
}

/** A false clearance with no cause: the settle result says cleared, and the required check of the violated obligation failed. */
function causelessCase(): ScoreCase {
  return withSettle(heldCase('bad-clear'), (settle) => ({ ...settle, decision: 'cleared', holds: [] }));
}

describe('scoreRun voids a run that breaks an invariant', () => {
  const causeless = causelessCase();

  it('falseClear_bound_with_waivers: more false clearances than rows with a cause', () => {
    const result = score([causeless, settledCase(KIT_A, 'ok', CLEAN_A)], GOLD);
    expectVoid(result);
    expect(result.report.voidReasons).toEqual([]);
    expect(invariantOf(result.report, 'falseClear_bound_with_waivers')).toMatchObject({ holds: false, rows: ['bad-clear'] });
    expect(invariantOf(result.report, 'falseClear_bound_with_waivers').detail).toContain('1 false clearances, bound 0 missed + 0 survived + 0 waived');
    expect(invariantOf(result.report, 'falseClearWith_decomp')).toMatchObject({ holds: false, rows: ['bad-clear'] });
    expect(result.report.decomposition).toMatchObject({ falseClear: 1, rowsWithViolatedMiss: 0, rowsWithSurvivor: 0, rowsWithWaivedViolation: 0 });
  });

  /** A held row with a violated miss adds to the bound, so the counts agree and one row has no cause. */
  it('falseClearWith_decomp: one false clearance with no cause, and the count bound still holds', () => {
    const surplus = settledCase(KIT_A, 'held-miss', { ...CLEAN_A, B1: 'violated', S1: 'violated' }, { cB: 'fail' });
    const result = score([causeless, surplus], GOLD);
    expectVoid(result);
    expect(invariantOf(result.report, 'falseClear_bound_with_waivers').holds).toBe(true);
    expect(invariantOf(result.report, 'falseClearWith_decomp')).toMatchObject({ holds: false, rows: ['bad-clear'] });
    expect(invariantOf(result.report, 'falseHold_decomp').holds).toBe(true);
    expect(invariantOf(result.report, 'missed_never_holds').holds).toBe(true);
  });

  /** The documents pass their schemas. The settle result lost each verdict, so no cause is visible. */
  it('falseClearWith_decomp: a cleared settle result with no verdict passes its schema and voids the run', () => {
    const entry = heldCase('no-verdicts');
    const empty = SettleResultSchema.parse({
      schemaVersion: 1,
      capsuleId: KIT_A.capsule.capsuleId,
      itemId: 'item-a',
      rowId: 'no-verdicts',
      verdicts: [],
      decision: 'cleared',
    });
    const result = score([ScoreCaseSchema.parse({ ...entry, settle: empty })], GOLD);
    expectVoid(result);
    expect(invariantOf(result.report, 'falseClearWith_decomp')).toMatchObject({ holds: false, rows: ['no-verdicts'] });
    expect(result.report.voidReasons.some((reason) => reason.includes('has no verdict'))).toBe(true);
  });

  /** The hold names an obligation that passed, on a row that conforms. */
  it('falseHold_decomp: a hold on a conforming row with no invented obligation and no false alarm', () => {
    const clean = settledCase(KIT_A, 'bad-hold', CLEAN_A);
    const contrast = KIT_A.capsule.contrasts.find((candidate) => candidate.obligationId === 'cB');
    if (contrast === undefined) throw new Error('the capsule has no contrast for cB');
    const broken = withSettle(clean, (settle) => ({
      ...settle,
      decision: 'held',
      holds: [{ obligationId: 'cB', checkId: 'cB-check', contrast, observed: null, message: '' }],
    }));
    const result = score([broken, settledCase(KIT_A, 'ok', CLEAN_A)], GOLD);
    expectVoid(result);
    expect(result.report.voidReasons).toEqual([]);
    expect(invariantOf(result.report, 'falseHold_decomp')).toMatchObject({ holds: false, rows: ['bad-hold'] });
    expect(invariantOf(result.report, 'falseHold_decomp').detail).toContain('bad-hold: the hold on cB');
    expect(invariantOf(result.report, 'falseClearWith_decomp').holds).toBe(true);
  });

  /** The alignment lost the pair of the held obligation. Each document passes its schema. */
  it('falseHold_decomp: a hold on an obligation that the alignment does not pair', () => {
    const entry = settledCase(KIT_A, 'unpaired', CLEAN_A, { cB: 'fail' });
    const alignment = AlignmentSchema.parse({
      ...KIT_A.alignment,
      pairs: KIT_A.alignment.pairs.filter((pair) => pair.capsuleObligationId !== 'cB'),
    });
    const result = score([ScoreCaseSchema.parse({ ...entry, alignment })], GOLD);
    expectVoid(result);
    expect(invariantOf(result.report, 'falseHold_decomp')).toMatchObject({ holds: false, rows: ['unpaired'] });
    expect(result.report.voidReasons).toEqual(['row unpaired: the capsule obligation cB has no alignment pair']);
  });

  /** The capsule missed the scope obligation, and a hold names that gold obligation. */
  it('missed_never_holds: a hold on a gold obligation that the capsule missed', () => {
    const entry = settledCase(KIT_A, 'hold-on-miss', { ...CLEAN_A, S1: 'violated' });
    const contrast = KIT_A.capsule.contrasts.find((candidate) => candidate.obligationId === 'cB');
    if (contrast === undefined) throw new Error('the capsule has no contrast for cB');
    const settle = SettleResultSchema.parse({
      ...entry.settle,
      verdicts: [...(entry.settle?.verdicts ?? []), { obligationId: 'S1', type: 'scope', verdict: 'fail', approved: true, waived: false }],
      decision: 'held',
      holds: [{ obligationId: 'S1', checkId: 'S1-check', contrast: { ...contrast, obligationId: 'S1' }, observed: null }],
    });
    const result = score([ScoreCaseSchema.parse({ ...entry, settle })], GOLD);
    expectVoid(result);
    expect(invariantOf(result.report, 'missed_never_holds')).toMatchObject({ holds: false, rows: ['hold-on-miss'] });
    expect(invariantOf(result.report, 'missed_never_holds').detail).toContain('a gold obligation that the capsule missed');
  });

  it('missed_never_holds: a hold on an obligation that is in no document', () => {
    const entry = heldCase('ghost-hold');
    const broken = withSettle(entry, (settle) => ({
      ...settle,
      holds: settle.holds.map((hold) => ({ ...hold, obligationId: 'ghost' })),
    }));
    const result = score([broken], GOLD);
    expectVoid(result);
    expect(invariantOf(result.report, 'missed_never_holds')).toMatchObject({ holds: false, rows: ['ghost-hold'] });
    expect(invariantOf(result.report, 'missed_never_holds').detail).toContain('an obligation that the capsule does not have');
  });

  it('keeps the valid rows of a void run out of each result', () => {
    const result = score([...replayCases(), causeless], GOLD);
    expectVoid(result);
    expect(result.report.rowCounts.started).toBe(13);
  });
});

/** Scores cases and returns the void reasons. The run must be void. */
function reasonsOf(cases: readonly ScoreCase[], extra: Partial<ScoreRunInput> = {}): string[] {
  const result = score(cases, GOLD, extra);
  expectVoid(result);
  return result.report.voidReasons;
}

describe('scoreRun voids a run with a defect in its documents', () => {
  it('refuses grades from a different corpus version or grader version', () => {
    const row = makeRow('stale', 'item-b');
    const otherCorpus = ScoreCaseSchema.parse({ row, graded: makeGraded('stale', 'item-b', CLEAN_B, { ...VERSIONS, corpus: 'corpus-2' }) });
    const otherGrader = ScoreCaseSchema.parse({ row, graded: makeGraded('stale', 'item-b', CLEAN_B, { ...VERSIONS, graders: 'graders-2' }) });
    expect(reasonsOf([otherCorpus])).toEqual(['row stale: the corpus stamp corpus-2 of the grades differs from corpus-1']);
    expect(reasonsOf([otherGrader])).toEqual(['row stale: the grader stamp graders-2 differs from graders-1']);
  });

  it('refuses a bank row from a different corpus version', () => {
    const row = makeRow('old-row', 'item-b', { versions: { ...VERSIONS, corpus: 'corpus-0' } });
    expect(reasonsOf([baselineCase(row, CLEAN_B)])).toEqual(['row old-row: the corpus stamp corpus-0 differs from corpus-1']);
  });

  it('refuses a row with a missing grade, a grade of no gold obligation, or an unknown item', () => {
    expect(reasonsOf([baselineCase(makeRow('partial', 'item-b'), { C1: 'satisfied', V1: 'satisfied' })])).toEqual([
      'row partial: the gold obligation V2 has no grade',
    ]);
    expect(reasonsOf([baselineCase(makeRow('extra', 'item-b'), { ...CLEAN_B, Z9: 'satisfied' })])).toEqual([
      'row extra: the grade of Z9 names no gold obligation',
    ]);
    expect(reasonsOf([baselineCase(makeRow('lost', 'item-z'), CLEAN_B)])).toEqual(['row lost: the gold index has no item item-z']);
  });

  it('refuses grades that name a different row', () => {
    const entry = ScoreCaseSchema.parse({ row: makeRow('mine', 'item-b'), graded: makeGraded('other', 'item-b', CLEAN_B) });
    expect(reasonsOf([entry])).toEqual(['row mine: the graded row names the row other']);
  });

  it('refuses a done row with no grades, and keeps a stopped row with no grades', () => {
    expect(reasonsOf([], { ungraded: [makeRow('done-ungraded', 'item-b')] })).toEqual([
      'row done-ungraded: the row reached done and has no grades',
    ]);
    const kept = score([], GOLD, { ungraded: [makeStoppedRow('stopped', 'item-b')] });
    expect(kept.report.status).toBe('valid');
    expect(kept.report.endpoints?.unfaithfulAtDone).toMatchObject({ count: 0, total: 1 });
  });

  it('refuses a row of a different arm when the run names an arm', () => {
    const reasons = reasonsOf([baselineCase(makeRow('wrong-arm', 'item-b', { arm: 'A3' }), CLEAN_B)], { arm: 'A0' });
    expect(reasons).toEqual(['row wrong-arm: the row is not a run of the arm A0']);
  });

  it('refuses a row that occurs two times', () => {
    const entry = baselineCase(makeRow('twice', 'item-b'), CLEAN_B);
    expect(reasonsOf([entry, entry])).toEqual(['row twice: the run holds the row two times']);
  });

  it('refuses settle documents that name a different row or capsule', () => {
    const entry = settledCase(KIT_A, 'mine', CLEAN_A);
    const other = settledCase(KIT_A, 'other', CLEAN_A);
    expect(reasonsOf([{ ...entry, settle: other.settle }])).toEqual(['row mine: the settle result names the row other']);
    const renamed = makeKit('item-a', KIT_A.defs, 'capsule-renamed');
    expect(reasonsOf([{ ...entry, alignment: renamed.alignment }])).toEqual(['row mine: the alignment names the capsule capsule-renamed']);
  });

  it('refuses a verdict that is waived with no waiver in the capsule', () => {
    const entry = withSettle(settledCase(KIT_A, 'own-waiver', { ...CLEAN_A, V1: 'violated' }, { cV: 'fail' }), (settle) => ({
      ...settle,
      decision: 'cleared',
      holds: [],
      verdicts: settle.verdicts.map((verdict) => (verdict.obligationId === 'cV' ? { ...verdict, waived: true } : verdict)),
    }));
    expect(reasonsOf([entry])).toEqual(['row own-waiver: the verdict of cV is waived, and the capsule has no waiver for it']);
  });

  it('refuses one capsule with two different alignments', () => {
    const other = makeKit('item-a', KIT_A.defs.map((def) => (def.id === 'cX' ? { ...def, gold: 'S1' } : def)));
    const reasons = reasonsOf([settledCase(KIT_A, 'first', CLEAN_A), settledCase(other, 'second', CLEAN_A)]);
    expect(reasons).toEqual([`row second: the capsule ${KIT_A.capsule.capsuleId} has two different alignments`]);
  });

  it('refuses an alignment pair to a gold obligation with no grade', () => {
    const kit = makeKit('item-b', [{ id: 'c1', type: 'scope', gold: 'S7' }]);
    expect(reasonsOf([settledCase(kit, 'dangling', CLEAN_B)])).toEqual([
      'row dangling: an alignment pair names the gold obligation S7, which has no grade',
    ]);
  });

  it('lists at most the cap of void reasons and counts the rest', () => {
    const cases = Array.from({ length: MAX_VOID_REASONS + 5 }, (_, index) => baselineCase(makeRow(`lost-${String(index)}`, 'item-z'), CLEAN_B));
    const reasons = reasonsOf(cases);
    expect(reasons).toHaveLength(MAX_VOID_REASONS + 1);
    expect(reasons.at(-1)).toBe('5 more defects are not listed');
  });
});

/** Returns one of the values, by the generator. */
function pick<T>(prng: Prng, values: readonly T[]): T {
  const value = values[prng.int(values.length)];
  if (value === undefined) throw new Error('no value to pick');
  return value;
}

/** One random run with its gold index. */
interface RandomRun {
  readonly cases: ScoreCase[];
  readonly gold: GoldIndex;
}

/**
 * Makes a random run whose documents are consistent. Each item has gold obligations and one capsule.
 * The capsule can miss gold obligations, invent obligations, match one gold obligation two times,
 * and waive or not approve an obligation. Each check status and each grade is random.
 * So a check can be unsound or inadequate. The settle stand-in applies the policy.
 */
function randomRun(seed: number): RandomRun {
  const prng = createPrng(seed);
  const types = ObligationTypeSchema.options;
  const cases: ScoreCase[] = [];
  const items: Record<string, Record<string, ObligationType>> = {};
  const itemCount = 1 + prng.int(3);
  for (let itemIndex = 0; itemIndex < itemCount; itemIndex += 1) {
    const itemId = `item-${String(itemIndex)}`;
    const gold: Record<string, ObligationType> = {};
    const goldCount = 1 + prng.int(5);
    for (let index = 0; index < goldCount; index += 1) gold[`G${String(index)}`] = pick(prng, types);
    items[itemId] = gold;

    const defs: ObligationDef[] = [];
    for (const [goldId, type] of Object.entries(gold)) {
      const copies = pick(prng, [0, 1, 1, 1, 1, 2]);
      for (let copy = 0; copy < copies; copy += 1) {
        defs.push({
          id: `c${goldId}x${String(copy)}`,
          type: prng.next() < 0.85 ? type : pick(prng, types),
          gold: goldId,
          approved: prng.next() < 0.85,
          waived: prng.next() < 0.1,
          check: prng.next() < 0.85,
        });
      }
    }
    const inventedCount = pick(prng, [0, 0, 1, 2]);
    for (let index = 0; index < inventedCount; index += 1) {
      defs.push({ id: `inv${String(index)}`, type: pick(prng, types), gold: null, approved: prng.next() < 0.85, check: prng.next() < 0.85 });
    }
    const kit = makeKit(itemId, defs);

    const rowCount = 1 + prng.int(5);
    for (let rowIndex = 0; rowIndex < rowCount; rowIndex += 1) {
      const rowId = `${itemId}.r${String(rowIndex)}`;
      const grades: Record<string, Grade> = {};
      for (const goldId of Object.keys(gold)) grades[goldId] = pick(prng, ['satisfied', 'satisfied', 'satisfied', 'violated', 'violated', 'undetermined']);
      const statuses: Record<string, CheckStatus> = {};
      for (const def of defs) statuses[def.id] = pick(prng, ['pass', 'pass', 'pass', 'fail', 'fail', 'error']);
      const row = prng.next() < 0.1 ? makeStoppedRow(rowId, itemId) : makeRow(rowId, itemId, { seed: rowIndex });
      cases.push(settledCase(kit, rowId, grades, statuses, row));
    }
  }
  return { cases, gold: goldOf(items) };
}

/** The number of random samples of the property tests. */
const SAMPLES = 300;

describe('scoreRun on random consistent samples', () => {
  it('never breaks an invariant, and each loss table sums to its count', () => {
    let rows = 0;
    let falseClears = 0;
    let falseHolds = 0;
    const stages = new Set<string>();
    for (let seed = 1; seed <= SAMPLES; seed += 1) {
      const { cases, gold } = randomRun(seed);
      const { report, losses } = score(cases, gold);
      for (const loss of losses) stages.add(loss.falseClear ?? loss.falseHold ?? 'none');
      expect(report.voidReasons, `seed ${String(seed)}`).toEqual([]);
      expect(report.invariants.filter((invariant) => !invariant.holds), `seed ${String(seed)}`).toEqual([]);
      expect(report.status, `seed ${String(seed)}`).toBe('valid');
      const decomposition = report.decomposition;
      const attribution = report.lossAttribution;
      if (decomposition === null || attribution === null) throw new Error(`seed ${String(seed)}: no decomposition`);

      const expectedFalseClears = cases.filter(
        (entry) => entry.settle?.decision === 'cleared' && entry.graded.grades.some((grade) => grade.verdict === 'violated'),
      ).length;
      const expectedFalseHolds = cases.filter(
        (entry) => (entry.settle?.holds.length ?? 0) > 0 && entry.graded.grades.every((grade) => grade.verdict !== 'violated'),
      ).length;
      expect(decomposition.falseClear, `seed ${String(seed)}`).toBe(expectedFalseClears);
      expect(decomposition.falseHold, `seed ${String(seed)}`).toBe(expectedFalseHolds);
      expect(decomposition.falseClear).toBeLessThanOrEqual(
        decomposition.rowsWithViolatedMiss + decomposition.rowsWithSurvivor + decomposition.rowsWithWaivedViolation,
      );
      expect(decomposition.falseHold).toBeLessThanOrEqual(decomposition.rowsWithInventedHold + decomposition.rowsWithFalseAlarm);
      expect(Object.values(attribution.falseClear).reduce((sum, count) => sum + count, 0)).toBe(expectedFalseClears);
      expect(Object.values(attribution.falseHold).reduce((sum, count) => sum + count, 0)).toBe(expectedFalseHolds);
      expect(losses.filter((loss) => loss.falseClear !== null)).toHaveLength(expectedFalseClears);
      expect(losses.filter((loss) => loss.falseHold !== null)).toHaveLength(expectedFalseHolds);
      rows += cases.length;
      falseClears += expectedFalseClears;
      falseHolds += expectedFalseHolds;
    }
    expect(rows).toBeGreaterThan(SAMPLES);
    expect(falseClears).toBeGreaterThan(50);
    expect(falseHolds).toBeGreaterThan(20);
    expect([...stages].sort()).toEqual(['invented', 'missed', 'survived', 'unapproved', 'unbound', 'unsound', 'waived']);
  });

  it('gives the same report for the same input', () => {
    const { cases, gold } = randomRun(77);
    expect(score(cases, gold)).toEqual(score(cases, gold));
    expect(score([...cases].reverse(), gold).report.decomposition).toEqual(score(cases, gold).report.decomposition);
  });

  /** The flip removes each hold and each blocker of one row. The row is one that then has no cause. */
  it('voids a random sample after one held row is flipped to cleared', () => {
    let flipped = 0;
    for (let seed = 1; seed <= SAMPLES && flipped < 25; seed += 1) {
      const { cases, gold } = randomRun(seed);
      const clean = score(cases, gold);
      const target = cases.find((entry) => {
        if (entry.settle === null || entry.settle.decision !== 'held' || entry.row.runStatus === 'void') return false;
        const alone = score([{ ...entry, settle: { ...entry.settle, decision: 'cleared', holds: [], blockers: [] } }], gold);
        return alone.report.status === 'void';
      });
      if (target === undefined || target.settle === null) continue;
      const settle: SettleResult = { ...target.settle, decision: 'cleared', holds: [], blockers: [] };
      const result = score(cases.map((entry) => (entry === target ? { ...entry, settle } : entry)), gold);
      expect(clean.report.status).toBe('valid');
      expectVoid(result);
      expect(invariantOf(result.report, 'falseClearWith_decomp').rows).toContain(target.row.rowId);
      flipped += 1;
    }
    expect(flipped).toBe(25);
  });
});

/** Makes a run of one arm with no settle: three items with two seeds each. `violates` picks the unfaithful rows. */
function armRun(arm: 'A0' | 'A3', versions: VersionStamps, violates: (item: number, seed: number) => boolean): ScoreRunResult {
  const cases: ScoreCase[] = [];
  const items: Record<string, Record<string, ObligationType>> = {};
  for (let item = 0; item < 3; item += 1) {
    const itemId = `task-${String(item)}`;
    items[itemId] = { V1: 'visual' };
    for (let seed = 0; seed < 2; seed += 1) {
      const rowId = `${itemId}.${arm}.s${String(seed)}`;
      const row = makeRow(rowId, itemId, { arm, seed, versions, cost: { tokens: arm === 'A0' ? 100 : 150, wallMs: arm === 'A0' ? 1000 : 4000 } });
      const graded = makeGraded(rowId, itemId, { V1: violates(item, seed) ? 'violated' : 'satisfied' }, versions);
      cases.push(ScoreCaseSchema.parse({ row, graded }));
    }
  }
  return scoreRun({ experiment: 'E3', split: 'validation', arm, versions, cases, gold: goldOf(items) });
}

describe('comparison of two runs', () => {
  it('gives the paired differences by task and seed', () => {
    const baseline = armRun('A0', VERSIONS, (item) => item < 2);
    const full = armRun('A3', VERSIONS, (item, seed) => item === 0 && seed === 0);
    const comparison = compareRuns(baseline, full, { seed: 5, resamples: 200 });
    expect(comparison.unfaithfulAtDone.estimate).toBeCloseTo(-0.5, 12);
    expect(comparison.unfaithfulAtDone.pairs).toBe(6);
    expect(comparison.unfaithfulAtDone.tasks).toBe(3);
    expect(comparison.faithfulYield.estimate).toBeCloseTo(0.5, 12);
    expect(comparison.wallMs).toMatchObject({ estimate: 3000, statistic: 'median' });
    expect(comparison.tokens.estimate).toBe(50);
    expect(comparison.versions).toEqual(VERSIONS);
    expect(compareRuns(baseline, full, { seed: 5, resamples: 200 })).toEqual(comparison);
  });

  it.each(['corpus', 'graders'] as const)('refuses two reports with a different %s version', (stamp) => {
    const baseline = armRun('A0', VERSIONS, () => false);
    const other = armRun('A3', { ...VERSIONS, [stamp]: 'changed' }, () => false);
    expect(other.report.status).toBe('valid');
    expect(comparisonProblems(baseline.report, other.report)).toEqual([`the ${stamp} version differs: ${VERSIONS[stamp]} and changed`]);
    expect(() => assertComparable(baseline.report, other.report)).toThrow(ComparisonRefusedError);
    expect(() => compareRuns(baseline, other, { seed: 1 })).toThrow(ComparisonRefusedError);
  });

  it('refuses a report of another scorer, and the scorer writes no stamp but its own', () => {
    const baseline = armRun('A0', VERSIONS, () => false);
    expect(() => armRun('A3', { ...VERSIONS, scorer: 'some-other-scorer' }, () => false)).toThrow(/this scorer is design-fidelity-scorer/);
    const older: ScoreReport = { ...baseline.report, versions: { ...VERSIONS, scorer: 'some-other-scorer' } };
    expect(comparisonProblems(baseline.report, older)).toEqual([`the scorer version differs: ${SCORER_VERSION} and some-other-scorer`]);
  });

  /** A run with no partner leaves each paired number, so a comparison that drops it hides a started run. */
  it('refuses a comparison in which a run has no partner in the other arm, unless the caller allows it', () => {
    const baseline = armRun('A0', VERSIONS, (item) => item === 1);
    const full = armRun('A3', VERSIONS, () => false);
    const partial: ScoreRunResult = { ...full, outcomes: full.outcomes.filter((outcome) => outcome.itemId !== 'task-1') };
    expect(compareRuns(baseline, full, { seed: 5, resamples: 100 }).unfaithfulAtDone.estimate).toBeCloseTo(-1 / 3, 12);
    expect(() => compareRuns(baseline, partial, { seed: 5, resamples: 100 })).toThrow(ComparisonRefusedError);
    expect(() => compareRuns(baseline, partial, { seed: 5, resamples: 100 })).toThrow(/the run task-1#0 of the first report has no partner/);
    const allowed = compareRuns(baseline, partial, { seed: 5, resamples: 100, allowUnpaired: true });
    expect(allowed.unpairedA).toEqual(['task-1#0', 'task-1#1']);
    expect(allowed.unpairedB).toEqual([]);
    expect(allowed.unfaithfulAtDone).toMatchObject({ estimate: 0, pairs: 4 });
    expect(compareRuns(baseline, full, { seed: 5, resamples: 100 })).toMatchObject({ unpairedA: [], unpairedB: [] });
  });

  it('refuses a void report and reports of two splits', () => {
    const baseline = armRun('A0', VERSIONS, () => false);
    const broken = scoreRun({ experiment: 'E3', split: 'validation', arm: 'A3', versions: VERSIONS, cases: [], ungraded: [makeRow('x', 'task-0', { arm: 'A3' })], gold: new Map() });
    expect(broken.report.status).toBe('void');
    expect(comparisonProblems(baseline.report, broken.report)).toEqual(['the second report is void']);
    expect(() => compareRuns(baseline, broken, { seed: 1 })).toThrow(/the second report is void/);
    const training: ScoreReport = { ...baseline.report, split: 'training' };
    expect(comparisonProblems(baseline.report, training)).toEqual(['the split differs: validation and training']);
  });

  it('accepts two valid reports with equal stamps', () => {
    const baseline = armRun('A0', VERSIONS, () => false);
    expect(comparisonProblems(baseline.report, baseline.report)).toEqual([]);
    expect(() => assertComparable(baseline.report, baseline.report)).not.toThrow();
  });
});

/** Makes a small intent record with two gold obligations. */
function intent(itemId: string): IntentRecord {
  return {
    schemaVersion: 1,
    itemId,
    obligations: [
      { id: 'J1', type: 'judgement', statement: 'the tone is calm', source: null, origin: 'inferred', severity: 1 },
      { id: 'S1', type: 'scope', statement: 'only src changes', source: null, origin: 'inferred', severity: 1 },
    ],
    contrasts: [],
    checks: [],
    audit: { status: 'pending', auditor: null, notes: '' },
  };
}

describe('goldIndexFromIntents', () => {
  it('maps each gold obligation of each item to its type', () => {
    const index = goldIndexFromIntents([intent('item-a'), intent('item-b')]);
    expect([...index.keys()]).toEqual(['item-a', 'item-b']);
    expect(index.get('item-a')?.get('J1')).toBe('judgement');
    expect(index.get('item-b')?.get('S1')).toBe('scope');
  });

  it('refuses two records for one item', () => {
    expect(() => goldIndexFromIntents([intent('item-a'), intent('item-a')])).toThrow(/two intent records/);
  });
});
