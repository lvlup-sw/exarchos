import { describe, it, expect } from 'vitest';
import {
  JudgeCalibratedDataSchema,
  EventTypes,
} from '../../../../src/events/schemas.js';

describe('JudgeCalibratedDataSchema', () => {
  it('JudgeCalibratedDataSchema_ValidData_ParsesSuccessfully', () => {
    const validData = {
      skill: 'code-review',
      rubricName: 'correctness',
      split: 'validation',
      tpr: 0.92,
      tnr: 0.88,
      accuracy: 0.90,
      f1: 0.91,
      tp: 46, fp: 6, tn: 44, fn: 4,
      goldStandardVersion: 'abc123def456',
      rubricVersion: '1.2.0',
    };

    const parsed = JudgeCalibratedDataSchema.parse(validData);

    expect(parsed.skill).toBe('code-review');
    expect(parsed.rubricName).toBe('correctness');
    expect(parsed.split).toBe('validation');
    expect(parsed.tpr).toBe(0.92);
    expect(parsed.tnr).toBe(0.88);
    expect(parsed.accuracy).toBe(0.90);
    expect(parsed.f1).toBe(0.91);
    expect(parsed.goldStandardVersion).toBe('abc123def456');
    expect(parsed.rubricVersion).toBe('1.2.0');
  });

  it('JudgeCalibratedDataSchema_TestSplit_ParsesSuccessfully', () => {
    const validData = {
      skill: 'debugging',
      rubricName: 'root-cause',
      split: 'test',
      tpr: 0.85,
      tnr: 0.90,
      accuracy: 0.87,
      f1: 0.86,
      tp: 42, fp: 5, tn: 45, fn: 8,
      goldStandardVersion: 'deadbeef',
      rubricVersion: '2.0.0',
    };

    const parsed = JudgeCalibratedDataSchema.parse(validData);

    expect(parsed.split).toBe('test');
  });

  it('JudgeCalibratedDataSchema_MissingTPR_ThrowsValidationError', () => {
    const invalidData = {
      skill: 'code-review',
      rubricName: 'correctness',
      split: 'validation',
      tnr: 0.88,
      accuracy: 0.90,
      f1: 0.91,
      goldStandardVersion: 'abc123',
      rubricVersion: '1.0.0',
    };

    expect(() => JudgeCalibratedDataSchema.parse(invalidData)).toThrow();
  });

  it('JudgeCalibratedDataSchema_InvalidSplit_ThrowsValidationError', () => {
    const invalidData = {
      skill: 'code-review',
      rubricName: 'correctness',
      split: 'training',
      tpr: 0.92,
      tnr: 0.88,
      accuracy: 0.90,
      f1: 0.91,
      goldStandardVersion: 'abc123',
      rubricVersion: '1.0.0',
    };

    expect(() => JudgeCalibratedDataSchema.parse(invalidData)).toThrow();
  });
});

describe('EventTypes — eval.judge.calibrated', () => {
  it('EventTypes_IncludesJudgeCalibrated', () => {
    expect(EventTypes).toContain('eval.judge.calibrated');
  });
});
