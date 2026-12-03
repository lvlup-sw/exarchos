/**
 * The CLI envelope and the `dispatch()` envelope of one verb must be equal. Each row runs the same
 * call through `remit <verb> --json` and through `dispatch()`, each arm in its own state directory
 * with the same seed. The normalized envelopes must be equal, and the CLI exit code must match.
 * A second table checks that malformed arguments fail with the same error code on both arms.
 *
 * @oracle-sources: ../../../../src/contract/error-families.ts, the success flag, exit code and error code written by hand in each row
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';

import { CLI_EXIT_CODES } from '../../../../src/adapters/cli/cli.js';
import type { CompositeHandler, DispatchContext } from '../../../../src/dispatch/core/dispatch.js';
import { stubCompositeHandler } from '../../../../src/dispatch/core/dispatch.js';
import { EventStore } from '../../../../src/events/store.js';
import { createInMemoryResolver } from '../../../../src/workflow/capabilities/resolver.js';
import { resetMaterializerCache } from '../../../../src/projections/views/tools.js';
import { FEEDBACK_STREAM_ID } from '../../../../src/workflow/feedback.js';
import { handleDoctorWithChecks, type HandleDoctorArgs } from '../../../../src/verbs/doctor/index.js';
import { makeStubProbes } from '../../../../src/verbs/doctor/checks/__shared__/make-stub-probes.js';
import type { CheckResult } from '../../../../src/verbs/doctor/schema.js';
import {
  callCli,
  callDispatch,
  normalize,
  ISO_TIMESTAMP_RE,
  UUID_RE,
  type CliCallResult,
  type EnvelopeView,
} from '../../parity-harness.js';
import { rmrfAsync } from '../../../../tools/test-helpers/temp-dir.js';

/** One state directory and its dispatch context. */
interface Arm {
  readonly stateDir: string;
  readonly ctx: DispatchContext;
}

/** The two results of one row, with the arm that produced each. */
interface RowRun {
  readonly cli: CliCallResult;
  readonly dispatched: EnvelopeView;
  readonly cliArm: Arm;
  readonly dispatchArm: Arm;
}

/** One verb call that both arms must answer with equal envelopes. */
interface EnvelopeRow {
  readonly name: string;
  readonly verb: string;
  readonly args: Record<string, unknown>;
  readonly success: boolean;
  readonly exitCode: number;
  readonly errorCode?: string;
  /** When true, both arms get a resolver that grants only `remit:readonly`. */
  readonly readonlyCapability?: boolean;
  /** A handler that replaces the verb handler for this row. */
  readonly stub?: CompositeHandler;
  /** Seeds the state of one arm before the call. */
  readonly seed?: (ctx: DispatchContext) => Promise<void>;
  /** Extra assertions on the two results. */
  readonly check?: (run: RowRun) => Promise<void>;
  /** The doctor rows take more than 60 seconds of setup on the Windows runner. */
  readonly slowOnWin32?: boolean;
}

/** The fixed doctor checks: one Pass, one Fail, and one Skipped, each with `durationMs: 0`. */
const DOCTOR_CHECKS: ReadonlyArray<() => Promise<CheckResult>> = [
  async () => ({
    category: 'runtime',
    name: 'parity-pass',
    status: 'Pass',
    message: 'deterministic pass',
    durationMs: 0,
  }),
  async () => ({
    category: 'plugin',
    name: 'parity-fail',
    status: 'Fail',
    message: 'deterministic fail',
    fix: 'this is a test fixture',
    durationMs: 0,
  }),
  async () => ({
    category: 'storage',
    name: 'parity-skipped',
    status: 'Skipped',
    message: 'deterministic skip',
    reason: 'test fixture',
    durationMs: 0,
  }),
];

/** Runs the real doctor handler with the fixed checks and stub probes. */
const doctorStub: CompositeHandler = async (args, ctx) => {
  const { action: _action, ...rest } = args;
  void _action;
  const handlerArgs: HandleDoctorArgs = rest;
  return handleDoctorWithChecks(handlerArgs, ctx, DOCTOR_CHECKS, () => makeStubProbes());
};

const DOCTOR_FAILURE_MESSAGE = 'simulated doctor-handler failure';

/** Throws in the handler, so both arms reach the error boundary of `dispatch()`. */
const throwingStub: CompositeHandler = async () => {
  throw new Error(DOCTOR_FAILURE_MESSAGE);
};

/**
 * Appends two `task.completed` events for one task. The second has its own idempotency key, so
 * the store keeps both and only the projection removes the duplicate.
 */
async function seedDuplicateTaskCompleted(ctx: DispatchContext): Promise<void> {
  const featureId = 'envelope-parity-inspect';
  await ctx.eventStore.append(featureId, {
    type: 'workflow.started',
    correlationId: featureId,
    data: { featureId, workflowType: 'feature' },
  });
  await ctx.eventStore.append(featureId, {
    type: 'task.assigned',
    correlationId: featureId,
    data: { taskId: 't1' },
  });
  for (const idempotencyKey of [undefined, `${featureId}:dup-completed`]) {
    await ctx.eventStore.append(
      featureId,
      { type: 'task.completed', correlationId: featureId, data: { taskId: 't1' } },
      idempotencyKey === undefined ? undefined : { idempotencyKey },
    );
  }
}

const SESSION_CONTEXT = { action: 'check_static_analysis', errorCode: 'GATE_FAILED' };

const ENVELOPE_ROWS: readonly EnvelopeRow[] = [
  {
    name: 'inspect over a duplicate task.completed',
    verb: 'inspect',
    args: { featureId: 'envelope-parity-inspect' },
    success: true,
    exitCode: CLI_EXIT_CODES.SUCCESS,
    seed: seedDuplicateTaskCompleted,
  },
  {
    name: 'describe of one action',
    verb: 'describe',
    args: { actions: ['feedback'] },
    success: true,
    exitCode: CLI_EXIT_CODES.SUCCESS,
  },
  {
    name: 'feedback with a message',
    verb: 'feedback',
    args: { message: 'rehydrate envelope omitted taskProgress when projection lagged' },
    success: true,
    exitCode: CLI_EXIT_CODES.SUCCESS,
    check: async ({ cliArm, dispatchArm }) => {
      expect(await cliArm.ctx.eventStore.query(FEEDBACK_STREAM_ID)).toHaveLength(1);
      expect(await dispatchArm.ctx.eventStore.query(FEEDBACK_STREAM_ID)).toHaveLength(1);
    },
  },
  {
    name: 'feedback with a JSON session context',
    verb: 'feedback',
    args: { message: 'check_static_analysis ran in the wrong worktree', sessionContext: SESSION_CONTEXT },
    success: true,
    exitCode: CLI_EXIT_CODES.SUCCESS,
    check: async ({ cliArm }) => {
      const events = await cliArm.ctx.eventStore.query(FEEDBACK_STREAM_ID);
      expect(events[0]?.data).toMatchObject({ sessionContext: SESSION_CONTEXT });
    },
  },
  {
    name: 'inspect under remit:readonly',
    verb: 'inspect',
    args: { featureId: 'readonly-parity-cold-probe' },
    success: true,
    exitCode: CLI_EXIT_CODES.SUCCESS,
    readonlyCapability: true,
  },
  {
    name: 'feedback under remit:readonly is denied',
    verb: 'feedback',
    args: { message: 'parity-readonly-feedback' },
    success: false,
    exitCode: CLI_EXIT_CODES.HANDLER_ERROR,
    errorCode: 'CAPABILITY_DENIED',
    readonlyCapability: true,
    check: async ({ cli }) => {
      expect(cli.result.error?.action).toBe('feedback');
    },
  },
  {
    name: 'doctor with a failing check',
    verb: 'doctor',
    args: {},
    success: true,
    exitCode: CLI_EXIT_CODES.HANDLER_ERROR,
    stub: doctorStub,
    slowOnWin32: true,
    check: async ({ cli }) => {
      expect(cli.result.data).toMatchObject({
        checks: expect.arrayContaining([expect.objectContaining({ name: 'parity-pass' })]),
        summary: { passed: 1, warnings: 0, failed: 1, skipped: 1 },
      });
    },
  },
  {
    name: 'doctor whose handler throws',
    verb: 'doctor',
    args: {},
    success: false,
    exitCode: CLI_EXIT_CODES.HANDLER_ERROR,
    errorCode: 'INTERNAL_ERROR',
    stub: throwingStub,
    slowOnWin32: true,
    check: async ({ cli }) => {
      expect(cli.result.error?.message).toContain(DOCTOR_FAILURE_MESSAGE);
    },
  },
];

/** One malformed call. A `null` CLI flag set means that the CLI form of the value is valid. */
interface MalformedRow {
  readonly name: string;
  readonly verb: string;
  readonly cliFlags: Record<string, unknown> | null;
  readonly dispatchArgs: Record<string, unknown>;
  readonly errorCode: string;
  /** Matches the field name in each error message, in camel case or in kebab case. */
  readonly field?: RegExp;
}

const MALFORMED_ROWS: readonly MalformedRow[] = [
  {
    name: 'inspect without featureId',
    verb: 'inspect',
    cliFlags: {},
    dispatchArgs: {},
    errorCode: 'INVALID_INPUT',
    field: /feature-?id/i,
  },
  {
    name: 'feedback without message',
    verb: 'feedback',
    cliFlags: {},
    dispatchArgs: {},
    errorCode: 'INVALID_INPUT',
    field: /message/i,
  },
  {
    name: 'read_prepared_capsule without streamId',
    verb: 'read_prepared_capsule',
    cliFlags: { capsuleVersion: 1 },
    dispatchArgs: { capsuleVersion: 1 },
    errorCode: 'INVALID_INPUT',
    field: /stream-?id/i,
  },
  {
    name: 'inspect with a featureId that is not a valid id',
    verb: 'inspect',
    cliFlags: { featureId: 'BAD_ID_WITH_UPPERCASE' },
    dispatchArgs: { featureId: 12345 },
    errorCode: 'INVALID_INPUT',
    field: /feature-?id/i,
  },
  {
    name: 'feedback with a numeric message',
    verb: 'feedback',
    cliFlags: null,
    dispatchArgs: { message: 42 },
    errorCode: 'INVALID_INPUT',
  },
  {
    name: 'read_prepared_capsule with a string capsuleVersion',
    verb: 'read_prepared_capsule',
    cliFlags: { capsuleVersion: 'one' },
    dispatchArgs: { capsuleVersion: 'one' },
    errorCode: 'INVALID_INPUT',
  },
  {
    name: 'an unknown verb',
    verb: 'nonexistent_action_xyz',
    cliFlags: {},
    dispatchArgs: {},
    errorCode: 'UNKNOWN_TOOL',
  },
];

let arms: Arm[] = [];

async function makeArm(label: string, readonlyCapability: boolean): Promise<Arm> {
  const stateDir = await fs.mkdtemp(path.join(os.tmpdir(), `remit-envelope-${label}-`));
  const eventStore = new EventStore(stateDir);
  await eventStore.initialize();
  const ctx: DispatchContext = {
    stateDir,
    eventStore,
    enableTelemetry: false,
    ...(readonlyCapability ? { capabilityResolver: createInMemoryResolver(['remit:readonly']) } : {}),
  };
  const arm = { stateDir, ctx };
  arms.push(arm);
  return arm;
}

/** Drops `_perf`, and replaces the clock-dependent `minutesSinceActivity` and `durationMs`. */
function normalizeEnvelope(value: unknown): unknown {
  return normalize(value, {
    keyPlaceholders: { minutesSinceActivity: '<MINUTES>', durationMs: '<MS>' },
    dropKeys: new Set(['_perf']),
  });
}

beforeEach(() => {
  resetMaterializerCache();
});

afterEach(async () => {
  resetMaterializerCache();
  for (const arm of arms) await rmrfAsync(arm.stateDir);
  arms = [];
});

describe('the CLI envelope equals the dispatch() envelope', () => {
  const rows = ENVELOPE_ROWS.filter((row) => !(row.slowOnWin32 && process.platform === 'win32'));

  it.each(rows)('$name', async (row) => {
    const restore = row.stub ? stubCompositeHandler(row.verb, row.stub) : undefined;
    try {
      const cliArm = await makeArm('cli', row.readonlyCapability ?? false);
      const dispatchArm = await makeArm('dispatch', row.readonlyCapability ?? false);
      await row.seed?.(cliArm.ctx);
      await row.seed?.(dispatchArm.ctx);

      const dispatched = await callDispatch(dispatchArm.ctx, row.verb, row.args);
      const cli = await callCli(cliArm.ctx, row.verb, row.args);

      expect(cli.exitCode).toBe(row.exitCode);
      expect(cli.result.success).toBe(row.success);
      expect(dispatched.success).toBe(row.success);
      expect(cli.result.error?.code).toBe(row.errorCode);
      expect(dispatched.error?.code).toBe(row.errorCode);
      expect(normalizeEnvelope(cli.result)).toEqual(normalizeEnvelope(dispatched));
      await row.check?.({ cli, dispatched, cliArm, dispatchArm });
    } finally {
      restore?.();
    }
  });
});

describe('malformed arguments fail with the same code on both arms', () => {
  it.each(MALFORMED_ROWS)('$name', async (row) => {
    const arm = await makeArm('malformed', false);

    const dispatched = await callDispatch(arm.ctx, row.verb, row.dispatchArgs);
    expect(dispatched.success).toBe(false);
    expect(dispatched.error?.code).toBe(row.errorCode);
    if (row.field) expect(dispatched.error?.message).toMatch(row.field);

    if (row.cliFlags === null) return;
    const cli = await callCli(arm.ctx, row.verb, row.cliFlags);
    expect(cli.exitCode).toBe(CLI_EXIT_CODES.INVALID_INPUT);
    expect(cli.result.success).toBe(false);
    expect(cli.result.error?.code).toBe(row.errorCode);
    if (row.field) expect(cli.result.error?.message).toMatch(row.field);
  });
});

describe('normalize', () => {
  const ts = '2026-04-14T10:20:30.123Z';
  const uuidV4 = '550e8400-e29b-41d4-a716-446655440000';
  const uuidV0 = '550e8400-e29b-01d4-a716-446655440000';

  it.each([
    { name: 'replaces timestamps and UUIDs of any version', input: { at: ts, id: uuidV4, old: uuidV0, text: 'x' }, options: {}, expected: { at: '<TS>', id: '<UUID>', old: '<UUID>', text: 'x' } },
    { name: 'applies key placeholders', input: { minutesSinceActivity: 42 }, options: { keyPlaceholders: { minutesSinceActivity: '<MINUTES>' } }, expected: { minutesSinceActivity: '<MINUTES>' } },
    { name: 'drops named keys', input: { _perf: { d: 1 }, _meta: {}, keep: 1 }, options: { dropKeys: new Set(['_perf', '_meta']) }, expected: { keep: 1 } },
    { name: 'recurses into arrays and objects', input: { items: [{ at: ts }], deep: { inner: { id: uuidV4 } } }, options: {}, expected: { items: [{ at: '<TS>' }], deep: { inner: { id: '<UUID>' } } } },
  ])('$name', ({ input, options, expected }) => {
    expect(normalize(input, options)).toEqual(expected);
  });

  it('accepts an ISO timestamp with a fraction or an offset, and nothing else', () => {
    expect(['2026-04-14T10:20:30Z', ts, '2026-04-14T10:20:30+02:00'].every((v) => ISO_TIMESTAMP_RE.test(v))).toBe(true);
    expect(['2026-04-14 10:20:30', 'not a timestamp'].some((v) => ISO_TIMESTAMP_RE.test(v))).toBe(false);
    expect(UUID_RE.test(uuidV0)).toBe(true);
  });
});
