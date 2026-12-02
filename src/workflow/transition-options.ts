/**
 * The transition options of a project config.
 * Settle and the guard fold read the same options.
 */

import type { ResolvedProjectConfig } from '../config/resolve.js';
import type { GuardConfigOptions } from '../projections/guard-input/config.js';
import type { CheckpointEnforcementConfig } from './checkpoint.js';

/** The options of a transition: the guard config, the skipped phases and the checkpoint gate. */
export interface TransitionOptions extends GuardConfigOptions {
  readonly skipPhases?: readonly string[];
  readonly checkpoint?: CheckpointEnforcementConfig;
}

/**
 * Returns the transition options of a project config.
 * A NoCoverage budget that is negative or not an integer becomes 0.
 * No config, or a config that sets no option, gives `undefined`.
 */
export function transitionOptionsOf(projectConfig: ResolvedProjectConfig | undefined): TransitionOptions | undefined {
  const skipPhases = projectConfig?.workflow.skipPhases;
  const requiredReviews = projectConfig?.workflow.requiredReviews;
  const checkpoint: CheckpointEnforcementConfig | undefined = projectConfig?.checkpoint;
  const maxPlanRevisions = projectConfig?.workflow.maxPlanRevisions;
  const mutationEnforcement = projectConfig?.review.mutationEnforcement;
  const mutationParams = projectConfig?.review.gates['mutation-adequacy']?.params;
  const mutationThreshold = mutationParams?.threshold;
  const maxNoCoverageRaw = mutationParams?.maxNoCoverage;
  const maxNoCoverage =
    typeof maxNoCoverageRaw === 'number' && Number.isInteger(maxNoCoverageRaw) && maxNoCoverageRaw >= 0
      ? maxNoCoverageRaw
      : 0;
  const options: TransitionOptions = {
    ...(skipPhases !== undefined && skipPhases.length > 0 ? { skipPhases } : {}),
    ...(requiredReviews !== undefined && requiredReviews.length > 0 ? { requiredReviews } : {}),
    ...(checkpoint !== undefined ? { checkpoint } : {}),
    ...(typeof maxPlanRevisions === 'number' ? { maxPlanRevisions } : {}),
    ...(mutationEnforcement !== undefined ? { mutationEnforcement, maxNoCoverage } : {}),
    ...(typeof mutationThreshold === 'number' ? { mutationThreshold } : {}),
  };
  return Object.keys(options).length > 0 ? options : undefined;
}
