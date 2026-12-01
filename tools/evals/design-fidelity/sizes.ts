/**
 * The planning statistics of the design-fidelity benchmark.
 *
 * The module gives the correlation of a value inside the runs of one task, and the design
 * effect of seeds. It gives the number of runs that a comparison of two rates needs.
 * It gives the lowest rate that a given number of runs can tell from a base rate.
 * It also gives the upper bound of a rate with no event, and the number of rows that show a
 * rate above a bound.
 *
 * Each formula reads runs as independent. The design effect corrects a count for runs of one task.
 */
import { DEFAULT_LEVEL, normalQuantile, wilsonInterval } from './stats.js';

/** The error rate of a test when the caller names none. */
export const DEFAULT_ALPHA = 0.05;

/** The power of a test when the caller names none. */
export const DEFAULT_POWER = 0.8;

/** The largest row count that `rowsToShowAbove` tries. */
export const MAX_ROWS_TO_SHOW = 100_000;

/** The settings of a test of two rates. */
export interface TestOptions {
  /** The error rate of the test. The default is `DEFAULT_ALPHA`. */
  readonly alpha?: number;
  /** The power of the test. The default is `DEFAULT_POWER`. */
  readonly power?: number;
  /** The number of sides of the test. The default is 2. */
  readonly sides?: 1 | 2;
}

/** Refuses a number that is not a rate. */
function assertRate(name: string, value: number): void {
  if (!(value >= 0 && value <= 1)) throw new RangeError(`the ${name} ${String(value)} is not a rate between 0 and 1`);
}

/** Returns the sum of a list. */
function sum(values: readonly number[]): number {
  return values.reduce((left, right) => left + right, 0);
}

/**
 * Returns the intraclass correlation of a value inside its groups, from a one-way analysis of variance.
 * A group holds the runs of one task. The result is 1 when each group is constant and the groups differ.
 * It is null with fewer than 2 groups, with a group of fewer than 2 values, and when each value is equal.
 */
export function intraclassCorrelation(groups: readonly (readonly number[])[]): number | null {
  if (groups.length < 2 || groups.some((group) => group.length < 2)) return null;
  const total = sum(groups.map((group) => group.length));
  const grand = sum(groups.map(sum)) / total;
  const between = sum(groups.map((group) => group.length * (sum(group) / group.length - grand) ** 2)) / (groups.length - 1);
  const within = sum(groups.map((group) => sum(group.map((value) => (value - sum(group) / group.length) ** 2)))) / (total - groups.length);
  const size = (total - sum(groups.map((group) => group.length ** 2)) / total) / (groups.length - 1);
  const denominator = between + (size - 1) * within;
  if (denominator === 0) return null;
  return (between - within) / denominator;
}

/** Returns the design effect of `seeds` runs for each task with the correlation `rho` inside a task. */
export function designEffect(seeds: number, rho: number): number {
  if (!Number.isInteger(seeds) || seeds < 1) throw new RangeError(`the seed count ${String(seeds)} is not a positive integer`);
  if (!(rho >= -1 && rho <= 1)) throw new RangeError(`the correlation ${String(rho)} is not between -1 and 1`);
  return 1 + (seeds - 1) * rho;
}

/**
 * Returns the number of independent runs that each arm needs to tell the rate `from` from the rate `to`.
 * The formula is the normal approximation for two independent rates, with a pooled rate under no difference.
 * It throws when the two rates are equal.
 */
export function runsForDifference(from: number, to: number, options: TestOptions = {}): number {
  assertRate('rate', from);
  assertRate('rate', to);
  if (from === to) throw new RangeError('the two rates are equal, so no number of runs shows a difference');
  const alpha = options.alpha ?? DEFAULT_ALPHA;
  const power = options.power ?? DEFAULT_POWER;
  const zAlpha = normalQuantile(1 - alpha / (options.sides ?? 2));
  const zPower = normalQuantile(power);
  const pooled = (from + to) / 2;
  const spread = zAlpha * Math.sqrt(2 * pooled * (1 - pooled)) + zPower * Math.sqrt(from * (1 - from) + to * (1 - to));
  return Math.ceil(spread ** 2 / (from - to) ** 2);
}

/**
 * Returns the highest rate below `from` that `runs` independent runs for each arm can tell from `from`.
 * The result is null when the rate 0 needs more runs, and when `from` is 0.
 * The search stops at a step of one part in a million.
 */
export function detectableRate(from: number, runs: number, options: TestOptions = {}): number | null {
  assertRate('rate', from);
  if (from === 0 || runs < 1 || runsForDifference(from, 0, options) > runs) return null;
  let low = 0;
  let high = from;
  while (high - low > 1e-6) {
    const middle = (low + high) / 2;
    if (runsForDifference(from, middle, options) <= runs) low = middle;
    else high = middle;
  }
  return low;
}

/**
 * Returns the exact upper bound of a rate that showed no event in `total` independent rows.
 * The result is null when the total is 0.
 */
export function zeroEventBound(total: number, level: number = DEFAULT_LEVEL): number | null {
  if (!Number.isInteger(total) || total < 0) throw new RangeError(`the total ${String(total)} is not a count`);
  if (!(level > 0 && level < 1)) throw new RangeError(`the level ${String(level)} is not between 0 and 1`);
  return total === 0 ? null : 1 - (1 - level) ** (1 / total);
}

/**
 * Returns the smallest number of rows whose Wilson interval lies above `bound` at the observed rate `observed`.
 * The count of events is the observed rate times the rows, rounded down.
 * The result is null when no number of rows up to `MAX_ROWS_TO_SHOW` does it.
 */
export function rowsToShowAbove(observed: number, bound: number, level: number = DEFAULT_LEVEL): number | null {
  assertRate('observed rate', observed);
  assertRate('bound', bound);
  if (observed <= bound) return null;
  for (let rows = 1; rows <= MAX_ROWS_TO_SHOW; rows += 1) {
    const interval = wilsonInterval(Math.floor(observed * rows + 1e-9), rows, level);
    if (interval !== null && interval.low > bound) return rows;
  }
  return null;
}
