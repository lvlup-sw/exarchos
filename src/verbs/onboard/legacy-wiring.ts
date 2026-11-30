/** Repairs settings written by earlier releases of the CLI or plugin. */

import type { ApplyCtx } from '../../dispatch/core/onboarding/reconcile.js';
import type { PlanStep } from '../../dispatch/core/onboarding/types.js';
import { cleanupClaudeMcp } from '../init/writers/claude-code.js';
import { CursorWriter } from '../init/writers/cursor.js';
import { CopilotWriter } from '../init/writers/copilot.js';
import { removeRetiredHooks, RETIRED_HOOKS_CHECK_NAME } from './hooks.js';

export const RETIRED_MCP_CHECK_NAME = 'retired-mcp-present';

export async function cleanupLegacyWiring(step: PlanStep, ctx: ApplyCtx): Promise<void> {
  if (step.key === RETIRED_HOOKS_CHECK_NAME) {
    await removeRetiredHooks(step, ctx);
    return;
  }
  if (step.key !== RETIRED_MCP_CHECK_NAME) return;

  const deps = ctx.writerDeps;
  const projectRoot = ctx.repoRoot;
  await cleanupClaudeMcp(deps, projectRoot);
  const options = { projectRoot, nonInteractive: true, forceOverwrite: false };
  await new CursorWriter().write(deps, options);
  await new CopilotWriter().write(deps, options);
}
