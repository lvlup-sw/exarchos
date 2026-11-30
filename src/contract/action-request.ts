import { dispatch, type DispatchContext } from '../dispatch/core/dispatch.js';
import { toEnvelope, type Envelope, type ErrorEnvelope } from '../format.js';
import { retiredActionOf, retiredActionResult, type ToolAction } from '../registry.js';

/**
 * Builds the MCP `content` block from the envelope as one text block of `JSON.stringify(env)`.
 * `structuredContent` is the contract, and `content` is a presentation of it. A shorter rendering
 * waits for evidence of how each runtime puts `content` into the model context. Economy logic
 * stays in the dispatch core.
 */
function renderContent(
  env: Envelope<unknown> | ErrorEnvelope,
): { type: 'text'; text: string }[] {
  return [{ type: 'text' as const, text: JSON.stringify(env) }];
}

/**
 * Maps an envelope onto the MCP `CallToolResult` carrier. `structuredContent` carries the envelope,
 * and `content` carries the same JSON as text for clients that read `content[0].text`.
 */
export function toMcpResult(env: Envelope<unknown> | ErrorEnvelope) {
  return {
    content: renderContent(env),
    structuredContent: { ...env },
    isError: env.success === false,
  };
}
/**
 * Checks a dispatch envelope against the `outputSchema` of the action that `args.action` names.
 * On a violation, it returns an `INTERNAL_ERROR` envelope with the Zod issues in
 * `_meta.outputSchemaViolation`. If `args.action` is absent or names no action of the tool, it
 * returns the envelope unchanged, so a dispatch error stays as dispatch reported it.
 * The check runs on every call, because it costs less than a millisecond. If that changes, the
 * planned switch is an `EXARCHOS_OUTPUT_VALIDATE` env var. Doctor recognizes that name, but no
 * code reads it yet.
 */
export function validateAgainstActionSchema(
  toolName: string,
  actions: readonly ToolAction[],
  args: Record<string, unknown>,
  env: Envelope<unknown> | ErrorEnvelope,
): Envelope<unknown> | ErrorEnvelope {
  const actionName =
    typeof args === 'object' && args !== null && typeof args.action === 'string'
      ? (args.action as string)
      : undefined;
  if (actionName === undefined) {
    return env;
  }
  const action = actions.find(a => a.name === actionName);
  if (action === undefined) {
    return env;
  }
  const parsed = action.outputSchema.safeParse(env);
  if (parsed.success) {
    return env;
  }
  const outputSchemaViolation = parsed.error.issues.map(issue => ({
    path: issue.path.map(String).join('.'),
    message: issue.message,
  }));
  return toEnvelope({
    success: false,
    error: {
      code: 'INTERNAL_ERROR',
      message: `Output schema violation for action '${toolName}.${actionName}'`,
    },
    _meta: { outputSchemaViolation },
  });
}

export async function handleActionRequest(
  toolName: string,
  actions: readonly ToolAction[],
  args: Record<string, unknown>,
  ctx: DispatchContext,
): Promise<Envelope<unknown> | ErrorEnvelope> {
  const retired = retiredActionOf(toolName, args);
  if (retired !== undefined) return toEnvelope(retiredActionResult(retired));
  try {
    return validateAgainstActionSchema(toolName, actions, args, toEnvelope(await dispatch(toolName, args, ctx)));
  } catch (error) {
    return toEnvelope({
      success: false,
      error: {
        code: 'UNCAUGHT_EXCEPTION',
        message: error instanceof Error ? error.message : 'Unhandled dispatch error',
      },
    });
  }
}
