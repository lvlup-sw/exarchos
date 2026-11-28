/**
 * The document stage of a compiler 10 settlement. The request reader takes bounded relative paths, and the final pass accepts a claim
 * only when the tree of its head holds each path. A claim for a stage that the capsule does not name refuses the batch.
 *
 * @oracle-sources: ../../../../src/verbs/settle/document-stage.ts, ../../../../src/verbs/settle/claim-codec.ts, the document stage written in this file
 */
import { describe, expect, it } from 'vitest';

import { baseValidCapsule } from '../../../../src/contract/capsule/exarchos-capsule-fixtures.js';
import type { ExarchosCapsuleV1 } from '../../../../src/contract/capsule/exarchos-capsule.js';
import { documentClaimsOfRequest } from '../../../../src/verbs/settle/claim-codec.js';
import { documentShapeFindings, judgeDocuments } from '../../../../src/verbs/settle/document-stage.js';

const HEAD = 'a'.repeat(40);

/** A capsule with one document stage `notes`, which sets the report fact. */
function withNotes(): ExarchosCapsuleV1 {
  const capsule = baseValidCapsule();
  return { ...capsule, graph: { ...capsule.graph, stages: [
    { kind: 'task-batch', stageId: 'delegate', stepId: 'delegate' },
    { kind: 'document', stageId: 'notes', stepId: 'notes', fact: 'artifacts.report' },
  ] } };
}

describe('the document stage', () => {
  /** The reader keeps a valid claim, gives an empty list as absent, and refuses a path that leaves the checkout or repeats. */
  it('DocumentClaimsOfRequest_ReadsValidClaimsAndRefusesBadPaths', () => {
    expect(documentClaimsOfRequest([{ stageId: 'notes', head: HEAD, paths: ['docs/report.md'] }]))
      .toEqual([{ stageId: 'notes', head: HEAD, paths: ['docs/report.md'] }]);
    expect(documentClaimsOfRequest(undefined)).toBeUndefined();
    expect(documentClaimsOfRequest([])).toBeUndefined();
    for (const paths of [['../x.md'], ['/abs.md'], ['a//b.md'], ['a.md', 'a.md'], []]) {
      expect(typeof documentClaimsOfRequest([{ stageId: 'notes', head: HEAD, paths }]), JSON.stringify(paths)).toBe('string');
    }
    expect(typeof documentClaimsOfRequest([{ stageId: 'notes', head: 'main', paths: ['a.md'] }])).toBe('string');
    expect(typeof documentClaimsOfRequest([{ stageId: 'notes', head: HEAD, paths: ['a.md'], extra: 1 }])).toBe('string');
  });

  /** An unknown stage and a second claim for one stage are request errors of the shape pass. */
  it('DocumentShapeFindings_UnknownOrDuplicateStage_Refuses', () => {
    const capsule = withNotes();
    expect(documentShapeFindings(capsule, [{ stageId: 'ghost', head: HEAD, paths: ['a.md'] }]).map((finding) => finding.kind))
      .toEqual(['unknown-stage']);
    expect(documentShapeFindings(capsule, [{ stageId: 'notes', head: HEAD, paths: ['a.md'] }, { stageId: 'notes', head: HEAD, paths: ['b.md'] }])
      .map((finding) => finding.kind)).toEqual(['duplicate-claim']);
  });

  /** A tree that holds each path accepts the stage with its fact. A missing path, a refused read and no observation leave it unresolved. */
  it('JudgeDocuments_AcceptsOnlyAnObservedTreeThatHoldsEachPath', () => {
    const capsule = withNotes();
    const claim = { stageId: 'notes', head: HEAD, paths: ['docs/report.md'] };
    expect(judgeDocuments(capsule, [claim], new Map([['notes', { kind: 'observed', head: HEAD, missing: [] }]])))
      .toEqual({ findings: [], accepted: [{ stageId: 'notes', stepId: 'notes', fact: 'artifacts.report', head: HEAD, paths: ['docs/report.md'] }] });
    for (const observations of [
      new Map([['notes', { kind: 'observed' as const, head: HEAD, missing: ['docs/report.md'] }]]),
      new Map([['notes', { kind: 'refused' as const, head: HEAD, reason: 'no such commit' }]]),
      undefined,
    ]) {
      const judged = judgeDocuments(capsule, [claim], observations);
      expect(judged.accepted).toEqual([]);
      expect(judged.findings.map((finding) => [finding.kind, finding.subject])).toEqual([['document-unverified', 'notes']]);
    }
  });
});
