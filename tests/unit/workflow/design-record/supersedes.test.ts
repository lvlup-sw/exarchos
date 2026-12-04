/**
 * The `supersedes` list of a requirement and a task: the reader keeps it, and a plan with no such list keeps its meaning.
 * @oracle-sources: ../../../../src/workflow/design-record/read.ts, authored plans and literal expected snapshots in this file
 */
import { describe, expect, it } from 'vitest';
import { readDesignRecord } from '../../../../src/workflow/design-record/read.js';
import { validateDesignRecord } from '../../../../src/workflow/design-record/validate.js';

const task = {
  id: 'T-01', title: 'Build the import', implements: ['DR-1'], blockedBy: [], files: ['src/import.ts'],
  testFiles: [], riskTier: 'low', boundaryTouching: false, testLayer: 'unit', acceptance: ['Imports work.'],
  instructions: 'Build the import.', parallelizable: false,
};

/** The design text with two requirements and one plan block. */
function source(requirements: readonly unknown[], tasks: readonly unknown[] = [task]): string {
  const plan = { version: 1, requirements, tasks };
  return `## Design & Rationale\n### DR-1: Import\n### DR-2: Export\n## Tasks\n\`\`\`remit-plan-v1\n${JSON.stringify(plan)}\n\`\`\`\n`;
}

function read(requirements: readonly unknown[], tasks: readonly unknown[] = [task]) {
  return readDesignRecord(Buffer.from(source(requirements, tasks)), 'plan.md');
}

describe('supersedes of a requirement and a task', () => {
  /** A list of requirement ids reads as before, with no supersedes entry. */
  it('RequirementIds_ReadAsBefore', () => {
    const result = read(['DR-1', 'DR-2'], [task, { ...task, id: 'T-02', implements: ['DR-2'], files: ['src/export.ts'] }]);
    if (result.kind !== 'typed') throw new Error(JSON.stringify(result));
    expect(result.snapshot.requirements).toEqual(['DR-1', 'DR-2']);
    expect('requirementSupersedes' in result.snapshot).toBe(false);
    expect(result.snapshot.tasks[0]?.supersedes).toBeUndefined();
  });

  /** The object form of a requirement gives its id to the requirement list and keeps its supersedes list apart. */
  it('RequirementObject_KeepsTheIdAndTheSupersedesList', () => {
    const result = read(['DR-1', { id: 'DR-2', supersedes: ['earlier#DR-4@2', 'earlier#DR-5'] }],
      [task, { ...task, id: 'T-02', implements: ['DR-2'], files: ['src/export.ts'], supersedes: ['earlier#T-9'] }]);
    if (result.kind !== 'typed') throw new Error(JSON.stringify(result));
    expect(result.snapshot.requirements).toEqual(['DR-1', 'DR-2']);
    expect(result.snapshot.requirementSupersedes).toEqual([{ id: 'DR-2', supersedes: ['earlier#DR-4@2', 'earlier#DR-5'] }]);
    expect(result.snapshot.tasks[1]?.supersedes).toEqual(['earlier#T-9']);
    expect(validateDesignRecord(result.snapshot)).toEqual({ passed: true, findings: [] });
  });

  /** A repeated requirement id is refused in either form, and a reference of another form is refused. */
  it('RepeatedIdOrMalformedReference_IsRefused', () => {
    expect(read(['DR-1', { id: 'DR-1', supersedes: ['earlier#DR-4'] }]).kind).toBe('invalid');
    expect(read([{ id: 'DR-1', supersedes: ['no-hash'] }]).kind).toBe('invalid');
    expect(read([{ id: 'DR-1', supersedes: [] }]).kind).toBe('invalid');
    expect(read([{ id: 'DR-1' }]).kind).toBe('invalid');
    expect(read(['DR-1'], [{ ...task, supersedes: ['earlier#T-1@0'] }]).kind).toBe('invalid');
  });
});
