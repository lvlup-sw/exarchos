// Packaged action and CLI proof: the pure coverage engine and its gap check.
//
// This module derives the coverage denominators from the live registries. It counts the covered
// items of each dimension against an exercise ledger, and compares the gaps with a list of accepted
// gaps. The process test spawns the shipped binary and drives real CLI calls to produce the
// ledger. This module does no spawning and no I/O, so the unit test and the process test share it.
//
// Each denominator comes from an authoritative source at call time. Thus an action that is
// registered but never exercised through the compiled process is a new gap, and the check fails.
//
// It lives under `__tests__/` because it is test infrastructure, not a production import target.
// `tools/audit/gates/check-module-intent.mjs` treats `__tests__/` as test scope.

import {
  TOOL_REGISTRY,
  type CompositeTool,
} from '../../../../../src/registry.js';
import {
  FAILURE_LAYERS,
  STABLE_ERROR_REGISTRY,
  exitCodeForError,
  type FailureLayer,
  type ContractExitCode,
} from '../../../../../src/contract/error-families.js';
import { EFFECT_OWNERSHIP } from '../../../../../src/architecture/effect-ledger.js';

/** The six coverage dimensions the packaged proof measures. */
export const COVERAGE_DIMENSIONS = [
  'actions',
  'presentationAliases',
  'hostCommands',
  'errorFamilies',
  'effectFamilies',
  'cancellationPaths',
] as const;

export type CoverageDimension = (typeof COVERAGE_DIMENSIONS)[number];

/** A per-dimension set of item identifiers (denominator OR exercised subset). */
export type DimensionSets = Readonly<Record<CoverageDimension, readonly string[]>>;

const byString = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
const sortedUnique = (values: readonly string[]): string[] =>
  [...new Set(values)].sort(byString);

/** The CLI command name of a tool group. It is the alias of the group, or else the group name without a `remit_` prefix. */
export function toolCliName(tool: CompositeTool): string {
  return tool.cli?.alias ?? tool.name.replace(/^remit_/, '');
}

/**
 * One action's CLI coordinates, derived from the live registry. `actionCliName`
 * is the exact subcommand the compiled binary registers (`cli.alias ?? name`),
 * so the driver can invoke `<toolCliName> <actionCliName>` without guessing.
 */
export interface PackagedActionPlan {
  readonly actionId: string;
  readonly toolName: string;
  readonly toolCliName: string;
  readonly actionCliName: string;
  /** The presentation alias, when the action declares one (else `null`). */
  readonly alias: string | null;
  /** The top-level promotion name, when the action declares one (else `null`). */
  readonly topLevel: string | null;
  readonly cancellable: boolean;
}

/**
 * Derive the per-action CLI plan from the live registry. This is the single
 * source both the denominators and the compiled-process driver read from, so
 * the two can never drift.
 */
export function derivePackagedCliPlan(
  registry: readonly CompositeTool[] = TOOL_REGISTRY,
): readonly PackagedActionPlan[] {
  const toolCliByName = new Map<string, string>();
  for (const tool of registry) toolCliByName.set(tool.name, toolCliName(tool));

  const plan = registry.flatMap((tool): PackagedActionPlan[] => {
    const cliName = toolCliByName.get(tool.name) ?? tool.name.replace(/^remit_/, '');
    return tool.actions.map((action) => ({
      actionId: action.name,
      toolName: tool.name,
      toolCliName: cliName,
      actionCliName: action.cli?.alias ?? action.name,
      alias: action.cli?.alias ?? null,
      topLevel: action.cli?.topLevel ?? null,
      cancellable: action.longRunning === true,
    }));
  });
  return [...plan].sort((x, y) => byString(x.actionId, y.actionId));
}

/** A stable identifier for a presentation alias (`<actionId>::<alias>`). */
export function aliasId(actionId: string, alias: string): string {
  return `${actionId}::${alias}`;
}

/** The distinct effect classes declared in the effect-ownership ledger. */
export function deriveEffectFamilies(): string[] {
  return sortedUnique(EFFECT_OWNERSHIP.map((r) => r.effectClass));
}

/**
 * Derives the denominator of every dimension from the live registries. The sources are the
 * compiled action set, the CLI aliases, the host commands, `FAILURE_LAYERS`, the effect classes of
 * `EFFECT_OWNERSHIP`, and the cancellable actions. A synthetic registry with an extra action
 * grows the denominator. This proves that coverage follows the live surface, not a frozen list.
 */
export function derivePackagedDenominators(
  registry: readonly CompositeTool[] = TOOL_REGISTRY,
): DimensionSets {
  const plan = derivePackagedCliPlan(registry);

  const actions = sortedUnique(plan.map((p) => p.actionId));

  const presentationAliases = sortedUnique(
    plan.filter((p) => p.alias !== null).map((p) => aliasId(p.actionId, p.alias as string)),
  );

  const hostCommands = sortedUnique([
    ...registry.map((t) => toolCliName(t)),
    ...plan.filter((p) => p.topLevel !== null).map((p) => p.topLevel as string),
  ]);

  const errorFamilies = sortedUnique([...FAILURE_LAYERS]);

  const effectFamilies = deriveEffectFamilies();

  const cancellationPaths = sortedUnique(
    plan.filter((p) => p.cancellable).map((p) => p.actionId),
  );

  return {
    actions,
    presentationAliases,
    hostCommands,
    errorFamilies,
    effectFamilies,
    cancellationPaths,
  };
}

/**
 * Maps an observed error code to its failure layer. A code in the stable registry uses its
 * declared layer. An unregistered code maps to `handler`, the same fallback that
 * `exitCodeForError` uses, so the family and the exit code agree.
 */
export function classifyErrorLayer(code: string): FailureLayer {
  if (code in STABLE_ERROR_REGISTRY) {
    return STABLE_ERROR_REGISTRY[code as keyof typeof STABLE_ERROR_REGISTRY].layer;
  }
  return 'handler';
}

/** The stable CLI exit code a compiled process MUST emit for an error code. */
export function expectedExitForCode(code: string | undefined): ContractExitCode {
  return exitCodeForError(code);
}

export interface DimensionCoverage {
  readonly dimension: CoverageDimension;
  readonly total: number;
  readonly covered: number;
  /** covered / total, in [0,1]. The value is `1` when the denominator is empty. */
  readonly ratio: number;
  /** Denominator items with no exercise evidence, sorted. */
  readonly missing: readonly string[];
  /** Every denominator item, sorted. */
  readonly items: readonly string[];
}

export interface CoverageReport {
  readonly dimensions: readonly DimensionCoverage[];
}

/**
 * Intersect the exercise ledger with the live denominators to compute per-
 * dimension coverage. Ledger items that are NOT in the denominator are ignored
 * (an exercised item can only count toward a registered denominator), so a
 * stale ledger entry can never inflate coverage past 100%.
 */
export function computeCoverage(
  denominators: DimensionSets,
  exercised: DimensionSets,
): CoverageReport {
  const dimensions = COVERAGE_DIMENSIONS.map((dimension): DimensionCoverage => {
    const denom = denominators[dimension];
    const exercisedSet = new Set(exercised[dimension]);
    const missing = denom.filter((item) => !exercisedSet.has(item)).sort(byString);
    const covered = denom.length - missing.length;
    const total = denom.length;
    return {
      dimension,
      total,
      covered,
      ratio: total === 0 ? 1 : covered / total,
      missing,
      items: [...denom].sort(byString),
    };
  });
  return { dimensions };
}

/** Look up one dimension's coverage in a report. */
export function coverageFor(
  report: CoverageReport,
  dimension: CoverageDimension,
): DimensionCoverage {
  const found = report.dimensions.find((d) => d.dimension === dimension);
  if (found === undefined) {
    throw new Error(`coverage report is missing dimension '${dimension}'`);
  }
  return found;
}

/** The items of each dimension that the compiled process does not exercise, by accepted decision. */
export type AcceptedGaps = Readonly<Partial<Record<CoverageDimension, readonly string[]>>>;

export type GapProblemKind = 'new-gap' | 'unknown-gap';

export interface GapProblem {
  readonly dimension: CoverageDimension;
  readonly kind: GapProblemKind;
  readonly detail: string;
}

export interface GapCheckResult {
  readonly ok: boolean;
  readonly problems: readonly GapProblem[];
}

/**
 * Compares a fresh coverage report with the accepted gaps. It reports two kinds of problem.
 * A `new-gap` is an uncovered denominator item that is not an accepted gap.
 * An `unknown-gap` is an accepted gap that is not a denominator item, so the list names nothing live.
 * The check reads no count, so a change to the size of a denominator alone does not fail it.
 */
export function checkAcceptedGaps(report: CoverageReport, accepted: AcceptedGaps): GapCheckResult {
  const problems: GapProblem[] = [];
  for (const current of report.dimensions) {
    const acceptedItems = accepted[current.dimension] ?? [];
    const acceptedSet = new Set(acceptedItems);
    const newGaps = current.missing.filter((item) => !acceptedSet.has(item));
    if (newGaps.length > 0) {
      problems.push({
        dimension: current.dimension,
        kind: 'new-gap',
        detail: `uncovered ${current.dimension} items that are not accepted gaps: ${newGaps.join(', ')}`,
      });
    }
    const denominator = new Set(current.items);
    const unknown = acceptedItems.filter((item) => !denominator.has(item));
    if (unknown.length > 0) {
      problems.push({
        dimension: current.dimension,
        kind: 'unknown-gap',
        detail: `accepted ${current.dimension} gaps that are not denominator items: ${unknown.join(', ')}`,
      });
    }
  }
  return { ok: problems.length === 0, problems };
}
