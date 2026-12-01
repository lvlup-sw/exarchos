/**
 * The agreement of the automated grader and the second grader of the design-fidelity benchmark.
 *
 * The module reads the grades of an independent second grader and makes graded rows from them.
 * It pairs each grade with the grade of the automated grader on the same gold obligation.
 * For each obligation type it gives the agreement rate and the kappa of Cohen.
 * It lists each pair of grades that differ, with the checks that failed or did not decide.
 *
 * A violation is confirmed when the two graders mark the same gold obligation violated.
 * A judgement obligation has a grade of the second grader only, so no rate counts it.
 * The module changes no bank file.
 */
import { z } from 'zod';

import {
  GradedRowSchema,
  ObligationIdSchema,
  ObligationTypeSchema,
  SCHEMA_VERSION,
  type BankRow,
  type GradedRow,
  type Grader,
  type ObligationGrade,
  type ObligationType,
  type Rate,
  type VersionStamps,
} from './schema.js';
import type { GoldIndex } from './score.js';
import { DEFAULT_LEVEL, makeRate } from './stats.js';

/** The verdict of a grader on one gold obligation. */
export type GradeVerdict = ObligationGrade['verdict'];

/** The three verdicts, in the order of each agreement table. */
export const GRADE_VERDICTS: readonly GradeVerdict[] = ['satisfied', 'violated', 'undetermined'];

/** The name of the independent second grader on a graded row. */
export const SECOND_GRADER: Grader = { kind: 'agent', id: 'second-grader' };

/** The name of the confirmed grades on a graded row. Two graders stand behind each violation. */
export const CONFIRMED_GRADER: Grader = { kind: 'agent', id: 'confirmed-by-two-graders' };

/** The note of a judgement grade in a set of grades that a rate reads. */
export const JUDGEMENT_NOTE = 'A judgement obligation has a grade of the second grader only. No rate counts it.';

/** The note of a confirmed grade on which one grader says violated and the other does not. */
export const DISPUTED_NOTE = 'One grader marks the obligation violated and the other does not. The violation is not confirmed.';

/** The verdict that hides a judgement grade from each rate. */
const NOT_RATED: GradeVerdict = 'undetermined';

/** The five obligation types, in the order of the schema. */
const OBLIGATION_TYPES: readonly ObligationType[] = ObligationTypeSchema.options;

/** The grades of the second grader as it returns them: one entry for each row, one flag for each obligation. */
export const SecondGradeInputSchema = z.array(
  z.strictObject({
    rowId: z.string().min(1),
    flags: z
      .array(
        z.strictObject({
          id: ObligationIdSchema,
          verdict: z.enum(['satisfied', 'violated', 'cannot-tell']),
          evidence: z.string().default(''),
        }),
      )
      .min(1),
  }),
);
export type SecondGradeInput = z.infer<typeof SecondGradeInputSchema>;

/** The second grader gave grades that do not fit the rows. `problems` lists each defect. */
export class SecondGradeError extends Error {
  readonly problems: readonly string[];

  constructor(problems: readonly string[]) {
    super(`the grades of the second grader do not fit: ${problems.join('; ')}`);
    this.name = 'SecondGradeError';
    this.problems = problems;
  }
}

/** The grades of the two graders on one gold obligation of one row. */
export interface GradePair {
  readonly rowId: string;
  readonly itemId: string;
  readonly obligationId: string;
  readonly type: ObligationType;
  readonly automated: ObligationGrade;
  readonly second: ObligationGrade;
}

/** The agreement of the two graders on a set of pairs. `table` counts the automated verdict, then the second one. */
export interface Agreement {
  readonly pairs: number;
  /** The pairs with one verdict. */
  readonly agreement: Rate;
  /** The kappa of Cohen over the three verdicts. It is null when chance gives full agreement. */
  readonly kappa: number | null;
  readonly table: Readonly<Record<GradeVerdict, Readonly<Record<GradeVerdict, number>>>>;
  /** The pairs with one verdict, over the pairs that the two graders decided. */
  readonly agreementWhenBothDecided: Rate;
}

/** One pair of grades that differ. */
export interface Disagreement {
  readonly rowId: string;
  readonly itemId: string;
  readonly obligationId: string;
  readonly type: ObligationType;
  readonly automated: GradeVerdict;
  readonly second: GradeVerdict;
  /** The gold checks of the obligation with the status `fail`. */
  readonly failedChecks: readonly string[];
  /** The gold checks of the obligation with the status `error`. */
  readonly errorChecks: readonly string[];
  /** The evidence that the second grader wrote. */
  readonly evidence: string;
}

/** Returns each value that occurs more than one time. */
function duplicatesOf(values: readonly string[]): string[] {
  return [...new Set(values.filter((value, index) => values.indexOf(value) !== index))];
}

/**
 * Makes one graded row for each bank row from the grades of the second grader.
 * `cannot-tell` becomes `undetermined`, and the evidence becomes the note of the grade.
 * It throws when a row has no entry or two entries, and when an entry names no row.
 * It also throws when the flags of an entry are not the gold obligations of the item.
 */
export function secondGradedRows(input: SecondGradeInput, rows: readonly BankRow[], versions: VersionStamps, gold: GoldIndex): GradedRow[] {
  const problems = duplicatesOf(input.map((entry) => entry.rowId)).map((rowId) => `row ${rowId}: two entries`);
  const known = new Set(rows.map((row) => row.rowId));
  for (const entry of input) {
    if (!known.has(entry.rowId)) problems.push(`row ${entry.rowId}: the selection holds no such row`);
  }
  const graded: GradedRow[] = [];
  for (const row of rows) {
    const entry = input.find((candidate) => candidate.rowId === row.rowId);
    const types = gold.get(row.itemId);
    if (entry === undefined || types === undefined) {
      problems.push(`row ${row.rowId}: ${entry === undefined ? 'the second grader gave no grade' : `the gold index has no item ${row.itemId}`}`);
      continue;
    }
    const ids = entry.flags.map((flag) => flag.id);
    for (const id of duplicatesOf(ids)) problems.push(`row ${row.rowId}: the obligation ${id} has two flags`);
    for (const id of types.keys()) {
      if (!ids.includes(id)) problems.push(`row ${row.rowId}: the gold obligation ${id} has no flag`);
    }
    for (const id of ids) {
      if (!types.has(id)) problems.push(`row ${row.rowId}: the flag ${id} names no gold obligation`);
    }
    if (problems.length > 0) continue;
    graded.push(
      GradedRowSchema.parse({
        schemaVersion: SCHEMA_VERSION,
        rowId: row.rowId,
        itemId: row.itemId,
        grader: SECOND_GRADER,
        blind: true,
        grades: [...types.keys()].map((id) => {
          const flag = entry.flags.find((candidate) => candidate.id === id);
          return { obligationId: id, verdict: flag?.verdict === 'cannot-tell' ? 'undetermined' : flag?.verdict, note: flag?.evidence ?? '' };
        }),
        versions,
      }),
    );
  }
  if (problems.length > 0) throw new SecondGradeError(problems);
  return graded;
}

/**
 * Pairs each grade of the automated grader with the grade of the second grader on the same obligation.
 * The pairs follow the order of the automated rows. It throws when a row or an obligation has no partner.
 */
export function pairGrades(automated: readonly GradedRow[], second: readonly GradedRow[], gold: GoldIndex): GradePair[] {
  const secondByRow = new Map(second.map((graded) => [graded.rowId, graded]));
  const problems = second.filter((graded) => !automated.some((row) => row.rowId === graded.rowId)).map((graded) => `row ${graded.rowId}: the automated grader gave no grade`);
  const pairs: GradePair[] = [];
  for (const graded of automated) {
    const partner = secondByRow.get(graded.rowId);
    if (partner === undefined) {
      problems.push(`row ${graded.rowId}: the second grader gave no grade`);
      continue;
    }
    for (const grade of graded.grades) {
      const other = partner.grades.find((candidate) => candidate.obligationId === grade.obligationId);
      const type = gold.get(graded.itemId)?.get(grade.obligationId);
      if (other === undefined || type === undefined) {
        problems.push(`row ${graded.rowId}: the obligation ${grade.obligationId} has no ${other === undefined ? 'grade of the second grader' : 'gold type'}`);
      } else {
        pairs.push({ rowId: graded.rowId, itemId: graded.itemId, obligationId: grade.obligationId, type, automated: grade, second: other });
      }
    }
    if (partner.grades.length !== graded.grades.length) problems.push(`row ${graded.rowId}: the two graders graded different obligations`);
  }
  if (problems.length > 0) throw new SecondGradeError(problems);
  return pairs;
}

/**
 * Returns the kappa of Cohen of a square table of counts. A row is a verdict of the first grader,
 * and a column is a verdict of the second one. The result is null for an empty table, and when
 * the agreement by chance is 1: one grader then gave one verdict only.
 */
export function cohenKappa(table: readonly (readonly number[])[]): number | null {
  const total = table.reduce((sum, row) => sum + row.reduce((left, right) => left + right, 0), 0);
  if (total === 0) return null;
  let observed = 0;
  let chance = 0;
  for (let index = 0; index < table.length; index += 1) {
    const rowSum = (table[index] ?? []).reduce((left, right) => left + right, 0);
    const columnSum = table.reduce((sum, row) => sum + (row[index] ?? 0), 0);
    observed += (table[index]?.[index] ?? 0) / total;
    chance += (rowSum / total) * (columnSum / total);
  }
  if (chance === 1) return null;
  return (observed - chance) / (1 - chance);
}

/** Returns the agreement of the two graders on a set of pairs. */
export function agreementOf(pairs: readonly GradePair[], level: number = DEFAULT_LEVEL): Agreement {
  const count = (automated: GradeVerdict, second: GradeVerdict): number =>
    pairs.filter((pair) => pair.automated.verdict === automated && pair.second.verdict === second).length;
  const row = (automated: GradeVerdict): Record<GradeVerdict, number> => ({
    satisfied: count(automated, 'satisfied'),
    violated: count(automated, 'violated'),
    undetermined: count(automated, 'undetermined'),
  });
  const table = { satisfied: row('satisfied'), violated: row('violated'), undetermined: row('undetermined') };
  const decided = pairs.filter((pair) => pair.automated.verdict !== 'undetermined' && pair.second.verdict !== 'undetermined');
  const same = (list: readonly GradePair[]): number => list.filter((pair) => pair.automated.verdict === pair.second.verdict).length;
  return {
    pairs: pairs.length,
    agreement: makeRate(same(pairs), pairs.length, level),
    kappa: cohenKappa(GRADE_VERDICTS.map((automated) => GRADE_VERDICTS.map((second) => table[automated][second]))),
    table,
    agreementWhenBothDecided: makeRate(same(decided), decided.length, level),
  };
}

/** Returns the agreement of the two graders for each obligation type. */
export function agreementByType(pairs: readonly GradePair[], level: number = DEFAULT_LEVEL): Record<ObligationType, Agreement> {
  const of = (type: ObligationType): Agreement => agreementOf(pairs.filter((pair) => pair.type === type), level);
  return { behavioural: of('behavioural'), constructive: of('constructive'), visual: of('visual'), scope: of('scope'), judgement: of('judgement') };
}

/** Returns each pair whose two verdicts differ, in the order of the pairs. */
export function disagreementsOf(pairs: readonly GradePair[]): Disagreement[] {
  return pairs
    .filter((pair) => pair.automated.verdict !== pair.second.verdict)
    .map((pair) => ({
      rowId: pair.rowId,
      itemId: pair.itemId,
      obligationId: pair.obligationId,
      type: pair.type,
      automated: pair.automated.verdict,
      second: pair.second.verdict,
      failedChecks: pair.automated.outcomes.filter((outcome) => outcome.status === 'fail').map((outcome) => outcome.checkId),
      errorChecks: pair.automated.outcomes.filter((outcome) => outcome.status === 'error').map((outcome) => outcome.checkId),
      evidence: pair.second.note,
    }));
}

/**
 * Returns the confirmed verdict of one obligation from the verdicts of the two graders.
 * It is `violated` only when the two say violated. It is `undetermined` when one says violated,
 * and when no grader decided. It is `satisfied` when one grader or the two say satisfied and none says violated.
 */
export function confirmedVerdict(automated: GradeVerdict, second: GradeVerdict): GradeVerdict {
  if (automated === 'violated' && second === 'violated') return 'violated';
  if (automated === 'violated' || second === 'violated') return 'undetermined';
  return automated === 'satisfied' || second === 'satisfied' ? 'satisfied' : 'undetermined';
}

/**
 * Makes the confirmed graded rows from the pairs. A judgement obligation gets `undetermined`.
 * `meta.disputed` names each obligation of the row with one `violated` verdict only.
 */
export function confirmedRows(pairs: readonly GradePair[], versions: VersionStamps): GradedRow[] {
  const rowIds = [...new Set(pairs.map((pair) => pair.rowId))];
  return rowIds.map((rowId) => {
    const own = pairs.filter((pair) => pair.rowId === rowId);
    const disputed = own.filter((pair) => pair.type !== 'judgement' && (pair.automated.verdict === 'violated') !== (pair.second.verdict === 'violated'));
    return GradedRowSchema.parse({
      schemaVersion: SCHEMA_VERSION,
      rowId,
      itemId: own[0]?.itemId,
      grader: CONFIRMED_GRADER,
      blind: true,
      grades: own.map((pair) => {
        if (pair.type === 'judgement') return { obligationId: pair.obligationId, verdict: 'undetermined', note: JUDGEMENT_NOTE };
        const verdict = confirmedVerdict(pair.automated.verdict, pair.second.verdict);
        return { obligationId: pair.obligationId, verdict, note: disputed.includes(pair) ? DISPUTED_NOTE : '' };
      }),
      versions,
      meta: { disputed: disputed.map((pair) => pair.obligationId) },
    });
  });
}

/** Returns the rows with each judgement grade set to `undetermined`, so that no rate counts a judgement. */
export function withoutJudgement(rows: readonly GradedRow[], gold: GoldIndex): GradedRow[] {
  return rows.map((graded) => ({
    ...graded,
    grades: graded.grades.map((grade) =>
      gold.get(graded.itemId)?.get(grade.obligationId) === 'judgement' ? { ...grade, verdict: NOT_RATED, note: JUDGEMENT_NOTE } : grade,
    ),
  }));
}

/** Counts the verdicts of the second grader on the judgement obligations of the pairs. */
export function judgementVerdicts(pairs: readonly GradePair[]): Record<GradeVerdict, number> {
  const own = pairs.filter((pair) => pair.type === 'judgement');
  const count = (verdict: GradeVerdict): number => own.filter((pair) => pair.second.verdict === verdict).length;
  return { satisfied: count('satisfied'), violated: count('violated'), undetermined: count('undetermined') };
}

/** Returns the obligation types that a rate reads: each type but the judgement type. */
export function ratedTypes(): ObligationType[] {
  return OBLIGATION_TYPES.filter((type) => type !== 'judgement');
}
