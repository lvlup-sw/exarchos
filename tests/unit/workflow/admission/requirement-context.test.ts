// Tests for the requirement-resolution context.
// An absent or malformed danger signal normalizes to its most uncertain member, not its safest one.
// A missing risk stays `unknown` and does not serialize as `low`.
// The live review contract adds no dimension at the high tier. The tier escalation examples inject a
// review contract whose high tier adds `tier-probe`, so a weakened transition still shows.

import { describe, expect, it, beforeEach, afterEach, vi } from 'vitest';
import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import type { ProjectionFreshness } from '../../../../src/projections/freshness.js';
import {
  BOUNDARY_STATUSES,
  buildRequirementContext,
  dangerBoundaryTouching,
  joinDangerCoordinates,
  joinRequirementContexts,
  joinRiskTier,
  normalizeBoundaryStatus,
  normalizeRiskTier,
  OPEN_POLICY_FLOOR,
  RELIABILITY_STATES,
  reliabilityFromFreshness,
  resolveDangerCoordinate,
  RESOLVED_RISK_TIERS,
  RISK_TIER_DANGER_RANK,
  type DangerCoordinate,
  type ResolvedRiskTier,
} from '../../../../src/workflow/admission/requirement-context.js';
import {
  boundaryStatusTouches,
  normalizeBoundaryStatus as canonicalNormalizeBoundaryStatus,
  resolveBoundaryTouching,
  resolveRiskTier,
} from '../../../../src/workflow/verification-policy-resolver.js';
import { resolveRequirements } from '../../../../src/workflow/admission/requirement-resolution.js';
import { resolveGateSet } from '../../../../src/workflow/phase-kind.js';
import {
  atLeastAsStrong,
  BOTTOM_REQUIREMENTS,
  compareStrength,
  deepFreezeRequirements,
} from '../../../../src/workflow/admission/requirement-strength.js';
import {
  freezeRequirements,
  readFrozenRequirements,
  reconcileFrozenRequirements,
} from '../../../../src/workflow/admission/freeze-requirements.js';
import { createEvidenceSubject } from '../../../../src/workflow/admission/evidence-subject.js';
import { PhaseAttemptIdSchema } from '../../../../src/workflow/admission/types.js';
import { EventStore } from '../../../../src/events/store.js';
import { workflowStateProjection } from '../../../../src/projections/views/workflow-state-projection.js';
import { rmrfAsync } from '../../../../tools/test-helpers/temp-dir.js';
import type { ReviewContract } from '../../../../src/workflow/review-contract.js';

vi.mock('../../../../src/workflow/review-contract.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../src/workflow/review-contract.js')>();
  const escalating: ReviewContract = {
    byWorkflowType: actual.REQUIRED_REVIEWS_BY_WORKFLOW_TYPE,
    byTier: { low: [], medium: [], high: ['tier-probe'] },
  };
  return {
    ...actual,
    getRequiredReviews: (workflowType: string, riskTier?: string) =>
      actual.getRequiredReviews(workflowType, riskTier, escalating),
    getRequiredReviewsPrerequisite: (workflowType: string, riskTier?: string) =>
      actual.getRequiredReviewsPrerequisite(workflowType, riskTier, escalating),
  };
});

const freshness = (over: Partial<ProjectionFreshness>): ProjectionFreshness => ({
  degraded: false,
  eventTail: 0,
  projectionCursor: 0,
  lag: 0,
  staleViews: [],
  ...over,
});

describe('normalizeRiskTier', () => {
  it('passes the three known tiers through unchanged', () => {
    expect(normalizeRiskTier('low')).toBe('low');
    expect(normalizeRiskTier('medium')).toBe('medium');
    expect(normalizeRiskTier('high')).toBe('high');
  });

  it('maps absent / malformed values to unknown, NEVER to low', () => {
    for (const bad of [undefined, null, '', 'LOW', 'low-priority', 'critical', 0, 3, {}, [], NaN]) {
      const out = normalizeRiskTier(bad);
      expect(out).toBe('unknown');
      expect(out).not.toBe('low');
    }
  });
});

describe('normalizeBoundaryStatus', () => {
  it('maps a decided boolean (or the lattice vocabulary) to touching / not-touching', () => {
    expect(normalizeBoundaryStatus(true)).toBe('touching');
    expect(normalizeBoundaryStatus('touching')).toBe('touching');
    expect(normalizeBoundaryStatus(false)).toBe('not-touching');
    expect(normalizeBoundaryStatus('not-touching')).toBe('not-touching');
  });

  /**
   * A stringified boolean such as `'false'` is malformed, not decided.
   * If the normalizer accepts it, an untrusted stamp selects the weaker ladder cell without evidence.
   */
  it('maps absent / malformed values to indeterminate, NEVER to not-touching', () => {
    for (const bad of [undefined, null, '', 'true', 'false', 'maybe', 1, 0, {}, []]) {
      const out = normalizeBoundaryStatus(bad);
      expect(out).toBe('indeterminate');
      expect(out).not.toBe('not-touching');
    }
  });
});

describe('reliabilityFromFreshness', () => {
  it('maps a degraded verdict to degraded and a healthy verdict to reliable', () => {
    expect(reliabilityFromFreshness(freshness({ degraded: true, reason: 'projection-behind', lag: 5 }))).toBe('degraded');
    expect(reliabilityFromFreshness(freshness({ degraded: false }))).toBe('reliable');
  });

  it('maps the ABSENCE of a verdict to unknown, NEVER to reliable', () => {
    const out = reliabilityFromFreshness(undefined);
    expect(out).toBe('unknown');
    expect(out).not.toBe('reliable');
  });
});

describe('buildRequirementContext — no default-low / default-non-boundary coercion', () => {
  it('RequirementContext_MissingRisk_RemainsUnknown', () => {
    const ctx = buildRequirementContext({ phaseKind: 'IMPLEMENT' });
    expect(ctx.risk).toBe('unknown');
  });

  it('missing risk cannot serialize as low', () => {
    const ctx = buildRequirementContext({ phaseKind: 'IMPLEMENT' });
    const json = JSON.stringify(ctx);
    expect(json).toContain('"risk":"unknown"');
    expect(json).not.toContain('"risk":"low"');
  });

  it('missing boundary remains indeterminate, missing reliability remains unknown', () => {
    const ctx = buildRequirementContext({ phaseKind: 'PLAN' });
    expect(ctx.boundary).toBe('indeterminate');
    expect(ctx.reliability).toBe('unknown');
  });

  it('applies the open policy floor and empty declarations when absent', () => {
    const ctx = buildRequirementContext({ phaseKind: 'REVIEW' });
    expect(ctx.policy).toEqual(OPEN_POLICY_FLOOR);
    expect(ctx.declaredGates).toEqual([]);
  });

  it('accepts a ProjectionFreshness verdict directly as the reliability input', () => {
    const degraded = buildRequirementContext({
      phaseKind: 'IMPLEMENT',
      reliability: freshness({ degraded: true, reason: 'projection-ahead', lag: -2 }),
    });
    expect(degraded.reliability).toBe('degraded');
    const healthy = buildRequirementContext({
      phaseKind: 'IMPLEMENT',
      reliability: freshness({ degraded: false }),
    });
    expect(healthy.reliability).toBe('reliable');
  });

  it('honours explicitly-provided known values', () => {
    const ctx = buildRequirementContext({
      phaseKind: 'IMPLEMENT',
      risk: 'medium',
      boundary: true,
      reliability: 'reliable',
    });
    expect(ctx.risk).toBe('medium');
    expect(ctx.boundary).toBe('touching');
    expect(ctx.reliability).toBe('reliable');
  });

  it('is deterministic — same input, same context', () => {
    const input = { phaseKind: 'IMPLEMENT', risk: 'high', boundary: false } as const;
    expect(buildRequirementContext(input)).toEqual(buildRequirementContext(input));
  });
});

describe('context danger orderings are total chains topped by the uncertain member', () => {
  it('risk chain ends in unknown', () => {
    expect(RESOLVED_RISK_TIERS[RESOLVED_RISK_TIERS.length - 1]).toBe('unknown');
    expect(RESOLVED_RISK_TIERS[0]).toBe('low');
  });
  it('boundary chain ends in indeterminate', () => {
    expect(BOUNDARY_STATUSES[BOUNDARY_STATUSES.length - 1]).toBe('indeterminate');
  });
  it('reliability chain ends in unknown', () => {
    expect(RELIABILITY_STATES[RELIABILITY_STATES.length - 1]).toBe('unknown');
  });
});

/**
 * `verification-policy-resolver` holds the one implementation of the tier and boundary normalizers.
 * `requirement-context` re-exports it, so a second copy fails these tests.
 * The resolver owns it because `phase-kind` value-imports the resolver. An import in the reverse direction closes a cycle.
 */
describe('normalizer consolidation (DR-10 / T-15)', () => {
  it('re-exports the canonical implementations by IDENTITY, not by copy', () => {
    expect(normalizeRiskTier).toBe(resolveRiskTier);
    expect(normalizeBoundaryStatus).toBe(canonicalNormalizeBoundaryStatus);
  });

  /**
   * The lattice separates a known `not-touching` from no claim, so the boolean form is its projection.
   * The test covers each lattice member and inputs that produce each member.
   */
  it('derives the boolean boundary form FROM the three-valued lattice', () => {
    for (const status of BOUNDARY_STATUSES) {
      expect(boundaryStatusTouches(status)).toBe(status !== 'not-touching');
    }
    for (const raw of [true, false, 'touching', 'not-touching', undefined, null, 42, 'yes']) {
      expect(resolveBoundaryTouching(raw)).toBe(
        boundaryStatusTouches(normalizeBoundaryStatus(raw)),
      );
      expect(dangerBoundaryTouching(resolveDangerCoordinate({ boundary: raw }))).toBe(
        resolveBoundaryTouching(raw),
      );
    }
  });
});

describe('danger-coordinate join is a monotone floor (DR-10 / T-15)', () => {
  const coordinates: readonly DangerCoordinate[] = RESOLVED_RISK_TIERS.flatMap((risk) =>
    BOUNDARY_STATUSES.map((boundary) => ({ risk, boundary })),
  );

  it('never lowers either axis below what EITHER side asserted', () => {
    for (const a of coordinates) {
      for (const b of coordinates) {
        const joined = joinDangerCoordinates(a, b);
        for (const side of [a, b]) {
          expect(RISK_TIER_DANGER_RANK[joined.risk]).toBeGreaterThanOrEqual(
            RISK_TIER_DANGER_RANK[side.risk],
          );
          if (dangerBoundaryTouching(side)) {
            expect(dangerBoundaryTouching(joined)).toBe(true);
          }
        }
      }
    }
  });

  it('is commutative and idempotent, so applying a floor twice adds nothing', () => {
    for (const a of coordinates) {
      expect(joinDangerCoordinates(a, a)).toEqual(a);
      for (const b of coordinates) {
        expect(joinDangerCoordinates(a, b)).toEqual(joinDangerCoordinates(b, a));
      }
    }
  });

  /** `resolveRequirements` is monotone, so a same-call update through the join can only raise the requirement set. */
  it('resolves a joined context to a requirement set at least as strong as both', () => {
    const ctx = (risk: ResolvedRiskTier, boundary: DangerCoordinate['boundary']) =>
      buildRequirementContext({ phaseKind: 'REVIEW', risk, boundary, workflowType: 'feature' });
    for (const a of coordinates) {
      for (const b of coordinates) {
        const joined = joinRequirementContexts(ctx(a.risk, a.boundary), ctx(b.risk, b.boundary));
        const resolvedJoin = deepFreezeRequirements(resolveRequirements(joined));
        expect(atLeastAsStrong(resolvedJoin, deepFreezeRequirements(resolveRequirements(ctx(a.risk, a.boundary))))).toBe(true);
        expect(atLeastAsStrong(resolvedJoin, deepFreezeRequirements(resolveRequirements(ctx(b.risk, b.boundary))))).toBe(true);
      }
    }
  });

  /**
   * This test pins why `executeTransition` unions gate sets and does not only join coordinates.
   * The ladder escalates `'unknown'`, but the review roster reads it as no tier claim and emits fewer dimensions than `'high'`.
   * `RISK_TIER_DANGER_RANK` puts `'unknown'` on top, so the join of `high` and `unknown` is `unknown`.
   * The review roster then drops `tier-probe`, which `high` requires. The union of the two gate sets keeps it.
   */
  it('a coordinate join alone CANNOT floor the live resolvers — the gate union must', () => {
    const hasTierProbe = (risk: ResolvedRiskTier) =>
      resolveGateSet('REVIEW', {
        riskTier: risk,
        boundaryTouching: true,
        workflowType: 'feature',
      }).some((g) => g.gate === 'tier-probe');

    expect(hasTierProbe('high')).toBe(true);
    expect(hasTierProbe('unknown')).toBe(false);
    expect(joinDangerCoordinates(
      { risk: 'high', boundary: 'touching' },
      { risk: 'unknown', boundary: 'touching' },
    ).risk).toBe('unknown');
    expect(hasTierProbe(joinRiskTier('high', 'unknown'))).toBe(false);
    const union = new Set([
      ...resolveGateSet('REVIEW', { riskTier: 'high', boundaryTouching: true, workflowType: 'feature' }).map((g) => g.gate),
      ...resolveGateSet('REVIEW', { riskTier: 'unknown', boundaryTouching: true, workflowType: 'feature' }).map((g) => g.gate),
    ]);
    expect(union.has('tier-probe')).toBe(true);
  });
});

const REVIEW_FEATURE_ID = 'dr10-t15';

/**
 * Walks a feature to `delegate` through the handlers, so the rows and the document agree.
 * The ledger fold decides each transition, so the one task gets a `task.completed` row.
 */
async function initFeatureAtDelegate(dir: string, store: EventStore): Promise<string> {
  await handleInit({ featureId: REVIEW_FEATURE_ID, workflowType: 'feature' }, dir, store);
  const steps: Parameters<typeof handleSet>[0][] = [
    { featureId: REVIEW_FEATURE_ID, updates: { 'artifacts.plan': 'plans/plan.md' } },
    { featureId: REVIEW_FEATURE_ID, phase: 'plan-review' },
    { featureId: REVIEW_FEATURE_ID, updates: { planReview: { approved: true } } },
    { featureId: REVIEW_FEATURE_ID, phase: 'delegate' },
    { featureId: REVIEW_FEATURE_ID, updates: { tasks: [{ id: 't1', title: 'the one task', status: 'complete' }] } },
  ];
  for (const step of steps) {
    const result = await handleSet(step, dir, store);
    if (!result.success) throw new Error(`the walk step failed: ${result.error?.code ?? 'no code'}`);
  }
  await store.append(REVIEW_FEATURE_ID, { type: 'task.completed', data: { taskId: 't1' } });
  return path.join(dir, `${REVIEW_FEATURE_ID}.state.json`);
}

/** Stamps fields through `update`, so the rows and the document both hold them. The ledger fold reads the rows. */
async function stampLedger(dir: string, store: EventStore, fields: Record<string, unknown>): Promise<void> {
  const result = await handleSet({ featureId: REVIEW_FEATURE_ID, updates: fields }, dir, store);
  if (!result.success) throw new Error(`the stamp failed: ${result.error?.code ?? 'no code'}`);
}

/** Stamp fields onto the state file WITHOUT going through a transition. */
async function stampState(stateFile: string, fields: Record<string, unknown>): Promise<void> {
  const raw = JSON.parse(await fs.readFile(stateFile, 'utf-8')) as Record<string, unknown>;
  Object.assign(raw, fields);
  await fs.writeFile(stateFile, JSON.stringify(raw, null, 2), 'utf-8');
}

/** The frozen `phase.entered` record for `phase`, read back off the durable log. */
async function frozenRecordsFor(
  store: EventStore,
  phase: string,
): Promise<Record<string, unknown>[]> {
  const entered = await store.query(REVIEW_FEATURE_ID, { type: 'phase.entered' as never });
  return entered
    .map((e) => e.data as Record<string, unknown>)
    .filter((d) => d.phase === phase);
}

const gateNames = (record: Record<string, unknown>): string[] =>
  (record.resolvedGates as { gate: string }[]).map((g) => g.gate).sort();

