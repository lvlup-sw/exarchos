/** Prepared bundles refuse old compiler custody and bind the complete approved plan.
 * @oracle-sources: ../../src/contract/capsule/prepared-bundle.ts, old bundle bytes captured from the immutable base and literal receipt cases
 */
import { describe, it, expect } from 'vitest';
import { fc } from '@fast-check/vitest';
import { readFileSync } from 'node:fs';
import { encodePreparedBundle, decodePreparedBundle, validatePreparedBundle } from '../../src/contract/capsule/prepared-bundle.js';
import { resolvePreparedCapsuleReferences } from '../../src/contract/capsule/capsule-references.js';
import { fixture, task, textOf } from '../helpers/capsule/prepared-authority.js';
import { SettlementReceiptData } from '../../src/verbs/settle/schemas.js';

/** Independent approved tasks provide a complete graph and exact immutable source spans. */
function completeGraphBundle() {
  return fixture(textOf([task('a'), task('b'), task('c', { blockedBy: ['a', 'b'] })]));
}

describe('prepared bundle compatibility', () => {
  it('Codec_OldBundle_Refuses', () => {
    const bytes = readFileSync(new URL('../support/fixtures/prepared-bundle-before-entry-epoch.json', import.meta.url));
    expect(() => decodePreparedBundle(bytes)).toThrow(/Unsupported prepared capsule compiler/);
  });

  it('Codec_RequiresTypedPlanAndFrozenSkips', () => {
    const complete = completeGraphBundle();
    const current = decodePreparedBundle(encodePreparedBundle(complete));
    expect(current).toEqual(complete);
    expect(current.capsule.settlementContract.skipPhases).toEqual([]);

    expect(() => validatePreparedBundle({
      capsule: complete.capsule,
      definition: complete.definition,
    })).toThrow(/approved design record/);
  });

  it.each([undefined,'outcome-does-not-move','design-revision','unpinned-definition','skip-phases-config','fold-failed','off-batch-step','prepared-authority-mismatch'])('Receipt_OldAbsentAndPreviousReasons_StillDecode %s', (reason) => {
    const receipt = {operationId:'op',streamId:'cold-user',capsule:{workflowId:'cold-user',definitionVersion:'v1',designVersion:'v1',capsuleVersion:1,batchId:'batch'},outcome:'settled',acceptedTasks:[],findings:[],adjudicated:{claims:0,requiredResults:0,fields:0,evidence:0,deviations:0},requestDigest:'digest',tailSequence:1,...(reason === undefined ? {} : {phaseMove:{kind:'not-decided',reason}})};
    expect(SettlementReceiptData.parse(receipt)).toEqual(receipt);
  });
  it('CurrentCompiler_CompleteCustody_RoundTripsWithoutLegacyFallback', () => {
    const bundle = completeGraphBundle();
    expect(resolvePreparedCapsuleReferences(bundle.capsule, { definition: bundle.definition }).ok).toBe(true);
    expect(decodePreparedBundle(encodePreparedBundle(bundle))).toEqual(bundle);
    const bytes = Buffer.from(encodePreparedBundle(bundle));
    const offset = bytes.indexOf(Buffer.from('"title":"a"')) + '"title":"'.length;
    expect(offset).toBeGreaterThan(8);
    const invalidUtf8 = Buffer.concat([bytes.subarray(0, offset), Buffer.from([255]), bytes.subarray(offset + 1)]);
    expect(() => decodePreparedBundle(invalidUtf8)).toThrow('Invalid UTF-8 custody');
    for (const key of ['stage', 'taskContext'] as const) {
      const broken = structuredClone(bundle);
      const first = broken.capsule.graph.tasks[0];
      if (first === undefined) throw new Error('Missing task');
      delete first[key];
      expect(() => validatePreparedBundle(broken)).toThrow('Incomplete prepared custody');
      const raw = JSON.stringify({ bundleVersion: '1.0', kind: 'prepared-capsule', ...broken });
      expect(() => decodePreparedBundle(Buffer.from(raw))).toThrow('Incomplete prepared custody');
    }
    expect(() => validatePreparedBundle({ capsule: bundle.capsule, definition: bundle.definition })).toThrow('approved design record');
  });

  it('CurrentCompiler_ContextMustMatchApprovedTaskAndSpan', () => {
    const bundle = completeGraphBundle();
    const changed = structuredClone(bundle);
    const context = changed.capsule.graph.tasks[0]?.taskContext;
    if (context === undefined) throw new Error('Missing context');
    context.instructions = 'Replace the approved work';
    expect(() => validatePreparedBundle(changed)).toThrow('differs from approved instructions');
    context.instructions = 'Build it.';
    context.source.span.startLine += 1;
    context.source.span.endLine += 1;
    expect(() => validatePreparedBundle(changed)).toThrow('stored design bytes');
    context.source.span.startLine -= 1;
    context.source.span.endLine -= 1;
    context.source.span.end = context.source.span.start;
    expect(() => validatePreparedBundle(changed)).toThrow('Incomplete prepared custody');
    const omitted = structuredClone(bundle);
    omitted.capsule.graph.tasks.shift();
    expect(() => validatePreparedBundle(omitted)).toThrow();
  });

  it('CurrentCompiler_JoinModel_RejectsCollisionsAndReorderedWaiters', () => {
    fc.assert(fc.property(fc.integer({ min: 0, max: 3 }), fault => {
      const bundle = completeGraphBundle();
      expect(resolvePreparedCapsuleReferences(bundle.capsule).ok).toBe(true);
      const join = bundle.capsule.graph.joins[0];
      if (join === undefined) throw new Error('Missing join');
      if (fault === 0) join.joinId = 'a';
      if (fault === 1) join.waitsFor.reverse();
      if (fault === 2) join.forTaskId = 'ghost';
      if (fault === 3) bundle.capsule.graph.joins = [];
      expect(resolvePreparedCapsuleReferences(bundle.capsule).ok).toBe(false);
    }), { seed: 192702, numRuns: 24 });
    const differentBase = completeGraphBundle();
    const terms = differentBase.capsule.settlementContract.taskVerification?.c;
    if (terms === undefined) throw new Error('Missing terms');
    terms.baseCommit = 'c'.repeat(40);
    expect(resolvePreparedCapsuleReferences(differentBase.capsule).ok).toBe(false);
  });

  it('CurrentCompiler_ContextUtf8AndAggregateBounds_RejectWithoutTruncation', () => {
    const bundle = completeGraphBundle();
    const context = bundle.capsule.graph.tasks[0]?.taskContext;
    const node = bundle.capsule.graph.tasks[0];
    if (context === undefined || node === undefined) throw new Error('Missing context');
    context.title = node.title = 'é'.repeat(128);
    expect(resolvePreparedCapsuleReferences(bundle.capsule).ok).toBe(true);
    context.title = node.title = 'é'.repeat(129);
    expect(resolvePreparedCapsuleReferences(bundle.capsule).ok).toBe(false);
    context.title = node.title = 'a';
    context.instructions = 'x'.repeat(8192);
    context.acceptance = Array(8).fill('x'.repeat(2048));
    expect(resolvePreparedCapsuleReferences(bundle.capsule).ok).toBe(false);
  });

});
