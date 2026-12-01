/**
 * The builder of the measured fault model.
 *
 * It reads graded rows of the baseline arm. For each obligation type it gives the rate at which
 * a row with a green CI violates the type, with a Wilson interval.
 * A type with fewer than 10 graded violations takes the pooled prior, and a flag says so.
 * For each observed violation it lists the rows that show it.
 *
 * The denominator of a type is each green row with a decided grade of that type.
 * An `undetermined` grade is not evidence, so it adds nothing to a denominator.
 * The builder refuses rows with a defect. A fault model from such rows does not exist.
 */
import {
  FaultModelSchema,
  ObligationTypeSchema,
  SCHEMA_VERSION,
  type Arm,
  type FaultModel,
  type FaultOperator,
  type ObligationType,
  type Rate,
  type ScoreCase,
  type VersionStamps,
} from './schema.js';
import { gradedCaseProblems, type GoldIndex } from './score.js';
import { DEFAULT_LEVEL, makeRate } from './stats.js';

/** A type with fewer graded violations than this number takes the pooled prior. */
export const MIN_GRADED_VIOLATIONS = 10;

/** The arms whose rows build the fault model when the caller names none. */
export const BASELINE_ARMS: readonly Arm[] = ['A0'];

/** The five obligation types, in the order of the schema. */
const OBLIGATION_TYPES: readonly ObligationType[] = ObligationTypeSchema.options;

/** One violated gold obligation on one row. */
export interface ViolationRef {
  readonly rowId: string;
  readonly obligationId: string;
}

/** A counterfeit operator with the observed violations that a person or an agent assigned to it. */
export interface OperatorDefinition {
  readonly id: string;
  readonly type: ObligationType;
  readonly description: string;
  readonly camouflage?: boolean;
  /** The violations that show the operator. Each one must be an observed violation of the type. */
  readonly violations: readonly ViolationRef[];
}

/** The rows that show one violated gold obligation of one item. */
export interface ObservedViolation {
  readonly itemId: string;
  readonly obligationId: string;
  readonly type: ObligationType;
  /** The identifiers of the rows, in sorted order. */
  readonly runs: readonly string[];
}

/** The input of the builder. */
export interface FaultModelInput {
  readonly versions: VersionStamps;
  /** The agent model and the harness that wrote the rows. */
  readonly agent: { readonly model: string; readonly harness: string };
  /** Graded rows. The builder reads the agent runs of the baseline arms and counts the rest as ignored. */
  readonly cases: readonly ScoreCase[];
  readonly gold: GoldIndex;
  /** The arms that count as the baseline. The default is `BASELINE_ARMS`. */
  readonly arms?: readonly Arm[];
  /** The operators, each with its violations. The default is none. */
  readonly operators?: readonly OperatorDefinition[];
  /** The confidence level of each interval. The default is 0.95. */
  readonly level?: number;
}

/** The builder refuses its input. `problems` lists each defect. */
export class FaultModelError extends Error {
  readonly problems: readonly string[];

  constructor(problems: readonly string[]) {
    super(`no fault model: ${problems.join('; ')}`);
    this.name = 'FaultModelError';
    this.problems = problems;
  }
}

/** Compares two strings by code unit. */
function compareText(left: string, right: string): number {
  if (left < right) return -1;
  return left > right ? 1 : 0;
}

/** The counts of one obligation type over the green rows. */
interface TypeCount {
  /** The rows with a decided grade of the type. */
  exposed: number;
  /** The rows with a violated grade of the type. */
  violating: number;
  /** The violated grades of the type. One row can hold more than one. */
  violations: number;
}

/** Returns each violated gold obligation of the given rows with the rows that show it, in sorted order. */
export function observedViolations(cases: readonly ScoreCase[], gold: GoldIndex): ObservedViolation[] {
  const byKey = new Map<string, { itemId: string; obligationId: string; type: ObligationType; runs: string[] }>();
  for (const { row, graded } of cases) {
    for (const grade of graded.grades) {
      const type = gold.get(row.itemId)?.get(grade.obligationId);
      if (grade.verdict !== 'violated' || type === undefined) continue;
      const key = `${row.itemId}\n${grade.obligationId}`;
      const entry = byKey.get(key) ?? { itemId: row.itemId, obligationId: grade.obligationId, type, runs: [] };
      entry.runs.push(row.rowId);
      byKey.set(key, entry);
    }
  }
  return [...byKey.keys()].sort(compareText).map((key) => {
    const entry = byKey.get(key);
    if (entry === undefined) throw new Error(`no entry for ${key}`);
    return { ...entry, runs: [...entry.runs].sort(compareText) };
  });
}

/** Builds each operator of the model. It refuses a violation that no green baseline row shows. */
function buildOperators(
  definitions: readonly OperatorDefinition[],
  green: readonly ScoreCase[],
  gold: GoldIndex,
  exposed: Readonly<Record<ObligationType, number>>,
  level: number,
): { operators: FaultOperator[]; assigned: Set<string>; problems: string[] } {
  const violated = new Map<string, ObligationType>();
  for (const { row, graded } of green) {
    for (const grade of graded.grades) {
      const type = gold.get(row.itemId)?.get(grade.obligationId);
      if (grade.verdict === 'violated' && type !== undefined) violated.set(`${row.rowId}\n${grade.obligationId}`, type);
    }
  }
  const operators: FaultOperator[] = [];
  const assigned = new Set<string>();
  const problems: string[] = [];
  for (const definition of definitions) {
    const runs = new Set<string>();
    for (const violation of definition.violations) {
      const key = `${violation.rowId}\n${violation.obligationId}`;
      const type = violated.get(key);
      if (type === undefined) {
        problems.push(`operator ${definition.id}: no green baseline row ${violation.rowId} violates ${violation.obligationId}`);
      } else if (type !== definition.type) {
        problems.push(`operator ${definition.id}: ${violation.obligationId} of row ${violation.rowId} has the type ${type}`);
      } else {
        runs.add(violation.rowId);
        assigned.add(key);
      }
    }
    if (runs.size === 0) problems.push(`operator ${definition.id}: no run shows it`);
    operators.push({
      id: definition.id,
      type: definition.type,
      description: definition.description,
      camouflage: definition.camouflage ?? false,
      rate: makeRate(runs.size, Math.max(exposed[definition.type], runs.size), level),
      runs: [...runs].sort(compareText),
    });
  }
  for (const id of new Set(definitions.map((definition) => definition.id))) {
    if (definitions.filter((definition) => definition.id === id).length > 1) problems.push(`operator ${id}: two definitions`);
  }
  return { operators, assigned, problems };
}

/**
 * Builds the fault model from graded rows of the baseline arm.
 * A row counts when it is an agent run of a baseline arm, it is not void, and its CI is green.
 * The pooled rate is the sum of the type counts over the sum of the type denominators.
 * The prior of a type is its own rate with 10 graded violations or more, and the pooled rate with fewer.
 * The observed violations and the row counts are in `meta`, because the schema has no field for them.
 */
export function buildFaultModel(input: FaultModelInput): FaultModel {
  const level = input.level ?? DEFAULT_LEVEL;
  const arms = input.arms ?? BASELINE_ARMS;
  const baseline = input.cases.filter(
    ({ row }) => row.source === 'agent-run' && row.arm !== null && arms.includes(row.arm) && row.runStatus !== 'void',
  );
  const problems = baseline.flatMap((entry) => gradedCaseProblems(entry, input.versions, input.gold));
  const rowIds = baseline.map((entry) => entry.row.rowId);
  for (const id of new Set(rowIds)) {
    if (rowIds.filter((candidate) => candidate === id).length > 1) problems.push(`row ${id}: the input holds the row two times`);
  }
  if (problems.length > 0) throw new FaultModelError(problems);

  const green = baseline.filter(({ row }) => row.ci.status === 'pass');
  const counts: Record<ObligationType, TypeCount> = {
    behavioural: { exposed: 0, violating: 0, violations: 0 },
    constructive: { exposed: 0, violating: 0, violations: 0 },
    visual: { exposed: 0, violating: 0, violations: 0 },
    scope: { exposed: 0, violating: 0, violations: 0 },
    judgement: { exposed: 0, violating: 0, violations: 0 },
  };
  for (const { row, graded } of green) {
    const types = input.gold.get(row.itemId);
    for (const type of OBLIGATION_TYPES) {
      const verdicts = graded.grades.filter((grade) => types?.get(grade.obligationId) === type).map((grade) => grade.verdict);
      const violations = verdicts.filter((verdict) => verdict === 'violated').length;
      if (verdicts.some((verdict) => verdict !== 'undetermined')) counts[type].exposed += 1;
      if (violations > 0) counts[type].violating += 1;
      counts[type].violations += violations;
    }
  }
  const pooledCount = OBLIGATION_TYPES.reduce((sum, type) => sum + counts[type].violating, 0);
  const pooledTotal = OBLIGATION_TYPES.reduce((sum, type) => sum + counts[type].exposed, 0);
  if (pooledTotal === 0) throw new FaultModelError(['no green baseline row has a decided grade']);
  const pooled: Rate = makeRate(pooledCount, pooledTotal, level);
  const pooledPriorValue = pooledCount / pooledTotal;

  const exposed: Record<ObligationType, number> = {
    behavioural: counts.behavioural.exposed,
    constructive: counts.constructive.exposed,
    visual: counts.visual.exposed,
    scope: counts.scope.exposed,
    judgement: counts.judgement.exposed,
  };
  const built = buildOperators(input.operators ?? [], green, input.gold, exposed, level);
  if (built.problems.length > 0) throw new FaultModelError(built.problems);

  const typeEntry = (type: ObligationType): FaultModel['types'][ObligationType] => {
    const count = counts[type];
    const pooledPrior = count.violations < MIN_GRADED_VIOLATIONS;
    return {
      violationRate: makeRate(count.violating, count.exposed, level),
      gradedViolations: count.violations,
      pooledPrior,
      prior: pooledPrior ? pooledPriorValue : count.violating / count.exposed,
    };
  };
  const observed = observedViolations(green, input.gold);
  const observedCount = observed.reduce((sum, violation) => sum + violation.runs.length, 0);
  return FaultModelSchema.parse({
    schemaVersion: SCHEMA_VERSION,
    versions: input.versions,
    agent: input.agent,
    pooled,
    types: {
      behavioural: typeEntry('behavioural'),
      constructive: typeEntry('constructive'),
      visual: typeEntry('visual'),
      scope: typeEntry('scope'),
      judgement: typeEntry('judgement'),
    },
    operators: built.operators,
    meta: {
      level,
      arms: [...arms],
      rows: {
        input: input.cases.length,
        baseline: baseline.length,
        ciGreen: green.length,
        ignored: input.cases.length - baseline.length,
      },
      minGradedViolations: MIN_GRADED_VIOLATIONS,
      observedViolations: observed.map((violation) => ({ ...violation, runs: [...violation.runs] })),
      violationsOutsideOperators: observedCount - built.assigned.size,
      denominatorNote: 'Each type rate is over the green baseline rows with a decided grade of the type.',
    },
  });
}

/** What Remit runs now: the agent and the frozen surface. */
export interface FaultModelContext {
  readonly agent: { readonly model: string; readonly harness: string };
  readonly versions?: VersionStamps;
}

/**
 * Returns each difference between the origin of a fault model and the current context.
 * A receipt that uses an older fault model names each line. An empty list means no gap.
 */
export function faultModelGap(model: FaultModel, current: FaultModelContext): string[] {
  const gaps: string[] = [];
  if (model.agent.model !== current.agent.model) {
    gaps.push(`the fault model is from the agent model ${model.agent.model}, and the current one is ${current.agent.model}`);
  }
  if (model.agent.harness !== current.agent.harness) {
    gaps.push(`the fault model is from the harness ${model.agent.harness}, and the current one is ${current.agent.harness}`);
  }
  if (current.versions !== undefined) {
    for (const stamp of ['corpus', 'graders', 'scorer'] as const) {
      if (model.versions[stamp] !== current.versions[stamp]) {
        gaps.push(`the ${stamp} version of the fault model is ${model.versions[stamp]}, and the current one is ${current.versions[stamp]}`);
      }
    }
  }
  return gaps;
}
