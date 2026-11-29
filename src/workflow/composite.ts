/**
 * The composite `exarchos_workflow` handler. It routes the two kept actions, `feedback` and `describe`,
 * and wraps a success in the `Envelope<T>` through `envelopeWrap`. An error passes through unchanged.
 * The workflow writers and reads are retired, and the adapters refuse them first.
 * An in-process caller that names another action gets `UNKNOWN_ACTION`.
 */
import { handleFeedback } from './feedback.js';
import { handleDescribe } from '../describe/handler.js';
import { ACTION_RETIRED, TOOL_REGISTRY } from '../registry.js';
import { type ToolResult } from '../format.js';
import type { DispatchContext } from '../dispatch/core/dispatch.js';
import { envelopeWrap } from '../envelope-wrap.js';

const workflowActions = TOOL_REGISTRY.find(t => t.name === 'exarchos_workflow')!.actions;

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
      if (rest.playbook !== undefined) {
        return {
          success: false,
          error: {
            code: ACTION_RETIRED,
            message: 'Phase playbooks describe retired actions. Use the workflow skill for prepare and settle guidance.',
          },
        };
      }
      return envelopeWrap(
        await handleDescribe(
          rest as { actions?: string[]; topology?: string; config?: boolean },
          workflowActions,
          { includeStateSchema: true, projectConfig: ctx.projectConfig, tool: 'exarchos_workflow' },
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
