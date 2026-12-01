/**
 * The tests of the statistics of the design-fidelity benchmark.
 *
 * They pin the seeded generator, the normal quantile and the Wilson interval to known values.
 * They show that the bootstrap of a paired difference resamples whole tasks and not single runs.
 * They show that no result depends on `Math.random` or on the order of the input.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

import { RateSchema } from '../../../tools/evals/design-fidelity/schema.js';
import {
  CLUSTER_BOOTSTRAP_METHOD,
  WILSON_METHOD,
  bootstrapClusters,
  createPrng,
  makeRate,
  mean,
  median,
  normalQuantile,
  pairKey,
  pairedDifference,
  quantileOfSorted,
  seedFromString,
  wilsonInterval,
  type PairedObservation,
} from '../../../tools/evals/design-fidelity/stats.js';

/** Makes the runs of one arm: each task has one run for each seed, with a value from `valueOf`. */
function arm(tasks: readonly string[], seeds: number, valueOf: (task: string, seed: number) => number): PairedObservation[] {
  const observations: PairedObservation[] = [];
  for (const task of tasks) {
    for (let seed = 0; seed < seeds; seed += 1) observations.push({ task, seed, value: valueOf(task, seed) });
  }
  return observations;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('createPrng', () => {
  it('gives the published mulberry32 sequence for the seed 42', () => {
    const prng = createPrng(42);
    expect([prng.next(), prng.next(), prng.next()]).toEqual([0.6011037519201636, 0.44829055899754167, 0.8524657934904099]);
  });

  it('gives the same sequence for the same seed and a different one for a different seed', () => {
    const first = createPrng(7);
    const second = createPrng(7);
    const other = createPrng(8);
    const draws = Array.from({ length: 20 }, () => first.next());
    expect(Array.from({ length: 20 }, () => second.next())).toEqual(draws);
    expect(Array.from({ length: 20 }, () => other.next())).not.toEqual(draws);
  });

  it('keeps each number at least 0 and below 1, and each integer below its bound', () => {
    const prng = createPrng(123);
    for (let draw = 0; draw < 2000; draw += 1) {
      const value = prng.next();
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
      const integer = prng.int(7);
      expect(Number.isInteger(integer)).toBe(true);
      expect(integer).toBeGreaterThanOrEqual(0);
      expect(integer).toBeLessThan(7);
    }
  });

  it('reaches each integer below a small bound', () => {
    const prng = createPrng(5);
    const seen = new Set(Array.from({ length: 500 }, () => prng.int(5)));
    expect([...seen].sort()).toEqual([0, 1, 2, 3, 4]);
  });

  it('refuses a seed or a bound that is not an integer', () => {
    expect(() => createPrng(1.5)).toThrow(RangeError);
    expect(() => createPrng(Number.NaN)).toThrow(RangeError);
    expect(() => createPrng(1).int(0)).toThrow(RangeError);
    expect(() => createPrng(1).int(2.5)).toThrow(RangeError);
  });

  it('makes one stable seed from a label', () => {
    expect(seedFromString('abc')).toBe(440920331);
    expect(seedFromString('abc')).toBe(seedFromString('abc'));
    expect(seedFromString('abd')).not.toBe(seedFromString('abc'));
  });
});

describe('normalQuantile', () => {
  it('matches the known quantiles of the standard normal distribution', () => {
    expect(normalQuantile(0.5)).toBe(0);
    expect(normalQuantile(0.975)).toBeCloseTo(1.959964, 6);
    expect(normalQuantile(0.95)).toBeCloseTo(1.644854, 6);
    expect(normalQuantile(0.001)).toBeCloseTo(-3.090232, 6);
  });

  it('is symmetric about one half', () => {
    for (const probability of [0.0005, 0.01, 0.2, 0.4]) {
      expect(normalQuantile(1 - probability)).toBeCloseTo(-normalQuantile(probability), 8);
    }
  });

  it('refuses a probability outside the open range from 0 to 1', () => {
    for (const probability of [0, 1, -0.1, 1.1, Number.NaN]) {
      expect(() => normalQuantile(probability)).toThrow(RangeError);
    }
  });
});

describe('wilsonInterval', () => {
  it('matches the known interval of 5 of 10 at 95%', () => {
    const interval = wilsonInterval(5, 10);
    expect(interval?.low).toBeCloseTo(0.236593, 6);
    expect(interval?.high).toBeCloseTo(0.763407, 6);
    expect(interval?.level).toBe(0.95);
    expect(interval?.method).toBe(WILSON_METHOD);
  });

  it('gives a low end of exactly 0 for no event and a high end of exactly 1 for all events', () => {
    const none = wilsonInterval(0, 59);
    expect(none?.low).toBe(0);
    expect(none?.high).toBeCloseTo(0.061129, 6);
    const all = wilsonInterval(10, 10);
    expect(all?.high).toBe(1);
    expect(all?.low).toBeCloseTo(0.722467, 6);
  });

  it('uses the level that the caller names', () => {
    const interval = wilsonInterval(36, 120, 0.9);
    expect(interval?.low).toBeCloseTo(0.236221, 6);
    expect(interval?.high).toBeCloseTo(0.372599, 6);
    expect(interval?.level).toBe(0.9);
  });

  it('gives null for a total of 0', () => {
    expect(wilsonInterval(0, 0)).toBeNull();
  });

  it('refuses a count above the total, a fraction, and a level outside the open range', () => {
    expect(() => wilsonInterval(3, 2)).toThrow(RangeError);
    expect(() => wilsonInterval(-1, 2)).toThrow(RangeError);
    expect(() => wilsonInterval(1.5, 2)).toThrow(RangeError);
    expect(() => wilsonInterval(1, 2, 1)).toThrow(RangeError);
    expect(() => wilsonInterval(1, 2, 0)).toThrow(RangeError);
  });

  it('holds the rate, stays inside the range 0 to 1, and gets narrower with a larger total', () => {
    const prng = createPrng(2026);
    for (let round = 0; round < 500; round += 1) {
      const total = 1 + prng.int(400);
      const count = prng.int(total + 1);
      const interval = wilsonInterval(count, total);
      const larger = wilsonInterval(count * 4, total * 4);
      if (interval === null || larger === null) throw new Error('no interval for a positive total');
      expect(interval.low).toBeGreaterThanOrEqual(0);
      expect(interval.high).toBeLessThanOrEqual(1);
      expect(interval.low).toBeLessThanOrEqual(count / total);
      expect(interval.high).toBeGreaterThanOrEqual(count / total);
      expect(larger.high - larger.low).toBeLessThan(interval.high - interval.low);
    }
  });
});

describe('makeRate', () => {
  it('makes a rate that the schema accepts, with a Wilson interval', () => {
    const rate = RateSchema.parse(makeRate(3, 12));
    expect(rate.rate).toBe(0.25);
    expect(rate.interval?.method).toBe(WILSON_METHOD);
  });

  it('gives a null rate and a null interval for a total of 0', () => {
    expect(RateSchema.parse(makeRate(0, 0))).toEqual({ count: 0, total: 0, rate: null, interval: null });
  });
});

describe('mean, median and quantileOfSorted', () => {
  it('gives null for an empty list', () => {
    expect(mean([])).toBeNull();
    expect(median([])).toBeNull();
    expect(quantileOfSorted([], 0.5)).toBeNull();
  });

  it('gives the middle value, or the mean of the two middle values', () => {
    expect(median([5, 1, 3])).toBe(3);
    expect(median([4, 1, 3, 2])).toBe(2.5);
    expect(mean([1, 2, 6])).toBe(3);
  });

  it('interpolates between two neighbours', () => {
    expect(quantileOfSorted([0, 10], 0.25)).toBe(2.5);
    expect(quantileOfSorted([1, 2, 3], 0)).toBe(1);
    expect(quantileOfSorted([1, 2, 3], 1)).toBe(3);
  });

  it('does not change the list that it reads', () => {
    const values = [3, 1, 2];
    median(values);
    expect(values).toEqual([3, 1, 2]);
  });
});

describe('pairedDifference', () => {
  it('gives the mean of the second arm minus the first arm over the pairs', () => {
    const a = arm(['t1', 't2', 't3'], 2, () => 0);
    const b = arm(['t1', 't2', 't3'], 2, (task) => (task === 't1' ? 1 : 0));
    const difference = pairedDifference(a, b, { seed: 1, resamples: 200 });
    expect(difference.estimate).toBeCloseTo(1 / 3, 12);
    expect(difference.pairs).toBe(6);
    expect(difference.tasks).toBe(3);
    expect(difference.meanA).toBe(0);
    expect(difference.meanB).toBeCloseTo(1 / 3, 12);
    expect(difference.statistic).toBe('mean');
    expect(difference.interval?.method).toBe(CLUSTER_BOOTSTRAP_METHOD);
  });

  /**
   * Each run of the first task differs by 1 and each run of the second task by 0.
   * A resample of tasks gives a mean of 0, 0.5 or 1, so its 95% interval is the range 0 to 1.
   * A resample of the 100 single runs gives an interval near 0.4 to 0.6.
   */
  it('resamples whole tasks, so the runs of one task move together', () => {
    const a = arm(['t1', 't2'], 50, () => 0);
    const b = arm(['t1', 't2'], 50, (task) => (task === 't1' ? 1 : 0));
    const difference = pairedDifference(a, b, { seed: 7, resamples: 500 });
    expect(difference.estimate).toBe(0.5);
    expect(difference.interval?.low).toBe(0);
    expect(difference.interval?.high).toBe(1);
  });

  it('gives the same result for the same seed and never calls Math.random', () => {
    const random = vi.spyOn(Math, 'random');
    const prng = createPrng(99);
    const a = arm(['t1', 't2', 't3', 't4', 't5'], 4, () => prng.next());
    const b = arm(['t1', 't2', 't3', 't4', 't5'], 4, () => prng.next());
    const first = pairedDifference(a, b, { seed: 31, resamples: 300 });
    const second = pairedDifference(a, b, { seed: 31, resamples: 300 });
    const other = pairedDifference(a, b, { seed: 32, resamples: 300 });
    expect(second).toEqual(first);
    expect(other.estimate).toBe(first.estimate);
    expect(other.interval).not.toEqual(first.interval);
    expect(random).not.toHaveBeenCalled();
  });

  it('does not depend on the order of the input', () => {
    const prng = createPrng(4);
    const a = arm(['t1', 't2', 't3', 't4'], 3, () => prng.int(2));
    const b = arm(['t1', 't2', 't3', 't4'], 3, () => prng.int(2));
    const forward = pairedDifference(a, b, { seed: 11, resamples: 300 });
    const backward = pairedDifference([...a].reverse(), [...b].reverse(), { seed: 11, resamples: 300 });
    expect(backward).toEqual(forward);
  });

  it('holds the estimate inside the interval for runs with noise', () => {
    const prng = createPrng(17);
    const tasks = Array.from({ length: 30 }, (_, index) => `task-${String(index)}`);
    const a = arm(tasks, 3, () => (prng.next() < 0.3 ? 1 : 0));
    const b = arm(tasks, 3, () => (prng.next() < 0.15 ? 1 : 0));
    const difference = pairedDifference(a, b, { seed: 3, resamples: 1000 });
    if (difference.estimate === null || difference.interval === null) throw new Error('no estimate for 90 pairs');
    expect(difference.interval.low).toBeLessThanOrEqual(difference.estimate);
    expect(difference.interval.high).toBeGreaterThanOrEqual(difference.estimate);
    expect(difference.interval.high - difference.interval.low).toBeGreaterThan(0);
  });

  it('lists each run with no partner and leaves it out of each number', () => {
    const a = [...arm(['t1', 't2'], 2, () => 0), { task: 't9', seed: 0, value: 100 }];
    const b = [...arm(['t1', 't2'], 2, () => 1), { task: 't1', seed: 5, value: 100 }];
    const difference = pairedDifference(a, b, { seed: 1, resamples: 100 });
    expect(difference.estimate).toBe(1);
    expect(difference.pairs).toBe(4);
    expect(difference.unpairedA).toEqual([pairKey('t9', 0)]);
    expect(difference.unpairedB).toEqual([pairKey('t1', 5)]);
  });

  it('gives the median of the differences when the caller asks for it', () => {
    const a = arm(['t1', 't2', 't3'], 1, () => 0);
    const b = arm(['t1', 't2', 't3'], 1, (task) => new Map([['t1', 1], ['t2', 2], ['t3', 90]]).get(task) ?? 0);
    const difference = pairedDifference(a, b, { seed: 1, resamples: 100, statistic: 'median' });
    expect(difference.estimate).toBe(2);
    expect(difference.statistic).toBe('median');
  });

  it('gives no interval with fewer than 2 tasks, and no estimate with no pair', () => {
    const one = pairedDifference(arm(['t1'], 5, () => 0), arm(['t1'], 5, () => 1), { seed: 1 });
    expect(one.estimate).toBe(1);
    expect(one.interval).toBeNull();
    const none = pairedDifference(arm(['t1'], 1, () => 0), arm(['t2'], 1, () => 1), { seed: 1 });
    expect(none.estimate).toBeNull();
    expect(none.interval).toBeNull();
    expect(none.pairs).toBe(0);
  });

  it('refuses two runs with one task and seed, a value that is not finite, and a bad seed', () => {
    const twice = [...arm(['t1'], 1, () => 0), ...arm(['t1'], 1, () => 1)];
    expect(() => pairedDifference(twice, arm(['t1'], 1, () => 0), { seed: 1 })).toThrow(/two runs/);
    expect(() => pairedDifference(arm(['t1'], 1, () => Number.NaN), arm(['t1'], 1, () => 0), { seed: 1 })).toThrow(/not finite/);
    expect(() => pairedDifference(arm(['t1'], 1, () => 0), arm(['t1'], 1, () => 0), { seed: 0.5 })).toThrow(RangeError);
  });
});

describe('bootstrapClusters', () => {
  it('leaves out a resample for which the statistic is null', () => {
    const interval = bootstrapClusters([1, 2, 3], (sample) => (sample.includes(3) ? null : mean(sample)), { seed: 5, resamples: 400 });
    if (interval === null) throw new Error('no interval for three clusters');
    expect(interval.low).toBeGreaterThanOrEqual(1);
    expect(interval.high).toBeLessThanOrEqual(2);
  });

  it('refuses a resample count that is not a positive integer and a level outside the open range', () => {
    expect(() => bootstrapClusters([1, 2], () => 0, { seed: 1, resamples: 0 })).toThrow(RangeError);
    expect(() => bootstrapClusters([1, 2], () => 0, { seed: 1, level: 1 })).toThrow(RangeError);
  });
});
