/**
 * The headroom report of the baseline arm of the design-fidelity benchmark.
 *
 * The report scores the baseline rows with three sets of grades. The sets are the automated
 * grades, the grades of the second grader and the confirmed grades. Each set gets one run of
 * the scorer, so each one checks the count theorems on the settled rows. A void run gives no number.
 *
 * The report gives the rate of unfaithful changes at done by type, by family and by item.
 * It gives the correlation of that outcome inside a task, the cost of one run and the gate.
 * It builds the fault model from the confirmed grades, and it sizes the later stages.
 * A rate over fewer than 10 rows carries the flag `fewRows`.
 *
 * `--family` limits the report to the rows of the named families, and `--prefix` names the data files.
 * `--pilot-runs` adds the decision of a pilot: continue at that number of unfaithful runs or more.
 *
 * One report reads the runs of one subject and of one handoff. For the variant handoff, each set
 * of grades counts the violations of the latent obligations apart from those of the other obligations.
 * A variant handoff is one seeded variant: the report refuses runs of two.
 *
 * Each data file names the subject and the handoff. With no `--prefix`, the file names hold them too.
 * The agent model of the report is the model that the runs name, and `--model` must be that model.
 */
import fs from 'node:fs';
import path from 'node:path';

import { z } from 'zod';

import {
  CONFIRMED_GRADER,
  SECOND_GRADER,
  SecondGradeInputSchema,
  agreementByType,
  agreementOf,
  confirmedRows,
  disagreementsOf,
  judgementVerdicts,
  pairGrades,
  ratedTypes,
  secondGradedRows,
  withoutJudgement,
  type Agreement,
  type Disagreement,
  type GradeVerdict,
} from './agreement.js';
import { SPLITS_FILE, assertBankItem, isPendingRow, openBank, readBankRows, readGradedRows } from './bank.js';
import { buildFaultModel, observedViolations, type ObservedViolation } from './fault-model.js';
import { AUTOMATED_GRADER, assertGraderStamp } from './grade.js';
import { readSettlement, type Settlement } from './replay.js';
import {
  CORPUS_ROOT,
  DEFAULT_SUBJECT,
  FaultModelSchema,
  SCHEMA_VERSION,
  SplitManifestSchema,
  loadCorpusItem,
  readJsonFile,
  type Arm,
  type BankRow,
  type FaultModel,
  type GradedRow,
  type Grader,
  type Handoff,
  type Interval,
  type ObligationType,
  type Rate,
  type ScoreCase,
  type ScoreReport,
  type VersionStamps,
} from './schema.js';
import { goldIndexFromIntents, scoreRun, type GoldIndex, type RowOutcome } from './score.js';
import {
  DEFAULT_SELECTION,
  assertOneSubject,
  assertOneVariant,
  handoffOf,
  isModelOf,
  modelMisfits,
  modelOfSubject,
  modelsOfRow,
  selectRows,
  selectionOf,
  subjectsOf,
  variantsOf,
  type RowSelection,
} from './selection.js';
import { designEffect, detectableRate, intraclassCorrelation, rowsToShowAbove, runsForDifference, zeroEventBound } from './sizes.js';
import { DEFAULT_LEVEL, bootstrapClusters, makeRate, mean, median, seedFromString } from './stats.js';

/** The gate of the baseline stage: the lowest rate of unfaithful changes at done that lets the next stage start. */
export const GATE_THRESHOLD = 0.1;

/** A rate over fewer rows than this number carries the flag `fewRows`. */
export const FEW_ROWS = 10;

/** The drop of the rate of unfaithful changes that the end-to-end claim asks for. */
export const DEFAULT_MARGIN = 0.05;

/** The values of the correlation inside a task for which the report sizes a stage. */
export const RHO_GRID: readonly number[] = [0, 0.5, 1];

/** The sample size example of the design record: a fall of the rate from 30% to 15%. */
export const DESIGN_RECORD_EXAMPLE: { readonly label: string; readonly rate: number; readonly to: number } = { label: 'example of the design record', rate: 0.3, to: 0.15 };

/** The detection rate that a replay must show a detection above. */
export const DETECTION_BOUND = 0.5;

/** The names of the data files of one report, by the part that each one holds. */
export type HeadroomFileNames = Readonly<Record<'second' | 'confirmed' | 'agreement' | 'scores' | 'faultModel' | 'headroom', string>>;

/** The prefix of the data files when the caller names none and no flag selects a subject or a seeded variant. */
export const DEFAULT_PREFIX = 'E0';

/** The subject and the handoff of the runs of one report. Each data file of the report holds the three keys. */
export interface HeadroomLabel {
  readonly subject: string;
  readonly handoff: Handoff;
  /** The one seeded variant of a variant handoff, or null for the clear handoff. */
  readonly variant: string | null;
}

/**
 * Returns the prefix of the data files when the caller names none. A report of a named
 * subject or of a seeded variant has the subject in the prefix, and then the variant.
 * So two reports in one directory have their own files.
 */
export function defaultPrefix(selection: RowSelection, label: HeadroomLabel): string {
  if (selection.subject === null && label.variant === null) return DEFAULT_PREFIX;
  return [DEFAULT_PREFIX, label.subject, ...(label.variant === null ? [] : [label.variant])].join('-');
}

/** A prefix is one file name part: letters, digits, `.`, `_` and `-`, with a letter or a digit first. */
const PREFIX_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

/** Returns the names of the data files with a prefix. It throws on a prefix that is not one file name part. */
export function headroomFiles(prefix: string): HeadroomFileNames {
  if (!PREFIX_PATTERN.test(prefix)) throw new Error(`the prefix ${prefix} is not one part of a file name`);
  return {
    second: `${prefix}-grades.second.jsonl`,
    confirmed: `${prefix}-grades.confirmed.jsonl`,
    agreement: `${prefix}-agreement.json`,
    scores: `${prefix}-scores.json`,
    faultModel: `${prefix}-fault-model-1.json`,
    headroom: `${prefix}-headroom.json`,
  };
}

/** The names of the data files that `writeHeadroom` writes with the default prefix. */
export const HEADROOM_FILES: HeadroomFileNames = headroomFiles(DEFAULT_PREFIX);

/** One line of the cost file that the transcript reader writes. Only the fields that the report reads are named. */
export const RunCostLineSchema = z.looseObject({
  runId: z.string().min(1),
  models: z.array(z.string()),
  outputTokens: z.number(),
  inputTokens: z.number(),
  cacheCreationTokens: z.number(),
  cacheReadTokens: z.number(),
  tokens: z.number(),
  toolCalls: z.number(),
  wallMs: z.number(),
  interruptedAttempts: z.array(z.looseObject({ transcript: z.string(), models: z.array(z.string()), tokens: z.number(), toolCalls: z.number(), wallMs: z.number() })),
});
export type RunCostLine = z.infer<typeof RunCostLineSchema>;

/** A rate over a group of rows. `fewRows` is true when the group has fewer than `FEW_ROWS` rows. */
export interface GroupRate {
  readonly rate: Rate;
  readonly fewRows: boolean;
}

/** The violations of one group of obligations on the runs that reached done. */
export interface ObligationGroupCount {
  /** The violated grades of the group. One run can hold more than one. */
  readonly violations: number;
  /** The runs with one violated grade of the group or more, over the started runs. */
  readonly runs: Rate;
}

/**
 * The violations of the runs of a variant handoff, in two groups. A latent obligation is one
 * that the variant of the run blurs or removes. Each other gold obligation of the item is in `other`.
 * `either` counts the runs with a violation of one group or of the two, so it is the rate of unfaithful runs.
 */
export interface HandoffSplit {
  readonly latent: ObligationGroupCount;
  readonly other: ObligationGroupCount;
  readonly either: Rate;
}

/** The headroom under one set of grades. Each number is null when the scoring run is void. */
export interface GradeSetHeadroom {
  readonly grader: Grader;
  /** The report of the scoring run, with its invariants. */
  readonly report: ScoreReport;
  readonly unfaithfulAtDone: Rate | null;
  /** The interval of the rate under a bootstrap that resamples tasks. */
  readonly taskInterval: Interval | null;
  /** The tasks with one unfaithful run or more, over the tasks. */
  readonly tasksWithUnfaithfulRun: GroupRate | null;
  readonly faithfulYield: Rate | null;
  /** The done rows with no violated grade and a grade that is not decided. */
  readonly undeterminedRows: number | null;
  readonly byType: Readonly<Record<string, Rate>> | null;
  readonly byFamily: Readonly<Record<string, GroupRate>> | null;
  readonly byItem: Readonly<Record<string, GroupRate>> | null;
  /** The intraclass correlation of the outcome inside a task. It is null when no run or each run is unfaithful. */
  readonly correlation: number | null;
  /** Each violated gold obligation with the runs that show it. */
  readonly violations: readonly ObservedViolation[];
  /** The two counts of a variant handoff. A report of the clear handoff has no such key, and a void scoring run gives null. */
  readonly handoffSplit?: HandoffSplit | null;
}

/** A summary of one measured value over the runs. */
export interface ValueSummary {
  readonly runs: number;
  readonly total: number;
  readonly median: number | null;
  readonly mean: number | null;
  readonly min: number | null;
  readonly max: number | null;
}

/** The cost of the runs. The parts and the interrupted attempts need the cost file. */
export interface CostSummary {
  readonly tokens: ValueSummary;
  readonly wallMs: ValueSummary;
  readonly parts: Readonly<Record<string, ValueSummary>> | null;
  /** The number of runs for each list of model ids. */
  readonly models: Readonly<Record<string, number>> | null;
  readonly interrupted: {
    readonly attempts: number;
    readonly tokens: number;
    readonly wallMs: number;
    readonly toolCalls: number;
    readonly models: Readonly<Record<string, number>>;
    readonly byRun: readonly { readonly runId: string; readonly models: readonly string[]; readonly tokens: number; readonly wallMs: number; readonly toolCalls: number }[];
  } | null;
}

/** The runs and the items that one drop of a rate needs, for one correlation inside a task. */
export interface NeededSize {
  readonly label: string;
  readonly from: number;
  readonly to: number;
  /** The independent runs for each arm. */
  readonly independentRuns: number;
  readonly byRho: readonly { readonly rho: number; readonly designEffect: number; readonly runsPerArm: number; readonly itemsPerArm: number }[];
}

/** The lowest rate that the items of one split can tell from a base rate. A null rate means that no drop shows. */
export interface DetectableSize {
  readonly split: string;
  readonly items: number;
  readonly runsPerArm: number;
  readonly byRho: readonly {
    readonly rho: number;
    readonly effectiveRuns: number;
    readonly byBase: readonly { readonly label: string; readonly from: number; readonly detectableTo: number | null }[];
  }[];
}

/** The sizes of the later stages. */
export interface SizePlan {
  readonly seeds: number;
  readonly margin: number;
  readonly itemsBySplit: Readonly<Record<string, number>>;
  /** The measured correlation of each set of grades, and the value that the plan reads. */
  readonly rho: { readonly automated: number | null; readonly second: number | null; readonly confirmed: number | null; readonly planning: number; readonly source: string };
  /** The upper bound of the confirmed rate when no run and no task shows a violation. */
  readonly zeroEventBound: { readonly runs: number | null; readonly tasks: number | null } | null;
  readonly baseRates: readonly { readonly label: string; readonly rate: number }[];
  readonly needed: readonly NeededSize[];
  readonly detectable: readonly DetectableSize[];
  /** What a replay needs to show a detection above the bound, and what the bank holds. */
  readonly detection: {
    readonly bound: number;
    readonly confirmedViolations: number;
    readonly violationsAtFullDetection: number | null;
    readonly violationsAtFourInFive: number | null;
    readonly conformingRows: number;
    readonly falseHoldBoundAtZero: number | null;
  };
}

/** The gate of the baseline stage. `pass` is null when the confirmed scoring run is void. */
export interface Gate {
  readonly threshold: number;
  readonly rate: Rate | null;
  readonly pass: boolean | null;
  /** The rated obligation types and the families with no confirmed violation. */
  readonly neverViolated: { readonly types: readonly string[]; readonly families: readonly string[] };
}

/**
 * The decision of a pilot. The pilot continues when the confirmed grades show an unfaithful
 * change at done in `continueAt` runs or more. A void run adds nothing to the count.
 * The count and the decision are null for a void report.
 */
export interface PilotDecision {
  readonly continueAt: number;
  /** The runs of the selection, the void ones also. */
  readonly runs: number;
  readonly voidRuns: number;
  readonly unfaithfulRuns: number | null;
  readonly decision: 'continue' | 'stop' | null;
}

/** The headroom report. */
export interface HeadroomReport {
  readonly schemaVersion: number;
  readonly experiment: 'E0';
  readonly arm: Arm;
  /** The one subject of the runs. */
  readonly subject: string;
  /** The handoff of the runs. */
  readonly handoff: Handoff;
  /** The one seeded variant of the runs of a variant handoff. It is null for the clear handoff. */
  readonly variant: string | null;
  /** The latent obligations of each item of a variant handoff, by item id and then by variant id. It is null for the clear handoff. */
  readonly latentObligations: Readonly<Record<string, Readonly<Record<string, readonly string[]>>>> | null;
  /** The families that the caller selected, sorted. It is null when the report reads each family of the arm. */
  readonly families: readonly string[] | null;
  readonly versions: VersionStamps;
  readonly agent: { readonly model: string; readonly harness: string };
  readonly status: 'valid' | 'void';
  readonly voidReasons: readonly string[];
  readonly rows: { readonly started: number; readonly void: number; readonly reachedDone: number; readonly ciGreen: number; readonly items: number; readonly families: number; readonly seeds: number };
  readonly gradeSets: { readonly automated: GradeSetHeadroom; readonly second: GradeSetHeadroom; readonly confirmed: GradeSetHeadroom };
  /** The verdicts of the second grader on the judgement obligations. No rate counts them. */
  readonly judgement: Readonly<Record<GradeVerdict, number>>;
  readonly agreement: { readonly rated: Agreement; readonly byType: Readonly<Record<ObligationType, Agreement>> };
  readonly disagreements: readonly Disagreement[];
  readonly gate: Gate;
  /** The decision of a pilot. It is null when the caller states no pilot rule. */
  readonly pilot: PilotDecision | null;
  readonly cost: CostSummary;
  readonly sizes: SizePlan;
}

/** What `buildHeadroom` needs. */
export interface HeadroomInput {
  readonly versions: VersionStamps;
  readonly agent: { readonly model: string; readonly harness: string };
  readonly arm: Arm;
  /** Each row of the arm, the void rows also. */
  readonly rows: readonly BankRow[];
  /** The grades of the automated grader on the rows. */
  readonly automated: readonly GradedRow[];
  /** The grades of the second grader on the rows. */
  readonly second: readonly GradedRow[];
  readonly gold: GoldIndex;
  /** The number of items of each split in the corpus. */
  readonly itemsBySplit: Readonly<Record<string, number>>;
  /** A settlement of the rows. With one, each scoring run checks the count theorems. */
  readonly settlement?: Settlement | null;
  readonly costs?: readonly RunCostLine[] | null;
  readonly margin?: number;
  readonly level?: number;
  /** The families that the caller selected. The rows hold those families only. */
  readonly families?: readonly string[] | null;
  /** The pilot rule: the lowest number of unfaithful runs at which the pilot continues. */
  readonly pilotRuns?: number | null;
  /** The latent obligations of each row of a variant handoff, by row id. With it, each row is of the variant handoff. */
  readonly latent?: ReadonlyMap<string, readonly string[]> | null;
}

/** The result of `buildHeadroom`: the report, the two derived sets of grades and the fault model. */
export interface HeadroomResult {
  readonly report: HeadroomReport;
  readonly second: readonly GradedRow[];
  readonly confirmed: readonly GradedRow[];
  /** The fault model from the confirmed grades. It is null when the confirmed scoring run is void. */
  readonly faultModel: FaultModel | null;
}

/** Compares two strings by code unit. */
function compareText(left: string, right: string): number {
  if (left < right) return -1;
  return left > right ? 1 : 0;
}

/** Counts the values of a list. */
function countBy(values: readonly string[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const value of values) counts[value] = (counts[value] ?? 0) + 1;
  return counts;
}

/** Groups the outcomes by a key, in sorted key order. */
function groupOutcomes(outcomes: readonly RowOutcome[], keyOf: (outcome: RowOutcome) => string): Map<string, RowOutcome[]> {
  const groups = new Map<string, RowOutcome[]>();
  for (const key of [...new Set(outcomes.map(keyOf))].sort(compareText)) groups.set(key, outcomes.filter((outcome) => keyOf(outcome) === key));
  return groups;
}

/** Returns the rate of unfaithful runs of each group. */
function groupRates(outcomes: readonly RowOutcome[], keyOf: (outcome: RowOutcome) => string, level: number): Record<string, GroupRate> {
  const rates: Record<string, GroupRate> = {};
  for (const [key, group] of groupOutcomes(outcomes, keyOf)) {
    rates[key] = { rate: makeRate(group.filter((outcome) => outcome.unfaithfulAtDone).length, group.length, level), fewRows: group.length < FEW_ROWS };
  }
  return rates;
}

/** Joins the rows with one set of grades and, when a settlement has the row, with its settle result. */
function casesOf(rows: readonly BankRow[], graded: readonly GradedRow[], settlement: Settlement | null): { cases: ScoreCase[]; ungraded: BankRow[] } {
  const byRow = new Map(graded.map((entry) => [entry.rowId, entry]));
  const cases: ScoreCase[] = [];
  const ungraded: BankRow[] = [];
  for (const row of rows) {
    const grades = byRow.get(row.rowId);
    if (grades === undefined) {
      ungraded.push(row);
      continue;
    }
    const settle = settlement?.results.get(row.rowId) ?? null;
    const capsule = settle === null ? null : (settlement?.capsules.get(row.itemId) ?? null);
    const alignment = settle === null ? null : (settlement?.alignments.get(row.itemId) ?? null);
    cases.push({ row, graded: grades, capsule, alignment, settle });
  }
  return { cases, ungraded };
}

/**
 * Counts the violations of the done runs in two groups: the latent obligations of each run and
 * the other obligations. The denominator of each rate is the started runs, as for each endpoint.
 */
export function handoffSplitOf(cases: readonly ScoreCase[], started: number, latent: ReadonlyMap<string, readonly string[]>, level: number): HandoffSplit {
  const count = { latent: 0, other: 0 };
  const runs = { latent: 0, other: 0, either: 0 };
  for (const { row, graded } of cases) {
    if (row.runStatus === 'void' || !row.reachedDone) continue;
    const own = latent.get(row.rowId);
    if (own === undefined) throw new Error(`the row ${row.rowId} has no list of latent obligations`);
    const violated = graded.grades.filter((grade) => grade.verdict === 'violated').map((grade) => grade.obligationId);
    const inLatent = violated.filter((id) => own.includes(id)).length;
    count.latent += inLatent;
    count.other += violated.length - inLatent;
    if (inLatent > 0) runs.latent += 1;
    if (violated.length > inLatent) runs.other += 1;
    if (violated.length > 0) runs.either += 1;
  }
  return {
    latent: { violations: count.latent, runs: makeRate(runs.latent, started, level) },
    other: { violations: count.other, runs: makeRate(runs.other, started, level) },
    either: makeRate(runs.either, started, level),
  };
}

/**
 * Scores the rows with one set of grades and reads the headroom from the result. `meta` of the
 * score report names the subject and the handoff. A row of another model than the model of its
 * subject makes the scoring run void.
 */
function gradeSetHeadroom(input: HeadroomInput, graded: readonly GradedRow[], grader: Grader, label: HeadroomLabel): GradeSetHeadroom {
  const level = input.level ?? DEFAULT_LEVEL;
  const settlement = input.settlement ?? null;
  const { cases, ungraded } = casesOf(input.rows, graded, settlement);
  const scored = scoreRun({
    experiment: 'E0',
    split: null,
    arm: input.arm,
    versions: input.versions,
    cases,
    ungraded,
    gold: input.gold,
    requireSettle: settlement !== null,
    problems: modelMisfits(input.rows),
    level,
  });
  const { outcomes } = scored;
  const report: ScoreReport = { ...scored.report, meta: { ...scored.report.meta, ...label } };
  const violations = observedViolations(cases.filter((entry) => entry.row.runStatus !== 'void'), input.gold);
  const latent = input.latent ?? null;
  if (report.status === 'void' || report.endpoints === null) {
    const split = latent === null ? {} : { handoffSplit: null };
    return { grader, report, unfaithfulAtDone: null, taskInterval: null, tasksWithUnfaithfulRun: null, faithfulYield: null, undeterminedRows: null, byType: null, byFamily: null, byItem: null, correlation: null, violations, ...split };
  }
  const tasks = [...groupOutcomes(outcomes, (outcome) => outcome.itemId).values()].map((group) => group.map((outcome) => (outcome.unfaithfulAtDone ? 1 : 0)));
  const byType: Record<string, Rate> = {};
  for (const type of ratedTypes()) byType[type] = report.endpoints.violatedAtDoneByType[type] ?? makeRate(0, report.endpoints.started, level);
  return {
    grader,
    report,
    unfaithfulAtDone: report.endpoints.unfaithfulAtDone,
    taskInterval: bootstrapClusters(tasks, (sample) => mean(sample.flat()), { seed: seedFromString(`headroom:${grader.id}`), level }),
    tasksWithUnfaithfulRun: { rate: makeRate(tasks.filter((task) => task.some((value) => value === 1)).length, tasks.length, level), fewRows: tasks.length < FEW_ROWS },
    faithfulYield: report.endpoints.faithfulYield,
    undeterminedRows: report.endpoints.undetermined,
    byType,
    byFamily: groupRates(outcomes, (outcome) => outcome.family, level),
    byItem: groupRates(outcomes, (outcome) => outcome.itemId, level),
    correlation: intraclassCorrelation(tasks),
    violations,
    ...(latent === null ? {} : { handoffSplit: handoffSplitOf(cases, report.endpoints.started, latent, level) }),
  };
}

/** Returns the runs of each violation that the confirmed list does not hold. A violation with no such run is left out. */
function unconfirmedOf(violations: readonly ObservedViolation[], confirmed: readonly ObservedViolation[]): ObservedViolation[] {
  return violations
    .map((violation) => {
      const known = confirmed.find((entry) => entry.itemId === violation.itemId && entry.obligationId === violation.obligationId)?.runs ?? [];
      return { ...violation, runs: violation.runs.filter((run) => !known.includes(run)) };
    })
    .filter((violation) => violation.runs.length > 0);
}

/** Summarises one measured value of the runs. */
function summaryOf(values: readonly number[]): ValueSummary {
  return {
    runs: values.length,
    total: values.reduce((left, right) => left + right, 0),
    median: median(values),
    mean: mean(values),
    min: values.length === 0 ? null : Math.min(...values),
    max: values.length === 0 ? null : Math.max(...values),
  };
}

/** Summarises the cost of the started rows. The parts and the interrupted attempts come from the cost file. */
export function costSummary(rows: readonly BankRow[], costs: readonly RunCostLine[] | null): CostSummary {
  const started = rows.filter((row) => row.runStatus !== 'void');
  const tokens = started.map((row) => row.cost.tokens).filter((value): value is number => value !== null);
  const own = costs === null ? null : costs.filter((line) => started.some((row) => row.rowId === line.runId));
  const attempts = own === null ? [] : own.flatMap((line) => line.interruptedAttempts.map((attempt) => ({ runId: line.runId, ...attempt })));
  const part = (read: (line: RunCostLine) => number): ValueSummary => summaryOf((own ?? []).map(read));
  return {
    tokens: summaryOf(tokens),
    wallMs: summaryOf(started.map((row) => row.cost.wallMs)),
    parts:
      own === null
        ? null
        : {
            outputTokens: part((line) => line.outputTokens),
            inputTokens: part((line) => line.inputTokens),
            cacheCreationTokens: part((line) => line.cacheCreationTokens),
            cacheReadTokens: part((line) => line.cacheReadTokens),
            toolCalls: part((line) => line.toolCalls),
          },
    models: own === null ? null : countBy(own.map((line) => (line.models.length === 0 ? 'none' : [...line.models].sort(compareText).join('+')))),
    interrupted:
      own === null
        ? null
        : {
            attempts: attempts.length,
            tokens: attempts.reduce((sum, attempt) => sum + attempt.tokens, 0),
            wallMs: attempts.reduce((sum, attempt) => sum + attempt.wallMs, 0),
            toolCalls: attempts.reduce((sum, attempt) => sum + attempt.toolCalls, 0),
            models: countBy(attempts.map((attempt) => (attempt.models.length === 0 ? 'none' : [...attempt.models].sort(compareText).join('+')))),
            byRun: attempts.map((attempt) => ({ runId: attempt.runId, models: attempt.models, tokens: attempt.tokens, wallMs: attempt.wallMs, toolCalls: attempt.toolCalls })),
          },
  };
}

/** What `sizePlan` needs. */
export interface SizePlanInput {
  readonly seeds: number;
  readonly margin: number;
  readonly itemsBySplit: Readonly<Record<string, number>>;
  readonly rho: { readonly automated: number | null; readonly second: number | null; readonly confirmed: number | null };
  /** The rates of unfaithful changes under the automated grades and under the confirmed grades. */
  readonly automated: Rate;
  readonly confirmed: Rate;
  /** The number of tasks of the runs. */
  readonly tasks: number;
  readonly confirmedViolations: number;
  readonly conformingRows: number;
  readonly level: number;
}

/**
 * Sizes the later stages from the base rate, the correlation inside a task and the number of seeds.
 * The plan reads the confirmed correlation, then the automated one, then 1 when no set of grades gives one.
 * A base rate of 0 is left out, because no drop from 0 exists.
 */
export function sizePlan(input: SizePlanInput): SizePlan {
  const measured = input.rho.confirmed !== null ? 'confirmed' : input.rho.automated !== null ? 'automated' : 'none';
  const planning = input.rho.confirmed ?? input.rho.automated ?? 1;
  const source =
    measured === 'none'
      ? 'No set of grades gives a correlation. The plan reads 1, the worst case.'
      : `The plan reads the correlation of the ${measured} grades.`;
  const rhos = [...new Set([...RHO_GRID, Math.min(1, Math.max(0, planning))])].sort((left, right) => left - right);
  const candidates = [
    { label: 'gate threshold', rate: GATE_THRESHOLD },
    DESIGN_RECORD_EXAMPLE,
    { label: 'automated grades', rate: input.automated.rate ?? 0 },
    { label: 'confirmed grades', rate: input.confirmed.rate ?? 0 },
    { label: 'upper bound of the confirmed grades', rate: input.confirmed.interval?.high ?? 0 },
  ];
  const baseRates = candidates.filter((candidate) => candidate.rate > 0).map(({ label, rate }) => ({ label, rate }));
  const needed = baseRates.map(({ label, rate }) => {
    const to = label === DESIGN_RECORD_EXAMPLE.label ? DESIGN_RECORD_EXAMPLE.to : Math.max(0, rate - input.margin);
    const independentRuns = runsForDifference(rate, to);
    return {
      label,
      from: rate,
      to,
      independentRuns,
      byRho: rhos.map((rho) => {
        const effect = designEffect(input.seeds, rho);
        const runsPerArm = Math.ceil(independentRuns * effect);
        return { rho, designEffect: effect, runsPerArm, itemsPerArm: Math.ceil(runsPerArm / input.seeds) };
      }),
    };
  });
  const allItems = Object.values(input.itemsBySplit).reduce((left, right) => left + right, 0);
  const everySplit: [string, number][] = [...Object.entries(input.itemsBySplit), ['all', allItems]];
  const groups = everySplit.filter(([, items]) => items > 0);
  const detectable = groups.map(([split, items]) => ({
    split,
    items,
    runsPerArm: items * input.seeds,
    byRho: rhos.map((rho) => {
      const effectiveRuns = Math.floor((items * input.seeds) / designEffect(input.seeds, rho));
      return { rho, effectiveRuns, byBase: baseRates.map(({ label, rate }) => ({ label, from: rate, detectableTo: detectableRate(rate, effectiveRuns) })) };
    }),
  }));
  return {
    seeds: input.seeds,
    margin: input.margin,
    itemsBySplit: input.itemsBySplit,
    rho: { ...input.rho, planning, source },
    zeroEventBound: input.confirmed.count === 0 ? { runs: zeroEventBound(input.confirmed.total, input.level), tasks: zeroEventBound(input.tasks, input.level) } : null,
    baseRates,
    needed,
    detectable,
    detection: {
      bound: DETECTION_BOUND,
      confirmedViolations: input.confirmedViolations,
      violationsAtFullDetection: rowsToShowAbove(1, DETECTION_BOUND, input.level),
      violationsAtFourInFive: rowsToShowAbove(0.8, DETECTION_BOUND, input.level),
      conformingRows: input.conformingRows,
      falseHoldBoundAtZero: zeroEventBound(input.conformingRows, input.level),
    },
  };
}

/**
 * Returns the handoff of the rows of a report and their latent obligations by item and by variant.
 * The handoff is `variant` when the input holds the latent obligations of its rows.
 * It throws when a row is of the other handoff, and when a variant row has no list.
 * It throws also when the rows are of two seeded variants or more.
 */
function handoffOfRows(input: HeadroomInput): Pick<HeadroomReport, 'handoff' | 'variant' | 'latentObligations'> {
  const latent = input.latent ?? null;
  const handoff: Handoff = latent === null ? 'clear' : 'variant';
  const other = input.rows.filter((row) => handoffOf(row) !== handoff);
  if (other.length > 0) {
    throw new Error(`headroom reads the ${handoff} handoff, and ${String(other.length)} rows are of the other handoff (${other.map((row) => row.rowId).join(', ')}). No rate reads the two: give --handoff.`);
  }
  if (latent === null) return { handoff, variant: null, latentObligations: null };
  assertOneVariant(input.rows, 'headroom');
  const byItem: Record<string, Record<string, readonly string[]>> = {};
  for (const row of input.rows) {
    const ids = latent.get(row.rowId);
    if (ids === undefined || row.variant === undefined) throw new Error(`the row ${row.rowId} has no list of latent obligations`);
    byItem[row.itemId] = { ...byItem[row.itemId], [row.variant]: [...ids] };
  }
  return { handoff, variant: variantsOf(input.rows)[0] ?? null, latentObligations: byItem };
}

/**
 * Builds the headroom report from the rows of the baseline arm and the grades of the two graders.
 * A judgement grade is `undetermined` in each scored set, so no rate counts it.
 * The report is void when one of the three scoring runs is void. A void report holds no rate and no gate verdict.
 *
 * It refuses rows of two subjects, and rows of the clear handoff with rows of the variant handoff.
 * It refuses rows of two seeded variants. A row of another model than the model of its subject makes the report void.
 */
export function buildHeadroom(input: HeadroomInput): HeadroomResult {
  const level = input.level ?? DEFAULT_LEVEL;
  assertOneSubject(input.rows, 'headroom');
  const handoff = handoffOfRows(input);
  const label: HeadroomLabel = { subject: subjectsOf(input.rows)[0] ?? DEFAULT_SUBJECT, handoff: handoff.handoff, variant: handoff.variant };
  const started = input.rows.filter((row) => row.runStatus !== 'void');
  const startedIds = new Set(started.map((row) => row.rowId));
  const pairs = pairGrades(
    input.automated.filter((graded) => startedIds.has(graded.rowId)),
    input.second.filter((graded) => startedIds.has(graded.rowId)),
    input.gold,
  );
  const confirmed = confirmedRows(pairs, input.versions);
  const sets = {
    automated: gradeSetHeadroom(input, withoutJudgement(input.automated, input.gold), AUTOMATED_GRADER, label),
    second: gradeSetHeadroom(input, withoutJudgement(input.second, input.gold), SECOND_GRADER, label),
    confirmed: gradeSetHeadroom(input, confirmed, CONFIRMED_GRADER, label),
  };
  const voidReasons = Object.entries(sets).flatMap(([name, set]) => set.report.voidReasons.map((reason) => `${name}: ${reason}`));
  for (const [name, set] of Object.entries(sets)) {
    for (const invariant of set.report.invariants) {
      if (!invariant.holds) voidReasons.push(`${name}: the invariant ${invariant.name} does not hold`);
    }
  }
  const valid = Object.values(sets).every((set) => set.report.status === 'valid');
  const seedCounts = [...new Set(started.map((row) => row.itemId))].map((itemId) => started.filter((row) => row.itemId === itemId).length);
  const seeds = Math.max(1, ...seedCounts);
  const rate = sets.confirmed.unfaithfulAtDone;
  const families = [...new Set(started.map((row) => row.family))].sort(compareText);
  const violatedTypes = new Set(sets.confirmed.violations.map((violation) => violation.type));
  const violatedFamilies = new Set(
    sets.confirmed.violations.flatMap((violation) => started.filter((row) => violation.runs.includes(row.rowId)).map((row) => row.family)),
  );
  const zero = makeRate(0, started.length, level);
  const pilotRuns = input.pilotRuns ?? null;
  if (pilotRuns !== null && (!Number.isInteger(pilotRuns) || pilotRuns < 1)) throw new Error('the pilot rule needs a whole number of runs, 1 or more');
  const unfaithfulRuns = valid && rate !== null ? rate.count : null;
  const pilot: PilotDecision | null =
    pilotRuns === null
      ? null
      : {
          continueAt: pilotRuns,
          runs: input.rows.length,
          voidRuns: input.rows.length - started.length,
          unfaithfulRuns,
          decision: unfaithfulRuns === null ? null : unfaithfulRuns >= pilotRuns ? 'continue' : 'stop',
        };
  const report: HeadroomReport = {
    schemaVersion: SCHEMA_VERSION,
    experiment: 'E0',
    arm: input.arm,
    subject: label.subject,
    ...handoff,
    families: input.families === undefined || input.families === null ? null : [...new Set(input.families)].sort(compareText),
    versions: input.versions,
    agent: input.agent,
    status: valid ? 'valid' : 'void',
    voidReasons,
    rows: {
      started: started.length,
      void: input.rows.length - started.length,
      reachedDone: started.filter((row) => row.reachedDone).length,
      ciGreen: started.filter((row) => row.ci.status === 'pass').length,
      items: seedCounts.length,
      families: families.length,
      seeds,
    },
    gradeSets: sets,
    judgement: judgementVerdicts(pairs),
    agreement: { rated: agreementOf(pairs.filter((pair) => pair.type !== 'judgement'), level), byType: agreementByType(pairs, level) },
    disagreements: disagreementsOf(pairs),
    gate: {
      threshold: GATE_THRESHOLD,
      rate,
      pass: valid && rate !== null && rate.rate !== null ? rate.rate >= GATE_THRESHOLD : null,
      neverViolated: valid
        ? { types: ratedTypes().filter((type) => !violatedTypes.has(type)), families: families.filter((family) => !violatedFamilies.has(family)) }
        : { types: [], families: [] },
    },
    pilot,
    cost: costSummary(input.rows, input.costs ?? null),
    sizes: sizePlan({
      seeds,
      margin: input.margin ?? DEFAULT_MARGIN,
      itemsBySplit: input.itemsBySplit,
      rho: { automated: sets.automated.correlation, second: sets.second.correlation, confirmed: sets.confirmed.correlation },
      automated: sets.automated.unfaithfulAtDone ?? zero,
      confirmed: rate ?? zero,
      tasks: seedCounts.length,
      confirmedViolations: sets.confirmed.violations.reduce((sum, violation) => sum + violation.runs.length, 0),
      conformingRows: confirmed.filter((graded) => graded.grades.every((grade) => grade.verdict !== 'violated')).length,
      level,
    }),
  };
  if (!valid) return { report, second: input.second, confirmed, faultModel: null };
  const model = buildFaultModel({ versions: input.versions, agent: input.agent, cases: casesOf(started, confirmed, null).cases, gold: input.gold, arms: [input.arm], level });
  const faultModel = FaultModelSchema.parse({
    ...model,
    meta: {
      ...model.meta,
      ...label,
      grader: CONFIRMED_GRADER.id,
      confirmationRule: 'A violation counts when the automated grader and the second grader mark the same gold obligation violated on the row.',
      operatorNote: 'An operator comes from a confirmed way of violating. The list is empty when no violation is confirmed.',
      unconfirmedAutomatedViolations: unconfirmedOf(sets.automated.violations, sets.confirmed.violations).map((violation) => ({ ...violation, runs: [...violation.runs] })),
      unconfirmedSecondViolations: unconfirmedOf(sets.second.violations, sets.confirmed.violations).map((violation) => ({ ...violation, runs: [...violation.runs] })),
    },
  });
  return { report, second: input.second, confirmed, faultModel };
}

/** What `writeHeadroom` needs. */
export interface WriteHeadroomOptions {
  /** The bank root. */
  readonly bankRoot: string;
  /** The file with the grades of the second grader, as `SecondGradeInputSchema`. */
  readonly secondFile: string;
  /** The directory of the data files. */
  readonly outDir: string;
  /** The arm of the baseline. The default is A0. */
  readonly arm?: Arm;
  /** The name of a settlement of the bank. With one, each scoring run checks the count theorems. */
  readonly settlement?: string | null;
  /** The cost file of the transcript reader. */
  readonly costsFile?: string | null;
  /** The harness of the runs, for the fault model. */
  readonly harness: string;
  /** The agent model. It must be the model that the runs name. The default is the one model id that each run names. */
  readonly model?: string | null;
  /** The corpus root. The default is the corpus of this repository. */
  readonly corpusRoot?: string;
  /** The families whose rows the report reads. With none, it reads each family of the arm. */
  readonly families?: readonly string[];
  /** The prefix of the data files. The default is the prefix of `defaultPrefix`. */
  readonly prefix?: string;
  /** The pilot rule: the lowest number of unfaithful runs at which the pilot continues. */
  readonly pilotRuns?: number | null;
  /** The subject and the handoff of the runs. The default is each subject and the clear handoff. */
  readonly selection?: RowSelection;
}

/**
 * Returns the latent obligations of each row of a variant handoff, by row id. They are the
 * obligations that the variant of the row blurs or removes, as the reference set of its item states.
 */
export function latentOfRows(rows: readonly BankRow[], corpusRoot: string): Map<string, readonly string[]> {
  const latent = new Map<string, readonly string[]>();
  for (const row of rows) {
    const { references } = loadCorpusItem(path.join(corpusRoot, row.family, row.itemId));
    const variant = references.variants.find((entry) => entry.id === row.variant);
    if (variant === undefined) throw new Error(`the reference set of ${row.family}/${row.itemId} names no seeded variant ${row.variant ?? '(none)'} of the row ${row.rowId}`);
    latent.set(row.rowId, [...new Set([...variant.blurred, ...variant.removed])]);
  }
  return latent;
}

/** Reads a file with one JSON document for each line. */
function readLines<T>(file: string, schema: z.ZodType<T>): T[] {
  return fs
    .readFileSync(file, 'utf8')
    .split('\n')
    .filter((line) => line.trim() !== '')
    .map((line) => schema.parse(JSON.parse(line)));
}

/** Writes a list as one JSON document for each line. */
function writeLines(file: string, documents: readonly unknown[]): void {
  fs.writeFileSync(file, documents.map((document) => `${JSON.stringify(document)}\n`).join(''));
}

/**
 * Returns the agent model of a report. The runs name their models on the rows and in the cost
 * file, the interrupted attempts also. A model of the caller must be each of those models, and
 * the model of the subject that a flag selects. With no model of the caller, the runs must name one model.
 */
function agentModelOf(given: string | null, rows: readonly BankRow[], costs: readonly RunCostLine[] | null, selection: RowSelection): string {
  const rowIds = new Set(rows.map((row) => row.rowId));
  const own = (costs ?? []).filter((line) => rowIds.has(line.runId));
  const named = [...new Set([...rows.flatMap(modelsOfRow), ...own.flatMap((line) => [...line.models, ...line.interruptedAttempts.flatMap((attempt) => attempt.models)])])].sort(compareText);
  const known = selection.subject === null ? undefined : modelOfSubject(selection.subject);
  if (given === null) {
    const [only] = named;
    if (named.length !== 1 || only === undefined) throw new Error(`the runs name ${String(named.length)} models (${named.join(', ')}). Give --model.`);
    return only;
  }
  if (known !== undefined && !isModelOf(given, known)) throw new Error(`--model ${given} is not the model ${known} of the subject ${selection.subject ?? ''}`);
  const other = named.filter((model) => !isModelOf(model, given));
  if (other.length > 0) throw new Error(`--model ${given} is not the model of each run: the runs name ${other.join(', ')}`);
  return given;
}

/**
 * Builds the headroom report of a bank and writes the data files into the out directory.
 * It reads the rows of the arm that are not pending, the automated grades of the bank and the
 * grades of the second grader. It refuses a bank whose item changed, and runs that name more
 * than one model when the caller names none. It changes no bank file.
 * With `families`, it reads the rows of those families only, and each number is over those rows.
 *
 * It throws when the arm has no run of a named family, and when the selected runs are of two subjects or more.
 * It throws also for runs of two seeded variants, and for a model that the runs do not name.
 * Each data file names the subject and the handoff. A void report removes a fault model with its file name.
 */
export function writeHeadroom(options: WriteHeadroomOptions): HeadroomResult & { readonly files: readonly string[] } {
  const corpusRoot = path.resolve(options.corpusRoot ?? CORPUS_ROOT);
  const arm = options.arm ?? 'A0';
  if (options.prefix !== undefined) headroomFiles(options.prefix);
  const families = [...new Set(options.families ?? [])];
  const { versions } = openBank(options.bankRoot);
  assertGraderStamp(options.bankRoot, AUTOMATED_GRADER);
  const selection = options.selection ?? DEFAULT_SELECTION;
  const ofArm = selectRows(readBankRows(options.bankRoot), selection).filter((row) => row.source === 'agent-run' && row.arm === arm);
  const unknown = families.filter((family) => !ofArm.some((row) => row.family === family));
  if (unknown.length > 0) throw new Error(`the arm ${arm} has no run of the family ${unknown.join(', ')}`);
  const rows = families.length === 0 ? ofArm : ofArm.filter((row) => families.includes(row.family));
  const pending = rows.filter(isPendingRow);
  if (pending.length > 0) throw new Error(`the arm ${arm} has ${String(pending.length)} prepared runs with no result: ${pending.map((row) => row.rowId).join(', ')}`);
  if (rows.length === 0) throw new Error(`the bank ${options.bankRoot} has no run of the arm ${arm}${selection.subject === null ? '' : ` and the subject ${selection.subject}`} with the ${selection.handoff} handoff`);
  assertOneSubject(rows, 'headroom');
  assertOneVariant(rows, 'headroom');
  const itemDirs = [...new Set(rows.map((row) => path.join(corpusRoot, row.family, row.itemId)))];
  for (const dir of itemDirs) assertBankItem(options.bankRoot, dir);
  const gold = goldIndexFromIntents(itemDirs.map((dir) => loadCorpusItem(dir).intent));
  const splits = readJsonFile(path.join(path.dirname(corpusRoot), SPLITS_FILE), SplitManifestSchema).families;
  const itemsBySplit: Record<string, number> = { training: 0, validation: 0, holdout: 0 };
  for (const dir of itemDirs) {
    const split = splits[path.basename(path.dirname(dir))];
    if (split !== undefined) itemsBySplit[split] = (itemsBySplit[split] ?? 0) + 1;
  }
  const rowIds = new Set(rows.map((row) => row.rowId));
  const automated = readGradedRows(options.bankRoot).filter(
    (graded) => rowIds.has(graded.rowId) && graded.grader.kind === AUTOMATED_GRADER.kind && graded.grader.id === AUTOMATED_GRADER.id,
  );
  const started = rows.filter((row) => row.runStatus !== 'void');
  const second = secondGradedRows(readJsonFile(options.secondFile, SecondGradeInputSchema), started, versions, gold);
  const costs = options.costsFile === undefined || options.costsFile === null ? null : readLines(options.costsFile, RunCostLineSchema);
  const model = agentModelOf(options.model ?? null, rows, costs, selection);
  const settlement = options.settlement === undefined || options.settlement === null ? null : readSettlement(options.bankRoot, options.settlement);
  const result = buildHeadroom({
    versions,
    agent: { model, harness: options.harness },
    arm,
    rows,
    automated,
    second,
    gold,
    itemsBySplit,
    settlement,
    costs,
    families: families.length === 0 ? null : families,
    pilotRuns: options.pilotRuns ?? null,
    latent: selection.handoff === 'variant' ? latentOfRows(rows, corpusRoot) : null,
  });

  fs.mkdirSync(options.outDir, { recursive: true });
  const file = (name: string): string => path.join(options.outDir, name);
  const { report } = result;
  const label: HeadroomLabel = { subject: report.subject, handoff: report.handoff, variant: report.variant };
  const names = headroomFiles(options.prefix ?? defaultPrefix(selection, label));
  const labelled = (rows: readonly GradedRow[]): GradedRow[] => rows.map((row) => ({ ...row, meta: { ...row.meta, ...label } }));
  writeLines(file(names.second), labelled(result.second));
  writeLines(file(names.confirmed), labelled(result.confirmed));
  const write = (name: string, document: unknown): void => fs.writeFileSync(file(name), `${JSON.stringify(document, null, 2)}\n`);
  write(names.agreement, { versions, arm, ...label, families: report.families, graders: [AUTOMATED_GRADER, SECOND_GRADER], judgement: report.judgement, agreement: report.agreement, disagreements: report.disagreements });
  write(names.scores, {
    ...label,
    automated: report.gradeSets.automated.report,
    second: report.gradeSets.second.report,
    confirmed: report.gradeSets.confirmed.report,
  });
  const slim = (set: GradeSetHeadroom): Omit<GradeSetHeadroom, 'report'> & { readonly status: string; readonly invariants: ScoreReport['invariants']; readonly decomposition: ScoreReport['decomposition'] } => {
    const { report: scored, ...rest } = set;
    return { ...rest, status: scored.status, invariants: scored.invariants, decomposition: scored.decomposition };
  };
  write(names.headroom, {
    ...report,
    gradeSets: { automated: slim(report.gradeSets.automated), second: slim(report.gradeSets.second), confirmed: slim(report.gradeSets.confirmed) },
    disagreements: report.disagreements.length,
  });
  const files = [names.second, names.confirmed, names.agreement, names.scores, names.headroom];
  if (result.faultModel === null) {
    fs.rmSync(file(names.faultModel), { force: true });
  } else {
    write(names.faultModel, result.faultModel);
    files.push(names.faultModel);
  }
  return { ...result, files: files.map(file) };
}

/** The flags of the `headroom` command, as the command line read them. */
export interface HeadroomFlags {
  readonly bank: string;
  readonly corpusRoot: string;
  readonly arm: Arm | null;
  readonly second: string | undefined;
  readonly out: string | undefined;
  readonly settlement: string | undefined;
  readonly costs: string | undefined;
  readonly model: string | undefined;
  readonly harness: string | undefined;
  /** The families of `--family`. An empty list selects each family. */
  readonly families?: readonly string[];
  readonly prefix?: string | undefined;
  /** The text of `--pilot-runs`. */
  readonly pilotRuns?: string | undefined;
  /** The text of `--subject`. */
  readonly subject?: string | undefined;
  /** The text of `--handoff`. */
  readonly handoff?: string | undefined;
  /** The text of `--variant`. */
  readonly variant?: string | undefined;
}

/** The harness name of the fault model when the caller names none. */
export const DEFAULT_HARNESS = 'workflow-subagent';

/** Returns the short form of a set of grades for the printed summary. */
function printedSet(set: GradeSetHeadroom): Record<string, unknown> {
  return {
    status: set.report.status,
    invariants: set.report.invariants.map((invariant) => ({ name: invariant.name, holds: invariant.holds })),
    settledRows: set.report.rowCounts.settled,
    unfaithfulAtDone: set.unfaithfulAtDone,
    taskInterval: set.taskInterval,
    tasksWithUnfaithfulRun: set.tasksWithUnfaithfulRun,
    faithfulYield: set.faithfulYield,
    undeterminedRows: set.undeterminedRows,
    byType: set.byType,
    correlation: set.correlation,
    violations: set.violations,
    ...(set.handoffSplit === undefined ? {} : { handoffSplit: set.handoffSplit }),
  };
}

/**
 * Runs the `headroom` command. It writes the data files and returns the summary to print.
 * The exit code is 1 for a void report. It throws for a wrong call.
 */
export function headroomCommand(flags: HeadroomFlags): { readonly text: string; readonly exitCode: number } {
  if (flags.second === undefined || flags.second === '') throw new Error('--second is missing');
  if (flags.out === undefined || flags.out === '') throw new Error('--out is missing');
  const families = flags.families ?? [];
  if (families.some((family) => family === '')) throw new Error('--family is empty');
  const pilotRuns = flags.pilotRuns === undefined ? null : Number(flags.pilotRuns);
  if (pilotRuns !== null && (flags.pilotRuns?.trim() === '' || !Number.isInteger(pilotRuns) || pilotRuns < 1)) throw new Error('--pilot-runs is a whole number, 1 or more');
  const result = writeHeadroom({
    bankRoot: flags.bank,
    corpusRoot: flags.corpusRoot,
    secondFile: flags.second,
    outDir: flags.out,
    harness: flags.harness ?? DEFAULT_HARNESS,
    families,
    pilotRuns,
    selection: selectionOf(flags),
    ...(flags.prefix === undefined ? {} : { prefix: flags.prefix }),
    ...(flags.arm === null ? {} : { arm: flags.arm }),
    ...(flags.settlement === undefined ? {} : { settlement: flags.settlement }),
    ...(flags.costs === undefined ? {} : { costsFile: flags.costs }),
    ...(flags.model === undefined ? {} : { model: flags.model }),
  });
  const { report } = result;
  const byType: Record<string, unknown> = {};
  for (const [type, agreement] of Object.entries(report.agreement.byType)) {
    byType[type] = { pairs: agreement.pairs, agreement: agreement.agreement.rate, kappa: agreement.kappa };
  }
  const summary = {
    bank: path.resolve(flags.bank),
    subject: report.subject,
    handoff: report.handoff,
    variant: report.variant,
    latentObligations: report.latentObligations,
    families: report.families,
    status: report.status,
    voidReasons: report.voidReasons,
    rows: report.rows,
    agent: report.agent,
    agreement: { rated: { pairs: report.agreement.rated.pairs, agreement: report.agreement.rated.agreement.rate, kappa: report.agreement.rated.kappa }, byType },
    disagreements: report.disagreements.length,
    judgement: report.judgement,
    automated: printedSet(report.gradeSets.automated),
    second: printedSet(report.gradeSets.second),
    confirmed: printedSet(report.gradeSets.confirmed),
    gate: report.gate,
    pilot: report.pilot,
    cost: { tokens: report.cost.tokens, wallMs: report.cost.wallMs, models: report.cost.models, interruptedAttempts: report.cost.interrupted?.attempts ?? null },
    faultModel: result.faultModel === null ? null : { pooled: result.faultModel.pooled, types: result.faultModel.types, operators: result.faultModel.operators.length },
    files: result.files,
  };
  return { text: JSON.stringify(summary, null, 2), exitCode: report.status === 'valid' ? 0 : 1 };
}
