/**
 * CLI-versus-MCP parity tests for a fast subset of `exarchos_orchestrate` actions.
 * Each test calls the action through the CLI and through MCP dispatch, each arm in its own temp state dir.
 * The test normalizes both payloads before it compares them.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { EventStore } from '../../../src/events/store.js';
import type { DispatchContext } from '../../../src/dispatch/core/dispatch.js';
import type { ToolResult } from '../../../src/format.js';
import { resetMaterializerCache } from '../../../src/projections/views/tools.js';
import {
  callCli as harnessCallCli,
  callMcp as harnessCallMcp,
  normalize as harnessNormalize,
} from '../parity-harness.js';

interface ArmContext {
  readonly stateDir: string;
  readonly ctx: DispatchContext;
}

/**
 * Builds a DispatchContext on a fresh temp state dir and EventStore, with a seeded active phase attempt.
 * Each arm has its own context, so the side effects stay apart.
 */
async function createArm(prefix: string): Promise<ArmContext> {
  const stateDir = await mkdtemp(path.join(tmpdir(), prefix));
  const eventStore = new EventStore(stateDir);
  await eventStore.initialize();
  await seedActivePhaseAttempt(eventStore, 'parity-feat');
  const ctx: DispatchContext = withTrustedCaller({
    stateDir,
    eventStore,
    enableTelemetry: false,
  });
  return { stateDir, ctx };
}

/**
 * Thin adapter over the shared harness `callCli`. This suite's call
 * sites pass `(ctx, action, flags)` without a `toolAlias` (always
 * `'orch'`), so fix the alias here and delegate the rest.
 */
async function callCli(
  ctx: DispatchContext,
  action: string,
  flags: Record<string, unknown>,
): Promise<ToolResult> {
  const { result } = await harnessCallCli(ctx, 'orch', action, flags);
  return result;
}

/** Invoke the orchestrate composite directly via the MCP dispatch entry point. */
async function callMcp(
  ctx: DispatchContext,
  action: string,
  args: Record<string, unknown>,
): Promise<ToolResult> {
  return harnessCallMcp(ctx, 'exarchos_orchestrate', { action, ...args });
}

import { UUID_ANY_RE } from '../parity-harness.js';
import { rmrfAsync } from '../../../tools/test-helpers/temp-dir.js';
import { seedActivePhaseAttempt, withTrustedCaller } from '../../../tools/test-helpers/trusted-context.js';
import { seedStaticAnalysisVerdict } from '../../helpers/static-analysis-verdict.js';

/** Keys whose values the normalizer replaces with `<TIMESTAMP>`, whatever the value format. */
const TIMESTAMP_KEYS = new Set([
  'timestamp',
  'claimedAt',
  'completedAt',
  'createdAt',
  'updatedAt',
]);
const UUID_KEYS = new Set(['eventId', 'id']);

/**
 * Replaces timestamps, UUIDs, commit SHAs, and temp paths with placeholders. It drops `_perf`, `_meta`, and `evidenceReferences`.
 * Each arm has its own event store, so the content-addressed evidence ids differ. They are not part of the payload contract under comparison.
 */
function normalize(value: unknown): unknown {
  return harnessNormalize(value, {
    timestampPlaceholder: '<TIMESTAMP>',
    uuidPlaceholder: '<UUID>',
    shaPlaceholder: '<SHA>',
    tmpPathPlaceholder: '<TMP_PATH>',
    uuidRegex: UUID_ANY_RE,
    timestampKeys: TIMESTAMP_KEYS,
    uuidKeys: UUID_KEYS,
    dropKeys: new Set(['_perf', '_meta', 'evidenceReferences']),
  });
}

describe('exarchos_orchestrate CLI-vs-MCP parity', () => {
  let arms: ArmContext[] = [];

  beforeEach(() => {
    resetMaterializerCache();
  });

  afterEach(async () => {
    resetMaterializerCache();
    for (const arm of arms) {
      await rmrfAsync(arm.stateDir);
    }
    arms = [];
    vi.restoreAllMocks();
  });

  /** Each arm gets a `task.assigned` event, so the claim is legal. The seed uses the event store of the arm, because dispatch reads through that store. */
  it('OrchestrateParity_TaskClaim_CliAndMcp_ReturnEqualPayload', async () => {
    const streamId = 'parity-claim-wf';

    const cliArm = await createArm('parity-claim-cli-');
    arms.push(cliArm);
    await cliArm.ctx.eventStore.append(streamId, {
      type: 'task.assigned',
      data: { taskId: 't-parity-1', title: 'Parity claim', assignee: 'agent-parity' },
    });

    resetMaterializerCache();
    const cliResult = await callCli(cliArm.ctx, 'task_claim', {
      taskId: 't-parity-1',
      agentId: 'agent-parity',
      streamId,
    });

    const mcpArm = await createArm('parity-claim-mcp-');
    arms.push(mcpArm);
    await mcpArm.ctx.eventStore.append(streamId, {
      type: 'task.assigned',
      data: { taskId: 't-parity-1', title: 'Parity claim', assignee: 'agent-parity' },
    });

    resetMaterializerCache();
    const mcpResult = await callMcp(mcpArm.ctx, 'task_claim', {
      taskId: 't-parity-1',
      agentId: 'agent-parity',
      streamId,
    });

    expect(normalize(cliResult)).toEqual(normalize(mcpResult));
    expect(cliResult.success).toBe(true);
  });

});
