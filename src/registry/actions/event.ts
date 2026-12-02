/**
 * The actions of the `remit` composite tool: `describe` only.
 * The generic writers (append, batch_append) and the generic read (query) are retired, and the retired-action table refuses them.
 */
import { makeEventDescribeAction } from '../describe-actions.js';
import type { BuiltinToolAction } from '../types.js';

/** The actions of the `remit` composite tool. */
export const eventActions: readonly BuiltinToolAction[] = [
  makeEventDescribeAction(),
];
