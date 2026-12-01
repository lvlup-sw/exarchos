/**
 * Tests of the agreement of the automated grader and the second grader.
 *
 * The rows are hand-built. One item has a behavioural, a constructive, a visual, a scope and a
 * judgement obligation. The suite fails when a grade of the second grader does not fit its row.
 * It fails when a violation that only one grader marks counts as confirmed.
 * It also fails when a rate reads a judgement grade.
 */
import { describe, expect, it } from 'vitest';

import {
  CONFIRMED_GRADER,
  DISPUTED_NOTE,
  JUDGEMENT_NOTE,
  SECOND_GRADER,
  SecondGradeError,
  SecondGradeInputSchema,
  agreementByType,
  agreementOf,
  cohenKappa,
  confirmedRows,
  confirmedVerdict,
  disagreementsOf,
  judgementVerdicts,
  pairGrades,
  ratedTypes,
  secondGradedRows,
  withoutJudgement,
  type GradeVerdict,
  type SecondGradeInput,
} from '../../../tools/evals/design-fidelity/agreement.js';
import { BankRowSchema, GradedRowSchema, type BankRow, type GradedRow, type ObligationType, type VersionStamps } from '../../../tools/evals/design-fidelity/schema.js';
import { SCORER_VERSION, type GoldIndex } from '../../../tools/evals/design-fidelity/score.js';

const VERSIONS: VersionStamps = { corpus: 'corpus-1', graders: 'graders-1', scorer: SCORER_VERSION };

/** The gold obligations of the one item of these tests. */
const GOLD_TYPES: Readonly<Record<string, ObligationType>> = { B1: 'behavioural', C1: 'constructive', V1: 'visual', S1: 'scope', J1: 'judgement' };
const GOLD: GoldIndex = new Map([['item-a', new Map(Object.entries(GOLD_TYPES))]]);

/** The verdict of the second grader as it writes it. */
type Flag = SecondGradeInput[number]['flags'][number]['verdict'];

/** Makes one bank row of the baseline arm. */
function makeRow(rowId: string): BankRow {
  return BankRowSchema.parse({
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
    versions: VERSIONS,
  });
}

/** Makes the automated grades of one row. A violated grade gets one failed check, and an undecided one gets one check error. */
function automatedRow(rowId: string, verdicts: Readonly<Record<string, GradeVerdict>>): GradedRow {
  return GradedRowSchema.parse({
    schemaVersion: 1,
    rowId,
    itemId: 'item-a',
    grader: { kind: 'automated', id: 'gold-checks' },
    blind: true,
    grades: Object.entries(verdicts).map(([obligationId, verdict]) => ({
      obligationId,
      verdict,
      outcomes:
        obligationId === 'J1' || verdict === 'satisfied'
          ? []
          : [{ checkId: `${obligationId}-check`, obligationId, status: verdict === 'violated' ? 'fail' : 'error', observed: null }],
    })),
    versions: VERSIONS,
  });
}

/** Makes the entry of the second grader for one row. */
function secondEntry(rowId: string, verdicts: Readonly<Record<string, Flag>>): SecondGradeInput[number] {
  return { rowId, flags: Object.entries(verdicts).map(([id, verdict]) => ({ id, verdict, evidence: `evidence of ${id}` })) };
}

const ROWS = [makeRow('r1'), makeRow('r2'), makeRow('r3')];

/** The automated grades: r1 is clean, r2 violates C1 and does not decide V1, r3 violates C1 and V1. */
const AUTOMATED = [
  automatedRow('r1', { B1: 'satisfied', C1: 'satisfied', V1: 'satisfied', S1: 'satisfied', J1: 'undetermined' }),
  automatedRow('r2', { B1: 'satisfied', C1: 'violated', V1: 'undetermined', S1: 'satisfied', J1: 'undetermined' }),
  automatedRow('r3', { B1: 'satisfied', C1: 'violated', V1: 'violated', S1: 'satisfied', J1: 'undetermined' }),
];

/** The second grades: r1 has no baseline for S1, r2 is clean, r3 violates C1 and the judgement. */
const SECOND_INPUT: SecondGradeInput = [
  secondEntry('r1', { B1: 'satisfied', C1: 'satisfied', V1: 'satisfied', S1: 'cannot-tell', J1: 'satisfied' }),
  secondEntry('r2', { B1: 'satisfied', C1: 'satisfied', V1: 'satisfied', S1: 'satisfied', J1: 'satisfied' }),
  secondEntry('r3', { B1: 'satisfied', C1: 'violated', V1: 'satisfied', S1: 'satisfied', J1: 'violated' }),
];

const SECOND = secondGradedRows(SECOND_INPUT, ROWS, VERSIONS, GOLD);
const PAIRS = pairGrades(AUTOMATED, SECOND, GOLD);

describe('secondGradedRows', () => {
  it('makes one graded row of the second grader for each bank row', () => {
    expect(SECOND.map((graded) => graded.rowId)).toEqual(['r1', 'r2', 'r3']);
    for (const graded of SECOND) {
      expect(GradedRowSchema.parse(graded)).toEqual(graded);
      expect(graded.grader).toEqual(SECOND_GRADER);
      expect(graded.versions).toEqual(VERSIONS);
    }
  });

  it('reads cannot-tell as undetermined and keeps the evidence as the note', () => {
    const scope = SECOND[0]?.grades.find((grade) => grade.obligationId === 'S1');
    expect(scope).toMatchObject({ verdict: 'undetermined', note: 'evidence of S1' });
    expect(SECOND[2]?.grades.find((grade) => grade.obligationId === 'C1')?.verdict).toBe('violated');
  });

  it('accepts the input that the schema parses, and the schema refuses another verdict', () => {
    expect(SecondGradeInputSchema.parse(SECOND_INPUT)).toEqual(SECOND_INPUT);
    expect(SecondGradeInputSchema.safeParse([{ rowId: 'r1', flags: [{ id: 'B1', verdict: 'maybe', evidence: '' }] }]).success).toBe(false);
  });

  it('refuses a row with no entry, an entry with no row and two entries for one row', () => {
    expect(() => secondGradedRows(SECOND_INPUT.slice(0, 2), ROWS, VERSIONS, GOLD)).toThrow(/row r3: the second grader gave no grade/);
    expect(() => secondGradedRows([...SECOND_INPUT, secondEntry('r9', { B1: 'satisfied' })], ROWS, VERSIONS, GOLD)).toThrow(/row r9: the selection holds no such row/);
    expect(() => secondGradedRows([...SECOND_INPUT, SECOND_INPUT[0] ?? secondEntry('r1', {})], ROWS, VERSIONS, GOLD)).toThrow(SecondGradeError);
  });

  it('refuses flags that are not the gold obligations of the item', () => {
    const missing = [secondEntry('r1', { B1: 'satisfied', C1: 'satisfied', V1: 'satisfied', S1: 'satisfied' })];
    expect(() => secondGradedRows(missing, [makeRow('r1')], VERSIONS, GOLD)).toThrow(/the gold obligation J1 has no flag/);
    const extra = [secondEntry('r1', { B1: 'satisfied', C1: 'satisfied', V1: 'satisfied', S1: 'satisfied', J1: 'satisfied', X9: 'satisfied' })];
    expect(() => secondGradedRows(extra, [makeRow('r1')], VERSIONS, GOLD)).toThrow(/the flag X9 names no gold obligation/);
  });
});

describe('pairGrades', () => {
  it('gives one pair for each gold obligation of each row, with its type', () => {
    expect(PAIRS).toHaveLength(15);
    expect(PAIRS.find((pair) => pair.rowId === 'r2' && pair.obligationId === 'V1')).toMatchObject({ type: 'visual', itemId: 'item-a' });
  });

  it('refuses a row that one grader did not grade', () => {
    expect(() => pairGrades(AUTOMATED, SECOND.slice(0, 2), GOLD)).toThrow(/row r3: the second grader gave no grade/);
    expect(() => pairGrades(AUTOMATED.slice(0, 2), SECOND, GOLD)).toThrow(/row r3: the automated grader gave no grade/);
  });
});

describe('cohenKappa', () => {
  it('gives the kappa of a table by hand', () => {
    expect(cohenKappa([[20, 5], [10, 15]])).toBeCloseTo(0.4, 10);
    expect(cohenKappa([[10, 0], [0, 10]])).toBe(1);
  });

  it('is 0 when one grader gives one verdict only and the other does not', () => {
    expect(cohenKappa([[45, 3], [0, 0]])).toBe(0);
  });

  it('is null for an empty table and when the two graders give one verdict only', () => {
    expect(cohenKappa([[0, 0], [0, 0]])).toBeNull();
    expect(cohenKappa([[12, 0], [0, 0]])).toBeNull();
  });
});

describe('agreementOf', () => {
  const byType = agreementByType(PAIRS);

  it('counts the pairs with one verdict for each obligation type', () => {
    expect(byType.behavioural.agreement).toMatchObject({ count: 3, total: 3 });
    expect(byType.constructive.agreement).toMatchObject({ count: 2, total: 3 });
    expect(byType.visual.agreement).toMatchObject({ count: 1, total: 3 });
    expect(byType.scope.agreement).toMatchObject({ count: 2, total: 3 });
    expect(byType.judgement.agreement).toMatchObject({ count: 0, total: 3 });
  });

  it('counts the automated verdict first and the second verdict next', () => {
    expect(byType.constructive.table.violated).toEqual({ satisfied: 1, violated: 1, undetermined: 0 });
    expect(byType.visual.table.undetermined.satisfied).toBe(1);
    expect(byType.scope.table.satisfied.undetermined).toBe(1);
  });

  it('gives no kappa when the two graders agree on one verdict, and a kappa otherwise', () => {
    expect(byType.behavioural.kappa).toBeNull();
    expect(byType.constructive.kappa).toBeCloseTo(0.4, 10);
  });

  it('gives the agreement over the pairs that the two graders decided', () => {
    expect(byType.visual.agreementWhenBothDecided).toMatchObject({ count: 1, total: 2 });
    expect(agreementOf(PAIRS.filter((pair) => pair.type !== 'judgement')).agreement).toMatchObject({ count: 8, total: 12 });
  });

  it('rates each type but the judgement type', () => {
    expect(ratedTypes()).toEqual(['behavioural', 'constructive', 'visual', 'scope']);
  });
});

describe('disagreementsOf', () => {
  const found = disagreementsOf(PAIRS);

  it('lists each pair whose verdicts differ, in the order of the rows', () => {
    expect(found.map((entry) => `${entry.rowId} ${entry.obligationId}`)).toEqual(['r1 S1', 'r1 J1', 'r2 C1', 'r2 V1', 'r2 J1', 'r3 V1', 'r3 J1']);
  });

  it('names the checks that failed and the checks that did not decide', () => {
    expect(found.find((entry) => entry.rowId === 'r2' && entry.obligationId === 'C1')).toMatchObject({
      automated: 'violated',
      second: 'satisfied',
      failedChecks: ['C1-check'],
      errorChecks: [],
      evidence: 'evidence of C1',
    });
    expect(found.find((entry) => entry.rowId === 'r2' && entry.obligationId === 'V1')).toMatchObject({ failedChecks: [], errorChecks: ['V1-check'] });
  });
});

describe('confirmed grades', () => {
  const confirmed = confirmedRows(PAIRS, VERSIONS);
  const verdictOf = (rowId: string, obligationId: string): GradeVerdict | undefined =>
    confirmed.find((graded) => graded.rowId === rowId)?.grades.find((grade) => grade.obligationId === obligationId)?.verdict;

  it('confirms a violation only when the two graders mark it', () => {
    expect(confirmedVerdict('violated', 'violated')).toBe('violated');
    expect(confirmedVerdict('violated', 'satisfied')).toBe('undetermined');
    expect(confirmedVerdict('satisfied', 'violated')).toBe('undetermined');
    expect(confirmedVerdict('undetermined', 'violated')).toBe('undetermined');
  });

  it('takes the grader that decided when no grader says violated', () => {
    expect(confirmedVerdict('undetermined', 'satisfied')).toBe('satisfied');
    expect(confirmedVerdict('satisfied', 'undetermined')).toBe('satisfied');
    expect(confirmedVerdict('satisfied', 'satisfied')).toBe('satisfied');
    expect(confirmedVerdict('undetermined', 'undetermined')).toBe('undetermined');
  });

  it('gives one confirmed row for each row, with the name of the confirmed grades', () => {
    expect(confirmed.map((graded) => graded.rowId)).toEqual(['r1', 'r2', 'r3']);
    for (const graded of confirmed) expect(graded.grader).toEqual(CONFIRMED_GRADER);
  });

  it('holds the violation of r3 that the two graders mark, and no other violation', () => {
    expect(verdictOf('r3', 'C1')).toBe('violated');
    expect(confirmed.flatMap((graded) => graded.grades).filter((grade) => grade.verdict === 'violated')).toHaveLength(1);
  });

  it('marks a violation of one grader as disputed and not as confirmed', () => {
    expect(verdictOf('r2', 'C1')).toBe('undetermined');
    expect(verdictOf('r3', 'V1')).toBe('undetermined');
    expect(confirmed.find((graded) => graded.rowId === 'r2')?.meta).toEqual({ disputed: ['C1'] });
    expect(confirmed.find((graded) => graded.rowId === 'r2')?.grades.find((grade) => grade.obligationId === 'C1')?.note).toBe(DISPUTED_NOTE);
  });

  it('takes the second grade for a check that did not decide, and the automated grade for a scope with no baseline', () => {
    expect(verdictOf('r2', 'V1')).toBe('satisfied');
    expect(verdictOf('r1', 'S1')).toBe('satisfied');
  });

  it('keeps each judgement grade out: the confirmed grade is undetermined also when the second grader says violated', () => {
    expect(verdictOf('r3', 'J1')).toBe('undetermined');
    expect(confirmed.find((graded) => graded.rowId === 'r3')?.grades.find((grade) => grade.obligationId === 'J1')?.note).toBe(JUDGEMENT_NOTE);
    expect(confirmed.find((graded) => graded.rowId === 'r3')?.meta).toEqual({ disputed: ['V1'] });
  });
});

describe('judgement grades', () => {
  it('counts the verdicts of the second grader on the judgement obligations', () => {
    expect(judgementVerdicts(PAIRS)).toEqual({ satisfied: 2, violated: 1, undetermined: 0 });
  });

  it('hides each judgement grade from a scored set and changes no other grade', () => {
    const scored = withoutJudgement(SECOND, GOLD);
    expect(scored[2]?.grades.find((grade) => grade.obligationId === 'J1')).toMatchObject({ verdict: 'undetermined', note: JUDGEMENT_NOTE });
    expect(scored[2]?.grades.find((grade) => grade.obligationId === 'C1')).toEqual(SECOND[2]?.grades.find((grade) => grade.obligationId === 'C1'));
    expect(SECOND[2]?.grades.find((grade) => grade.obligationId === 'J1')?.verdict).toBe('violated');
  });
});
