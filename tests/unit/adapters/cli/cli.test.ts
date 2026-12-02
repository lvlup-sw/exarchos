// Tests for CLI argument handling, command addresses and rendering.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as os from 'node:os';
import { fileURLToPath } from 'node:url';
import type { ToolResult } from '../../../../src/format.js';

vi.mock('../../../../src/dispatch/core/dispatch.js', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../../../src/dispatch/core/dispatch.js')>(),
  dispatch: vi.fn<(tool: string, args: Record<string, unknown>, ctx: unknown) => Promise<ToolResult>>(
    async () => ({
      success: true,
      data: { mocked: true },
    }),
  ),
}));

vi.mock('../../../../src/contract/action-request.js', async (importOriginal) => {
  const original = await importOriginal<typeof import('../../../../src/contract/action-request.js')>();
  const { dispatch } = await import('../../../../src/dispatch/core/dispatch.js');
  const { toEnvelope } = await import('../../../../src/format.js');
  return {
    ...original,
    handleActionRequest: async (
      action: string,
      args: Record<string, unknown>,
      ctx: DispatchContext,
    ) => toEnvelope(await dispatch(action, args, ctx)),
  };
});

vi.mock('../../../../src/adapters/cli/cli-format.js', () => ({
  prettyPrint: vi.fn(),
  printError: vi.fn(),
  toCliResult: vi.fn((env: unknown, format: string) => {
    if (format === 'json') {
      process.stdout.write(JSON.stringify(env, null, 2) + '\n');
    }
  }),
}));

vi.mock('../../../../src/adapters/cli/schema-introspection.js', () => ({
  listSchemas: vi.fn(() => [
    {
      tool: 'remit_workflow',
      hidden: false,
      actions: [
        { name: 'init', description: 'Initialize a new workflow' },
        { name: 'get', description: 'Read workflow state' },
      ],
    },
    {
      tool: 'remit_hidden_fixture',
      hidden: true,
      actions: [{ name: 'probe', description: 'A hidden fixture action' }],
    },
  ]),
  resolveSchemaRef: vi.fn(() => ({
    type: 'object',
    properties: { featureId: { type: 'string' } },
  })),
}));

import {
  buildCli,
  commanderErrorToResult,
  createCliDispatchContext,
  runCli,
  CLI_EXIT_CODES,
  CLI_PROMOTED_ACTION_IDS,
} from '../../../../src/adapters/cli/cli.js';
import { dispatch } from '../../../../src/dispatch/core/dispatch.js';
import { TOOL_REGISTRY, getFullRegistry } from '../../../../src/registry.js';
import type { CompositeTool } from '../../../../src/registry.js';
import type { DispatchContext } from '../../../../src/dispatch/core/dispatch.js';
import { CommanderError } from 'commander';
import {
  contractActionIds,
  invokeContractAction,
  UnknownContractActionError,
} from '../../../../src/contract/cli/generated-client.js';
import { CONTRACT_EXIT_CODES, exitCodeForError } from '../../../../src/contract/error-families.js';
import { spawnAsync } from '../../../../tools/test-helpers/spawn.js';
import { rmrf } from '../../../../tools/test-helpers/temp-dir.js';

function createTestContext(): DispatchContext {
  return {
    stateDir: '/tmp/test-state',
    eventStore: {} as DispatchContext['eventStore'],
    enableTelemetry: false,
  };
}

describe('buildCli', () => {
  let ctx: DispatchContext;

  beforeEach(() => {
    vi.clearAllMocks();
    ctx = createTestContext();
  });

  it('BuildCli_RegistersAllToolGroups', () => {
    const program = buildCli(ctx);
    const commandNames = program.commands.map((c) => c.name());

    for (const verb of ['doctor', 'onboard', 'prepare', 'settle', 'feedback', 'inspect', 'export', 'describe']) {
      expect(commandNames).toContain(verb);
    }
    expect(commandNames).not.toContain('wf');
    expect(commandNames).not.toContain('orch');
    expect(commandNames).not.toContain('vw');
  });

  /** The workflow tool keeps `feedback` and `describe`. The retired actions get no subcommand. */
  it('BuildCli_GeneratesActionSubcommands', () => {
    const program = buildCli(ctx);
    const actionNames = program.commands.map((c) => c.name());

    expect(actionNames).toContain('feedback');
    expect(actionNames).toContain('describe');
    for (const retired of ['status', 'transition', 'cancel', 'cleanup', 'reconcile']) {
      expect(actionNames).not.toContain(retired);
    }
    expect(actionNames).not.toContain('set');
  });

  /** Each tool group uses its `cli.alias`, or its name without the `remit_` prefix. */
  it('BuildCli_UsesCliAlias_WhenProvided', () => {
    const program = buildCli(ctx);
    const commandNames = program.commands.map((c) => c.name());

    for (const tool of TOOL_REGISTRY) {
      for (const action of tool.actions) {
        expect(commandNames).toContain(action.name);
      }
    }
  });

  it('BuildCli_ActionDispatchesCorrectly', async () => {
    const program = buildCli(ctx);

    const stdoutSpy = vi.spyOn(process.stdout, 'write').mockReturnValue(true);

    await program.parseAsync([
      'node',
      'remit',
      'feedback',
      '--message',
      'test-feature',
    ]);

    expect(dispatch).toHaveBeenCalledWith(
      'feedback',
      expect.objectContaining({
        message: 'test-feature',
      }),
      expect.objectContaining({
        ...ctx,
        callerIdentity: expect.objectContaining({
          kind: 'local-operator',
          role: 'operator',
        }),
      }),
    );

    stdoutSpy.mockRestore();
  });

  it('BuildCli_TrustedContext_ReplacesPreexistingCallerIdentity', () => {
    const trusted = createCliDispatchContext({
      ...ctx,
      callerIdentity: {
        subjectId: 'forged',
        kind: 'mcp-session',
        role: 'agent',
      },
    });

    expect(trusted.callerIdentity).toMatchObject({
      kind: 'local-operator',
      role: 'operator',
    });
    expect(trusted.callerIdentity?.subjectId).toMatch(/^local:[0-9a-f]{32}$/);
    expect(trusted.callerIdentity?.subjectId).not.toBe('forged');
  });

  /** The CLI writes the envelope as multi-line JSON, so the text holds `"success": true` with a space after the colon. */
  it('BuildCli_JsonFlag_OutputsRawJson', async () => {
    const program = buildCli(ctx);
    const stdoutSpy = vi.spyOn(process.stdout, 'write').mockReturnValue(true);

    await program.parseAsync([
      'node',
      'remit',
      'feedback',
      '--message',
      'test-feature',
      '--json',
    ]);

    expect(stdoutSpy).toHaveBeenCalledWith(
      expect.stringContaining('"success": true'),
    );

    stdoutSpy.mockRestore();
  });

  /** `inspect` takes `--follow` from its schema. It tails the raw event stream of one workflow. */
  it('BuildCli_InspectFollow_RegistersFollowFlag', () => {
    const program = buildCli(ctx);
    const inspectCmd = program.commands.find((c) => c.name() === 'inspect');
    expect(inspectCmd, 'remit inspect not registered').toBeDefined();
    const optionFlags = inspectCmd?.options.map((o) => o.flags) ?? [];
    expect(optionFlags.some((f) => f.includes('--follow'))).toBe(true);
  });

  it('BuildCli_InspectFollow_RejectsAHistoricalQueryBeforeSubscribing', async () => {
    const subscribe = vi.fn();
    const program = buildCli({
      ...ctx,
      eventStore: { subscribe } as unknown as DispatchContext['eventStore'],
    });
    const stdoutSpy = vi.spyOn(process.stdout, 'write').mockReturnValue(true);
    try {
      await program.parseAsync(['node', 'remit', 'inspect', '-f', 'fixture', '--follow', '--at', '2', '--json']);
      expect(stdoutSpy).toHaveBeenCalledWith(expect.stringContaining('INVALID_INPUT'));
      expect(subscribe).not.toHaveBeenCalled();
      expect(dispatch).not.toHaveBeenCalled();
    } finally {
      process.exitCode = 0;
      stdoutSpy.mockRestore();
    }
  });

  /** Negative control: `vw export` is a one-shot read, so it must not register `--follow`. */
  it('BuildCli_ViewFollow_NonFollowAction_DoesNotRegisterFollowFlag', () => {
    const program = buildCli(ctx);
    const exportCmd = program.commands.find((c) => c.name() === 'export');
    expect(exportCmd, 'remit export not registered').toBeDefined();
    const optionFlags = exportCmd?.options.map((o) => o.flags) ?? [];
    expect(optionFlags.some((f) => f.includes('--follow'))).toBe(false);
  });
});

describe('schema command', () => {
  let ctx: DispatchContext;

  beforeEach(() => {
    vi.clearAllMocks();
    ctx = createTestContext();
  });

  it('SchemaCommand_NoArgs_ListsAllActions', async () => {
    const program = buildCli(ctx);
    const stdoutSpy = vi.spyOn(process.stdout, 'write').mockReturnValue(true);

    await program.parseAsync(['node', 'remit', 'schema']);

    const output = stdoutSpy.mock.calls.map(([s]) => s).join('');
    expect(output).toContain('remit_workflow');
    expect(output).toContain('init');

    stdoutSpy.mockRestore();
  });

  /**
   * The CLI schema listing keeps a hidden tool and marks it `(hidden)`. The mocked listing holds one.
   * The MCP `tools/list` omits them, and that difference is intended.
   */
  it('SchemaCommand_NoArgs_MarksHiddenTools', async () => {
    const program = buildCli(ctx);
    const stdoutSpy = vi.spyOn(process.stdout, 'write').mockReturnValue(true);

    await program.parseAsync(['node', 'remit', 'schema']);

    const output = stdoutSpy.mock.calls.map(([s]) => s).join('');
    expect(output).toMatch(/^remit_workflow:$/m);
    expect(output).toMatch(/^remit_hidden_fixture \(hidden\):$/m);

    stdoutSpy.mockRestore();
  });

  it('SchemaCommand_InvalidRef_PrintsErrorGracefully', async () => {
    const { resolveSchemaRef } = await import('../../../../src/adapters/cli/schema-introspection.js');
    vi.mocked(resolveSchemaRef).mockImplementationOnce(() => {
      throw new Error('Unknown schema ref: "bogus.ref"');
    });

    const program = buildCli(ctx);

    await program.parseAsync(['node', 'remit', 'schema', 'bogus.ref']);

    const { printError } = await import('../../../../src/adapters/cli/cli-format.js');
    expect(printError).toHaveBeenCalledWith(
      expect.objectContaining({
        code: 'INVALID_SCHEMA_REF',
        message: expect.stringContaining('bogus.ref'),
      }),
    );
  });

  it('SchemaCommand_WithRef_PrintsJsonSchema', async () => {
    const program = buildCli(ctx);
    const stdoutSpy = vi.spyOn(process.stdout, 'write').mockReturnValue(true);

    await program.parseAsync(['node', 'remit', 'schema', 'workflow.init']);

    const output = stdoutSpy.mock.calls.map(([s]) => s).join('');
    const parsed = JSON.parse(output);
    expect(parsed).toHaveProperty('type', 'object');
    expect(parsed).toHaveProperty('properties');

    stdoutSpy.mockRestore();
  });
});

describe('version subcommand', () => {
  let ctx: DispatchContext;

  beforeEach(() => {
    vi.clearAllMocks();
    ctx = createTestContext();
  });

  function readPkgVersion(): string {
    const here = path.dirname(fileURLToPath(import.meta.url));
    const pkgPath = path.resolve(here, '../../../../package.json');
    const raw = fs.readFileSync(pkgPath, 'utf8');
    return JSON.parse(raw).version as string;
  }

  it('VersionSubcommand_PrintsPackageJsonVersion_NotHardcodedLiteral', async () => {
    const program = buildCli(ctx);
    const writes: string[] = [];
    const stdoutSpy = vi
      .spyOn(process.stdout, 'write')
      .mockImplementation((chunk: unknown) => {
        writes.push(String(chunk));
        return true;
      });

    await program.parseAsync(['node', 'remit', 'version']);

    const expected = readPkgVersion();
    const printed = writes.join('').trim();
    expect(printed).toBe(expected);

    stdoutSpy.mockRestore();
  });

  it('VersionSubcommand_MatchesProgramVersionFlag', async () => {
    const program = buildCli(ctx);
    const writes: string[] = [];
    const stdoutSpy = vi
      .spyOn(process.stdout, 'write')
      .mockImplementation((chunk: unknown) => {
        writes.push(String(chunk));
        return true;
      });

    await program.parseAsync(['node', 'remit', 'version']);
    const subcommandOutput = writes.join('').trim();
    const programVersion = program.version();

    expect(subcommandOutput).toBe(programVersion);

    stdoutSpy.mockRestore();
  });
});

/**
 * `init` is a rename stub. It prints `renamed → use 'remit onboard'`, exits non-zero, and
 * dispatches nothing.
 */
describe('init command (DR-5 rename stub)', () => {
  let ctx: DispatchContext;
  let originalExitCode: typeof process.exitCode;

  beforeEach(() => {
    vi.clearAllMocks();
    ctx = createTestContext();
    originalExitCode = process.exitCode;
    process.exitCode = undefined;
  });

  afterEach(() => {
    process.exitCode = originalExitCode;
  });

  it('InitCommand_IsRenameStub_DoesNotDispatch', async () => {
    const program = buildCli(ctx);
    const stderrSpy = vi.spyOn(process.stderr, 'write').mockReturnValue(true);

    await program.parseAsync(['node', 'remit', 'init']);

    const { dispatch } = await import('../../../../src/dispatch/core/dispatch.js');
    expect(dispatch).not.toHaveBeenCalled();

    stderrSpy.mockRestore();
  });

  it('InitCommand_PrintsRenameMessage_PointingAtOnboard', async () => {
    const program = buildCli(ctx);
    const stderrSpy = vi.spyOn(process.stderr, 'write').mockReturnValue(true);

    await program.parseAsync(['node', 'remit', 'init']);

    const written = stderrSpy.mock.calls.map((c) => String(c[0])).join('');
    expect(written).toMatch(/renamed/i);
    expect(written).toContain("remit onboard");

    stderrSpy.mockRestore();
  });

  /** The stub accepts the legacy `--runtime` flag and ignores it. */
  it('InitCommand_WithRuntimeFlag_StillStubsAndDoesNotDispatch', async () => {
    const program = buildCli(ctx);
    const stderrSpy = vi.spyOn(process.stderr, 'write').mockReturnValue(true);

    await program.parseAsync(['node', 'remit', 'init', '--runtime', 'copilot']);

    const { dispatch } = await import('../../../../src/dispatch/core/dispatch.js');
    expect(dispatch).not.toHaveBeenCalled();

    stderrSpy.mockRestore();
  });

  it('InitCommand_ExitsNonZero_NotCommandNotFound', async () => {
    const program = buildCli(ctx);
    const stderrSpy = vi.spyOn(process.stderr, 'write').mockReturnValue(true);

    await program.parseAsync(['node', 'remit', 'init']);

    expect(process.exitCode).toBe(CLI_EXIT_CODES.HANDLER_ERROR);

    stderrSpy.mockRestore();
  });
});

/**
 * These tests pin how the CLI adapter maps a `ToolResult` to an exit code.
 * Parity tests import `CLI_EXIT_CODES` directly.
 */
describe('CLI exit-code mapping (DR-3)', () => {
  let ctx: DispatchContext;
  let originalExitCode: typeof process.exitCode;

  beforeEach(() => {
    vi.clearAllMocks();
    ctx = createTestContext();
    originalExitCode = process.exitCode;
    process.exitCode = undefined;
  });

  afterEach(() => {
    process.exitCode = originalExitCode;
  });

  it('CLI_ExitCodesTable_IsExported', async () => {
    const { CLI_EXIT_CODES } = await import('../../../../src/adapters/cli/cli.js');

    expect(CLI_EXIT_CODES).toEqual({
      SUCCESS: 0,
      INVALID_INPUT: 1,
      HANDLER_ERROR: 2,
      UNCAUGHT_EXCEPTION: 3,
      STORAGE_BUSY: 4,
      CONCURRENCY_CONFLICT: 5,
      PREPARE_REFUSED: 6,
      SETTLEMENT_CORRECTIVE: 7,
      SETTLEMENT_DECISION_REQUIRED: 8,
      SETTLEMENT_REJECTED: 9,
    });
  });

  it('reports missing required flags and the generated command tree as JSON', async () => {
    const stdout = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
    try {
      await runCli(buildCli(ctx), ['node', 'remit', 'prepare', '--json']);
      expect(process.exitCode).toBe(CLI_EXIT_CODES.INVALID_INPUT);
      expect(stdout.mock.calls.map(([output]) => JSON.parse(String(output)))).toMatchObject([
        { success: false, error: { code: 'INVALID_INPUT', missingFlags: ['--repo-root'] } },
      ]);

      stdout.mockClear();
      await runCli(buildCli(ctx), ['node', 'remit', '--json']);
      expect(process.exitCode).toBe(CLI_EXIT_CODES.SUCCESS);
      expect(stdout.mock.calls.map(([output]) => JSON.parse(String(output)))).toMatchObject([
        {
          success: true,
          data: {
            commands: expect.arrayContaining([
              expect.objectContaining({
                name: 'prepare',
                options: expect.arrayContaining([
                  expect.objectContaining({ flags: '--repo-root <value>' }),
                ]),
              }),
            ]),
          },
        },
      ]);
    } finally {
      stdout.mockRestore();
    }
  });

  it('maps prepare refusals and committed settlement outcomes to distinct exits', async () => {
    vi.mocked(dispatch).mockResolvedValueOnce({
      success: false,
      error: { code: 'WORKFLOW_NOT_FOUND', message: 'No prepared workflow' },
    });
    await runCli(buildCli(ctx), [
      'node', 'remit', 'prepare', '--feature-id', 'missing', '--repo-root', '/repo',
    ]);
    expect(process.exitCode).toBe(CLI_EXIT_CODES.PREPARE_REFUSED);

    const cases = [
      ['settled', CLI_EXIT_CODES.SUCCESS],
      ['corrective-capsule', CLI_EXIT_CODES.SETTLEMENT_CORRECTIVE],
      ['deviation-pending', CLI_EXIT_CODES.SETTLEMENT_DECISION_REQUIRED],
      ['rejected', CLI_EXIT_CODES.SETTLEMENT_REJECTED],
    ] as const;
    for (const [outcome, exitCode] of cases) {
      vi.mocked(dispatch).mockResolvedValueOnce({ success: true, data: { outcome } });
      await runCli(buildCli(ctx), [
        'node', 'remit', 'settle', '--stream-id', 'fixture',
        '--capsule-version', '3',
        '--batch-id', 'batch',
      ]);
      expect(process.exitCode, outcome).toBe(exitCode);
    }
  });

  /**
   * `--json` writes the envelope, which wraps `data` and adds `_meta` and `_perf`.
   * `cli-format.test.ts` tests those fields directly, so this test uses `toMatchObject`.
   */
  it('CliInvocation_SuccessCase_Returns0AndStructuredPayload', async () => {
    vi.mocked(dispatch).mockResolvedValueOnce({
      success: true,
      data: { featureId: 'test-feature', phase: 'init' },
    });

    const program = buildCli(ctx);
    const stdoutSpy = vi.spyOn(process.stdout, 'write').mockReturnValue(true);

    await program.parseAsync([
      'node',
      'remit',
      'feedback',
      '--message',
      'test-feature',
      '--json',
    ]);

    expect(process.exitCode ?? 0).toBe(0);

    const stdoutText = stdoutSpy.mock.calls.map(([s]) => s).join('');
    const parsed = JSON.parse(stdoutText.trim());
    expect(parsed).toMatchObject({
      success: true,
      data: { featureId: 'test-feature', phase: 'init' },
    });

    stdoutSpy.mockRestore();
  });

  /** An invalid `workflowType` fails the Zod validation of the action schema in the CLI, before dispatch. */
  it('CliInvocation_InvalidInput_Returns1WithInvalidInputCode', async () => {
    const program = buildCli(ctx);
    const stdoutSpy = vi.spyOn(process.stdout, 'write').mockReturnValue(true);

    await program.parseAsync([
      'node',
      'remit',
      'inspect',
      '--feature-id',
      'BOGUS_UPPERCASE_ID',
      '--json',
    ]);

    expect(process.exitCode).toBe(1);
    expect(dispatch).not.toHaveBeenCalled();

    const stdoutText = stdoutSpy.mock.calls.map(([s]) => s).join('');
    const parsed = JSON.parse(stdoutText.trim()) as {
      success: boolean;
      error?: { code: string; message: string };
    };
    expect(parsed.success).toBe(false);
    expect(parsed.error?.code).toBe('INVALID_INPUT');
    expect(typeof parsed.error?.message).toBe('string');
    expect(parsed.error?.message.length).toBeGreaterThan(0);

    stdoutSpy.mockRestore();
  });

  it('CliInvocation_HandlerReportedError_Returns2WithErrorCode', async () => {
    vi.mocked(dispatch).mockResolvedValueOnce({
      success: false,
      error: {
        code: 'INVALID_TRANSITION',
        message: 'cannot transition from init to done',
      },
    });

    const program = buildCli(ctx);
    const stdoutSpy = vi.spyOn(process.stdout, 'write').mockReturnValue(true);

    await program.parseAsync([
      'node',
      'remit',
      'feedback',
      '--message',
      'test-feature',
      '--json',
    ]);

    expect(process.exitCode).toBe(2);

    const stdoutText = stdoutSpy.mock.calls.map(([s]) => s).join('');
    const parsed = JSON.parse(stdoutText.trim()) as {
      success: boolean;
      error?: { code: string; message: string };
    };
    expect(parsed.success).toBe(false);
    expect(parsed.error?.code).toBe('INVALID_TRANSITION');
    expect(parsed.error?.message).toContain('init to done');

    stdoutSpy.mockRestore();
  });

  /** The message of the exception must appear in the error result. */
  it('CliInvocation_UncaughtException_Returns3', async () => {
    vi.mocked(dispatch).mockImplementationOnce(async () => {
      throw new Error('boom: unexpected runtime failure');
    });

    const program = buildCli(ctx);
    const stdoutSpy = vi.spyOn(process.stdout, 'write').mockReturnValue(true);

    await program.parseAsync([
      'node',
      'remit',
      'feedback',
      '--message',
      'test-feature',
      '--json',
    ]);

    expect(process.exitCode).toBe(3);

    const stdoutText = stdoutSpy.mock.calls.map(([s]) => s).join('');
    const parsed = JSON.parse(stdoutText.trim()) as {
      success: boolean;
      error?: { code: string; message: string };
    };
    expect(parsed.success).toBe(false);
    expect(parsed.error?.message).toContain('boom');

    stdoutSpy.mockRestore();
  });
});

/**
 * The set of Commander codes that map to INVALID_INPUT is explicit. A Commander upgrade can add
 * a validation code, and a code outside the set maps to UNCAUGHT_EXCEPTION.
 * `commander.conflictingOption` comes from the option-conflict check of Commander.
 * `commander.invalidOptionArgument` is an older code that a custom argument parser can still throw.
 */
describe('commanderErrorToResult mapping table (F-024-CMDR)', () => {
  const invalidInputCodes: ReadonlyArray<string> = [
    'commander.missingMandatoryOptionValue',
    'commander.missingArgument',
    'commander.optionMissingArgument',
    'commander.invalidArgument',
    'commander.unknownOption',
    'commander.excessArguments',
    'commander.invalidOptionArgument',
    'commander.conflictingOption',
  ];

  it('CommanderErrorMapping_commander.unknownCommand_MapsToUnknownTool', () => {
    const err = new CommanderError(1, 'commander.unknownCommand', 'synthetic error for commander.unknownCommand');
    const { result, exitCode } = commanderErrorToResult(err);
    expect(result.success).toBe(false);
    expect(result.error?.code).toBe('UNKNOWN_TOOL');
    expect(exitCode).toBe(CLI_EXIT_CODES.INVALID_INPUT);
  });

  for (const code of invalidInputCodes) {
    /** The result keeps the Commander message, so the user sees which option or command failed. */
    it(`CommanderErrorMapping_${code}_MapsToInvalidInput`, () => {
      const err = new CommanderError(1, code, `synthetic error for ${code}`);
      const { result, exitCode } = commanderErrorToResult(err);

      expect(result.success).toBe(false);
      expect(result.error?.code).toBe('INVALID_INPUT');
      expect(exitCode).toBe(CLI_EXIT_CODES.INVALID_INPUT);
      expect(result.error?.message).toContain('synthetic error');
    });
  }

  it('CommanderErrorMapping_HelpAndVersion_MapsToSuccess', () => {
    for (const code of ['commander.helpDisplayed', 'commander.help', 'commander.version']) {
      const err = new CommanderError(0, code, 'help or version');
      const { result, exitCode } = commanderErrorToResult(err);
      expect(result.success).toBe(true);
      expect(exitCode).toBe(CLI_EXIT_CODES.SUCCESS);
    }
  });

  /** A code outside both sets maps to UNCAUGHT_EXCEPTION, so the user can tell it from a validation error. */
  it('CommanderErrorMapping_UnknownCode_MapsToUncaughtException', () => {
    const err = new CommanderError(1, 'commander.fabricatedCode', 'unknown signal');
    const { result, exitCode } = commanderErrorToResult(err);
    expect(result.success).toBe(false);
    expect(result.error?.code).toBe('UNCAUGHT_EXCEPTION');
    expect(exitCode).toBe(CLI_EXIT_CODES.UNCAUGHT_EXCEPTION);
  });

  /**
   * Every `--json` failure path must write the same envelope shape: a handler error, a validation
   * error and a Commander parse error. A raw `ToolResult` has no `_meta` or `_perf`, so the test
   * looks for those fields after an unknown-option error.
   */
  it('RunCli_CommanderErrorJsonPath_EmitsEnvelopeShape', async () => {
    const program = buildCli(createTestContext());
    const stdoutSpy = vi.spyOn(process.stdout, 'write').mockReturnValue(true);

    await runCli(program, [
      'node',
      'remit',
      'feedback',
      '--message',
      'test-feature',
      '--definitely-not-a-flag',
      '--json',
    ]);

    const calls = stdoutSpy.mock.calls.map((c) => String(c[0])).join('');
    expect(calls).toContain('"success": false');
    expect(calls).toContain('"error"');
    expect(calls).toContain('"_meta"');
    expect(calls).toContain('"_perf"');
    stdoutSpy.mockRestore();
  });
});

vi.mock('../../../../src/lifecycle/install-skills-bridge.js', () => ({
  runInstallSkills: vi.fn(async () => {}),
}));

/**
 * `install-skills` is a rename stub. The verb stays registered, so the user gets the rename
 * message and not the unknown-command error of Commander.
 * `cli-install-skills.test.ts` covers the stub. This block asserts only that the verb exists and
 * never calls the bridge.
 */
describe('install-skills subcommand (DR-5 rename stub)', () => {
  let ctx: DispatchContext;

  beforeEach(() => {
    vi.clearAllMocks();
    ctx = createTestContext();
  });

  it('cli_InstallSkillsSubcommand_StillRegistered_ForRenameMessage', () => {
    const program = buildCli(ctx);
    const installSkillsCmd = program.commands.find(
      (c) => c.name() === 'install-skills',
    );
    expect(installSkillsCmd).toBeDefined();
    const helpText = installSkillsCmd?.description() ?? '';
    expect(helpText.toLowerCase()).toContain('renamed');
    expect(helpText).toContain('onboard');
  });

  /** The stub exits with HANDLER_ERROR and never calls the bridge, also with the legacy `--agent` flag. */
  it('cli_InstallSkillsSubcommand_NeverDispatchesToBridge', async () => {
    const program = buildCli(ctx);
    const stderrSpy = vi.spyOn(process.stderr, 'write').mockReturnValue(true);
    const originalExitCode = process.exitCode;
    process.exitCode = undefined;

    await program.parseAsync([
      'node',
      'remit',
      'install-skills',
      '--agent',
      'claude',
    ]);

    const { runInstallSkills } = await import(
      '../../../../src/lifecycle/install-skills-bridge.js'
    );
    expect(runInstallSkills).not.toHaveBeenCalled();
    expect(process.exitCode).toBe(CLI_EXIT_CODES.HANDLER_ERROR);

    process.exitCode = originalExitCode;
    stderrSpy.mockRestore();
  });
});

/**
 * Returns the path of the compiled host binary, or null when no build exists.
 * It uses `fileURLToPath`, because `URL().pathname` gives `/C:/...` on Windows, which breaks `path.resolve`.
 */
function findHostBinary(): string | null {
  const arch = process.arch === 'arm64' ? 'arm64' : 'x64';
  const platform =
    process.platform === 'darwin'
      ? 'darwin'
      : process.platform === 'linux'
        ? 'linux'
        : process.platform === 'win32'
          ? 'windows'
          : null;
  if (!platform) return null;
  const ext = platform === 'windows' ? '.exe' : '';
  const repoRoot = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    '../../../..');
  const candidate = path.join(repoRoot, 'dist', 'bin', `remit-${platform}-${arch}${ext}`);
  return fs.existsSync(candidate) ? candidate : null;
}

const SMOKE_BINARY = findHostBinary();

/**
 * An end-to-end probe of the compiled binary at `dist/bin/remit-<os>-<arch>`. The block skips
 * when the binary is absent.
 * `install-skills --help` must exit 0 and show the verb with the rename hint. Thus the stub and
 * its description are present in the output of `bun build --compile`.
 */
describe.skipIf(!SMOKE_BINARY)(
  'install-skills binary smoke (DR-5 rename stub)',
  () => {
    let homeTmp: string;
    let stateTmp: string;

    beforeEach(() => {
      homeTmp = fs.mkdtempSync(path.join(os.tmpdir(), 'remit-T18-home-'));
      stateTmp = fs.mkdtempSync(path.join(os.tmpdir(), 'remit-T18-state-'));
    });

    /** Best-effort cleanup. The value of the smoke test is the spawn assertion, so the hook ignores a cleanup error. */
    afterEach(() => {
      try {
        rmrf(homeTmp);
        rmrf(stateTmp);
      } catch {
      }
    });

    it('cli_InstallSkillsBinary_HelpAgainstTempHome_ExitsZero', async () => {
      if (!SMOKE_BINARY) throw new Error('binary check should have skipped');
      const result = await spawnAsync(SMOKE_BINARY, ['install-skills', '--help'], {
        timeout: 30_000,
        env: { ...process.env, HOME: homeTmp, WORKFLOW_STATE_DIR: stateTmp },
      });
      expect(result.status).toBe(0);
      expect(result.stdout).toContain('install-skills');
      expect(result.stdout.toLowerCase()).toContain('renamed');
      expect(result.stdout).toContain('onboard');
    });
  },
);

/**
 * The generic promotion mechanism and its collision guard, over the real registry and CLI wiring.
 * `registryWithTopLevel` clones the real registry and stamps `cli.topLevel` on one action. The
 * schema, the description and the dispatch wiring of that action stay real.
 * `buildCli` must hoist the action to a top-level command with the code path and the Zod schema
 * of the subcommand.
 */
describe('CLI top-level promotion (DR-7)', () => {
  let ctx: DispatchContext;

  beforeEach(() => {
    vi.clearAllMocks();
    ctx = createTestContext();
  });

  function registryWithTopLevel(
    toolName: string,
    actionName: string,
    topLevel: string,
  ): readonly CompositeTool[] {
    return getFullRegistry().map((tool) =>
      tool.name !== toolName
        ? tool
        : {
            ...tool,
            actions: tool.actions.map((action) =>
              action.name !== actionName
                ? action
                : { ...action, cli: { ...action.cli, topLevel } },
            ),
          },
    );
  }

  /**
   * A `cli.topLevel` stamp on `inspect` is an alias of the verb. The alias dispatches `inspect`.
   */
  it('Promotion_TopLevelStamp_CommandRegisteredAndDispatches', async () => {
    const registry = registryWithTopLevel('remit', 'inspect', 'fb');
    const program = buildCli(ctx, { registry });

    const inspect = program.commands.find((c) => c.name() === 'inspect');
    expect(inspect, 'inspect verb not registered').toBeDefined();
    expect(inspect?.aliases()).toContain('fb');

    const stdoutSpy = vi.spyOn(process.stdout, 'write').mockReturnValue(true);
    await program.parseAsync(['node', 'remit', 'fb', '--feature-id', 'hoisted']);
    stdoutSpy.mockRestore();

    expect(dispatch).toHaveBeenCalledWith(
      'inspect',
      expect.objectContaining({ featureId: 'hoisted' }),
      expect.objectContaining({
        ...ctx,
        callerIdentity: expect.objectContaining({ kind: 'local-operator' }),
      }),
    );
  });

  /**
   * A `topLevel` name that matches an existing verb makes `buildCli` throw.
   * A free name does not throw.
   */
  it('Promotion_CollidingName_FailsRegistrationNotRuntime', () => {
    const collideName = registryWithTopLevel('remit', 'inspect', 'doctor');
    expect(() => buildCli(ctx, { registry: collideName })).toThrow(/doctor/);

    const noCollide = registryWithTopLevel('remit', 'inspect', 'fb');
    expect(() => buildCli(ctx, { registry: noCollide })).not.toThrow();

    expect(dispatch).not.toHaveBeenCalled();
  });

  /** The verb command still dispatches after an alias is added. */
  it('Promotion_SubcommandForm_StillWorks', async () => {
    const registry = registryWithTopLevel('remit', 'inspect', 'fb');
    const program = buildCli(ctx, { registry });

    const inspect = program.commands.find((c) => c.name() === 'inspect');
    expect(inspect, 'inspect verb missing after promotion').toBeDefined();

    const stdoutSpy = vi.spyOn(process.stdout, 'write').mockReturnValue(true);
    await program.parseAsync(['node', 'remit', 'inspect', '--feature-id', 'nested']);
    stdoutSpy.mockRestore();

    expect(dispatch).toHaveBeenCalledWith(
      'inspect',
      expect.objectContaining({ featureId: 'nested' }),
      expect.objectContaining({
        ...ctx,
        callerIdentity: expect.objectContaining({ kind: 'local-operator' }),
      }),
    );
  });
});

/**
 * The two verbs and the capsule read are real `cli.topLevel` hoists of the registry.
 * `remit prepare` and `remit settle` take `--input <path|->`, a JSON request object from a file or stdin.
 * The `orch` subcommand forms keep their schema flags only.
 */
describe('CLI verbs prepare, settle and capsule', () => {
  let ctx: DispatchContext;
  let tmpDir: string;

  beforeEach(() => {
    vi.clearAllMocks();
    ctx = createTestContext();
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'remit-cli-input-'));
  });

  afterEach(() => {
    rmrf(tmpDir);
  });

  function writeRequest(name: string, body: unknown): string {
    const file = path.join(tmpDir, name);
    fs.writeFileSync(file, typeof body === 'string' ? body : JSON.stringify(body));
    return file;
  }

  /** Each hoist registers a top-level command beside its `orch` subcommand. */
  it('Verbs_TopLevelHoist_RegistersPrepareSettleAndCapsule', () => {
    const program = buildCli(ctx);
    const names = program.commands.map((c) => c.name());
    expect(names).toEqual(expect.arrayContaining(['prepare', 'settle', 'read_prepared_capsule']));
    const capsule = program.commands.find((c) => c.name() === 'read_prepared_capsule');
    expect(capsule?.aliases()).toContain('capsule');
  });

  /** Only the hoisted prepare and settle take `--input`. The capsule read and the subcommand forms do not. */
  it('Verbs_InputFlag_OnlyOnHoistedPrepareAndSettle', () => {
    const program = buildCli(ctx);
    const flagsOf = (cmd: { options: readonly { flags: string }[] } | undefined): string[] =>
      (cmd?.options ?? []).map((o) => o.flags);
    const top = (name: string) => program.commands.find((c) => c.name() === name);
    expect(flagsOf(top('prepare'))).toContain('--input <path|->');
    expect(flagsOf(top('settle'))).toContain('--input <path|->');
    expect(flagsOf(top('read_prepared_capsule'))).not.toContain('--input <path|->');
  });

  /** A settle request file dispatches its keys, with object and array values intact. */
  it('Verbs_SettleInputFile_DispatchesFileRequest', async () => {
    const file = writeRequest('settle.json', {
      featureId: 'feat-a',
      capsuleVersion: 3,
      batchId: 'batch-1',
      claims: [{ taskId: 'T-01' }, { taskId: 'T-02', status: 'blocked', reason: 'waits on T-01' }],
    });
    const program = buildCli(ctx);
    const stdoutSpy = vi.spyOn(process.stdout, 'write').mockReturnValue(true);
    await program.parseAsync(['node', 'remit', 'settle', '--input', file]);
    stdoutSpy.mockRestore();

    expect(dispatch).toHaveBeenCalledWith(
      'settle',
      expect.objectContaining({
        featureId: 'feat-a',
        capsuleVersion: 3,
        batchId: 'batch-1',
        claims: [{ taskId: 'T-01' }, { taskId: 'T-02', status: 'blocked', reason: 'waits on T-01' }],
      }),
      expect.anything(),
    );
    expect(dispatch).not.toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ input: expect.anything() }),
      expect.anything(),
    );
  });

  /** An explicit flag wins over the same key of the file. */
  it('Verbs_InputFile_ExplicitFlagWins', async () => {
    const file = writeRequest('settle.json', { featureId: 'feat-a', capsuleVersion: 3, batchId: 'from-file' });
    const program = buildCli(ctx);
    const stdoutSpy = vi.spyOn(process.stdout, 'write').mockReturnValue(true);
    await program.parseAsync(['node', 'remit', 'settle', '--input', file, '--batch-id', 'from-flag']);
    stdoutSpy.mockRestore();

    expect(dispatch).toHaveBeenCalledWith(
      'settle',
      expect.objectContaining({ batchId: 'from-flag', capsuleVersion: 3 }),
      expect.anything(),
    );
  });

  /** `--input -` reads the request from stdin. */
  it('Verbs_PrepareInputStdin_DispatchesStdinRequest', async () => {
    const { Readable } = await import('node:stream');
    const original = Object.getOwnPropertyDescriptor(process, 'stdin');
    Object.defineProperty(process, 'stdin', {
      configurable: true,
      value: Readable.from([Buffer.from(JSON.stringify({ featureId: 'feat-b', repoRoot: '/abs/repo' }))]),
    });
    try {
      const program = buildCli(ctx);
      const stdoutSpy = vi.spyOn(process.stdout, 'write').mockReturnValue(true);
      await program.parseAsync(['node', 'remit', 'prepare', '--input', '-']);
      stdoutSpy.mockRestore();
    } finally {
      if (original) Object.defineProperty(process, 'stdin', original);
    }

    expect(dispatch).toHaveBeenCalledWith(
      'prepare',
      expect.objectContaining({ featureId: 'feat-b', repoRoot: '/abs/repo' }),
      expect.anything(),
    );
  });

  /** The schema of the action validates the file keys: an unknown key refuses before dispatch. */
  it('Verbs_InputFile_UnknownKeyRefusesWithInvalidInput', async () => {
    const file = writeRequest('settle.json', { featureId: 'feat-a', batchId: 'b', notAField: true });
    const program = buildCli(ctx);
    const stdoutSpy = vi.spyOn(process.stdout, 'write').mockReturnValue(true);
    process.exitCode = undefined;
    await program.parseAsync(['node', 'remit', 'settle', '--input', file, '--json']);
    stdoutSpy.mockRestore();

    expect(dispatch).not.toHaveBeenCalled();
    expect(process.exitCode).toBe(CLI_EXIT_CODES.INVALID_INPUT);
    process.exitCode = undefined;
  });

  /** A missing file, invalid JSON and a JSON array each refuse with INVALID_INPUT before dispatch. */
  it('Verbs_InputFile_UnreadableOrNotObjectRefuses', async () => {
    const cases = [
      path.join(tmpDir, 'missing.json'),
      writeRequest('bad.json', '{ not json'),
      writeRequest('array.json', [{ batchId: 'b' }]),
    ];
    for (const file of cases) {
      const program = buildCli(ctx);
      const stdoutSpy = vi.spyOn(process.stdout, 'write').mockReturnValue(true);
      process.exitCode = undefined;
      await program.parseAsync(['node', 'remit', 'settle', '--input', file, '--json']);
      const written = stdoutSpy.mock.calls.map((c) => String(c[0])).join('');
      stdoutSpy.mockRestore();
      expect(process.exitCode, file).toBe(CLI_EXIT_CODES.INVALID_INPUT);
      expect(written, file).toContain('--input');
    }
    expect(dispatch).not.toHaveBeenCalled();
    process.exitCode = undefined;
  });
});

/**
 * The client addresses a verb by name. An unknown name returns UNKNOWN_ACTION and dispatches nothing.
 */
describe('generated client addresses registry verbs', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('Cli_EveryAddressedActionId_ExistsInDerivedSurface', async () => {
    const known = await contractActionIds();
    for (const actionId of Object.values(CLI_PROMOTED_ACTION_IDS)) {
      expect(known.has(actionId), `${actionId} missing from the verb set`).toBe(true);
    }
    const names = getFullRegistry().flatMap((tool) => tool.actions.map((action) => action.name));
    expect([...known].sort()).toEqual([...names].sort());
  });

  it('GeneratedClient_UnknownActionId_FailsLoud_WithoutDispatching', async () => {
    const result = await invokeContractAction('no_such_action', {}, createTestContext());
    expect(result.success).toBe(false);
    expect(result.error?.code).toBe('UNKNOWN_ACTION');
    expect(result.error?.message).toContain('no_such_action');
    expect(new UnknownContractActionError('no_such_action').message).toBe(result.error?.message);
    expect(exitCodeForError(result.error?.code)).toBe(CONTRACT_EXIT_CODES.HANDLER_ERROR);
    expect(dispatch).not.toHaveBeenCalled();
  });

  it('GeneratedClient_DispatchesTheVerb', async () => {
    const ctx = createTestContext();
    const result = await invokeContractAction('inspect', { featureId: 'wcfix' }, ctx);
    expect(dispatch).toHaveBeenCalledTimes(1);
    expect(dispatch).toHaveBeenCalledWith('inspect', { featureId: 'wcfix' }, ctx);
    expect(result).toMatchObject({ success: true, data: { mocked: true } });
  });
});
