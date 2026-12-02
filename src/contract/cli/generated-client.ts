/**
 * The CLI client addresses a verb by name and calls `handleActionRequest` in process.
 * An unknown name returns `UNKNOWN_ACTION` and dispatches nothing.
 */

import { handleActionRequest } from '../action-request.js';
import type { DispatchContext } from '../../dispatch/core/dispatch.js';
import { envelopeToToolResult, type ToolResult } from '../../format.js';
import { getActions } from '../../registry.js';

/** The diagnostic for a verb that the registry does not hold. */
export class UnknownContractActionError extends Error {
  override readonly name = 'UnknownContractActionError';

  constructor(readonly actionId: string) {
    super(`Verb "${actionId}" is not in the registry.`);
  }
}

/** The public verb names. */
export function contractActionIds(): Promise<ReadonlySet<string>> {
  return Promise.resolve(new Set(getActions().map((action) => action.name)));
}

/** Invokes one verb through dispatch and returns the tool result. */
export async function invokeContractAction(
  actionId: string,
  args: Record<string, unknown>,
  ctx: DispatchContext,
): Promise<ToolResult> {
  const known = await contractActionIds();
  if (!known.has(actionId)) {
    const diagnostic = new UnknownContractActionError(actionId);
    return {
      success: false,
      error: {
        code: 'UNKNOWN_ACTION',
        message: diagnostic.message,
        action: actionId,
      },
    };
  }
  const envelope = await handleActionRequest(actionId, args, ctx);
  return envelopeToToolResult(envelope);
}
