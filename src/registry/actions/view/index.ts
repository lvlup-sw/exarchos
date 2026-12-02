/**
 * The `remit` action list: the stored-workflow reads `inspect` and `export`. The order of
 * the list is the order that clients see. The shared `describe` action is last.
 */

import { normalizeActionContract } from '../../action-contract.js';
import type { BuiltinToolAction } from '../../types.js';
import { lifecycleViewActions } from './lifecycle.js';

/** The stored-workflow reads. Schema describe is one shared verb, not a member of this list. */
export const viewActions: readonly BuiltinToolAction[] = [
  ...lifecycleViewActions,
];

for (const action of viewActions) {
  normalizeActionContract(action.actionContract, { annotations: action.annotations });
}
