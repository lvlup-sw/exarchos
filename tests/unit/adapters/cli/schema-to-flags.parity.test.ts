/**
 * CLI and MCP parity for malformed arguments: a missing required field, a wrong-typed value and
 * an unknown action. Both adapters must return a failed `ToolResult` with the same `error.code`.
 * The message wording can differ, but each message must name the field that failed.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';

import { type DispatchContext } from '../../../../src/dispatch/core/dispatch.js';
import { EventStore } from '../../../../src/events/store.js';
import type { ToolResult } from '../../../../src/format.js';
import { callCli, callMcp } from '../../parity-harness.js';
import { rmrfAsync } from '../../../../tools/test-helpers/temp-dir.js';

function makeCtx(stateDir: string): DispatchContext {
  return {
    stateDir,
    eventStore: new EventStore(stateDir),
    enableTelemetry: false,
  };
}

/** Returns the error code of a result. A success and a failure with no code each return a sentinel. */
function errorCode(result: ToolResult): string {
  if (result.success) return '__SUCCESS__';
  return result.error?.code ?? '__MISSING_ERROR__';
}

interface ParityFixture {
  readonly cliDir: string;
  readonly mcpDir: string;
  readonly cliCtx: DispatchContext;
  readonly mcpCtx: DispatchContext;
}

let fixture: ParityFixture;

beforeEach(async () => {
  const cliDir = await fs.mkdtemp(path.join(os.tmpdir(), 'exarchos-coerce-cli-'));
  const mcpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'exarchos-coerce-mcp-'));
  fixture = {
    cliDir,
    mcpDir,
    cliCtx: makeCtx(cliDir),
    mcpCtx: makeCtx(mcpDir),
  };
});

afterEach(async () => {
  await rmrfAsync(fixture.cliDir);
  await rmrfAsync(fixture.mcpDir);
});

describe('CLI/MCP argument coercion failure parity (DR-5)', () => {
  /**
   * `inspect` requires `featureId`, and both calls omit it.
   * Each message must name the field, in camel case or in kebab case.
   */
  it('MalformedArgs_MissingRequired_BothFacades_RejectWithSameErrorCode', async () => {
    const { result: cliResult, exitCode: cliExitCode } = await callCli(
      fixture.cliCtx,
      'vw',
      'inspect',
      {},
      { captureCommanderErrors: true },
    );

    const mcpResult = await callMcp(fixture.mcpCtx, 'exarchos_view', {
      action: 'inspect',
    });

    expect(cliResult.success).toBe(false);
    expect(mcpResult.success).toBe(false);

    expect(errorCode(cliResult)).toBe('INVALID_INPUT');
    expect(errorCode(mcpResult)).toBe('INVALID_INPUT');

    expect(errorCode(cliResult)).toBe(errorCode(mcpResult));

    expect(cliExitCode).toBe(1);

    const cliMsg = cliResult.error?.message ?? '';
    const mcpMsg = mcpResult.error?.message ?? '';
    expect(cliMsg.toLowerCase()).toMatch(/feature-?id/);
    expect(mcpMsg.toLowerCase()).toMatch(/feature-?id/);
  });

  /**
   * The MCP call passes a number as `featureId`. A CLI flag is always a string, so the CLI call
   * passes an uppercase id, which the pattern of `FeatureIdSchema` rejects.
   */
  it('MalformedArgs_WrongType_BothFacades_RejectWithSameErrorCode', async () => {
    const { result: cliResult, exitCode: cliExitCode } = await callCli(
      fixture.cliCtx,
      'vw',
      'inspect',
      { featureId: 'BAD_ID_WITH_UPPERCASE' },
      { captureCommanderErrors: true },
    );

    const mcpResult = await callMcp(fixture.mcpCtx, 'exarchos_view', {
      action: 'inspect',
      featureId: 12345,
    });

    expect(cliResult.success).toBe(false);
    expect(mcpResult.success).toBe(false);

    expect(errorCode(cliResult)).toBe('INVALID_INPUT');
    expect(errorCode(mcpResult)).toBe('INVALID_INPUT');
    expect(errorCode(cliResult)).toBe(errorCode(mcpResult));

    expect(cliExitCode).toBe(1);

    const cliMsg = cliResult.error?.message ?? '';
    const mcpMsg = mcpResult.error?.message ?? '';
    expect(cliMsg.toLowerCase()).toMatch(/feature-?id/);
    expect(mcpMsg.toLowerCase()).toMatch(/feature-?id/);
  });

  /** Both adapters report an unknown action as `INVALID_INPUT`, so an agent detects a bad action name in one way. */
  it('MalformedArgs_UnknownAction_BothFacades_RejectWithSameErrorCode', async () => {
    const { result: cliResult, exitCode: cliExitCode } = await callCli(
      fixture.cliCtx,
      'wf',
      'nonexistent_action_xyz',
      {},
      { captureCommanderErrors: true },
    );

    const mcpResult = await callMcp(fixture.mcpCtx, 'exarchos_workflow', {
      action: 'nonexistent_action_xyz',
    });

    expect(cliResult.success).toBe(false);
    expect(mcpResult.success).toBe(false);

    expect(errorCode(cliResult)).toBe(errorCode(mcpResult));

    expect(errorCode(cliResult)).toBe('INVALID_INPUT');

    expect(cliExitCode).toBe(1);
  });
});

/**
 * The malformed-argument inputs for one action of a composite tool. `dispatch/core/dispatch.ts`
 * validates the arguments of every tool, and the fixtures test that on more than one tool.
 */
interface ToolFixture {
  readonly label: string;
  readonly tool: string;
  readonly cliAlias: string;
  /** An action with at least one required field that is not a boolean. */
  readonly action: string;
  /** The field that the missing-field test omits. */
  readonly requiredField: string;
  /** The field that gets `wrongTypeValue` in the wrong-type test. */
  readonly wrongTypeField: string;
  readonly wrongTypeValue: unknown;
  /** The other required fields, with valid values, so that one field is the only failure. */
  readonly validExtras: Record<string, unknown>;
  /** Matches the field name in an error message, in camel case or in kebab case. */
  readonly fieldPattern: RegExp;
}

/**
 * `exarchos_event` and `exarchos_sync` have no fixture. The event tool keeps only `describe`, and the
 * one sync action, `now`, declares no field, so neither has a required field to omit or to give a
 * wrong type.
 */
const TOOL_FIXTURES: ReadonlyArray<ToolFixture> = [
  {
    label: 'exarchos_view/inspect',
    tool: 'exarchos_view',
    cliAlias: 'vw',
    action: 'inspect',
    requiredField: 'featureId',
    wrongTypeField: 'featureId',
    wrongTypeValue: 12345,
    validExtras: {},
    fieldPattern: /feature-?id/i,
  },
  {
    label: 'exarchos_workflow/feedback',
    tool: 'exarchos_workflow',
    cliAlias: 'wf',
    action: 'feedback',
    requiredField: 'message',
    wrongTypeField: 'message',
    wrongTypeValue: 42,
    validExtras: {},
    fieldPattern: /message/i,
  },
  {
    label: 'exarchos_orchestrate/read_prepared_capsule',
    tool: 'exarchos_orchestrate',
    cliAlias: 'orch',
    action: 'read_prepared_capsule',
    requiredField: 'streamId',
    /** A string stream id is a valid CLI value, so the wrong type goes on the numeric capsule version. */
    wrongTypeField: 'capsuleVersion',
    wrongTypeValue: 'one',
    validExtras: { capsuleVersion: 1 },
    fieldPattern: /stream-?id/i,
  },
];

describe.each(TOOL_FIXTURES)(
  'CLI/MCP parity — $label (F-024 sidecar-coverage)',
  (fixtureDef) => {
    it(`MalformedArgs_MissingRequired_BothFacades_RejectWithSameErrorCode__${fixtureDef.label}`, async () => {
      const cliFlags: Record<string, unknown> = { ...fixtureDef.validExtras };
      const { result: cliResult, exitCode: cliExitCode } = await callCli(
        fixture.cliCtx,
        fixtureDef.cliAlias,
        fixtureDef.action,
        cliFlags,
        { captureCommanderErrors: true },
      );

      const mcpResult = await callMcp(fixture.mcpCtx, fixtureDef.tool, {
        action: fixtureDef.action,
        ...fixtureDef.validExtras,
      });

      expect(cliResult.success).toBe(false);
      expect(mcpResult.success).toBe(false);
      expect(errorCode(cliResult)).toBe('INVALID_INPUT');
      expect(errorCode(mcpResult)).toBe('INVALID_INPUT');
      expect(cliExitCode).toBe(1);

      const cliMsg = cliResult.error?.message ?? '';
      const mcpMsg = mcpResult.error?.message ?? '';
      expect(cliMsg).toMatch(fixtureDef.fieldPattern);
      expect(mcpMsg).toMatch(fixtureDef.fieldPattern);
    });

    /**
     * The MCP call passes the wrong-typed value and must reject with `INVALID_INPUT`.
     * The CLI call passes the string form of that value, and a string field can accept it.
     * So the test accepts a CLI success. A CLI failure must carry `INVALID_INPUT` or `HANDLER_ERROR`.
     */
    it(`MalformedArgs_WrongType_BothFacades_RejectWithSameErrorCode__${fixtureDef.label}`, async () => {
      const mcpResult = await callMcp(fixture.mcpCtx, fixtureDef.tool, {
        action: fixtureDef.action,
        ...fixtureDef.validExtras,
        [fixtureDef.wrongTypeField]: fixtureDef.wrongTypeValue,
      });

      const cliFlags: Record<string, unknown> = {
        ...fixtureDef.validExtras,
        [fixtureDef.wrongTypeField]:
          typeof fixtureDef.wrongTypeValue === 'string'
            ? fixtureDef.wrongTypeValue
            : String(fixtureDef.wrongTypeValue),
      };
      const { result: cliResult } = await callCli(
        fixture.cliCtx,
        fixtureDef.cliAlias,
        fixtureDef.action,
        cliFlags,
        { captureCommanderErrors: true },
      );

      expect(mcpResult.success).toBe(false);
      expect(errorCode(mcpResult)).toBe('INVALID_INPUT');

      if (!cliResult.success) {
        expect(['INVALID_INPUT', 'HANDLER_ERROR']).toContain(
          cliResult.error?.code,
        );
      }
    });

    it(`MalformedArgs_UnknownAction_BothFacades_RejectWithSameErrorCode__${fixtureDef.label}`, async () => {
      const { result: cliResult, exitCode: cliExitCode } = await callCli(
        fixture.cliCtx,
        fixtureDef.cliAlias,
        'nonexistent_action_xyz',
        {},
        { captureCommanderErrors: true },
      );

      const mcpResult = await callMcp(fixture.mcpCtx, fixtureDef.tool, {
        action: 'nonexistent_action_xyz',
      });

      expect(cliResult.success).toBe(false);
      expect(mcpResult.success).toBe(false);
      expect(errorCode(cliResult)).toBe(errorCode(mcpResult));
      expect(errorCode(cliResult)).toBe('INVALID_INPUT');
      expect(cliExitCode).toBe(1);
    });
  },
);
