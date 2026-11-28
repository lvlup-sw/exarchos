/**
 * The `exarchos_view` action list: the stored-workflow reads `inspect` and `export`. The order of
 * the list is the order that clients see. The shared `describe` action is last.
 */

import { normalizeActionContract } from '../../action-contract.js';
import { makeDescribeAction } from '../../describe-actions.js';
import type { BuiltinToolAction } from '../../types.js';
import { lifecycleViewActions } from './lifecycle.js';

export const viewActions: readonly BuiltinToolAction[] = [
  ...lifecycleViewActions,
  makeDescribeAction('exarchos_view.describe'),
];

for (const action of viewActions) {
  normalizeActionContract(action.actionContract, { annotations: action.annotations });
}
