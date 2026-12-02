/**
 * The `remit` action list, assembled from its families in a fixed order.
 * The order is part of the surface: it sets the sequence in `describe`, and the recorded action
 * snapshot compares against it. The shared `describe` action comes last, as in each visible
 * composite tool.
 */

import type { BuiltinToolAction } from '../../types.js';
import { doctorActions } from './doctor.js';
import { onboardingActions } from './onboarding.js';
import { prepareActions } from './prepare.js';
import { readPreparedCapsuleActions } from './read-prepared-capsule.js';
import { settleActions } from './settle.js';

/** The public orchestrate verbs. Schema describe is one shared verb, not a member of this list. */
export const orchestrateActions: readonly BuiltinToolAction[] = [
  ...doctorActions,
  ...onboardingActions,
  ...prepareActions,
  ...readPreparedCapsuleActions,
  ...settleActions,
];
