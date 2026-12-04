/**
 * The typed decisions of a plan: the reader keeps each entry, and the plan check names each entry that it refuses.
 * @oracle-sources: ../../../../src/workflow/design-record/validate.ts, authored plans and literal expected findings in this file
 */
import { describe, expect, it } from 'vitest';
import { readDesignRecord } from '../../../../src/workflow/design-record/read.js';
import type { DesignRecordSnapshot } from '../../../../src/workflow/design-record/schema.js';
import { validateDesignRecord } from '../../../../src/workflow/design-record/validate.js';
import {
  evaluatePlanCoverage, evaluatePlanProvenance, evaluatePlanTraceability,
} from '../../../../src/workflow/design-record/plan-checks.js';

const task = {
  id: 'T-01', title: 'Build the import', implements: ['DR-1'], blockedBy: [], files: ['src/import.ts'],
  testFiles: [], riskTier: 'low', boundaryTouching: false, testLayer: 'unit', acceptance: ['Imports work.'],
  instructions: 'Build the import.', parallelizable: false,
};

/** A complete decision entry. A test changes one field of it. */
function decision(id: string, patch: Record<string, unknown> = {}): Record<string, unknown> {
  return { id, question: 'Compare ids with case?', default: 'Compare with case.', status: 'approved',
    appliesTo: ['DR-1'], round: 1, ...patch };
}

/** The design text with one plan block. The `decisions` key is left out when the argument is undefined. */
function source(decisions?: readonly unknown[]): string {
  const plan = { version: 1, requirements: ['DR-1'], tasks: [task], ...(decisions === undefined ? {} : { decisions }) };
  return `## Design & Rationale\n### DR-1: Import\n## Tasks\n\`\`\`remit-plan-v1\n${JSON.stringify(plan, null, 2)}\n\`\`\`\n`;
}

function read(decisions?: readonly unknown[]): DesignRecordSnapshot {
  const result = readDesignRecord(Buffer.from(source(decisions)), 'plan.md');
  if (result.kind !== 'typed') throw new Error(JSON.stringify(result));
  return result.snapshot;
}

describe('typed plan decisions', () => {
  it('Decisions_Absent_ValidatesAsBefore', () => {
    const record = read();
    expect('decisions' in record).toBe(false);
    expect(validateDesignRecord(record)).toEqual({ passed: true, findings: [] });
  });

  it('Decisions_EachStatus_Passes', () => {
    const record = read([
      decision('D-1'),
      decision('D-2', { status: 'answered', answer: 'Compare without case.', appliesTo: ['T-01'] }),
      decision('D-3', { status: 'delegated', round: 2, supersedes: ['earlier-feature#D-4@2', 'earlier-feature#DR-1'] }),
    ]);
    expect(record.decisions?.map((entry) => entry.id)).toEqual(['D-1', 'D-2', 'D-3']);
    expect(validateDesignRecord(record)).toEqual({ passed: true, findings: [] });
  });

  it('Decisions_EntrySpan_CoversTheEntry', () => {
    const text = source([decision('D-1'), decision('D-2')]);
    const record = read([decision('D-1'), decision('D-2')]);
    const second = record.decisions?.[1];
    expect(second).toBeDefined();
    expect(JSON.parse(text.slice(second!.span.start, second!.span.end))).toEqual(decision('D-2'));
  });

  it('Decision_NoStatus_RefusesAndNamesTheEntry', () => {
    const { status: _status, ...entry } = decision('D-7');
    const record = read([decision('D-1'), entry]);
    expect(validateDesignRecord(record)).toMatchObject({ passed: false, findings: [
      { code: 'INVALID_DECISION_STRUCTURE', decisionIds: ['D-7'], span: record.decisions![1]!.span },
    ] });
    expect(validateDesignRecord(record).findings[0]!.message).toMatch(/^Decision D-7: status:/);
  });

  it('Decision_AnsweredWithoutAnswer_RefusesAndNamesTheEntry', () => {
    const record = read([decision('D-2', { status: 'answered' })]);
    expect(validateDesignRecord(record)).toMatchObject({ passed: false, findings: [
      { code: 'INVALID_DECISION_STRUCTURE', decisionIds: ['D-2'] },
    ] });
    expect(validateDesignRecord(record).findings[0]!.message).toContain('answer: An answered decision requires an answer');
  });

  it('Decision_AppliesToNoUnit_RefusesAndNamesTheEntry', () => {
    const record = read([decision('D-3', { appliesTo: ['DR-1', 'DR-9', 'T-1'] })]);
    expect(validateDesignRecord(record)).toMatchObject({ passed: false, findings: [
      { code: 'UNKNOWN_APPLIES_TO', decisionIds: ['D-3'], message: 'Decision D-3 applies to unknown unit DR-9.' },
      { code: 'UNKNOWN_APPLIES_TO', decisionIds: ['D-3'], message: 'Decision D-3 applies to unknown unit T-1.' },
    ] });
  });

  it('Decision_RepeatedId_RefusesAndNamesTheEntry', () => {
    const record = read([decision('D-1'), decision('D-1', { question: 'Another question?' })]);
    expect(validateDesignRecord(record)).toMatchObject({ passed: false, findings: [
      { code: 'DUPLICATE_DECISION', decisionIds: ['D-1'], span: record.decisions![1]!.span, message: 'Decision D-1 is defined twice.' },
    ] });
  });

  it('Decision_IdOfATaskOrRequirement_Refuses', () => {
    const record = read([decision('T-01'), decision('DR-1')]);
    expect(validateDesignRecord(record).findings.map(({ code, decisionIds }) => [code, decisionIds])).toEqual([
      ['DUPLICATE_DECISION', ['T-01']], ['DUPLICATE_DECISION', ['DR-1']],
    ]);
  });

  it('Decision_TextOver4096Bytes_RefusesAndNamesTheEntry', () => {
    const wide = 'é'.repeat(2049);
    expect(Buffer.byteLength(wide, 'utf8')).toBe(4098);
    for (const key of ['question', 'default', 'answer']) {
      const record = read([decision('D-5', { status: 'answered', answer: 'Yes.', [key]: wide })]);
      expect(validateDesignRecord(record)).toMatchObject({ passed: false, findings: [
        { code: 'INVALID_DECISION_STRUCTURE', decisionIds: ['D-5'] },
      ] });
      expect(validateDesignRecord(record).findings[0]!.message).toContain(`${key}: Decision text exceeds 4096 UTF-8 bytes`);
    }
    const limit = 'é'.repeat(2048);
    expect(validateDesignRecord(read([decision('D-5', { question: limit, status: 'delegated', default: 'x' })])).passed).toBe(false);
    expect(validateDesignRecord(read([decision('D-5', { question: 'q', default: limit, status: 'delegated' })])).passed).toBe(false);
    expect(validateDesignRecord(read([decision('D-5', { question: 'q', answer: limit, status: 'answered' })])).passed).toBe(false);
  });

  it('Decision_BoundTextOver4096Bytes_RefusesAndNamesTheEntry', () => {
    const fill = (other: string) => 'a'.repeat(4096 - Buffer.byteLength(other, 'utf8'));
    const approvedAt = fill('D-5: \nCompare with case.');
    const answeredAt = fill('D-5: \nYes.');
    const delegatedAt = fill('\nDefault: Compare with case.');
    const cases = [
      [{ question: approvedAt }, 'Bound decision text exceeds 4096 UTF-8 bytes'],
      [{ question: answeredAt, status: 'answered', answer: 'Yes.' }, 'Bound decision text exceeds 4096 UTF-8 bytes'],
      [{ question: delegatedAt, status: 'delegated' }, 'Delegated decision statement exceeds 4096 UTF-8 bytes'],
    ] as const;
    for (const [patch, message] of cases) {
      expect(validateDesignRecord(read([decision('D-5', patch)]))).toEqual({ passed: true, findings: [] });
      const over = { ...patch, question: `${patch.question}a` };
      expect(Buffer.byteLength(over.question, 'utf8')).toBeLessThanOrEqual(4096);
      const record = read([decision('D-1'), decision('D-5', over)]);
      expect(validateDesignRecord(record)).toMatchObject({ passed: false, findings: [
        { code: 'INVALID_DECISION_STRUCTURE', decisionIds: ['D-5'], span: record.decisions![1]!.span },
      ] });
      expect(validateDesignRecord(record).findings[0]!.message).toContain(message);
    }
  });

  it('Decision_PlanChecks_CarryTheRefusal', () => {
    const record = read([decision('D-1', { appliesTo: ['DR-9'] })]);
    for (const check of [evaluatePlanCoverage, evaluatePlanTraceability, evaluatePlanProvenance]) {
      expect(check(record)).toMatchObject({ passed: false, findings: [{ code: 'UNKNOWN_APPLIES_TO', decisionIds: ['D-1'] }] });
    }
    expect(evaluatePlanTraceability(record).report).toContain('UNKNOWN_APPLIES_TO: Decision D-1 applies to unknown unit DR-9.');
  });

  it('Decision_ConstructedSnapshot_IsCheckedAgain', () => {
    const record = read([decision('D-1')]);
    const { status: _status, ...entry } = record.decisions![0]!;
    expect(validateDesignRecord({ ...record, decisions: [entry] }).findings.map(({ code }) => code))
      .toEqual(['INVALID_DECISION_STRUCTURE']);
  });

  it('Decision_UnknownKeyOrBadForm_IsNotTyped', () => {
    for (const entry of [
      decision('D-1', { check: { kind: 'property' } }),
      decision('D-1', { status: 'open' }),
      decision('D-1', { round: 3 }),
      decision('D-1', { supersedes: ['D-4'] }),
      decision('D-1', { supersedes: ['feature#D-4@0'] }),
      decision('D-1', { appliesTo: ['DR-1', 'DR-1'] }),
    ]) {
      expect(readDesignRecord(Buffer.from(source([entry])), 'plan.md').kind).toBe('invalid');
    }
  });
});
