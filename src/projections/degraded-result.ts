/**
 * The typed degraded result for a read whose coverage is undecidable.
 *
 * `PROJECTION_DEGRADED` does not mean stale. A lag that a re-fold can close is folded
 * forward by `fold-at-tail.ts` before the read answers. The code means that a fold
 * finished short of its pinned tail, because the log did not produce events that a
 * cursor already counted. No re-fold closes that gap, so the read gives no answer.
 * The durable `projection.degraded` row is an observation at one time, not a current fact.
 * A read must not refuse because of that row, or a healthy stream stays blocked.
 *
 * The four outcomes stay separate:
 * - Healthy answer: `success: true` with a payload folded to the tail.
 * - No data: `success: true` with an empty payload, or a domain code such as `STATE_NOT_FOUND`.
 * - Undecidable: `success: false` with `code: 'PROJECTION_DEGRADED'`.
 * - Genuine fault: `success: false` with a different code.
 */

import type { ToolResult } from '../format.js';
import { ProjectionCoverageError } from './fold-at-tail.js';
import {
  readProjectionDegradedState,
  type DurableProjectionDegradedState,
  type ProjectionDegradationReason,
  type ProjectionHealthJournal,
} from './freshness.js';

/**
 * The reserved error code for a read whose coverage is undecidable.
 *
 * Other failures must not use this code, so `code === PROJECTION_DEGRADED` never
 * overlaps a domain error.
 */
export const PROJECTION_DEGRADED_ERROR_CODE = 'PROJECTION_DEGRADED';

/**
 * The typed degraded payload on `error.projectionDegraded`.
 *
 * It copies the durable state, so a consumer can act on the verdict without a read
 * of the health stream.
 */
export interface ProjectionDegradedDetail {
  /** The assessed stream (the workflow / feature id). */
  readonly streamId: string;
  readonly reason: ProjectionDegradationReason;
  /** `MAX(events.sequence)` for the stream when the disagreement was observed. */
  readonly eventTail: number;
  /** The worst (trailing or contradicting) projection cursor observed. */
  readonly projectionCursor: number;
  /** `eventTail - projectionCursor`. It is negative when a projection runs ahead. */
  readonly lag: number;
  /** The folds that disagree with the tail, worst first. */
  readonly staleViews: readonly string[];
  /** Envelope timestamp of the publishing `projection.degraded` event. */
  readonly observedAt: string;
  /** Sequence of the publishing event on `meta/projection-health`. */
  readonly sequence: number;
}

/** Narrow the durable state to the wire detail. */
function toProjectionDegradedDetail(
  state: DurableProjectionDegradedState,
): ProjectionDegradedDetail {
  return {
    streamId: state.streamId,
    reason: state.reason,
    eventTail: state.eventTail,
    projectionCursor: state.projectionCursor,
    lag: state.lag,
    staleViews: state.staleViews,
    observedAt: state.observedAt,
    sequence: state.sequence,
  };
}

function describe(detail: ProjectionDegradedDetail): string {
  return detail.reason === 'projection-behind'
    ? `a fold of it finished ${detail.lag} event(s) short of the tail it was pinned against (tail ${detail.eventTail}, cursor ${detail.projectionCursor})`
    : `a fold of it claims ${Math.abs(detail.lag)} event(s) the log cannot produce (tail ${detail.eventTail}, cursor ${detail.projectionCursor})`;
}

/** The remedy for this result, or `undefined` when the remedy names the failing call. */
function remedyFor(
  streamId: string,
  context?: { readonly tool?: string | undefined; readonly action?: string | undefined },
): { tool: string; params: Record<string, unknown> } | undefined {
  const remedy = { tool: REMEDY_TOOL, params: { action: REMEDY_ACTION, featureId: streamId } };
  return isSameCall(remedy, context) ? undefined : remedy;
}

const REMEDY_TOOL = 'exarchos_view';
const REMEDY_ACTION = 'export';

/** True when a suggestion names the call that produced the error. Tests call it directly. */
export function isSameCall(
  remedy: { tool: string; params: Record<string, unknown> },
  context?: { readonly tool?: string | undefined; readonly action?: string | undefined },
): boolean {
  return remedy.tool === context?.tool && remedy.params['action'] === context?.action;
}

/** True when a result is the reserved degraded refusal (and not a domain error). */
export function isProjectionDegradedResult(result: ToolResult): boolean {
  return result.success === false && result.error?.code === PROJECTION_DEGRADED_ERROR_CODE;
}
