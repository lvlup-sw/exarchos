/**
 * The transition options of a project config.
 * Settle and the guard fold read the same options.
 */

import type { ResolvedProjectConfig } from '../config/resolve.js';
import type { GuardConfigOptions } from '../projections/guard-input/config.js';

/** The checkpoint gate of a project config: the operation threshold and the two enforcement points. */
export interface CheckpointEnforcementConfig {
  operationThreshold: number;
  enforceOnPhaseTransition: boolean;
  enforceOnWaveDispatch: boolean;
}

/** The options of a transition: the guard config, the skipped phases and the checkpoint gate. */
export interface TransitionOptions extends GuardConfigOptions {
  readonly skipPhases?: readonly string[];
  readonly checkpoint?: CheckpointEnforcementConfig;
}

/**
 * Returns the transition options of a project config.
 * No config, or a config that sets no option, gives `undefined`.
 */
export function transitionOptionsOf(projectConfig: ResolvedProjectConfig | undefined): TransitionOptions | undefined {
  const skipPhases = projectConfig?.workflow.skipPhases;
  const requiredReviews = projectConfig?.workflow.requiredReviews;
  const checkpoint: CheckpointEnforcementConfig | undefined = projectConfig?.checkpoint;
  const maxPlanRevisions = projectConfig?.workflow.maxPlanRevisions;
  const options: TransitionOptions = {
    ...(skipPhases !== undefined && skipPhases.length > 0 ? { skipPhases } : {}),
    ...(requiredReviews !== undefined && requiredReviews.length > 0 ? { requiredReviews } : {}),
    ...(checkpoint !== undefined ? { checkpoint } : {}),
    ...(typeof maxPlanRevisions === 'number' ? { maxPlanRevisions } : {}),
  };
  return Object.keys(options).length > 0 ? options : undefined;
}
