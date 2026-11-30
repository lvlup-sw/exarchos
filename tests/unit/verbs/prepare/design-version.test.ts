/** @oracle-sources: ../../../../src/verbs/prepare/design-version.ts, historical revision row terms */
import { describe, expect, it } from 'vitest';
import { DesignRevisedData } from '../../../../src/events/schemas.js';
import {
  DESIGN_REVISED_TYPE,
  designVersionId,
  designVersionOf,
} from '../../../../src/verbs/prepare/design-version.js';

/** A recorded revision and its settlement bundle reference. */
function revision(nextDesignVersion: number) {
  return { type: DESIGN_REVISED_TYPE, data: DesignRevisedData.parse({
    operationId: `settle:revision-${nextDesignVersion}`,
    workflowId: 'feat-design-version-unit',
    capsuleVersion: 7,
    batchId: `batch-${nextDesignVersion}`,
    priorDesignVersion: nextDesignVersion - 1,
    nextDesignVersion,
    deviationIds: [`deviation-${nextDesignVersion}`],
    affectedTasks: [],
    bundleRefs: [{ artifactId: 'run-bundle:settlement-adjudication', digest: { algorithm: 'sha256', value: 'a'.repeat(64) } }],
  }) };
}

describe('the design version of a workflow stream', () => {
  it('DesignVersion_AStreamWithNoRevision_IsOne', () => {
    expect(designVersionOf([])).toBe(1);
    expect(designVersionOf([{ type: 'deviation.decided', data: { decision: 'rejected' } }])).toBe(1);
  });

  it('DesignVersion_AStreamWithRevisions_IsTheLatestRevisionsVersion', () => {
    const first = revision(2);
    const second = revision(3);
    expect(designVersionOf([first, second])).toBe(3);
    expect(designVersionOf([first])).toBe(2);
    expect(designVersionOf([second])).toBe(3);
  });

  it('DesignVersion_ARevisionRowTheSchemaRefuses_ThrowsAndIsNotSkipped', () => {
    const row = revision(2);
    const { nextDesignVersion, ...withoutVersion } = row.data;
    expect(nextDesignVersion).toBe(2);
    expect(() => designVersionOf([{ ...row, data: withoutVersion }])).toThrow(/nextDesignVersion/);
  });

  it('DesignVersion_TheIdFormat_IsThePrefixAndTheNumber', () => {
    expect(designVersionId(1)).toBe('design-v1');
    expect(designVersionId(2)).toBe('design-v2');
    expect(designVersionId(12)).toBe('design-v12');
  });
});
