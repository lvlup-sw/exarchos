/**
 * The critic claim codec and the critic segment of settle.
 * The codec reads a critic request into its normal form and refuses a claim outside its bounds.
 * The segment runs the leaves of the critic-stage runbook in order on a settle-computed diff, and the first failed stop leaf ends it.
 *
 * @oracle-sources: ../../../../src/runbooks/definitions.ts, the review verdict rule and the security patterns that the cases restate by hand
 */

import { afterEach, describe, expect, it } from 'vitest';

import { CRITIC_STAGE } from '../../../../src/runbooks/definitions.js';
import {
  CriticClaimTraceSchema,
  criticClaimOfRequest,
  criticOfTrace,
  criticTraceOf,
} from '../../../../src/verbs/settle/claim-codec.js';
import type { CriticClaim } from '../../../../src/verbs/settle/critic.js';
import { runCriticSegment, type CriticSegmentInput } from '../../../../src/verbs/settle/critic-segment.js';
import { makeTempDir, rmrf } from '../../../../tools/test-helpers/temp-dir.js';

const TIP = 'f'.repeat(40);
const roots: string[] = [];
afterEach(() => { for (const root of roots.splice(0)) rmrf(root); });

/** An empty checkout with no config, so the invariant leaf resolves the shipped catalog only. */
function emptyCheckout(): string {
  const root = makeTempDir('critic-segment-');
  roots.push(root);
  return root;
}

/** The segment inputs for a claim and a diff in an empty checkout, with no pinned invariant. */
function segment(claim: Partial<CriticClaim>, diff: string | undefined): CriticSegmentInput {
  return { claim: { stageId: 'review', reviewedTip: TIP, high: 0, medium: 0, low: 0, ...claim }, tip: TIP, diff,
    checkout: emptyCheckout(), workflowType: 'feature', phase: 'review', invariantIds: [], auditInvariantIds: [] };
}

/** A unified diff that adds one line to one file. */
function addedLine(line: string): string {
  return ['diff --git a/src/a.ts b/src/a.ts', '--- a/src/a.ts', '+++ b/src/a.ts', '@@ -0,0 +1 @@', `+${line}`, ''].join('\n');
}

describe('the critic claim codec', () => {
  /** A complete request keeps each field. A request with no optional field keeps them absent, and the trace round-trips. */
  it('CriticCodec_ReadsTheNormalFormAndRoundTripsTheTrace', () => {
    const full = criticClaimOfRequest({ stageId: 'review', reviewedTip: TIP, high: 0, medium: 2, low: 1, blockedReason: 'stop',
      dimensionResults: { spec: { passed: true, findingCount: 0 } }, pluginFindings: [{ category: 'spec' }] });
    expect(full).toEqual({ stageId: 'review', reviewedTip: TIP, high: 0, medium: 2, low: 1, blockedReason: 'stop',
      dimensionResults: { spec: { passed: true, findingCount: 0 } }, pluginFindings: [{ category: 'spec' }] });
    const bare = criticClaimOfRequest({ stageId: 'review', reviewedTip: TIP, high: 1, medium: 0, low: 0, dimensionResults: {}, pluginFindings: [] });
    expect(bare).toEqual({ stageId: 'review', reviewedTip: TIP, high: 1, medium: 0, low: 0 });
    if (typeof full === 'string' || typeof bare === 'string') throw new Error('the codec refused a valid claim');
    for (const claim of [full, bare]) {
      expect(criticOfTrace(CriticClaimTraceSchema.parse(JSON.parse(JSON.stringify(criticTraceOf(claim)))))).toEqual(claim);
    }
  });

  /** A short tip, a negative count, an unknown field, a long reason and too many dimensions are each refused with a path. */
  it.each<[string, Record<string, unknown>, string]>([
    ['a short tip', { reviewedTip: 'abc' }, 'critic.reviewedTip'],
    ['a negative count', { high: -1 }, 'critic.high'],
    ['an unknown field', { verdict: 'APPROVED' }, 'does not declare'],
    ['a long reason', { blockedReason: 'x'.repeat(281) }, 'critic.blockedReason'],
    ['too many dimensions', { dimensionResults: Object.fromEntries(Array.from({ length: 33 }, (_, i) => [`d${i}`, { passed: true, findingCount: 0 }])) },
      'at most 32'],
    ['a malformed dimension', { dimensionResults: { spec: { passed: 'yes', findingCount: 0 } } }, 'critic.dimensionResults.spec'],
  ])('CriticCodec_%s_IsRefused', (_name, patch, message) => {
    const refused = criticClaimOfRequest({ stageId: 'review', reviewedTip: TIP, high: 0, medium: 0, low: 0, ...patch });
    expect(typeof refused).toBe('string');
    expect(refused).toContain(message);
  });
});

describe('the critic segment', () => {
  /** The leaves run in the runbook order: the advisory scan, then the invariant leaf, then the review verdict leaf. */
  it('CriticSegment_ACleanClaim_PassesEachLeafInOrder', () => {
    const outcome = runCriticSegment(segment({ low: 3 }, addedLine('export const a = 1;')));
    expect(outcome.failedLeaf).toBeUndefined();
    expect(outcome.leaves.map((leaf) => [leaf.leaf, leaf.outcome])).toEqual(CRITIC_STAGE.steps.map((step) => [step.action, 'passed']));
  });

  /** A security finding is advisory, so the segment still passes. */
  it('CriticSegment_ASecurityFinding_IsAdvisory', () => {
    const outcome = runCriticSegment(segment({}, addedLine('const value = eval(input);')));
    expect(outcome.leaves[0]).toMatchObject({ leaf: 'check_security_scan', outcome: 'advisory' });
    expect(outcome.failedLeaf).toBeUndefined();
  });

  /** A diff that settle did not read fails the invariant leaf closed, and the review leaf does not run. */
  it('CriticSegment_AnUnreadDiff_FailsTheInvariantLeafClosed', () => {
    const outcome = runCriticSegment(segment({}, undefined));
    expect(outcome.failedLeaf).toBe('check_invariant_conformance');
    expect(outcome.leaves.map((leaf) => leaf.leaf)).toEqual(['check_security_scan', 'check_invariant_conformance']);
  });

  /** A pinned id that the effective catalog of the checkout does not hold fails the invariant leaf, so a removed entry cannot pass unchecked. */
  it('CriticSegment_APinnedIdThatTheCatalogLacks_FailsTheInvariantLeaf', () => {
    const outcome = runCriticSegment({ ...segment({}, addedLine('export const a = 1;')), invariantIds: ['TEAM-GONE'] });
    expect(outcome.failedLeaf).toBe('check_invariant_conformance');
    expect(outcome.message).toContain('1 HIGH finding');
  });

  /** The verdict accounts for the audit results pinned by the capsule. */
  it('CriticSegment_PinnedAuditResult_IsRequired', () => {
    const audited = segment({}, addedLine('export const a = 1;'));
    const auditInvariantIds = ['TEAM-AUDIT'];
    const outcome = runCriticSegment({ ...audited, auditInvariantIds });
    expect(outcome.failedLeaf).toBe('check_review_verdict');
    expect(outcome.message).toContain('TEAM-AUDIT');
    const claim = { ...audited.claim, dimensionResults: { 'TEAM-AUDIT': { passed: true, findingCount: 0 } } };
    expect(runCriticSegment({ ...audited, claim, auditInvariantIds }).failedLeaf).toBeUndefined();
  });

  /** A HIGH finding, a blocked reason or a failed dimension in the claim fails the review verdict leaf. */
  it('CriticSegment_AClaimThatIsNotApproved_FailsTheReviewLeaf', () => {
    for (const claim of [{ high: 1 }, { blockedReason: 'the design does not hold' }, { dimensionResults: { spec: { passed: false, findingCount: 1 } } }]) {
      const outcome = runCriticSegment(segment(claim, addedLine('export const a = 1;')));
      expect(outcome.failedLeaf).toBe('check_review_verdict');
      expect(outcome.tip).toBe(TIP);
    }
  });
});
