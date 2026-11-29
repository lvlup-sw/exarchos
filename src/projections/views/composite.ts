/**
 * The `exarchos_view` composite handler. It routes `action` to the stored-workflow reads `inspect`
 * and `export`, or to the shared `describe` action.
 */

import { type ToolResult } from '../../format.js';
import type { DispatchContext } from '../../dispatch/core/dispatch.js';
import { handleDescribe } from '../../describe/handler.js';
import { TOOL_REGISTRY } from '../../registry.js';
import { envelopeWrap } from '../../envelope-wrap.js';
import { handleViewInspect } from './lifecycle/inspect.js';
import { handleViewExport } from './lifecycle/export.js';

const viewActions = TOOL_REGISTRY.find(t => t.name === 'exarchos_view')!.actions;

/** Wraps a view result with the shared `envelopeWrap` and `mergeHandlerActions` on. */
function wrapView(result: ToolResult, startedAt: number): ToolResult {
  return envelopeWrap(result, startedAt, { mergeHandlerActions: true });
}

/**
 * The `exarchos_view` composite handler. It dispatches `action` to its handler and wraps the result
 * in the envelope. An unknown action gives `UNKNOWN_ACTION`.
 */
export async function handleView(
  args: Record<string, unknown>,
  ctx: DispatchContext,
): Promise<ToolResult> {
  const startedAt = Date.now();
  const { action, ...rest } = args;

  switch (action) {
    case 'inspect':
      return wrapView(await handleViewInspect(rest, ctx), startedAt);

    case 'export':
      return wrapView(await handleViewExport(rest, ctx), startedAt);

    case 'describe':
      return wrapView(
        await handleDescribe(rest as { actions: string[] }, viewActions, { tool: 'exarchos_view' }),
        startedAt,
      );

    default:
      return {
        success: false,
        error: {
          code: 'UNKNOWN_ACTION',
          message: `Unknown view action: ${String(action)}`,
          validTargets: ['inspect', 'export', 'describe'] as const,
        },
      };
  }
}
