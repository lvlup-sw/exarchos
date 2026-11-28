/** Wraps successful composite responses and preserves diagnostic fields. */

import { wrap, wrapWithPassthrough, type ToolResult } from './format.js';

export function envelopeWrap(result: ToolResult, startedAt: number): ToolResult {
  if (!result.success) return result;

  const rawMeta = result._meta;
  const meta = typeof rawMeta === 'object' && rawMeta !== null ? { ...rawMeta } : {};
  const perf = result._perf ?? { ms: Date.now() - startedAt };
  return wrapWithPassthrough(result, wrap(result.data, meta, perf));
}
