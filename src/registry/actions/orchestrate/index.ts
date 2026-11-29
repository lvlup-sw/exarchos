/**
 * The `exarchos_orchestrate` action list, assembled from its families in a fixed order.
 * The order is part of the surface: it sets the sequence in `describe`, and the recorded action
 * snapshot compares against it. The shared `describe` action comes last, as in each visible
 * composite tool.
 */

import { makeDescribeAction } from '../../describe-actions.js';
import type { BuiltinToolAction } from '../../types.js';
import { doctorActions } from './doctor.js';
import { onboardingActions } from './onboarding.js';
import { prepareActions } from './prepare.js';
import { readPreparedCapsuleActions } from './read-prepared-capsule.js';
import { settleActions } from './settle.js';

export const orchestrateActions: readonly BuiltinToolAction[] = [
  ...doctorActions,
  ...onboardingActions,
  ...prepareActions,
  ...readPreparedCapsuleActions,
  ...settleActions,
  makeDescribeAction('exarchos_orchestrate.describe'),
];
