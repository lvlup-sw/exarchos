import { EVENT_DATA_SCHEMAS, isBuiltInEventType } from '../../../src/events/schemas.js';

/** Suites whose product modules were removed with their event readers. */
export const RETIRED_EVENT_MODULE_TESTS = [
  { path: 'tests/architecture/event-authority-contracts.test.ts', subject: 'src/events/partition/event-authority.ts' },
  { path: 'tests/architecture/event-authority-raw-readers.test.ts', subject: 'src/events/partition/reader-census.ts' },
  { path: 'tests/unit/dispatch/core/interceptors/session-machinery.test.ts', subject: 'src/dispatch/core/interceptors/session-machinery.ts' },
  { path: 'tests/unit/events/event-authority-partition.test.ts', subject: 'src/events/partition/authority.ts' },
  { path: 'tests/unit/events/provider-area-audit.test.ts', subject: 'src/events/provider-area-audit.ts' },
  { path: 'tests/unit/events/secondary-view-telemetry-dependence.test.ts', subject: 'src/events/partition/view-dependence.ts' },
  { path: 'tests/unit/verbs/worktree/projections/worktrees.test.ts', subject: 'src/verbs/worktree/projections/worktrees.ts' },
  { path: 'tests/unit/verbs/worktree/pure/path-containment.test.ts', subject: 'src/verbs/worktree/pure/path-containment.ts' },
  { path: 'tests/unit/workflow/admission/phase-attempt-state.test.ts', subject: 'src/workflow/admission/phase-attempt-state.ts' },
  { path: 'tools/conformance/src/ctk/replay.test.ts', subject: 'src/workflow/admission/phase-attempt-state.ts' },
] as const;

/** Suites for removed event types whose source module still has other responsibilities. */
export const RETIRED_EVENT_TYPE_TESTS = [
  { path: 'tests/unit/events/refinement-schema.test.ts', events: ['quality.refinement.suggested'] },
  { path: 'tests/unit/events/remediation-schemas.test.ts', events: ['remediation.attempted', 'remediation.succeeded'] },
  { path: 'tests/unit/projections/merge-rollback-replay.regression.test.ts', events: ['merge.rollback', 'merge.recovered'] },
  { path: 'tests/unit/projections/telemetry/foundation.test.ts', events: ['tool.invoked', 'tool.completed', 'tool.errored'] },
] as const;

export function liveRetiredEventTypes(events: readonly string[]): readonly string[] {
  return events.filter((event) => isBuiltInEventType(event) || Object.hasOwn(EVENT_DATA_SCHEMAS, event));
}
