// Tier and lifecycle annotations for every built-in event type.
//
// `schemas.ts` derives `EVENT_EMISSION_REGISTRY` from {@link ANNOTATED_EVENTS}. This table is
// therefore the single authority for the emission source of each registered event.
// Each entry comes from two measurements: the code that appends the event, and the reducers
// and views that fold it.
//
// This module does not name `EventAnnotationSource`, not even as a type. The reachability checks
// follow type-only imports, and that name makes `contract/declaration.ts` reachable from every
// registration site. A registration site must not import that envelope. The proof that this table
// implements the port is in `event-declarations.ts`.

import type { EventEmissionSource } from './schemas.js';
import {
  findTierSourceDisagreement,
  resolveEmissionSource,
  type EventRegistration,
  type TierSourceDisagreement,
} from './event-registration.js';

/**
 * The source that `EVENT_EMISSION_REGISTRY` declares for each event type, keyed by name.
 * Each census function takes it as a parameter, so a test can seed a disagreement without a
 * change to the live registry.
 */
export type DeclaredEmissionSources = Readonly<Record<string, EventEmissionSource>>;

/**
 * The annotation for each built-in event type, keyed by the bare event-type name.
 * The key type is `string`, not `EventType`, so the census test can find a missing event.
 *
 * For a `capability` entry, `provider` is the tool whose handler appends the event. `consumedBy`
 * lists each reducer or view whose arm for the event changes state. No-op arms do not count.
 * An `operation-record` entry has no consumer fold, so it cannot be `capability`.
 * A `judgment` entry names the gate that carries the verdict. The model writes only the content.
 */
export const EVENT_ANNOTATIONS: Readonly<Record<string, EventRegistration>> = Object.freeze({
  'workflow.started': { lifecycle: 'active', tier: 'substrate', rationale: 'transition-record' },
  'workflow.transition': { lifecycle: 'active', tier: 'substrate', rationale: 'transition-record' },
  /**
   * `phase.entered` freezes the resolved obligation, and `phase.exited` records the aggregate
   * gate status. A replay uses the obligation recorded by prepare or settle.
   */
  'phase.entered': { lifecycle: 'active', tier: 'substrate', rationale: 'transition-record' },
  'phase.exited': { lifecycle: 'active', tier: 'substrate', rationale: 'transition-record' },

  'state.patched': { lifecycle: 'active', tier: 'substrate', rationale: 'append-path' },
  'workspace.resolved': { lifecycle: 'active', tier: 'substrate', rationale: 'append-path' },
  'elicitation.requested': { lifecycle: 'active', tier: 'substrate', rationale: 'append-path' },
  'elicitation.fulfilled': { lifecycle: 'active', tier: 'substrate', rationale: 'append-path' },
  'elicitation.declined': { lifecycle: 'active', tier: 'substrate', rationale: 'append-path' },
  /**
   * `publishProjectionFreshness` appends these on the `meta/projection-health` stream after it
   * compares a cursor with the stream tail.
   */
  'projection.degraded': { lifecycle: 'active', tier: 'substrate', rationale: 'session-lifecycle' },
  'projection.recovered': {
    lifecycle: 'active',
    tier: 'substrate',
    rationale: 'session-lifecycle',
  },
  'diagnostic.executed': { lifecycle: 'active', tier: 'substrate', rationale: 'operation-record' },
  'command.resolved': { lifecycle: 'active', tier: 'substrate', rationale: 'operation-record' },
  'feedback.recorded': { lifecycle: 'active', tier: 'substrate', rationale: 'operation-record' },
  'onboard.requested': { lifecycle: 'active', tier: 'substrate', rationale: 'operation-record' },
  'onboard.executed': { lifecycle: 'active', tier: 'substrate', rationale: 'operation-record' },
  'export.requested': { lifecycle: 'active', tier: 'substrate', rationale: 'operation-record' },
  'export.executed': { lifecycle: 'active', tier: 'substrate', rationale: 'operation-record' },
  /**
   * The post-dispatch verifier finds a missed emission and appends this record in the same pass.
   * People read the record, but no code folds it.
   */
  'emission.violated': { lifecycle: 'active', tier: 'substrate', rationale: 'operation-record' },
  /** The executor appends this record after the commit or the failure of each segment that settle runs. */
  'orchestrate.intent_executed': {
    lifecycle: 'active',
    tier: 'substrate',
    rationale: 'operation-record',
  },
  /** The `settle` handler appends this record for every outcome. */
  'execution.settled': {
    lifecycle: 'active',
    tier: 'substrate',
    rationale: 'operation-record',
  },
  /**
   * The `prepare` handler appends this record when the capsule and its definition are in custody.
   * `settle` reads it to verify a capsule, which is not a fold.
   */
  'workflow.prepared': {
    lifecycle: 'active',
    tier: 'substrate',
    rationale: 'operation-record',
  },
  /**
   * When `settle` holds a batch, it appends one proposal for each deviation. A later `settle`
   * call on that batch appends one decision for each proposal. Only `settle` reads these events.
   */
  'deviation.proposed': { lifecycle: 'active', tier: 'substrate', rationale: 'operation-record' },
  'deviation.decided': { lifecycle: 'active', tier: 'substrate', rationale: 'operation-record' },
  /**
   * `settle` appends one row when a decision round accepts a material deviation. It reads the rows
   * back to number the next revision, and no registered reducer folds them.
   */
  'design.revised': { lifecycle: 'active', tier: 'substrate', rationale: 'operation-record' },
  /**
   * `prepare` appends one row with the first capsule that it compiles after a design revision.
   * The row is the record of that recompile, and no registered reducer folds it.
   */
  'capsule.recompiled': { lifecycle: 'active', tier: 'substrate', rationale: 'operation-record' },
  /** `prepare` appends this announcement in the same commit as the prepared record. */
  'task.assigned': {
    lifecycle: 'active',
    tier: 'capability',
    provider: 'remit',
    consumedBy: ['workflow-state@v1'],
  },
  'task.completed': {
    lifecycle: 'active',
    tier: 'capability',
    provider: 'remit',
    consumedBy: ['workflow-state@v1'],
  },
  /** Task completion reads this row when a later failure reopens a completed task. */
  'task.failed': {
    lifecycle: 'active',
    tier: 'capability',
    provider: 'remit',
    consumedBy: ['workflow-state@v1'],
  },
  /** Settle appends this row when a stage returns to an earlier stage. */
  'workflow.fix-cycle': { lifecycle: 'active', tier: 'substrate', rationale: 'operation-record' },
  'gate.executed': {
    lifecycle: 'active',
    tier: 'capability',
    provider: 'remit',
    consumedBy: ['workflow-state@v1'],
  },
  /**
   * Only the evaluation harness under `tools/` appends this event, outside the governed source
   * root. The eval-results view that folded it is deleted, so it is an operation record.
   */
  'eval.judge.calibrated': { lifecycle: 'active', tier: 'substrate', rationale: 'operation-record' },
  /** The evaluation harness appends this row when a suite starts. */
  'eval.run.started': {
    lifecycle: 'active',
    tier: 'substrate',
    rationale: 'operation-record',
  },
  /** The evaluation harness appends this row when one case finishes. */
  'eval.case.completed': { lifecycle: 'active', tier: 'substrate', rationale: 'operation-record' },
  /** The evaluation harness appends this row when a suite finishes. */
  'eval.run.completed': { lifecycle: 'active', tier: 'substrate', rationale: 'operation-record' },
  /**
   * `verbs/gates/gate-runner.ts` appends this event and `gate.executed` in one body, so
   * both name the verb router.
   */
  'admission.evidence-recorded': {
    lifecycle: 'active',
    tier: 'capability',
    provider: 'remit',
    consumedBy: ['workflow-state@v1'],
  },
});

/**
 * The annotations as an `EventAnnotationSource` for `eventDeclarations` and
 * `openEventDeclarationSeam`. The result is `undefined` for a custom type registered at runtime.
 */
export const ANNOTATED_EVENTS: {
  readonly registrationOf: (eventType: string) => EventRegistration | undefined;
} = Object.freeze({
  registrationOf: (eventType: string): EventRegistration | undefined => EVENT_ANNOTATIONS[eventType],
});

/**
 * Registered event types with no annotation, sorted for a stable failure message.
 * Each census in this module returns a list, not a count, so a caller can print the subjects.
 */
export function unannotatedEventTypes(
  registeredTypes: Iterable<string>,
  annotations: typeof ANNOTATED_EVENTS = ANNOTATED_EVENTS,
): readonly string[] {
  const missing: string[] = [];
  for (const eventType of registeredTypes) {
    if (annotations.registrationOf(eventType) === undefined) missing.push(eventType);
  }
  return Object.freeze(missing.sort());
}

/**
 * Annotated event types that no registration claims. This census finds a misspelled key, which
 * otherwise looks the same as a missing annotation.
 */
export function unregisteredAnnotations(
  registeredTypes: Iterable<string>,
  annotations: Readonly<Record<string, EventRegistration>> = EVENT_ANNOTATIONS,
): readonly string[] {
  const registered = new Set(registeredTypes);
  return Object.freeze(Object.keys(annotations).filter((k) => !registered.has(k)).sort());
}

/**
 * The report-coupled event types: each annotated type whose axes resolve to `'model'`. The model
 * must remember to append each one, so context pressure drops these first. The result comes from
 * {@link resolveEmissionSource}, not from the registry `source` column.
 */
export function reportCoupledEventTypes(
  registeredTypes: Iterable<string>,
  annotations: typeof ANNOTATED_EVENTS = ANNOTATED_EVENTS,
): readonly string[] {
  const coupled: string[] = [];
  for (const eventType of registeredTypes) {
    const registration = annotations.registrationOf(eventType);
    if (registration === undefined) continue;
    if (resolveEmissionSource(registration) === 'model') coupled.push(eventType);
  }
  return Object.freeze(coupled.sort());
}

/** One registration's tier/lifecycle disagreeing with the source the registry declares for it. */
export interface AnnotatedDisagreement extends TierSourceDisagreement {
  readonly eventType: string;
}

/**
 * Every annotated type whose derived source differs from the declared one. `declared` is a
 * parameter so that a test can seed a disagreement. Lifecycle sets the source of a `planned` or
 * `retired` entry, and the tier sets it only for an `active` entry.
 */
export function tierSourceDisagreements(
  declared: DeclaredEmissionSources,
  annotations: typeof ANNOTATED_EVENTS = ANNOTATED_EVENTS,
): readonly AnnotatedDisagreement[] {
  const out: AnnotatedDisagreement[] = [];
  for (const eventType of Object.keys(declared).sort()) {
    const registration = annotations.registrationOf(eventType);
    if (registration === undefined) continue;
    const declaredSource = declared[eventType];
    if (declaredSource === undefined) continue;
    const disagreement = findTierSourceDisagreement(registration, declaredSource);
    if (disagreement !== undefined) out.push(Object.freeze({ eventType, ...disagreement }));
  }
  return Object.freeze(out);
}

type Expect<T extends true> = T;
type Assignable<A, B> = [A] extends [B] ? true : false;

/**
 * Each table value is an {@link EventRegistration}. A weaker value fails here at the table, for
 * example a missing `consumedBy` or a rationale outside the closed vocabulary.
 * This proof is in a source file because `tsconfig.json` excludes test files from the typecheck.
 * @proof
 */
export type _EventAnnotations_TableValues_AreRegistrations = Expect<
  Assignable<(typeof EVENT_ANNOTATIONS)[string], EventRegistration>
>;
