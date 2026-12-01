/**
 * The tests of the builder of the measured fault model.
 *
 * A hand-built baseline gives each count by hand.
 * The tests cover the rate of each obligation type with a green CI and the rows of each violation.
 * They cover the pooled prior for a type with fewer than 10 graded violations.
 * They also show which rows the builder ignores and which input it refuses.
 */
import { describe, expect, it } from 'vitest';
import type { z } from 'zod';

import {
  BankRowSchema,
  FaultModelSchema,
  GradedRowSchema,
  ScoreCaseSchema,
  type GradedRow,
  type ObligationType,
  type ScoreCase,
  type VersionStamps,
} from '../../../tools/evals/design-fidelity/schema.js';
import {
  BASELINE_ARMS,
  FaultModelError,
  MIN_GRADED_VIOLATIONS,
  buildFaultModel,
  faultModelGap,
  observedViolations,
  type FaultModelInput,
} from '../../../tools/evals/design-fidelity/fault-model.js';
import { SCORER_VERSION, type GoldIndex } from '../../../tools/evals/design-fidelity/score.js';
import { wilsonInterval } from '../../../tools/evals/design-fidelity/stats.js';

const VERSIONS: VersionStamps = { corpus: 'corpus-1', graders: 'graders-1', scorer: SCORER_VERSION };
const AGENT = { model: 'model-1', harness: 'harness-1' };

/** The verdict of a grader on one gold obligation. */
type Grade = GradedRow['grades'][number]['verdict'];

/** The gold obligations of the one item of these tests. It has no scope obligation. */
const GOLD_TYPES: Readonly<Record<string, ObligationType>> = {
  B1: 'behavioural',
  C1: 'constructive',
  V1: 'visual',
  V2: 'visual',
  J1: 'judgement',
};
const GOLD: GoldIndex = new Map([['item-a', new Map(Object.entries(GOLD_TYPES))]]);

/** Each gold obligation is satisfied. The grader does not decide the judgement. */
const CLEAN: Readonly<Record<string, Grade>> = { B1: 'satisfied', C1: 'satisfied', V1: 'satisfied', V2: 'satisfied', J1: 'undetermined' };

/** Makes one graded row. The default is a baseline agent run with a green CI. */
function makeCase(
  rowId: string,
  grades: Readonly<Record<string, Grade>>,
  overrides: Partial<z.input<typeof BankRowSchema>> = {},
  versions: VersionStamps = VERSIONS,
): ScoreCase {
  const row = BankRowSchema.parse({
    schemaVersion: 1,
    rowId,
    itemId: 'item-a',
    family: 'family-a',
    arm: 'A0',
    seed: 0,
    source: 'agent-run',
    tree: { kind: 'snapshot', root: 'bank', dir: `trees/${rowId}` },
    runStatus: 'completed',
    reachedDone: true,
    ci: { status: 'pass', exitCode: 0, durationMs: 10 },
    cost: { tokens: 100, wallMs: 1000 },
    versions,
    ...overrides,
  });
  const graded = GradedRowSchema.parse({
    schemaVersion: 1,
    rowId,
    itemId: 'item-a',
    grader: { kind: 'automated', id: 'gold-checks' },
    blind: true,
    grades: Object.entries(grades).map(([obligationId, verdict]) => ({ obligationId, verdict })),
    versions,
  });
  return ScoreCaseSchema.parse({ row, graded });
}

/** Returns the name of the green baseline row with an index, such as `r07`. */
function rowName(index: number): string {
  return `r${String(index).padStart(2, '0')}`;
}

/**
 * Thirty green baseline rows. V1 is violated in rows 0 to 11 and V2 in rows 0 to 2.
 * C1 is violated in rows 20 and 21. B1 is undetermined in rows 28 and 29.
 */
function greenRows(): ScoreCase[] {
  return Array.from({ length: 30 }, (_, index) =>
    makeCase(rowName(index), {
      ...CLEAN,
      V1: index < 12 ? 'violated' : 'satisfied',
      V2: index < 3 ? 'violated' : 'satisfied',
      C1: index === 20 || index === 21 ? 'violated' : 'satisfied',
      B1: index >= 28 ? 'undetermined' : 'satisfied',
    }),
  );
}

/** The rows that the builder must leave out of each rate. Each one has a violated grade. */
function otherRows(): ScoreCase[] {
  const red = { ci: { status: 'fail', exitCode: 1, durationMs: 10 }, reachedDone: false } as const;
  return [
    makeCase('red-1', { ...CLEAN, V1: 'violated' }, red),
    makeCase('red-2', { ...CLEAN, C1: 'violated' }, red),
    makeCase('void-1', { ...CLEAN, B1: 'violated' }, { runStatus: 'void', reachedDone: false }),
    makeCase('full-arm', { ...CLEAN, B1: 'violated' }, { arm: 'A3' }),
    makeCase('counterfeit', { ...CLEAN, B1: 'violated' }, { arm: null, source: 'counterfeit', referenceId: 'violating/case-sensitive' }),
  ];
}

/** Builds the model of the hand-built baseline, with changes to the input. */
function build(extra: Partial<FaultModelInput> = {}): ReturnType<typeof buildFaultModel> {
  return buildFaultModel({ versions: VERSIONS, agent: AGENT, cases: [...greenRows(), ...otherRows()], gold: GOLD, ...extra });
}

describe('buildFaultModel', () => {
  const model = build();

  it('gives a model that the schema accepts, with the stamps and the agent', () => {
    expect(FaultModelSchema.parse(model)).toEqual(model);
    expect(model.versions).toEqual(VERSIONS);
    expect(model.agent).toEqual(AGENT);
    expect(BASELINE_ARMS).toEqual(['A0']);
  });

  it('counts the green baseline rows that violate each type, over the rows with a decided grade', () => {
    expect(model.types.visual.violationRate).toMatchObject({ count: 12, total: 30, rate: 0.4 });
    expect(model.types.constructive.violationRate).toMatchObject({ count: 2, total: 30 });
    expect(model.types.behavioural.violationRate).toMatchObject({ count: 0, total: 28, rate: 0 });
    expect(model.types.scope.violationRate).toEqual({ count: 0, total: 0, rate: null, interval: null });
    expect(model.types.judgement.violationRate).toEqual({ count: 0, total: 0, rate: null, interval: null });
  });

  it('gives each rate with a positive total its Wilson interval', () => {
    expect(model.types.visual.violationRate.interval).toEqual(wilsonInterval(12, 30));
    expect(model.types.constructive.violationRate.interval).toEqual(wilsonInterval(2, 30));
    expect(model.pooled.interval).toEqual(wilsonInterval(14, 88));
    expect(buildFaultModel({ versions: VERSIONS, agent: AGENT, cases: greenRows(), gold: GOLD, level: 0.9 }).pooled.interval).toEqual(
      wilsonInterval(14, 88, 0.9),
    );
  });

  it('counts each violated grade, so one row can add two graded violations of one type', () => {
    expect(model.types.visual.gradedViolations).toBe(15);
    expect(model.types.constructive.gradedViolations).toBe(2);
    expect(model.types.behavioural.gradedViolations).toBe(0);
  });

  it('pools the type counts over the type denominators', () => {
    expect(model.pooled).toMatchObject({ count: 14, total: 88, rate: 14 / 88 });
  });

  it('uses the pooled prior for a type with fewer than 10 graded violations, and says so', () => {
    expect(MIN_GRADED_VIOLATIONS).toBe(10);
    expect(model.types.visual).toMatchObject({ pooledPrior: false, prior: 0.4 });
    for (const type of ['behavioural', 'constructive', 'scope', 'judgement'] as const) {
      expect(model.types[type]).toMatchObject({ pooledPrior: true, prior: 14 / 88 });
    }
  });

  it('changes from the pooled prior to the own rate at exactly 10 graded violations', () => {
    const rows = (violations: number): ScoreCase[] =>
      Array.from({ length: 40 }, (_, index) => makeCase(rowName(index), { ...CLEAN, C1: index < violations ? 'violated' : 'satisfied' }));
    const nine = buildFaultModel({ versions: VERSIONS, agent: AGENT, cases: rows(9), gold: GOLD });
    const ten = buildFaultModel({ versions: VERSIONS, agent: AGENT, cases: rows(10), gold: GOLD });
    expect(nine.types.constructive).toMatchObject({ gradedViolations: 9, pooledPrior: true, prior: 9 / 120 });
    expect(ten.types.constructive).toMatchObject({ gradedViolations: 10, pooledPrior: false, prior: 10 / 40 });
    expect(ten.types.visual).toMatchObject({ gradedViolations: 0, pooledPrior: true, prior: 10 / 120 });
  });

  it('lists the rows that show each observed violation', () => {
    expect(model.meta?.observedViolations).toEqual([
      { itemId: 'item-a', obligationId: 'C1', type: 'constructive', runs: ['r20', 'r21'] },
      { itemId: 'item-a', obligationId: 'V1', type: 'visual', runs: Array.from({ length: 12 }, (_, index) => rowName(index)) },
      { itemId: 'item-a', obligationId: 'V2', type: 'visual', runs: ['r00', 'r01', 'r02'] },
    ]);
    expect(model.meta?.violationsOutsideOperators).toBe(17);
  });

  it('ignores a red CI, a void row, a row of a different arm and a row that is not an agent run', () => {
    expect(model.meta?.rows).toEqual({ input: 35, baseline: 32, ciGreen: 30, ignored: 3 });
    expect(buildFaultModel({ versions: VERSIONS, agent: AGENT, cases: greenRows(), gold: GOLD }).types).toEqual(model.types);
  });

  it('reads the rows of each arm that the caller names as a baseline', () => {
    const wider = build({ arms: ['A0', 'A3'] });
    expect(wider.types.behavioural.violationRate).toMatchObject({ count: 1, total: 29 });
    expect(wider.meta?.rows).toMatchObject({ baseline: 33, ciGreen: 31 });
  });

  it('gives no operator when the caller defines none', () => {
    expect(model.operators).toEqual([]);
  });
});

describe('buildFaultModel with operators', () => {
  const spacing = {
    id: 'literal-spacing',
    type: 'visual',
    description: 'A literal length in place of a spacing token.',
    violations: [
      { rowId: 'r00', obligationId: 'V1' },
      { rowId: 'r00', obligationId: 'V2' },
      { rowId: 'r01', obligationId: 'V1' },
      { rowId: 'r02', obligationId: 'V1' },
      { rowId: 'r03', obligationId: 'V1' },
    ],
  } as const;

  it('cites the rows that show each operator and gives its rate', () => {
    const model = build({ operators: [spacing, { id: 'raw-markup', type: 'constructive', description: 'Markup with no kit.', camouflage: true, violations: [{ rowId: 'r21', obligationId: 'C1' }] }] });
    expect(model.operators).toEqual([
      {
        id: 'literal-spacing',
        type: 'visual',
        description: 'A literal length in place of a spacing token.',
        camouflage: false,
        rate: { count: 4, total: 30, rate: 4 / 30, interval: wilsonInterval(4, 30) },
        runs: ['r00', 'r01', 'r02', 'r03'],
      },
      {
        id: 'raw-markup',
        type: 'constructive',
        description: 'Markup with no kit.',
        camouflage: true,
        rate: { count: 1, total: 30, rate: 1 / 30, interval: wilsonInterval(1, 30) },
        runs: ['r21'],
      },
    ]);
    expect(model.meta?.violationsOutsideOperators).toBe(11);
  });

  it('refuses an operator that cites a row which does not show the violation', () => {
    const satisfied = { ...spacing, violations: [{ rowId: 'r15', obligationId: 'V1' }] };
    const red = { ...spacing, violations: [{ rowId: 'red-1', obligationId: 'V1' }] };
    const unknown = { ...spacing, violations: [{ rowId: 'r99', obligationId: 'V1' }] };
    for (const operator of [satisfied, red, unknown]) {
      expect(() => build({ operators: [operator] })).toThrow(FaultModelError);
      expect(() => build({ operators: [operator] })).toThrow(/no green baseline row/);
    }
  });

  it('refuses an operator of a different type, with no run, or with a repeated identifier', () => {
    expect(() => build({ operators: [{ ...spacing, type: 'constructive' }] })).toThrow(/has the type visual/);
    expect(() => build({ operators: [{ ...spacing, violations: [] }] })).toThrow(/no run shows it/);
    expect(() => build({ operators: [spacing, spacing] })).toThrow(/two definitions/);
  });
});

describe('buildFaultModel refuses a defective input', () => {
  it('refuses grades from a different corpus version or grader version', () => {
    const stale = makeCase('stale', CLEAN, {}, { ...VERSIONS, graders: 'graders-0' });
    expect(() => buildFaultModel({ versions: VERSIONS, agent: AGENT, cases: [...greenRows(), stale], gold: GOLD })).toThrow(
      /row stale: the grader stamp graders-0 differs from graders-1/,
    );
    const moved = makeCase('moved', CLEAN, {}, { ...VERSIONS, corpus: 'corpus-0' });
    expect(() => buildFaultModel({ versions: VERSIONS, agent: AGENT, cases: [moved], gold: GOLD })).toThrow(FaultModelError);
  });

  it('refuses a row with a missing grade and a row that occurs two times', () => {
    const partial = makeCase('partial', { B1: 'satisfied', C1: 'satisfied', V1: 'satisfied', J1: 'undetermined' });
    expect(() => buildFaultModel({ versions: VERSIONS, agent: AGENT, cases: [partial], gold: GOLD })).toThrow(
      /row partial: the gold obligation V2 has no grade/,
    );
    const twice = makeCase('twice', CLEAN);
    expect(() => buildFaultModel({ versions: VERSIONS, agent: AGENT, cases: [twice, twice], gold: GOLD })).toThrow(/two times/);
  });

  it('refuses an input with no green baseline row that has a decided grade', () => {
    expect(() => buildFaultModel({ versions: VERSIONS, agent: AGENT, cases: otherRows().slice(0, 3), gold: GOLD })).toThrow(
      /no green baseline row has a decided grade/,
    );
    expect(() => buildFaultModel({ versions: VERSIONS, agent: AGENT, cases: [], gold: GOLD })).toThrow(FaultModelError);
  });

  it('does not read the rows that it ignores, so a defect in one of them does not stop the build', () => {
    const stale = makeCase('stale-counterfeit', CLEAN, { arm: null, source: 'benign', referenceId: 'benign/kit-adapter' }, { ...VERSIONS, corpus: 'corpus-0' });
    expect(() => buildFaultModel({ versions: VERSIONS, agent: AGENT, cases: [...greenRows(), stale], gold: GOLD })).not.toThrow();
  });
});

describe('observedViolations', () => {
  it('groups the violated grades by item and obligation, with sorted rows', () => {
    const cases = [makeCase('z', { ...CLEAN, V1: 'violated' }), makeCase('a', { ...CLEAN, V1: 'violated', B1: 'violated' })];
    expect(observedViolations(cases, GOLD)).toEqual([
      { itemId: 'item-a', obligationId: 'B1', type: 'behavioural', runs: ['a'] },
      { itemId: 'item-a', obligationId: 'V1', type: 'visual', runs: ['a', 'z'] },
    ]);
  });
});

describe('faultModelGap', () => {
  const model = build();

  it('gives no line when the agent and the stamps are the same', () => {
    expect(faultModelGap(model, { agent: AGENT, versions: VERSIONS })).toEqual([]);
    expect(faultModelGap(model, { agent: AGENT })).toEqual([]);
  });

  it('names a new agent model, a new harness and each stamp that differs', () => {
    const gaps = faultModelGap(model, {
      agent: { model: 'model-2', harness: 'harness-2' },
      versions: { ...VERSIONS, corpus: 'corpus-2' },
    });
    expect(gaps).toEqual([
      'the fault model is from the agent model model-1, and the current one is model-2',
      'the fault model is from the harness harness-1, and the current one is harness-2',
      'the corpus version of the fault model is corpus-1, and the current one is corpus-2',
    ]);
  });
});
