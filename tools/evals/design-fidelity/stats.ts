/**
 * The statistics of the design-fidelity benchmark.
 *
 * The module gives a Wilson interval for a rate and a paired difference by task and seed.
 * The interval of a paired difference comes from a bootstrap that resamples whole tasks.
 * Runs of one task are not independent, so a task is the unit of the resample.
 *
 * A seeded generator gives each random draw. No function here calls `Math.random`.
 * The same input with the same seed gives the same result.
 */
import type { Interval, Rate } from './schema.js';

/** The confidence level of an interval when the caller names none. */
export const DEFAULT_LEVEL = 0.95;

/** The number of bootstrap resamples when the caller names none. */
export const DEFAULT_RESAMPLES = 2000;

/** The method name of a Wilson interval, as an `Interval` records it. */
export const WILSON_METHOD = 'wilson';

/** The method name of a bootstrap interval that resamples tasks. */
export const CLUSTER_BOOTSTRAP_METHOD = 'cluster-bootstrap-percentile';

/** A deterministic generator of pseudo-random numbers. */
export interface Prng {
  /** Returns the next number, at least 0 and below 1. */
  next(): number;
  /** Returns the next integer, at least 0 and below `bound`. */
  int(bound: number): number;
}

/**
 * Makes a generator from an integer seed. The algorithm is mulberry32.
 * Two generators with the same seed give the same sequence.
 */
export function createPrng(seed: number): Prng {
  if (!Number.isInteger(seed)) throw new RangeError(`the seed ${String(seed)} is not an integer`);
  let state = seed >>> 0;
  const next = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = state;
    mixed = Math.imul(mixed ^ (mixed >>> 15), mixed | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
  const int = (bound: number): number => {
    if (!Number.isInteger(bound) || bound <= 0) throw new RangeError(`the bound ${String(bound)} is not a positive integer`);
    return Math.floor(next() * bound);
  };
  return { next, int };
}

/** Makes an integer seed from a label with the FNV-1a hash. A caller derives one seed for each comparison. */
export function seedFromString(label: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < label.length; index += 1) {
    hash ^= label.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

/** The coefficients of the rational approximation of the normal quantile by Acklam. */
const ACKLAM = {
  a: [-3.969683028665376e1, 2.209460984245205e2, -2.759285104469687e2, 1.38357751867269e2, -3.066479806614716e1, 2.506628277459239],
  b: [-5.447609879822406e1, 1.615858368580409e2, -1.556989798598866e2, 6.680131188771972e1, -1.328068155288572e1],
  c: [-7.784894002430293e-3, -3.223964580411365e-1, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783],
  d: [7.784695709041462e-3, 3.224671290700398e-1, 2.445134137142996, 3.754408661907416],
} as const;

/** Evaluates a polynomial by the rule of Horner. The first coefficient has the highest power. */
function horner(coefficients: readonly number[], x: number): number {
  let value = 0;
  for (const coefficient of coefficients) value = value * x + coefficient;
  return value;
}

/** Returns the quantile of the standard normal distribution for a probability between 0 and 1. */
export function normalQuantile(probability: number): number {
  if (!(probability > 0 && probability < 1)) {
    throw new RangeError(`the probability ${String(probability)} is not between 0 and 1`);
  }
  const lowTail = 0.02425;
  if (probability < lowTail) {
    const q = Math.sqrt(-2 * Math.log(probability));
    return horner(ACKLAM.c, q) / horner([...ACKLAM.d, 1], q);
  }
  if (probability > 1 - lowTail) {
    const q = Math.sqrt(-2 * Math.log(1 - probability));
    return -horner(ACKLAM.c, q) / horner([...ACKLAM.d, 1], q);
  }
  const q = probability - 0.5;
  const r = q * q;
  return (horner(ACKLAM.a, r) * q) / horner([...ACKLAM.b, 1], r);
}

/** Refuses a level that is not between 0 and 1. */
function assertLevel(level: number): void {
  if (!(level > 0 && level < 1)) throw new RangeError(`the level ${String(level)} is not between 0 and 1`);
}

/** Refuses a count and a total that are not integers with 0 <= count <= total. */
function assertCount(count: number, total: number): void {
  if (!Number.isInteger(count) || !Number.isInteger(total) || count < 0 || count > total) {
    throw new RangeError(`the count ${String(count)} of ${String(total)} is not a valid rate`);
  }
}

/**
 * Returns the two-sided Wilson score interval of a rate, or null when the total is 0.
 * The interval assumes independent rows. Runs of one task are not independent.
 */
export function wilsonInterval(count: number, total: number, level: number = DEFAULT_LEVEL): Interval | null {
  assertCount(count, total);
  assertLevel(level);
  if (total === 0) return null;
  const z = normalQuantile(1 - (1 - level) / 2);
  const z2 = z * z;
  const p = count / total;
  const denominator = 1 + z2 / total;
  const centre = (p + z2 / (2 * total)) / denominator;
  const half = (z * Math.sqrt((p * (1 - p)) / total + z2 / (4 * total * total))) / denominator;
  return {
    low: count === 0 ? 0 : Math.max(0, centre - half),
    high: count === total ? 1 : Math.min(1, centre + half),
    level,
    method: WILSON_METHOD,
  };
}

/** Makes a `Rate` with its Wilson interval. The rate and the interval are null when the total is 0. */
export function makeRate(count: number, total: number, level: number = DEFAULT_LEVEL): Rate {
  return {
    count,
    total,
    rate: total === 0 ? null : count / total,
    interval: wilsonInterval(count, total, level),
  };
}

/** Returns the mean of a list, or null for an empty list. */
export function mean(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  let sum = 0;
  for (const value of values) sum += value;
  return sum / values.length;
}

/** Returns the quantile of a sorted list with linear interpolation, or null for an empty list. */
export function quantileOfSorted(sorted: readonly number[], probability: number): number | null {
  if (sorted.length === 0) return null;
  if (!(probability >= 0 && probability <= 1)) {
    throw new RangeError(`the probability ${String(probability)} is not in the range 0 to 1`);
  }
  const position = (sorted.length - 1) * probability;
  const below = Math.floor(position);
  const above = Math.ceil(position);
  const low = sorted[below] ?? 0;
  const high = sorted[above] ?? low;
  return low + (high - low) * (position - below);
}

/** Returns the median of a list, or null for an empty list. */
export function median(values: readonly number[]): number | null {
  return quantileOfSorted([...values].sort((left, right) => left - right), 0.5);
}

/** The settings of a bootstrap. The seed is necessary, so no caller gets a hidden default. */
export interface BootstrapOptions {
  /** The integer seed of the generator. */
  readonly seed: number;
  /** The number of resamples. The default is `DEFAULT_RESAMPLES`. */
  readonly resamples?: number;
  /** The confidence level. The default is `DEFAULT_LEVEL`. */
  readonly level?: number;
}

/**
 * Returns the percentile interval of a statistic under a bootstrap that resamples clusters.
 * Each resample draws as many clusters as the input holds, with replacement.
 * The result is null with fewer than 2 clusters, because one cluster shows no spread.
 * A resample for which the statistic is null is left out.
 */
export function bootstrapClusters<T>(
  clusters: readonly T[],
  statistic: (sample: readonly T[]) => number | null,
  options: BootstrapOptions,
): Interval | null {
  const level = options.level ?? DEFAULT_LEVEL;
  const resamples = options.resamples ?? DEFAULT_RESAMPLES;
  assertLevel(level);
  if (!Number.isInteger(resamples) || resamples < 1) {
    throw new RangeError(`the resample count ${String(resamples)} is not a positive integer`);
  }
  const prng = createPrng(options.seed);
  if (clusters.length < 2) return null;
  const values: number[] = [];
  for (let round = 0; round < resamples; round += 1) {
    const sample: T[] = [];
    for (let draw = 0; draw < clusters.length; draw += 1) {
      const cluster = clusters[prng.int(clusters.length)];
      if (cluster !== undefined) sample.push(cluster);
    }
    const value = statistic(sample);
    if (value !== null) values.push(value);
  }
  values.sort((left, right) => left - right);
  const low = quantileOfSorted(values, (1 - level) / 2);
  const high = quantileOfSorted(values, 1 - (1 - level) / 2);
  if (low === null || high === null) return null;
  return { low, high, level, method: CLUSTER_BOOTSTRAP_METHOD };
}

/** One measured value of one run. The task and the seed name the run. */
export interface PairedObservation {
  /** The task of the run. It is the cluster of the bootstrap. */
  readonly task: string;
  /** The seed of the run. */
  readonly seed: number;
  /** The value of the metric. A rate uses 1 and 0. */
  readonly value: number;
}

/** The settings of a paired difference. */
export interface PairedDifferenceOptions extends BootstrapOptions {
  /** The statistic over the differences of the pairs. The default is `mean`. */
  readonly statistic?: 'mean' | 'median';
}

/** A paired difference between two arms. Each difference is the second arm minus the first arm. */
export interface PairedDifference {
  /** The statistic over the pairs, or null with no pair. */
  readonly estimate: number | null;
  /** The bootstrap interval, or null with fewer than 2 tasks. */
  readonly interval: Interval | null;
  /** The statistic that `estimate` holds. */
  readonly statistic: 'mean' | 'median';
  /** The number of pairs. */
  readonly pairs: number;
  /** The number of tasks with one pair or more. */
  readonly tasks: number;
  /** The mean of the first arm over the pairs, or null with no pair. */
  readonly meanA: number | null;
  /** The mean of the second arm over the pairs, or null with no pair. */
  readonly meanB: number | null;
  /** The keys of the runs of the first arm that have no partner. No estimate reads them. */
  readonly unpairedA: readonly string[];
  /** The keys of the runs of the second arm that have no partner. No estimate reads them. */
  readonly unpairedB: readonly string[];
  /** The seed of the bootstrap. */
  readonly seed: number;
  /** The number of resamples of the bootstrap. */
  readonly resamples: number;
}

/** Returns the key that names one run inside one arm. */
export function pairKey(task: string, seed: number): string {
  return `${task}#${String(seed)}`;
}

/** Indexes the runs of one arm by their key. It refuses two runs with one key. */
function indexObservations(arm: string, observations: readonly PairedObservation[]): Map<string, PairedObservation> {
  const index = new Map<string, PairedObservation>();
  for (const observation of observations) {
    const key = pairKey(observation.task, observation.seed);
    if (index.has(key)) throw new Error(`arm ${arm} has two runs with the task and seed ${key}`);
    if (!Number.isFinite(observation.value)) throw new Error(`arm ${arm} has a value that is not finite at ${key}`);
    index.set(key, observation);
  }
  return index;
}

/** Compares two strings by code unit, so the order does not depend on the locale. */
function compareText(left: string, right: string): number {
  if (left < right) return -1;
  return left > right ? 1 : 0;
}

/**
 * Returns the paired difference of two arms by task and seed, with a bootstrap over tasks.
 * A pair is two runs with the same task and the same seed, one from each arm.
 * A run with no partner is listed and left out of each number.
 * The result does not depend on the order of the input.
 */
export function pairedDifference(
  a: readonly PairedObservation[],
  b: readonly PairedObservation[],
  options: PairedDifferenceOptions,
): PairedDifference {
  const statistic = options.statistic ?? 'mean';
  const reduce = statistic === 'mean' ? mean : median;
  const indexA = indexObservations('A', a);
  const indexB = indexObservations('B', b);
  const keys = [...indexA.keys()].filter((key) => indexB.has(key)).sort(compareText);
  const byTask = new Map<string, number[]>();
  const valuesA: number[] = [];
  const valuesB: number[] = [];
  for (const key of keys) {
    const left = indexA.get(key);
    const right = indexB.get(key);
    if (left === undefined || right === undefined) continue;
    valuesA.push(left.value);
    valuesB.push(right.value);
    const differences = byTask.get(left.task) ?? [];
    differences.push(right.value - left.value);
    byTask.set(left.task, differences);
  }
  const clusters = [...byTask.keys()].sort(compareText).map((task) => byTask.get(task) ?? []);
  return {
    estimate: reduce(clusters.flat()),
    interval: bootstrapClusters(clusters, (sample) => reduce(sample.flat()), options),
    statistic,
    pairs: keys.length,
    tasks: clusters.length,
    meanA: mean(valuesA),
    meanB: mean(valuesB),
    unpairedA: [...indexA.keys()].filter((key) => !indexB.has(key)).sort(compareText),
    unpairedB: [...indexB.keys()].filter((key) => !indexA.has(key)).sort(compareText),
    seed: options.seed,
    resamples: options.resamples ?? DEFAULT_RESAMPLES,
  };
}
