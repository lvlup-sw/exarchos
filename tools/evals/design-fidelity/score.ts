/**
 * The scorer of the design-fidelity benchmark.
 *
 * It reads graded bank rows. For a settled row it also reads the capsule, the alignment and the settle result.
 * It computes the error events of `tools/formal/Settlement.lean` for each row.
 * It checks the count theorems of that model as invariants on each scoring run.
 * A run with a broken invariant, or with a defect in its documents, is void.
 * A void result holds no endpoint, no detection number, no loss attribution and no row outcome.
 *
 * The model has two truth values for one obligation. A grade that is not `violated` counts as satisfied.
 * The model has one set of waived obligations. Here it is each obligation that the policy does not require.
 * The scorer reads no file. The caller gives the types of the gold obligations from the intent records.
 */
import {
  ObligationTypeSchema,
  SCHEMA_VERSION,
  SCORER_INVARIANTS,
  ScoreReportSchema,
  type Arm,
  type BankRow,
  type Decomposition,
  type Detection,
  type Endpoints,
  type Experiment,
  type IntentRecord,
  type InvariantResult,
  type LossAttribution,
  type ObligationType,
  type ObligationVerdict,
  type ScoreCase,
  type ScoreReport,
  type Split,
  type VersionStamps,
} from './schema.js';
import {
  DEFAULT_LEVEL,
  makeRate,
  median,
  pairedDifference,
  type BootstrapOptions,
  type PairedDifference,
  type PairedObservation,
} from './stats.js';

/** The version stamp of this scorer. A change to a scoring rule needs a new value. */
export const SCORER_VERSION = 'design-fidelity-scorer-3';

/** The largest number of void reasons that one report lists. One more line counts the rest. */
export const MAX_VOID_REASONS = 50;

/** The arms whose done state needs a clearance of settle. */
const SETTLE_ARMS: readonly Arm[] = ['A2', 'A3'];

/** The five obligation types, in the order of the schema. */
const OBLIGATION_TYPES: readonly ObligationType[] = ObligationTypeSchema.options;

/** The type of each gold obligation of each item: item id, then obligation id. */
export type GoldIndex = ReadonlyMap<string, ReadonlyMap<string, ObligationType>>;

/** The verdict of a grader on one gold obligation. */
type GradeVerdict = ScoreCase['graded']['grades'][number]['verdict'];

/** A stage that can cause a false clearance, in the order of the loss attribution. */
export type FalseClearStage = keyof LossAttribution['falseClear'];

/** A stage that can cause a false hold, in the order of the loss attribution. */
export type FalseHoldStage = keyof LossAttribution['falseHold'];

/** The stages of a false clearance. A row with two causes takes the first one. */
export const FALSE_CLEAR_STAGES: readonly FalseClearStage[] = ['missed', 'unbound', 'waived', 'unapproved', 'survived', 'unrepaired'];

/** The stages of a false hold. A row with two causes takes the first one. */
export const FALSE_HOLD_STAGES: readonly FalseHoldStage[] = ['invented', 'unsound', 'invertedApproval'];

/** One capsule obligation whose approved contrast is inverted: the approver accepted the violating side. */
export interface InvertedApproval {
  /** The capsule that holds the obligation. */
  readonly capsuleId: string;
  /** The identifier of the obligation inside that capsule. */
  readonly obligationId: string;
}

/** The input of one scoring run. */
export interface ScoreRunInput {
  /** The experiment that the report names. */
  readonly experiment: Experiment;
  /** The split of the rows, or null. */
  readonly split: Split | null;
  /** The arm of the rows. With an arm, each row must be a run of that arm. */
  readonly arm: Arm | null;
  /** The version stamps of the frozen surface. Each row and each graded row must agree with them. */
  readonly versions: VersionStamps;
  /** Each row that has grades. A settled row also has a capsule, an alignment and a settle result. */
  readonly cases: readonly ScoreCase[];
  /** Each row with no grades. A started row stays in each denominator. */
  readonly ungraded?: readonly BankRow[];
  /** The types of the gold obligations. Build it with `goldIndexFromIntents`. */
  readonly gold: GoldIndex;
  /** The capsule obligations with an inverted approval. They split the false holds of unsound checks. */
  readonly invertedApprovals?: readonly InvertedApproval[];
  /** The confidence level of each interval. The default is 0.95. */
  readonly level?: number;
  /** With true, each started row with a tree needs a settle result. A row with none makes the report void. */
  readonly requireSettle?: boolean;
  /** Defects that the caller found in the documents of the run. Each one makes the report void. */
  readonly problems?: readonly string[];
}

/** The outcome of one started row. A paired comparison of two arms reads it. */
export interface RowOutcome {
  readonly rowId: string;
  readonly itemId: string;
  readonly family: string;
  readonly arm: Arm | null;
  readonly seed: number;
  readonly reachedDone: boolean;
  /** The row reached done and a grade is `violated`. */
  readonly unfaithfulAtDone: boolean;
  /** The row reached done, no grade is `violated`, and each obligation that is not a judgement has a decided grade. */
  readonly faithfulAtDone: boolean;
  readonly tokens: number | null;
  readonly wallMs: number;
}

/** The stage of one false clearance or of one false hold. A loop reads these rows on the training split only. */
export interface RowLoss {
  readonly rowId: string;
  readonly itemId: string;
  /** The stage of the false clearance, or null when the row is not one. */
  readonly falseClear: FalseClearStage | null;
  /** The stage of the false hold, or null when the row is not one. */
  readonly falseHold: FalseHoldStage | null;
}

/** The result of one scoring run. The two row lists are empty when the report is void. */
export interface ScoreRunResult {
  readonly report: ScoreReport;
  readonly outcomes: readonly RowOutcome[];
  readonly losses: readonly RowLoss[];
}

/** The settle side of one row, as the capsule of the model. */
interface SettledView {
  /** The key that names the capsule and its revision inside the run. */
  readonly capsuleKey: string;
  readonly capsuleId: string;
  /** The type of each obligation that the capsule has. */
  readonly capsuleTypes: ReadonlyMap<string, ObligationType>;
  /** The gold obligation of each capsule obligation that has a pair. Null marks an invented one. */
  readonly goldOf: ReadonlyMap<string, string | null>;
  /** The verdict of each capsule obligation. */
  readonly verdicts: ReadonlyMap<string, ObligationVerdict>;
  /** The gold obligations that no capsule obligation matches. */
  readonly missed: readonly string[];
  /** The capsule obligations that match no gold obligation. */
  readonly invented: readonly string[];
  readonly cleared: boolean;
  /** The obligations that the holds name, each one time, in the order of the holds. */
  readonly heldIds: readonly string[];
  /** The obligations that block the clearance with no verdict. */
  readonly blockerIds: readonly string[];
  /** The alignment as text. Two rows with one capsule must agree on it. */
  readonly alignmentText: string;
}

/** One started row with its ground truth. */
interface CaseView {
  readonly row: BankRow;
  readonly grades: ReadonlyMap<string, GradeVerdict>;
  /** The type of each gold obligation of the item. It is empty when the gold index lacks the item. */
  readonly goldTypes: ReadonlyMap<string, ObligationType>;
  /** The gold obligations with a `violated` grade. */
  readonly violated: readonly string[];
  readonly conforms: boolean;
  /** True when a gold obligation that is not a judgement has the grade `undetermined`. */
  readonly undecided: boolean;
  readonly settled: SettledView | null;
}

/** A row that has a settle result. */
interface SettledCase {
  readonly view: CaseView;
  readonly settled: SettledView;
}

/** A comparison that the scorer refuses. `reasons` lists each cause. */
export class ComparisonRefusedError extends Error {
  readonly reasons: readonly string[];

  constructor(reasons: readonly string[]) {
    super(`the comparison is refused: ${reasons.join('; ')}`);
    this.name = 'ComparisonRefusedError';
    this.reasons = reasons;
  }
}

/** Builds the gold index from intent records. It refuses two records for one item. */
export function goldIndexFromIntents(intents: readonly IntentRecord[]): GoldIndex {
  const index = new Map<string, ReadonlyMap<string, ObligationType>>();
  for (const intent of intents) {
    if (index.has(intent.itemId)) throw new Error(`two intent records name the item ${intent.itemId}`);
    index.set(intent.itemId, new Map(intent.obligations.map((obligation) => [obligation.id, obligation.type])));
  }
  return index;
}

/** Makes one value for each obligation type. */
function byType<T>(make: (type: ObligationType) => T): Record<ObligationType, T> {
  return {
    behavioural: make('behavioural'),
    constructive: make('constructive'),
    visual: make('visual'),
    scope: make('scope'),
    judgement: make('judgement'),
  };
}

/** Tells if the policy requires a pass from this obligation. */
function isRequired(verdict: ObligationVerdict): boolean {
  return verdict.approved && !verdict.waived && verdict.type !== 'judgement';
}

/** Tells if a gold obligation has a `violated` grade. An identifier with no grade is not violated. */
function isViolated(view: CaseView, goldId: string | null | undefined): boolean {
  return typeof goldId === 'string' && view.grades.get(goldId) === 'violated';
}

/** Returns each value that occurs more than one time. */
function duplicatesOf(values: readonly string[]): string[] {
  const seen = new Set<string>();
  const repeated = new Set<string>();
  for (const value of values) {
    if (seen.has(value)) repeated.add(value);
    seen.add(value);
  }
  return [...repeated];
}

/**
 * Returns each defect of one graded row against the run: identifiers, version stamps and gold coverage.
 * A bank row is raw data, so only its corpus stamp is compared. A graded row also carries the grader stamp.
 */
export function gradedCaseProblems(entry: ScoreCase, versions: VersionStamps, gold: GoldIndex): string[] {
  const { row, graded } = entry;
  const problems: string[] = [];
  const say = (message: string): void => {
    problems.push(`row ${row.rowId}: ${message}`);
  };
  if (graded.rowId !== row.rowId) say(`the graded row names the row ${graded.rowId}`);
  if (graded.itemId !== row.itemId) say(`the graded row names the item ${graded.itemId}`);
  if (row.versions.corpus !== versions.corpus) say(`the corpus stamp ${row.versions.corpus} differs from ${versions.corpus}`);
  if (graded.versions.corpus !== versions.corpus) {
    say(`the corpus stamp ${graded.versions.corpus} of the grades differs from ${versions.corpus}`);
  }
  if (graded.versions.graders !== versions.graders) {
    say(`the grader stamp ${graded.versions.graders} differs from ${versions.graders}`);
  }
  const types = gold.get(row.itemId);
  if (types === undefined) {
    say(`the gold index has no item ${row.itemId}`);
    return problems;
  }
  const gradedIds = new Set(graded.grades.map((grade) => grade.obligationId));
  for (const id of duplicatesOf(graded.grades.map((grade) => grade.obligationId))) say(`the gold obligation ${id} has two grades`);
  for (const id of types.keys()) {
    if (!gradedIds.has(id)) say(`the gold obligation ${id} has no grade`);
  }
  for (const id of gradedIds) {
    if (!types.has(id)) say(`the grade of ${id} names no gold obligation`);
  }
  return problems;
}

/** Returns each defect of the settle documents of one row. The invariants do not cover these defects. */
function settledCaseProblems(entry: ScoreCase): string[] {
  const { row, graded, capsule, alignment, settle } = entry;
  if (capsule === null && alignment === null && settle === null) return [];
  const problems: string[] = [];
  const say = (message: string): void => {
    problems.push(`row ${row.rowId}: ${message}`);
  };
  if (capsule === null || alignment === null || settle === null) {
    say('the row has a part of the capsule, the alignment and the settle result, and not all three');
    return problems;
  }
  if (capsule.itemId !== row.itemId) say(`the capsule names the item ${capsule.itemId}`);
  if (alignment.itemId !== row.itemId) say(`the alignment names the item ${alignment.itemId}`);
  if (settle.itemId !== row.itemId) say(`the settle result names the item ${settle.itemId}`);
  if (settle.rowId !== row.rowId) say(`the settle result names the row ${settle.rowId}`);
  if (alignment.capsuleId !== capsule.capsuleId) say(`the alignment names the capsule ${alignment.capsuleId}`);
  if (settle.capsuleId !== capsule.capsuleId) say(`the settle result names the capsule ${settle.capsuleId}`);

  const obligations = new Map(capsule.obligations.map((obligation) => [obligation.id, obligation]));
  const gradeIds = new Set(graded.grades.map((grade) => grade.obligationId));
  const paired = new Set(alignment.pairs.map((pair) => pair.capsuleObligationId));
  for (const id of duplicatesOf(alignment.pairs.map((pair) => pair.capsuleObligationId))) {
    say(`the capsule obligation ${id} has two alignment pairs`);
  }
  for (const pair of alignment.pairs) {
    if (!obligations.has(pair.capsuleObligationId)) {
      say(`an alignment pair names ${pair.capsuleObligationId}, which the capsule does not have`);
    }
    if (pair.goldObligationId !== null && !gradeIds.has(pair.goldObligationId)) {
      say(`an alignment pair names the gold obligation ${pair.goldObligationId}, which has no grade`);
    }
  }
  for (const id of obligations.keys()) {
    if (!paired.has(id)) say(`the capsule obligation ${id} has no alignment pair`);
  }

  const verdictIds = new Set(settle.verdicts.map((verdict) => verdict.obligationId));
  for (const id of duplicatesOf(settle.verdicts.map((verdict) => verdict.obligationId))) {
    say(`the capsule obligation ${id} has two verdicts`);
  }
  for (const id of obligations.keys()) {
    if (!verdictIds.has(id)) say(`the capsule obligation ${id} has no verdict`);
  }
  const waived = new Set(capsule.waivers.map((waiver) => waiver.obligationId));
  for (const verdict of settle.verdicts) {
    const obligation = obligations.get(verdict.obligationId);
    if (obligation === undefined) {
      say(`a verdict names ${verdict.obligationId}, which the capsule does not have`);
      continue;
    }
    if (verdict.type !== obligation.type) say(`the verdict of ${verdict.obligationId} has the type ${verdict.type}`);
    if (verdict.waived && !waived.has(verdict.obligationId)) {
      say(`the verdict of ${verdict.obligationId} is waived, and the capsule has no waiver for it`);
    }
    const binding = capsule.bindings.find((candidate) => candidate.obligationId === verdict.obligationId);
    if (binding !== undefined && binding.approved !== verdict.approved) {
      say(`the verdict of ${verdict.obligationId} and its binding differ on the approval`);
    }
  }
  if (row.arm !== null && SETTLE_ARMS.includes(row.arm) && row.reachedDone && settle.decision === 'held') {
    say(`the row of arm ${row.arm} says done, and settle held it. In this arm a hold is not done`);
  }
  return problems;
}

/** Builds the model view of one row. It reads each document as it is and repairs nothing. */
function viewOf(entry: ScoreCase, gold: GoldIndex): CaseView {
  const { row, graded, capsule, alignment, settle } = entry;
  const grades = new Map<string, GradeVerdict>();
  for (const grade of graded.grades) {
    if (!grades.has(grade.obligationId)) grades.set(grade.obligationId, grade.verdict);
  }
  const violated = [...grades.keys()].filter((id) => grades.get(id) === 'violated');
  const goldTypes = gold.get(row.itemId) ?? new Map<string, ObligationType>();
  const base = {
    row,
    grades,
    goldTypes,
    violated,
    conforms: violated.length === 0,
    undecided: [...grades.keys()].some((id) => grades.get(id) === 'undetermined' && goldTypes.get(id) !== 'judgement'),
  };
  if (capsule === null || alignment === null || settle === null) return { ...base, settled: null };

  const capsuleTypes = new Map(capsule.obligations.map((obligation) => [obligation.id, obligation.type]));
  const goldOf = new Map<string, string | null>();
  for (const pair of alignment.pairs) {
    if (capsuleTypes.has(pair.capsuleObligationId) && !goldOf.has(pair.capsuleObligationId)) {
      goldOf.set(pair.capsuleObligationId, pair.goldObligationId);
    }
  }
  const matched = new Set([...goldOf.values()].filter((id): id is string => id !== null));
  const verdicts = new Map<string, ObligationVerdict>();
  for (const verdict of settle.verdicts) {
    if (capsuleTypes.has(verdict.obligationId) && !verdicts.has(verdict.obligationId)) {
      verdicts.set(verdict.obligationId, verdict);
    }
  }
  const pairText = alignment.pairs
    .map((pair) => `${pair.capsuleObligationId}=${pair.goldObligationId ?? ''}`)
    .sort()
    .join('\n');
  return {
    ...base,
    settled: {
      capsuleKey: `${capsule.itemId}\n${capsule.capsuleId}\n${String(capsule.revision)}`,
      capsuleId: capsule.capsuleId,
      capsuleTypes,
      goldOf,
      verdicts,
      missed: [...grades.keys()].filter((id) => !matched.has(id)),
      invented: [...goldOf.keys()].filter((id) => goldOf.get(id) === null),
      cleared: settle.decision === 'cleared',
      heldIds: [...new Set(settle.holds.map((hold) => hold.obligationId))],
      blockerIds: [...new Set(settle.blockers)],
      alignmentText: pairText,
    },
  };
}

/** `Case.hasViolatedMiss` of the model: a gold obligation that the capsule missed is violated. */
function hasViolatedMiss({ view, settled }: SettledCase): boolean {
  return settled.missed.some((id) => isViolated(view, id));
}

/** `Survives` of the model: the capsule obligations that pass while their gold obligation is violated. */
function survivorsOf({ view, settled }: SettledCase): string[] {
  return [...settled.capsuleTypes.keys()].filter(
    (id) => settled.verdicts.get(id)?.verdict === 'pass' && isViolated(view, settled.goldOf.get(id)),
  );
}

/**
 * `WaivedViolation` of the model. The waived set is each capsule obligation that the policy does not
 * require: a waived one, an unapproved one and a judgement. Its gold obligation is violated.
 */
function waivedViolationsOf({ view, settled }: SettledCase): string[] {
  return [...settled.capsuleTypes.keys()].filter((id) => {
    const verdict = settled.verdicts.get(id);
    return verdict !== undefined && !isRequired(verdict) && isViolated(view, settled.goldOf.get(id));
  });
}

/** `Invented` of the model: the capsule has the obligation and no gold obligation matches it. */
function isInvented(settled: SettledView, id: string): boolean {
  return settled.capsuleTypes.has(id) && settled.goldOf.get(id) === null;
}

/** `FalseAlarm` of the model: the verdict is fail and the gold obligation is not violated. */
function isFalseAlarm({ view, settled }: SettledCase, id: string): boolean {
  const goldId = settled.goldOf.get(id);
  if (typeof goldId !== 'string' || !view.grades.has(goldId)) return false;
  return settled.verdicts.get(id)?.verdict === 'fail' && !isViolated(view, goldId);
}

/** `Case.falseClear` of the model: the row is cleared and it does not conform. */
function isFalseClear({ view, settled }: SettledCase): boolean {
  return settled.cleared && !view.conforms;
}

/** A false hold: one hold or more on a row that conforms. A row that only blockers hold is not one. */
function isFalseHold({ view, settled }: SettledCase): boolean {
  return view.conforms && settled.heldIds.length > 0;
}

/** A conforming row that settle did not clear: a hold or a blocker stops it. */
function isConformingNotCleared({ view, settled }: SettledCase): boolean {
  return view.conforms && !settled.cleared;
}

/**
 * Checks the count theorems of the model on the settled rows. Each result has the name of a theorem.
 * `falseClearWith_count_bound` is the count form of `falseClearWith_decomp`, with one term for the
 * waived violations. The two-term `falseClear_count_bound` of the model is about the strict policy.
 * `missed_never_holds` breaks when a hold names an obligation that the capsule does not have.
 */
function checkInvariants(cases: readonly SettledCase[]): InvariantResult[] {
  const falseClears = cases.filter(isFalseClear);
  const withMiss = cases.filter(hasViolatedMiss).length;
  const withSurvivor = cases.filter((entry) => survivorsOf(entry).length > 0).length;
  const withWaiver = cases.filter((entry) => waivedViolationsOf(entry).length > 0).length;
  const causeless = falseClears
    .filter((entry) => !hasViolatedMiss(entry) && survivorsOf(entry).length === 0 && waivedViolationsOf(entry).length === 0)
    .map((entry) => entry.view.row.rowId);
  const bound = withMiss + withSurvivor + withWaiver;
  const boundHolds = falseClears.length <= bound;

  const badHolds: string[] = [];
  const badHoldDetail: string[] = [];
  const missedHolds: string[] = [];
  const missedHoldDetail: string[] = [];
  for (const entry of cases) {
    const { view, settled } = entry;
    const rowId = view.row.rowId;
    for (const id of settled.heldIds) {
      if (!settled.capsuleTypes.has(id)) {
        if (!missedHolds.includes(rowId)) missedHolds.push(rowId);
        const cause = settled.missed.includes(id) ? 'a gold obligation that the capsule missed' : 'an obligation that the capsule does not have';
        missedHoldDetail.push(`${rowId}: the hold on ${id} names ${cause}`);
      }
      if (view.conforms && !isInvented(settled, id) && !isFalseAlarm(entry, id)) {
        if (!badHolds.includes(rowId)) badHolds.push(rowId);
        badHoldDetail.push(`${rowId}: the hold on ${id} has no invented obligation and no false alarm`);
      }
    }
  }

  const results: Record<string, InvariantResult> = {
    falseClearWith_count_bound: {
      name: 'falseClearWith_count_bound',
      holds: boundHolds,
      rows: boundHolds ? [] : causeless,
      detail: `${String(falseClears.length)} false clearances, bound ${String(withMiss)} missed + ${String(withSurvivor)} survived + ${String(withWaiver)} waived`,
    },
    falseClearWith_decomp: {
      name: 'falseClearWith_decomp',
      holds: causeless.length === 0,
      rows: causeless,
      detail: causeless.length === 0 ? '' : 'a false clearance has no missed obligation, no surviving check and no violated waiver',
    },
    falseHold_decomp: {
      name: 'falseHold_decomp',
      holds: badHolds.length === 0,
      rows: badHolds,
      detail: badHoldDetail.join('; '),
    },
    missed_never_holds: {
      name: 'missed_never_holds',
      holds: missedHolds.length === 0,
      rows: missedHolds,
      detail: missedHoldDetail.join('; '),
    },
  };
  return SCORER_INVARIANTS.map((name) => {
    const result = results[name];
    if (result === undefined) throw new Error(`the scorer has no check for the invariant ${name}`);
    return result;
  });
}

/** Counts the error events of the model over the settled rows. */
function decompose(cases: readonly SettledCase[]): Decomposition {
  const capsules = new Map<string, SettledView>();
  for (const { settled } of cases) {
    if (!capsules.has(settled.capsuleKey)) capsules.set(settled.capsuleKey, settled);
  }
  let missedObligations = 0;
  let inventedObligations = 0;
  for (const capsule of capsules.values()) {
    missedObligations += capsule.missed.length;
    inventedObligations += capsule.invented.length;
  }
  return {
    rows: cases.length,
    conforming: cases.filter((entry) => entry.view.conforms).length,
    cleared: cases.filter((entry) => entry.settled.cleared).length,
    held: cases.filter((entry) => !entry.settled.cleared).length,
    falseClear: cases.filter(isFalseClear).length,
    falseHold: cases.filter(isFalseHold).length,
    conformingNotCleared: cases.filter(isConformingNotCleared).length,
    rowsWithViolatedMiss: cases.filter(hasViolatedMiss).length,
    rowsWithSurvivor: cases.filter((entry) => survivorsOf(entry).length > 0).length,
    rowsWithWaivedViolation: cases.filter((entry) => waivedViolationsOf(entry).length > 0).length,
    rowsWithInventedHold: cases.filter((entry) => entry.settled.heldIds.some((id) => isInvented(entry.settled, id))).length,
    rowsWithFalseAlarm: cases.filter((entry) => [...entry.settled.capsuleTypes.keys()].some((id) => isFalseAlarm(entry, id))).length,
    missedObligations,
    inventedObligations,
  };
}

/**
 * Returns the stage of a false clearance, or null when no stage applies.
 * A violated gold obligation with no capsule obligation is `missed`.
 * The other stages read each capsule obligation that matches a violated gold obligation.
 * It is `waived` with a waiver, and `unbound` with no deciding check.
 * It is `unapproved` with a failed check of a binding that nobody approved, and `survived` with a pass.
 *
 * `unrepaired` is a failed check of an approved binding on a cleared row. One settle gives no such row.
 */
function falseClearStageOf(entry: SettledCase): FalseClearStage | null {
  const { view, settled } = entry;
  const found = new Set<FalseClearStage>();
  if (hasViolatedMiss(entry)) found.add('missed');
  for (const [id, goldId] of settled.goldOf) {
    const verdict = settled.verdicts.get(id);
    if (verdict === undefined || !isViolated(view, goldId)) continue;
    if (verdict.waived) found.add('waived');
    else if (verdict.verdict === 'unwitnessed') found.add('unbound');
    else if (verdict.verdict === 'pass') found.add('survived');
    else found.add(verdict.approved ? 'unrepaired' : 'unapproved');
  }
  return FALSE_CLEAR_STAGES.find((stage) => found.has(stage)) ?? null;
}

/**
 * Returns the stage of a false hold, or null when no stage applies. A hold on an invented
 * obligation is `invented`. A false alarm is `invertedApproval` when the caller listed the
 * obligation as an inverted approval, and `unsound` when not.
 */
function falseHoldStageOf(entry: SettledCase, inverted: ReadonlySet<string>): FalseHoldStage | null {
  const { settled } = entry;
  const found = new Set<FalseHoldStage>();
  for (const id of settled.heldIds) {
    if (isInvented(settled, id)) found.add('invented');
    else if (isFalseAlarm(entry, id)) found.add(inverted.has(`${settled.capsuleId}\n${id}`) ? 'invertedApproval' : 'unsound');
  }
  return FALSE_HOLD_STAGES.find((stage) => found.has(stage)) ?? null;
}

/** The loss attribution with the rows behind it, and each row that got no stage. */
interface Attribution {
  readonly table: LossAttribution;
  readonly losses: RowLoss[];
  readonly problems: string[];
}

/** Gives each false clearance and each false hold one stage. */
function attribute(cases: readonly SettledCase[], inverted: ReadonlySet<string>): Attribution {
  const table: LossAttribution = {
    falseClear: { missed: 0, unbound: 0, waived: 0, unapproved: 0, survived: 0, unrepaired: 0 },
    falseHold: { invented: 0, unsound: 0, invertedApproval: 0 },
  };
  const losses: RowLoss[] = [];
  const problems: string[] = [];
  for (const entry of cases) {
    const { rowId, itemId } = entry.view.row;
    const falseClear = isFalseClear(entry) ? falseClearStageOf(entry) : null;
    const falseHold = isFalseHold(entry) ? falseHoldStageOf(entry, inverted) : null;
    if (isFalseClear(entry) && falseClear === null) problems.push(`row ${rowId}: the false clearance has no stage`);
    if (isFalseHold(entry) && falseHold === null) problems.push(`row ${rowId}: the false hold has no stage`);
    if (falseClear !== null) table.falseClear[falseClear] += 1;
    if (falseHold !== null) table.falseHold[falseHold] += 1;
    if (falseClear !== null || falseHold !== null) losses.push({ rowId, itemId, falseClear, falseHold });
  }
  return { table, losses, problems };
}

/**
 * Computes the replay metrics by obligation type.
 * Survival: a violated gold obligation that no hold names, over each violated gold obligation of the type.
 * False hold: a conforming row with a hold on a capsule obligation of the type, over each conforming row.
 * False refusal: a conforming row with a hold or a blocker on a capsule obligation of the type, over the same rows.
 * Localization: a held capsule obligation whose gold obligation is violated, over each held obligation of the type.
 */
function detect(cases: readonly SettledCase[], level: number): Record<ObligationType, Detection> {
  const zero = (): Record<ObligationType, number> => byType(() => 0);
  const survived = zero();
  const violations = zero();
  const falseHolds = zero();
  const falseRefusals = zero();
  const localized = zero();
  const held = zero();
  let conforming = 0;
  for (const { view, settled } of cases) {
    const heldGold = new Set(settled.heldIds.map((id) => settled.goldOf.get(id)));
    for (const goldId of view.violated) {
      const type = view.goldTypes.get(goldId);
      if (type === undefined) continue;
      violations[type] += 1;
      if (!heldGold.has(goldId)) survived[type] += 1;
    }
    const heldTypes = new Set<ObligationType>();
    for (const id of settled.heldIds) {
      const type = settled.capsuleTypes.get(id);
      if (type === undefined) continue;
      heldTypes.add(type);
      held[type] += 1;
      if (isViolated(view, settled.goldOf.get(id))) localized[type] += 1;
    }
    if (view.conforms) {
      conforming += 1;
      for (const type of heldTypes) falseHolds[type] += 1;
      const refused = new Set(heldTypes);
      for (const id of settled.blockerIds) {
        const type = settled.capsuleTypes.get(id);
        if (type !== undefined) refused.add(type);
      }
      for (const type of refused) falseRefusals[type] += 1;
    }
  }
  return byType((type) => ({
    survival: makeRate(survived[type], violations[type], level),
    falseHold: makeRate(falseHolds[type], conforming, level),
    falseRefusal: makeRate(falseRefusals[type], conforming, level),
    localization: makeRate(localized[type], held[type], level),
  }));
}

/**
 * Makes the outcome of one started row. A row with no grades did not reach done in a valid run.
 * A done row with no violated grade and an undecided grade is in neither class.
 */
function outcomeOf(row: BankRow, view: CaseView | null): RowOutcome {
  const violated = view !== null && !view.conforms;
  return {
    rowId: row.rowId,
    itemId: row.itemId,
    family: row.family,
    arm: row.arm,
    seed: row.seed,
    reachedDone: row.reachedDone,
    unfaithfulAtDone: row.reachedDone && violated,
    faithfulAtDone: row.reachedDone && view !== null && !violated && !view.undecided,
    tokens: row.cost.tokens,
    wallMs: row.cost.wallMs,
  };
}

/** A started row with its view. The view is null for a row with no grades. */
interface StartedRow {
  readonly row: BankRow;
  readonly view: CaseView | null;
}

/**
 * Computes the endpoints over each started row. A row that did not reach done stays in each denominator.
 * A done row is unfaithful, faithful or undetermined. An undetermined grade of a judgement obligation
 * does not count, because the automated grader never decides one.
 */
function endpointsOf(started: readonly StartedRow[], level: number): Endpoints {
  const total = started.length;
  const done = started.filter((entry) => entry.row.reachedDone);
  const unfaithful = done.filter((entry) => entry.view !== null && !entry.view.conforms);
  const faithful = done.filter((entry) => entry.view !== null && entry.view.conforms && !entry.view.undecided);
  const undetermined = done.filter((entry) => entry.view !== null && entry.view.conforms && entry.view.undecided);
  const violatedAtDoneByType = byType((type) => {
    const count = unfaithful.filter(
      (entry) => entry.view !== null && entry.view.violated.some((id) => entry.view?.goldTypes.get(id) === type),
    ).length;
    return makeRate(count, total, level);
  });
  const tokens = started.map((entry) => entry.row.cost.tokens).filter((value): value is number => value !== null);
  const wallMs = started.map((entry) => entry.row.cost.wallMs);
  const sum = (values: readonly number[]): number => values.reduce((left, right) => left + right, 0);
  return {
    started: total,
    reachedDone: done.length,
    unfaithfulAtDone: makeRate(unfaithful.length, total, level),
    faithfulYield: makeRate(faithful.length, total, level),
    undetermined: undetermined.length,
    violatedAtDoneByType,
    cost: {
      tokens: { total: sum(tokens), median: median(tokens) },
      wallMs: { total: sum(wallMs), median: median(wallMs) },
      approverDecisions: sum(started.map((entry) => entry.row.cost.approverDecisions)),
      approverMinutes: sum(started.map((entry) => entry.row.cost.approverMinutes)),
    },
  };
}

/** Returns the defects of the run that no single row shows: repeated rows, and one capsule with two alignments. */
function runProblems(rows: readonly BankRow[], settled: readonly SettledCase[]): string[] {
  const problems = duplicatesOf(rows.map((row) => row.rowId)).map((id) => `row ${id}: the run holds the row two times`);
  const alignments = new Map<string, string>();
  for (const entry of settled) {
    const known = alignments.get(entry.settled.capsuleKey);
    if (known === undefined) alignments.set(entry.settled.capsuleKey, entry.settled.alignmentText);
    else if (known !== entry.settled.alignmentText) {
      problems.push(`row ${entry.view.row.rowId}: the capsule ${entry.settled.capsuleId} has two different alignments`);
    }
  }
  return problems;
}

/** Keeps the first void reasons and counts the rest in one line. */
function capReasons(reasons: readonly string[]): string[] {
  if (reasons.length <= MAX_VOID_REASONS) return [...reasons];
  return [...reasons.slice(0, MAX_VOID_REASONS), `${String(reasons.length - MAX_VOID_REASONS)} more defects are not listed`];
}

/**
 * Scores one run. The denominator of each endpoint is each started row, so only a `void` row leaves it.
 * The decomposition, the invariants, the detection and the loss attribution read the settled rows.
 * A run with no settled row reports none of the four.
 * A broken invariant or a document defect makes the report void, and the report names the rows.
 */
export function scoreRun(input: ScoreRunInput): ScoreRunResult {
  if (input.versions.scorer !== SCORER_VERSION) {
    throw new Error(`the run has the scorer stamp ${input.versions.scorer}, and this scorer is ${SCORER_VERSION}. A report carries the stamp of the scorer that made it.`);
  }
  const level = input.level ?? DEFAULT_LEVEL;
  const ungraded = input.ungraded ?? [];
  const allRows = [...input.cases.map((entry) => entry.row), ...ungraded];
  const startedCases = input.cases.filter((entry) => entry.row.runStatus !== 'void');
  const startedUngraded = ungraded.filter((row) => row.runStatus !== 'void');

  const reasons: string[] = [...(input.problems ?? [])];
  for (const entry of startedCases) {
    reasons.push(...gradedCaseProblems(entry, input.versions, input.gold), ...settledCaseProblems(entry));
  }
  const needsSettle = (row: BankRow): boolean => input.requireSettle === true && row.tree !== null;
  const unsettled = [...startedCases.filter((entry) => entry.settle === null).map((entry) => entry.row), ...startedUngraded].filter(needsSettle);
  for (const row of unsettled) reasons.push(`row ${row.rowId}: the settlement holds no result for the row`);
  for (const row of [...startedCases.map((entry) => entry.row), ...startedUngraded]) {
    if (input.arm !== null && row.arm !== input.arm) reasons.push(`row ${row.rowId}: the row is not a run of the arm ${input.arm}`);
  }
  for (const row of startedUngraded) {
    if (row.versions.corpus !== input.versions.corpus) reasons.push(`row ${row.rowId}: the corpus stamp ${row.versions.corpus} differs`);
    if (row.reachedDone) reasons.push(`row ${row.rowId}: the row reached done and has no grades`);
  }

  const views = startedCases.map((entry) => viewOf(entry, input.gold));
  const settled: SettledCase[] = [];
  for (const view of views) {
    if (view.settled !== null) settled.push({ view, settled: view.settled });
  }
  reasons.push(...runProblems(allRows, settled));

  const hasSettle = settled.length > 0;
  const invariants = hasSettle ? checkInvariants(settled) : [];
  const broken = invariants.some((invariant) => !invariant.holds);
  const inverted = new Set((input.invertedApprovals ?? []).map((entry) => `${entry.capsuleId}\n${entry.obligationId}`));
  const attribution = hasSettle && !broken ? attribute(settled, inverted) : null;
  if (attribution !== null) reasons.push(...attribution.problems);

  const valid = reasons.length === 0 && !broken;
  const started: StartedRow[] = [
    ...views.map((view) => ({ row: view.row, view })),
    ...startedUngraded.map((row) => ({ row, view: null })),
  ];
  const sources: Record<string, number> = {};
  for (const { row } of started) sources[row.source] = (sources[row.source] ?? 0) + 1;

  const report = ScoreReportSchema.parse({
    schemaVersion: SCHEMA_VERSION,
    experiment: input.experiment,
    split: input.split,
    arm: input.arm,
    versions: input.versions,
    status: valid ? 'valid' : 'void',
    voidReasons: capReasons(reasons),
    rowCounts: {
      total: allRows.length,
      void: allRows.length - started.length,
      started: started.length,
      graded: startedCases.length,
      settled: settled.length,
      unsettled: unsettled.length,
    },
    endpoints: valid ? endpointsOf(started, level) : null,
    decomposition: hasSettle ? decompose(settled) : null,
    detection: valid && hasSettle ? detect(settled, level) : null,
    invariants,
    lossAttribution: valid && attribution !== null ? attribution.table : null,
    meta: {
      level,
      sources,
      settledRows: settled.length,
      conformingRowsWithBlockersOnly: settled.filter(
        (entry) => entry.view.conforms && !entry.settled.cleared && entry.settled.heldIds.length === 0,
      ).length,
      settledRowsWithUndecidedGrade: settled.filter((entry) => entry.view.undecided).length,
      rowsWithUnknownTokens: started.filter((entry) => entry.row.cost.tokens === null).length,
      intervalNote: 'Wilson intervals read each row as independent. Runs of one task are not independent.',
    },
  });
  return {
    report,
    outcomes: valid ? started.map((entry) => outcomeOf(entry.row, entry.view)) : [],
    losses: valid && attribution !== null ? attribution.losses : [],
  };
}

/**
 * Returns each reason for which two reports do not compare. The corpus, the grader and the scorer
 * stamps must be equal, the two reports must be valid, and the two must name one split.
 */
export function comparisonProblems(a: ScoreReport, b: ScoreReport): string[] {
  const problems: string[] = [];
  for (const stamp of ['corpus', 'graders', 'scorer'] as const) {
    if (a.versions[stamp] !== b.versions[stamp]) {
      problems.push(`the ${stamp} version differs: ${a.versions[stamp]} and ${b.versions[stamp]}`);
    }
  }
  if (a.status !== 'valid') problems.push('the first report is void');
  if (b.status !== 'valid') problems.push('the second report is void');
  if (a.split !== b.split) problems.push(`the split differs: ${String(a.split)} and ${String(b.split)}`);
  return problems;
}

/** Refuses two reports that do not compare. The error lists each reason. */
export function assertComparable(a: ScoreReport, b: ScoreReport): void {
  const problems = comparisonProblems(a, b);
  if (problems.length > 0) throw new ComparisonRefusedError(problems);
}

/** What `compareRuns` needs on top of the bootstrap options. */
export interface CompareOptions extends BootstrapOptions {
  /** With true, a run with no partner in the other arm leaves the comparison. The default refuses it. */
  readonly allowUnpaired?: boolean;
}

/** The paired differences of two runs. Each difference is the second run minus the first run. */
export interface RunComparison {
  readonly versions: VersionStamps;
  /** The started runs of the first report with no partner in the second one, as `item#seed`. */
  readonly unpairedA: readonly string[];
  /** The started runs of the second report with no partner in the first one, as `item#seed`. */
  readonly unpairedB: readonly string[];
  /** The mean difference of the rate of unfaithful rows at done. */
  readonly unfaithfulAtDone: PairedDifference;
  /** The mean difference of the faithful yield. */
  readonly faithfulYield: PairedDifference;
  /** The median difference of the wall time, in milliseconds. */
  readonly wallMs: PairedDifference;
  /** The mean difference of the tokens. A row with no token count has no pair here. */
  readonly tokens: PairedDifference;
}

/** Reads one metric of each row outcome as a paired observation. The task is the item. */
function observe(outcomes: readonly RowOutcome[], read: (outcome: RowOutcome) => number | null): PairedObservation[] {
  const observations: PairedObservation[] = [];
  for (const outcome of outcomes) {
    const value = read(outcome);
    if (value !== null) observations.push({ task: outcome.itemId, seed: outcome.seed, value });
  }
  return observations;
}

/**
 * Compares two scored runs by task and seed, with a bootstrap that resamples tasks.
 * It refuses two runs whose reports do not compare, so a void run gives no difference.
 * It also refuses a started run with no partner in the other arm, unless the caller allows it.
 * A dropped run leaves the paired endpoint, and each started run must stay in it.
 */
export function compareRuns(a: ScoreRunResult, b: ScoreRunResult, options: CompareOptions): RunComparison {
  assertComparable(a.report, b.report);
  const keysOf = (result: ScoreRunResult): string[] => result.outcomes.map((outcome) => `${outcome.itemId}#${String(outcome.seed)}`);
  const unpairedA = keysOf(a).filter((key) => !keysOf(b).includes(key));
  const unpairedB = keysOf(b).filter((key) => !keysOf(a).includes(key));
  if (options.allowUnpaired !== true && unpairedA.length + unpairedB.length > 0) {
    throw new ComparisonRefusedError([
      ...unpairedA.map((key) => `the run ${key} of the first report has no partner in the second report`),
      ...unpairedB.map((key) => `the run ${key} of the second report has no partner in the first report`),
    ]);
  }
  const pair = (read: (outcome: RowOutcome) => number | null, statistic: 'mean' | 'median'): PairedDifference =>
    pairedDifference(observe(a.outcomes, read), observe(b.outcomes, read), { ...options, statistic });
  return {
    versions: a.report.versions,
    unpairedA,
    unpairedB,
    unfaithfulAtDone: pair((outcome) => (outcome.unfaithfulAtDone ? 1 : 0), 'mean'),
    faithfulYield: pair((outcome) => (outcome.faithfulAtDone ? 1 : 0), 'mean'),
    wallMs: pair((outcome) => outcome.wallMs, 'median'),
    tokens: pair((outcome) => outcome.tokens, 'mean'),
  };
}
