import { dispatch, type DispatchContext } from '../dispatch/core/dispatch.js';
import { toEnvelope, type Envelope, type ErrorEnvelope } from '../format.js';
import { findActionInRegistry, findInternalStep, type ToolAction } from '../registry.js';

/**
 * Checks a dispatch envelope against the output schema of `action`.
 * On a violation, it returns an `INTERNAL_ERROR` envelope with the Zod issues in
 * `_meta.outputSchemaViolation`.
 */
export function validateAgainstActionSchema(
  action: ToolAction,
  env: Envelope<unknown> | ErrorEnvelope,
): Envelope<unknown> | ErrorEnvelope {
  const parsed = action.outputSchema.safeParse(env);
  if (parsed.success) return env;
  const outputSchemaViolation = parsed.error.issues.map(issue => ({
    path: issue.path.map(String).join('.'),
    message: issue.message,
  }));
  return toEnvelope({
    success: false,
    error: {
      code: 'INTERNAL_ERROR',
      message: `Output schema violation for verb '${action.name}'`,
    },
    _meta: { outputSchemaViolation },
  });
}

/** Runs one verb through dispatch and checks the envelope against that verb's output schema. */
export async function handleActionRequest(
  actionName: string,
  args: Record<string, unknown>,
  ctx: DispatchContext,
): Promise<Envelope<unknown> | ErrorEnvelope> {
  const action = findActionInRegistry(actionName) ?? findInternalStep(actionName);
  try {
    const env = toEnvelope(await dispatch(actionName, { ...args, action: actionName }, ctx));
    if (action === undefined) return env;
    return validateAgainstActionSchema(action, env);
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
