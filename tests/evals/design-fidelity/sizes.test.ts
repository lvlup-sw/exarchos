/**
 * Tests of the planning statistics of the design-fidelity benchmark.
 *
 * Each expected number is computed by hand or comes from the design record.
 * The design record gives about 120 runs for a fall from 30% to 15%, and about 95 with one side.
 * It gives 59 rows with no event for a bound of 5%, and 29 rows for a bound of 10%.
 */
import { describe, expect, it } from 'vitest';

import {
  DEFAULT_ALPHA,
  DEFAULT_POWER,
  designEffect,
  detectableRate,
  intraclassCorrelation,
  rowsToShowAbove,
  runsForDifference,
  zeroEventBound,
} from '../../../tools/evals/design-fidelity/sizes.js';

describe('intraclassCorrelation', () => {
  it('is 1 when each task is constant and the tasks differ', () => {
    expect(intraclassCorrelation([[1, 1, 1], [0, 0, 0], [0, 0, 0]])).toBe(1);
  });

  it('is -1 when each task holds the same mix of two values', () => {
    expect(intraclassCorrelation([[1, 0], [1, 0]])).toBe(-1);
  });

  it('is between 0 and 1 when the tasks differ and one task is mixed', () => {
    const rho = intraclassCorrelation([[1, 1, 0], [0, 0, 0], [0, 0, 0], [1, 1, 1]]);
    expect(rho).not.toBeNull();
    expect(rho ?? 0).toBeGreaterThan(0.5);
    expect(rho ?? 1).toBeLessThan(1);
  });

  it('is null when each value is equal, with one task, and with a task of one run', () => {
    expect(intraclassCorrelation([[0, 0, 0], [0, 0, 0]])).toBeNull();
    expect(intraclassCorrelation([[1, 0, 1]])).toBeNull();
    expect(intraclassCorrelation([[1], [0]])).toBeNull();
  });
});

describe('designEffect', () => {
  it('is 1 plus the other seeds of a task times the correlation', () => {
    expect(designEffect(3, 1)).toBe(3);
    expect(designEffect(3, 0)).toBe(1);
    expect(designEffect(3, 0.5)).toBe(2);
    expect(designEffect(1, 0.7)).toBe(1);
  });

  it('refuses a seed count below 1 and a correlation outside -1 to 1', () => {
    expect(() => designEffect(0, 0.5)).toThrow(RangeError);
    expect(() => designEffect(3, 1.5)).toThrow(RangeError);
  });
});

describe('runsForDifference', () => {
  it('gives the sizes of the design record for a fall from 30% to 15%', () => {
    expect(DEFAULT_ALPHA).toBe(0.05);
    expect(DEFAULT_POWER).toBe(0.8);
    expect(runsForDifference(0.3, 0.15)).toBe(121);
    expect(runsForDifference(0.3, 0.15, { sides: 1 })).toBe(95);
  });

  it('does not depend on the order of the two rates', () => {
    expect(runsForDifference(0.15, 0.3)).toBe(runsForDifference(0.3, 0.15));
  });

  it('needs more runs for a smaller difference and for more power', () => {
    expect(runsForDifference(0.1, 0.05)).toBe(435);
    expect(runsForDifference(0.1, 0.05, { power: 0.9 })).toBeGreaterThan(435);
  });

  it('refuses two equal rates and a number that is no rate', () => {
    expect(() => runsForDifference(0.2, 0.2)).toThrow(RangeError);
    expect(() => runsForDifference(1.2, 0.2)).toThrow(RangeError);
  });
});

describe('detectableRate', () => {
  it('is the rate that the given number of runs just tells from the base rate', () => {
    const rate = detectableRate(0.3, 121);
    expect(rate).not.toBeNull();
    expect(rate ?? 0).toBeCloseTo(0.15, 2);
    expect(runsForDifference(0.3, rate ?? 0)).toBeLessThanOrEqual(121);
  });

  it('is null when the rate 0 needs more runs than the arm has', () => {
    expect(runsForDifference(0.1, 0)).toBe(74);
    expect(detectableRate(0.1, 73)).toBeNull();
    expect(detectableRate(0.1, 74)).not.toBeNull();
    expect(detectableRate(0.3, 16)).toBeNull();
  });

  it('is null for a base rate of 0, because no drop from 0 exists', () => {
    expect(detectableRate(0, 1000)).toBeNull();
  });
});

describe('zeroEventBound', () => {
  it('gives the bounds of the design record for 59 rows and for 29 rows', () => {
    expect(zeroEventBound(59) ?? 1).toBeLessThan(0.05);
    expect(zeroEventBound(58) ?? 0).toBeGreaterThan(0.05);
    expect(zeroEventBound(29) ?? 1).toBeLessThan(0.1);
    expect(zeroEventBound(28) ?? 0).toBeGreaterThan(0.1);
  });

  it('is null with no row, and it refuses a total that is no count', () => {
    expect(zeroEventBound(0)).toBeNull();
    expect(() => zeroEventBound(-1)).toThrow(RangeError);
  });
});

describe('rowsToShowAbove', () => {
  it('gives the smallest number of rows whose interval lies above the bound', () => {
    expect(rowsToShowAbove(1, 0.5)).toBe(4);
    expect(rowsToShowAbove(0.8, 0.5)).toBe(14);
  });

  it('is null when the observed rate is not above the bound', () => {
    expect(rowsToShowAbove(0.5, 0.5)).toBeNull();
    expect(rowsToShowAbove(0.4, 0.5)).toBeNull();
  });
});
