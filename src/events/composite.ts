/**
 * The composite `exarchos_event` handler. It routes the one kept action, `describe`, and wraps a success in the `Envelope<T>`.
 * The generic writers (append, batch_append) and the generic read (query) are retired, and the adapters refuse them first.
 * An in-process caller that names another action gets `UNKNOWN_ACTION`.
 */
import { type ToolResult } from '../format.js';
import type { DispatchContext } from '../dispatch/core/dispatch.js';
import { handleEventDescribe } from '../describe/handler.js';
import { TOOL_REGISTRY } from '../registry.js';
import { envelopeWrap } from '../envelope-wrap.js';

const VALID_ACTIONS = ['describe'] as const;
type EventAction = (typeof VALID_ACTIONS)[number];

const eventActions = TOOL_REGISTRY.find(t => t.name === 'exarchos_event')!.actions;

/** Routes one `exarchos_event` call. The context is part of the composite handler signature. */
export async function handleEvent(
  args: Record<string, unknown>,
  _ctx: DispatchContext,
): Promise<ToolResult> {
  const startedAt = Date.now();
  const action = args.action as string | undefined;

  switch (action as EventAction) {
    case 'describe': {
      const { action: _, ...rest } = args;
      const result = await handleEventDescribe(
        rest as { actions?: string[]; eventTypes?: string[]; emissionGuide?: boolean },
        eventActions,
      );
      return envelopeWrap(result, startedAt);
    }
    default:
      return {
        success: false,
        error: {
          code: 'UNKNOWN_ACTION',
          message: `Unknown action: ${action}. Valid actions: ${VALID_ACTIONS.join(', ')}`,
        },
      };
  }
}
