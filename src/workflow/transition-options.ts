/**
 * The transition options of a project config.
 * Settle and the guard fold read the same options.
 */

import type { ResolvedProjectConfig } from '../config/resolve.js';
import type { GuardConfigOptions } from '../projections/guard-input/config.js';

/** The options of a transition: the guard config and the skipped phases. */
export interface TransitionOptions extends GuardConfigOptions {
  readonly skipPhases?: readonly string[];
}

/**
 * Returns the transition options of a project config.
 * No config, or a config that sets no option, gives `undefined`.
 */
export function transitionOptionsOf(projectConfig: ResolvedProjectConfig | undefined): TransitionOptions | undefined {
  const skipPhases = projectConfig?.workflow.skipPhases;
  const requiredReviews = projectConfig?.workflow.requiredReviews;
  const maxPlanRevisions = projectConfig?.workflow.maxPlanRevisions;
  const options: TransitionOptions = {
    ...(skipPhases !== undefined && skipPhases.length > 0 ? { skipPhases } : {}),
    ...(requiredReviews !== undefined && requiredReviews.length > 0 ? { requiredReviews } : {}),
    ...(typeof maxPlanRevisions === 'number' ? { maxPlanRevisions } : {}),
  };
  return Object.keys(options).length > 0 ? options : undefined;
}
