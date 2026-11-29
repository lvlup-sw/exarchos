/** The handler of the stack status view. */

import { toCoverageFailure } from '../../projections/degraded-result.js';
import { foldToTail } from '../../projections/fold-at-tail.js';
import type { EventStore } from '../../events/store.js';
import type { ToolResult } from '../../format.js';
import { getOrCreateMaterializer } from '../../projections/views/tools.js';
import { STACK_VIEW } from '../../projections/views/stack-view.js';
import type { StackViewState } from '../../projections/views/stack-view.js';

/**
 * Returns the stack positions of a stream, or an empty list without a stream.
 * `offset` applies before `limit`.
 */
export async function handleStackStatus(
  args: {
    streamId?: string;
    limit?: number;
    offset?: number;
  },
  stateDir: string,
  eventStore: EventStore,
): Promise<ToolResult> {
  if (!args.streamId) {
    return { success: true, data: [] };
  }

  try {
    const store = eventStore;
    const materializer = getOrCreateMaterializer(stateDir);

    const { view } = await foldToTail<StackViewState>(store, materializer, args.streamId, STACK_VIEW);

    let positions = view.positions;

    if (args.offset !== undefined) {
      positions = positions.slice(args.offset);
    }

    if (args.limit !== undefined) {
      positions = positions.slice(0, args.limit);
    }

    return { success: true, data: positions };
  } catch (err) {
    const refusal = toCoverageFailure(err, { tool: 'exarchos_view', action: 'stack_status' });
    if (refusal) return refusal;
    return {
      success: false,
      error: {
        code: 'STATUS_FAILED',
        message: err instanceof Error ? err.message : String(err),
      },
    };
  }
}
