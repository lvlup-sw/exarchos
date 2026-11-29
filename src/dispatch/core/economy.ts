/**
 * The shared response-economy kit for dispatch paths. A consumer applies two guards in order:
 *   1. A deterministic item cap when the caller omits `limit`.
 *   2. A measured-size summary. If the capped payload is still over
 *      `qualityHints.outputTokenThreshold`, the consumer returns counts by group and a small first
 *      page instead of each item.
 *
 * The guard fails open. If the threshold does not resolve to a finite positive number, only the
 * item cap applies.
 */

import { getQualityHintThreshold, type QualityHintsConfig } from '../../workflow/capabilities/resolver.js';

/** How many detail rows the measured-size summary keeps as its first page. */
export const SUMMARY_FIRST_PAGE_ITEMS = 10;

/**
 * Estimate output tokens as `Math.ceil(byteLength / 4)` over `JSON.stringify(payload)`. It must stay
 * the same as the estimate in `projections/telemetry/middleware.ts`, so both agree on the threshold.
 */
export function estimateOutputTokens(payload: unknown): number {
  let text: string;
  try {
    text = JSON.stringify(payload);
  } catch {
    text = '{}';
  }
  return Math.ceil(Buffer.byteLength(text, 'utf-8') / 4);
}
