import { createHash, randomUUID } from 'node:crypto';

import {
  PhaseAttemptIdSchema,
  type PhaseAttemptId,
} from './admission/types.js';

/** Allocate the opaque identity persisted with a workflow's initial entry. */
export function allocateInitialPhaseAttemptId(): PhaseAttemptId {
  return PhaseAttemptIdSchema.parse(randomUUID());
}

/**
 * Read the active phase-attempt stamp from a workflow state.
 * The stamp is passthrough data that the closed `WorkflowState` shape does not declare.
 * A value that is not a string gives `undefined`.
 */
export function readPhaseAttemptId(state: unknown): string | undefined {
  if (typeof state !== 'object' || state === null) return undefined;
  if (!('phaseAttemptId' in state)) return undefined;
  const value = state.phaseAttemptId;
  return typeof value === 'string' ? value : undefined;
}

/**
 * Allocate a retry-stable identity for one phase-entry decision.
 *
 * The persisted active attempt is the predecessor in the attempt chain.
 * Concurrent callers deciding the same edge converge on one ID, while every
 * legal re-entry has a different predecessor. A state with no active attempt uses its stream
 * version as the predecessor.
 */
export function allocatePhaseAttemptId(
  featureId: string,
  from: string,
  to: string,
  predecessorPhaseAttemptId: unknown,
  streamVersion: number,
): PhaseAttemptId {
  const predecessor =
    typeof predecessorPhaseAttemptId === 'string'
      ? `attempt:${predecessorPhaseAttemptId}`
      : `version:${streamVersion}`;
  const digest = createHash('sha256')
    .update(`${featureId}\0${predecessor}\0${from}\0${to}`)
    .digest('hex');
  return PhaseAttemptIdSchema.parse(`phase-attempt:${digest}`);
}
