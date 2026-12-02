/**
 * Routes `feedback` and `describe`.
 * A success is wrapped in the envelope. An error passes through unchanged.
 * An in-process caller that names another action gets `UNKNOWN_ACTION`.
 */
import { handleFeedback } from './feedback.js';
import { handleDescribe } from '../describe/handler.js';
import { getActions } from '../registry.js';
import { type ToolResult } from '../format.js';
import type { DispatchContext } from '../dispatch/core/dispatch.js';
import { envelopeWrap } from '../envelope-wrap.js';

const workflowActions = getActions().filter((action) => action.name === 'feedback' || action.name === 'describe');

/** Routes `action` to its workflow handler. */
export async function handleWorkflow(
  args: Record<string, unknown>,
  ctx: DispatchContext,
): Promise<ToolResult> {
  const startedAt = Date.now();
  const { stateDir, eventStore } = ctx;
  const { action, ...rest } = args;

  switch (action) {
    case 'feedback':
      return envelopeWrap(await handleFeedback(rest as Parameters<typeof handleFeedback>[0], stateDir, eventStore), startedAt);
    case 'describe':
      return envelopeWrap(
        await handleDescribe(
          rest as Parameters<typeof handleDescribe>[0],
          workflowActions,
          { includeStateSchema: true, projectConfig: ctx.projectConfig, tool: 'remit' },
        ),
        startedAt,
      );
    default: {
      const validActions = workflowActions.map((a) => a.name);
      return {
        success: false,
        error: {
          code: 'UNKNOWN_ACTION',
          message: `Unknown action: ${String(action)}. Valid actions: ${validActions.join(', ')}`,
          validActions,
        },
      };
    }
  }
}
