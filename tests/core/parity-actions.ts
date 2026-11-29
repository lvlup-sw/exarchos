/**
 * The action table and the per-action assertion helper of the CLI and MCP parity gate, so
 * `parity.test.ts` holds only the table loop. To cover one more workflow action, add its name to
 * {@link WORKFLOW_ACTIONS} and a spec to {@link ACTION_TABLE}. The test file fails when the two
 * lists differ.
 */

import { expect } from 'vitest';
import { mkdtemp } from 'node:fs/promises';
import { rmrfAsync } from '../../tools/test-helpers/temp-dir.js';
import { tmpdir } from 'node:os';
import * as path from 'node:path';

import { CLI_EXIT_CODES } from '../../src/adapters/cli/cli.js';
import type { DispatchContext } from '../../src/dispatch/core/dispatch.js';
import { EventStore } from '../../src/events/store.js';
import type { ToolResult } from '../../src/format.js';
import {
  callCli as harnessCallCli,
  callMcp as harnessCallMcp,
  normalize as harnessNormalize,
} from '../unit/parity-harness.js';

/**
 * The `exarchos_workflow` actions that the parity gate covers. The list is written by hand and
 * does not read the registry. `as const` gives the {@link WorkflowAction} union, so a spec with
 * another action name does not compile.
 */
export const WORKFLOW_ACTIONS = [
  'describe',
] as const;
export type WorkflowAction = (typeof WORKFLOW_ACTIONS)[number];

/** The parity call of one action. A spec is a plain record, so one loop drives every action. */
export interface ActionSpec {
  readonly action: WorkflowAction;
  /** The Commander command name. It equals the MCP action name. */
  readonly cliActionFlag: string;
  /**
   * The arguments for both adapters. For the CLI arm, the harness turns an object value into a
   * JSON string. The MCP arm gets each value unchanged.
   */
  readonly args: Record<string, unknown>;
}

/** The fixture that the test file passes to {@link assertActionParity}. */
export interface ParityFixture {
  readonly cliDir: string;
  readonly mcpDir: string;
  readonly cliCtx: DispatchContext;
  readonly mcpCtx: DispatchContext;
}

function makeCtx(stateDir: string): DispatchContext {
  return {
    stateDir,
    eventStore: new EventStore(stateDir),
    enableTelemetry: false,
  };
}

/**
 * Makes one temporary state directory for each arm, each with a fresh `EventStore` and with
 * telemetry off. {@link teardownFixture} removes them.
 */
export async function setupFixture(): Promise<ParityFixture> {
  const cliDir = await mkdtemp(path.join(tmpdir(), 'exarchos-parity-all-cli-'));
  const mcpDir = await mkdtemp(path.join(tmpdir(), 'exarchos-parity-all-mcp-'));
  return {
    cliDir,
    mcpDir,
    cliCtx: makeCtx(cliDir),
    mcpCtx: makeCtx(mcpDir),
  };
}

/** Removes the two temporary state directories. */
export async function teardownFixture(fixture: ParityFixture): Promise<void> {
  await rmrfAsync(fixture.cliDir);
  await rmrfAsync(fixture.mcpDir);
}

/**
 * Removes the values that differ between two runs.
 *
 * - `_perf` goes, because the two arms take different code paths and their durations differ.
 * - Timestamps and UUIDs become placeholders, so a missing field still shows as a diff.
 * - `minutesSinceActivity` becomes `<MINUTES>`, because the value can cross a minute boundary
 *   between the two calls.
 */
function normalize(value: unknown): unknown {
  return harnessNormalize(value, {
    keyPlaceholders: { minutesSinceActivity: '<MINUTES>' },
    dropKeys: new Set(['_perf']),
  });
}

/**
 * One spec with small valid arguments for each covered action. The workflow tool keeps `describe` and `feedback`.
 * `describe` takes no feature id and returns the schema of the named action. `feedback` writes a row, so it has its own parity suite.
 */
export const ACTION_TABLE: readonly ActionSpec[] = [
  {
    action: 'describe',
    cliActionFlag: 'describe',
    args: { actions: ['feedback'] },
  },
];

/**
 * Runs the target action through both adapters and asserts that the normalized envelopes are
 * equal.
 *
 * The CLI exit code must agree with the MCP `success` flag. A successful MCP result needs
 * `CLI_EXIT_CODES.SUCCESS`, and a failed MCP result needs any other exit code. The check does not
 * compare which error exit code the CLI gives.
 *
 * The harness results keep their inferred envelope type. A `ToolResult` annotation does not
 * typecheck, because the envelope has a wider `_eventHints`.
 */
export async function assertActionParity(
  fixture: ParityFixture,
  spec: ActionSpec,
): Promise<void> {
  const mcpResult = await harnessCallMcp(
    fixture.mcpCtx,
    'exarchos_workflow',
    { action: spec.action, ...spec.args },
  );

  const { result: cliResult, exitCode } = await harnessCallCli(
    fixture.cliCtx,
    'wf',
    spec.cliActionFlag,
    spec.args,
  );

  if (mcpResult.success) {
    expect(exitCode).toBe(CLI_EXIT_CODES.SUCCESS);
  } else {
    expect(exitCode).not.toBe(CLI_EXIT_CODES.SUCCESS);
  }

  expect(normalize(cliResult)).toEqual(normalize(mcpResult));
}
