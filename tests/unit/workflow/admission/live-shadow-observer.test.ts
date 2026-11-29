// Tests for the live shadow observer.
//
// The observer records the cutover-gate evidence (phase kind, outcome and a typed shadow decision) and does not change production behavior.
// It records guarded-edge attempts and skips unmodelled edges. It classifies a known legacy defect as a legacy-allow, admission-deny disagreement.
// It isolates its own errors. Through the real guard, the transition result equals the unobserved result, and the sink still records the attempt.

import { describe, expect, it, beforeEach, afterEach } from 'vitest';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { defaultTranslationContext } from '../../../../src/workflow/admission/legacy-state-translation.js';
import { EventStore } from '../../../../src/events/store.js';
import {
  AdmissionDisagreementDispositionData,
  AdmissionShadowAttemptData,
} from '../../../../src/events/schemas.js';
import { dispatch } from '../../../../src/dispatch/core/dispatch.js';
import { rmrfAsync } from '../../../../tools/test-helpers/temp-dir.js';
import {
  InMemoryLiveShadowSink,
  LIVE_SHADOW_EVIDENCE_STREAM_SEGMENT,
  LiveShadowHealthCounter,
  ZERO_LIVE_SHADOW_HEALTH,
  flushLiveShadowEvidence,
  liveShadowEvidenceStreamId,
  liveShadowHealth,
  liveShadowObserverStatus,
  observeLiveTransition,
  recordLiveTransition,
  liveShadowSink,
  type LiveShadowObservationRecord,
} from '../../../../src/workflow/admission/live-shadow-observer.js';
import {
  ALL_PHASE_KINDS,
  MINIMUM_LIVE_ATTEMPTS,
  evaluateCutoverGate,
  readDurableShadowAttempts,
} from '../../../../src/workflow/admission/cutover-gate.js';
import type { PolicyAuthority } from '../../../../src/workflow/admission/policy-authority.js';
import type {
  LegacyTransitionObservation,
  ShadowDecisionRecord,
} from '../../../../src/workflow/admission/shadow-decision.js';

const CTX = defaultTranslationContext('2025-01-01T00:00:00.000Z');

function deps(
  sink: InMemoryLiveShadowSink,
  health = new LiveShadowHealthCounter(),
) {
  return { sink, context: CTX, health };
}

describe('observeLiveTransition — records the cutover-gate substrate', () => {
  /** The plan is present, so admission also allows and the two decisions agree. */
  it('records a guarded-edge attempt with the target phase kind + legacy outcome', () => {
    const sink = new InMemoryLiveShadowSink();
    observeLiveTransition(
      {
        workflowType: 'feature',
        fromPhase: 'plan',
        toPhase: 'plan-review',
        legacyOutcome: 'allow',
        idempotent: false,
      },
      { artifacts: { plan: 'docs/x.md' } },
      deps(sink),
    );
    expect(sink.size).toBe(1);
    expect(sink.liveAttempts()[0]).toEqual({
      phaseKind: 'PLAN',
      outcome: 'allow',
      disagreementClass: 'agree',
    });
    expect(sink.decisionRecords()[0]?.disagreementClass).toBe('agree');
  });

  /** The legacy `implementation-complete` guard always passes, but admission denies when `implementation.complete` is false. */
  it('classifies a known legacy defect as legacy-allow / admission-deny (unexplained)', () => {
    const sink = new InMemoryLiveShadowSink();
    observeLiveTransition(
      {
        workflowType: 'debug',
        fromPhase: 'debug-implement',
        toPhase: 'debug-validate',
        legacyOutcome: 'allow',
        idempotent: false,
      },
      { implementation: { complete: false } },
      deps(sink),
    );
    const record = sink.decisionRecords()[0];
    expect(record?.disagreementClass).toBe('legacy-allow-admission-deny');
    expect(record?.disposition).toBe('unexplained');
    expect(record?.explained).toBe(false);
    expect(sink.liveAttempts()[0]).toEqual({
      phaseKind: 'REVIEW',
      outcome: 'allow',
      disagreementClass: 'legacy-allow-admission-deny',
    });
  });

  /** `plan → cancelled` is a universal edge, not a guarded IR edge. */
  it('skips an unmodelled edge (no shared-IR entry) without recording', () => {
    const sink = new InMemoryLiveShadowSink();
    observeLiveTransition(
      {
        workflowType: 'feature',
        fromPhase: 'plan',
        toPhase: 'cancelled',
        legacyOutcome: 'allow',
        idempotent: false,
      },
      {},
      deps(sink),
    );
    expect(sink.size).toBe(0);
  });

  it('is error-isolated — a throwing sink never propagates', () => {
    const throwingSink = {
      record(): void {
        throw new Error('sink boom');
      },
    };
    expect(() =>
      observeLiveTransition(
        {
          workflowType: 'feature',
          fromPhase: 'plan',
          toPhase: 'plan-review',
          legacyOutcome: 'allow',
          idempotent: false,
        },
        { artifacts: { plan: 'x' } },
        { sink: throwingSink, context: CTX, health: new LiveShadowHealthCounter() },
      ),
    ).not.toThrow();
  });
});

describe('InMemoryLiveShadowSink — bounded accumulation', () => {
  it('drops the oldest record beyond capacity', () => {
    const sink = new InMemoryLiveShadowSink(2);
    const mk = (i: number): LiveShadowObservationRecord => ({
      attempt: { phaseKind: 'PLAN', outcome: 'allow', disagreementClass: 'agree' },
      decision: {
        attempt: {
          workflowType: 'feature',
          fromPhase: 'a',
          toPhase: 'b',
          phaseKind: 'PLAN',
          attemptId: String(i),
        },
        legacyOutcome: 'allow',
        admission: { status: 'evaluated', verdict: 'allow' },
        disagreementClass: 'agree',
        disposition: 'agree',
        explained: true,
        reason: 'ok',
      },
      edgeKey: `feature:a:b#${i}`,
    });
    sink.record(mk(1));
    sink.record(mk(2));
    sink.record(mk(3));
    expect(sink.size).toBe(2);
    expect(sink.snapshot().map((r) => r.edgeKey)).toEqual([
      'feature:a:b#2',
      'feature:a:b#3',
    ]);
  });
});



/** A trust directory that is unavailable — the admission engine throws. */
const UNAVAILABLE_AUTHORITY: PolicyAuthority = {
  authorizesGateEvidence(): boolean {
    throw new Error('trust directory unavailable');
  },
  authorizesApproval(): boolean {
    throw new Error('trust directory unavailable');
  },
  authorizesWaiver(): boolean {
    throw new Error('trust directory unavailable');
  },
};

const ERRORING_CTX = { ...CTX, authority: UNAVAILABLE_AUTHORITY };

/**
 * Six shared-IR edges, one for each {@link PhaseKind}.
 * Each edge carries a gate or approval obligation, and its route is always legal.
 * Thus the admission engine consults the trust directory on each edge.
 */
const COVERING_EDGES: ReadonlyArray<{
  readonly edge: Omit<LegacyTransitionObservation, 'legacyOutcome' | 'idempotent'>;
  readonly state: Record<string, unknown>;
}> = [
  {
    edge: { workflowType: 'feature', fromPhase: 'plan', toPhase: 'plan-review' },
    state: { artifacts: { plan: 'docs/specs/x.md' } },
  },
  {
    edge: { workflowType: 'feature', fromPhase: 'plan-review', toPhase: 'delegate' },
    state: { planReview: { approved: true } },
  },
  {
    edge: { workflowType: 'feature', fromPhase: 'delegate', toPhase: 'review' },
    /** The projection derives the task facts from the task array, and `team.disbandedOk` is true when no team was spawned. */
    state: { tasks: [{ status: 'complete' }, { status: 'complete' }] },
  },
  {
    edge: { workflowType: 'feature', fromPhase: 'review', toPhase: 'synthesize' },
    state: { reviews: { quality: { status: 'approved' } } },
  },
  {
    edge: { workflowType: 'feature', fromPhase: 'synthesize', toPhase: 'completed' },
    state: { synthesis: { boundaryReached: true } },
  },
  {
    edge: { workflowType: 'debug', fromPhase: 'triage', toPhase: 'investigate' },
    state: { triage: { symptom: 'requests fail' } },
  },
];

/**
 * {@link MINIMUM_LIVE_ATTEMPTS} observations that cover each phase kind and both outcomes.
 * The legacy verdict is an input to an observation, and it alternates to model a mixed live corpus.
 */
function coveringObservations(featureId: string): ReadonlyArray<{
  readonly observation: LegacyTransitionObservation;
  readonly state: Record<string, unknown>;
}> {
  return Array.from({ length: MINIMUM_LIVE_ATTEMPTS }, (_unused, i) => {
    const fixture = COVERING_EDGES[i % COVERING_EDGES.length]!;
    return {
      observation: {
        ...fixture.edge,
        legacyOutcome: i % 2 === 0 ? ('allow' as const) : ('deny' as const),
        idempotent: false,
      },
      state: { ...fixture.state, featureId, phaseAttemptId: `pa-${i}` },
    };
  });
}

/**
 * Health counters make a dead observer detectable, and the cutover gate counts only comparable attempts toward its live conditions.
 * No test increments a health counter. Each counter reading follows a `dispatch()` or `observeLiveTransition` call, so only production code moves the counters.
 * `failSidecarAppends` rejects only the sidecar appends and leaves the authoritative appends unchanged.
 */
describe('DR-23 / T-32 — observer health + gate soundness', () => {
  let stateDir: string;
  let eventStore: EventStore;

  function ctx() {
    return { stateDir, eventStore, enableTelemetry: false };
  }

  beforeEach(async () => {
    stateDir = await mkdtemp(join(tmpdir(), 'live-shadow-health-'));
    eventStore = new EventStore(stateDir);
    await eventStore.initialize();
    liveShadowSink.clear();
    liveShadowHealth.reset();
  });

  afterEach(async () => {
    await flushLiveShadowEvidence();
    liveShadowSink.clear();
    liveShadowHealth.reset();
    eventStore.close();
    await rmrfAsync(stateDir);
  });

  function failSidecarAppends(store: EventStore): () => void {
    const original = store.append.bind(store);
    const patched: EventStore['append'] = async (streamId, event, options) => {
      if (streamId.includes(LIVE_SHADOW_EVIDENCE_STREAM_SEGMENT)) {
        throw new Error('shadow evidence store outage');
      }
      return original(streamId, event, options);
    };
    Object.defineProperty(store, 'append', {
      value: patched,
      configurable: true,
      writable: true,
    });
    return () => {
      Reflect.deleteProperty(store, 'append');
    };
  }

  /** A throwing in-memory sink moves only the `observationsThrew` field. `appendsFailed` does not change. */
  it('ShadowObserver_ObservationThrows_IncrementsThrewCounterAlone', async () => {
    const health = new LiveShadowHealthCounter();
    const throwingSink = {
      record(): void {
        throw new Error('sink boom');
      },
    };
    observeLiveTransition(
      {
        workflowType: 'feature',
        fromPhase: 'plan',
        toPhase: 'plan-review',
        legacyOutcome: 'allow',
        idempotent: false,
      },
      { featureId: 'shadow-health-threw', artifacts: { plan: 'docs/x.md' } },
      { sink: throwingSink, context: CTX, health },
    );

    const snapshot = health.snapshot();
    expect(snapshot.observationsThrew).toBe(1);
    expect(snapshot.attemptsObserved).toBe(1);
    expect(snapshot.appendsFailed).toBe(0);
    expect(snapshot.appendsScheduled).toBe(0);
    expect(snapshot.streamUnresolved).toBe(0);
    expect(liveShadowObserverStatus(snapshot)).toBe('dead');
  });

  /**
   * A state without `featureId` has no evidence stream. This condition counts as a dead observer, and only the `streamUnresolved` field moves.
   * The in-memory cache still records the attempt, but the durable stream holds nothing.
   */
  it('ShadowObserver_UnresolvableStream_IncrementsUnresolvedCounterAlone', async () => {
    const health = new LiveShadowHealthCounter();
    const sink = new InMemoryLiveShadowSink();
    observeLiveTransition(
      {
        workflowType: 'feature',
        fromPhase: 'plan',
        toPhase: 'plan-review',
        legacyOutcome: 'allow',
        idempotent: false,
      },
      { artifacts: { plan: 'docs/x.md' } },
      { sink, context: CTX, health, evidence: { appender: eventStore } },
    );
    await flushLiveShadowEvidence();

    const snapshot = health.snapshot();
    expect(snapshot.streamUnresolved).toBe(1);
    expect(snapshot.attemptsObserved).toBe(1);
    expect(snapshot.appendsScheduled).toBe(0);
    expect(snapshot.appendsFailed).toBe(0);
    expect(snapshot.observationsThrew).toBe(0);
    expect(sink.size).toBe(1);
  });

  /** A dead observer must not read as a quiet one. */
  it('ShadowObserver_DeadAndQuietObservers_AreDifferentReadings', () => {
    expect(liveShadowObserverStatus(ZERO_LIVE_SHADOW_HEALTH)).toBe('unobserved');
    expect(
      liveShadowObserverStatus({
        ...ZERO_LIVE_SHADOW_HEALTH,
        attemptsObserved: 20,
        appendsScheduled: 20,
        appendsFailed: 20,
      }),
    ).toBe('dead');
    expect(
      liveShadowObserverStatus({
        ...ZERO_LIVE_SHADOW_HEALTH,
        attemptsObserved: 20,
        appendsScheduled: 20,
        appendsSucceeded: 19,
        appendsFailed: 1,
      }),
    ).toBe('degraded');
  });

  function cleanCorpus(): ShadowDecisionRecord[] {
    return [
      {
        attempt: {
          workflowType: 'feature',
          fromPhase: 'a',
          toPhase: 'b',
          phaseKind: 'IMPLEMENT',
        },
        legacyOutcome: 'allow',
        admission: { status: 'evaluated', verdict: 'allow' },
        disagreementClass: 'agree',
        disposition: 'agree',
        explained: true,
        reason: 'agree',
      },
    ];
  }

  async function driveCoveringAttempts(
    featureId: string,
    context: typeof CTX,
  ): Promise<{ sink: InMemoryLiveShadowSink; health: LiveShadowHealthCounter }> {
    const sink = new InMemoryLiveShadowSink();
    const health = new LiveShadowHealthCounter();
    for (const { observation, state } of coveringObservations(featureId)) {
      observeLiveTransition(observation, state, {
        sink,
        context,
        health,
        evidence: { appender: eventStore },
      });
    }
    await flushLiveShadowEvidence();
    return { sink, health };
  }

  /**
   * The trust directory is unavailable, so each adjudication throws, and the production classifier assigns `shadow-error`.
   * The clean corpus holds nothing unexplained, so only the live conditions can block.
   * The test reads `durableAttempts` from the durable sidecar stream, not from the in-memory buffer.
   * The attempts cover each phase kind and both legacy outcomes, and the observer is healthy. The gate still blocks, because no attempt is comparable.
   */
  it('CutoverGate_AllAttemptsErrored_DoesNotSatisfyLiveConditions', async () => {
    const featureId = 'cutover-all-errored';
    const { sink, health } = await driveCoveringAttempts(featureId, ERRORING_CTX);

    expect(sink.size).toBe(MINIMUM_LIVE_ATTEMPTS);
    expect(
      sink.decisionRecords().every((r) => r.admission.status === 'error'),
    ).toBe(true);

    const durableAttempts = await readDurableShadowAttempts(eventStore, [featureId]);
    expect(durableAttempts.length).toBe(MINIMUM_LIVE_ATTEMPTS);

    const report = evaluateCutoverGate({
      corpusRecords: cleanCorpus(),
      liveAttempts: sink.liveAttempts(),
      durableAttempts,
      observerHealth: health.snapshot(),
    });

    expect(report.liveAttemptCount).toBe(MINIMUM_LIVE_ATTEMPTS);
    expect(
      new Set(sink.liveAttempts().map((a) => a.phaseKind)),
    ).toEqual(new Set(ALL_PHASE_KINDS));
    expect(new Set(sink.liveAttempts().map((a) => a.outcome))).toEqual(
      new Set(['allow', 'deny']),
    );
    expect(report.observerStatus).toBe('healthy');

    expect(report.satisfied).toBe(false);
    expect(report.comparableLiveAttemptCount).toBe(0);
    expect(report.liveDisagreementClasses['shadow-error']).toBe(
      MINIMUM_LIVE_ATTEMPTS,
    );
    expect(report.durableDisagreementClasses['admission-indeterminate']).toBe(
      MINIMUM_LIVE_ATTEMPTS,
    );
    expect(new Set(report.unmet)).toEqual(
      new Set([
        'live-attempt-threshold',
        'phase-kind-coverage',
        'outcome-coverage',
        'live-disagreement-class',
      ]),
    );
  });

  /** The same edges and driver run with a working admission engine. If no input satisfies the gate, the errored-attempts test proves nothing. */
  it('CutoverGate_ComparableAttempts_SatisfyLiveConditions', async () => {
    const featureId = 'cutover-all-comparable';
    const { sink, health } = await driveCoveringAttempts(featureId, CTX);

    expect(
      sink.decisionRecords().every((r) => r.admission.status === 'evaluated'),
    ).toBe(true);

    const durableAttempts = await readDurableShadowAttempts(eventStore, [featureId]);
    const report = evaluateCutoverGate({
      corpusRecords: cleanCorpus(),
      liveAttempts: sink.liveAttempts(),
      durableAttempts,
      observerHealth: health.snapshot(),
    });

    expect(report.comparableLiveAttemptCount).toBe(MINIMUM_LIVE_ATTEMPTS);
    expect(report.nonComparableDurableAttemptCount).toBe(0);
    expect(report.observerStatus).toBe('healthy');
    expect(report.unmet).toEqual([]);
    expect(report.satisfied).toBe(true);
  });

  /** Comparable in-memory attempts whose durable evidence never lands do not satisfy the gate. The health counter is part of the gate decision. */
  it('CutoverGate_DeadObserver_CannotPresentAsCleanEvidence', async () => {
    const featureId = 'cutover-dead-observer';
    const restore = failSidecarAppends(eventStore);
    let sink: InMemoryLiveShadowSink;
    let health: LiveShadowHealthCounter;
    try {
      ({ sink, health } = await driveCoveringAttempts(featureId, CTX));
    } finally {
      restore();
    }

    const durableAttempts = await readDurableShadowAttempts(eventStore, [featureId]);
    expect(durableAttempts).toEqual([]);

    const report = evaluateCutoverGate({
      corpusRecords: cleanCorpus(),
      liveAttempts: sink.liveAttempts(),
      durableAttempts,
      observerHealth: health.snapshot(),
    });

    expect(report.comparableLiveAttemptCount).toBe(MINIMUM_LIVE_ATTEMPTS);
    expect(report.observerStatus).toBe('dead');
    expect(report.satisfied).toBe(false);
    expect(new Set(report.unmet)).toEqual(
      new Set(['live-disagreement-class', 'live-observer-health']),
    );
  });

  /** The authoritative feature stream carries no `admission.` events, so a reader that points at it returns nothing. */
  it('CutoverGate_ReadsTheSidecarStream_NotTheAuthoritativeOne', async () => {
    const featureId = 'cutover-sidecar-read';
    await driveCoveringAttempts(featureId, CTX);

    const fromSidecar = await readDurableShadowAttempts(eventStore, [featureId]);
    expect(fromSidecar.length).toBe(MINIMUM_LIVE_ATTEMPTS);

    const authoritative = await eventStore.query(featureId);
    expect(authoritative.filter((e) => e.type.startsWith('admission.'))).toEqual(
      [],
    );
  });
});
