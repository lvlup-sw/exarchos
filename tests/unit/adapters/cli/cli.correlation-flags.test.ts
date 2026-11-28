// CLI surface of the correlation filters.
//
// The schema of the kept `delegation_timeline` view action holds `operationId`, `correlationId`
// and `causationId`. `addFlagsFromSchema` derives a kebab-case flag from each optional string
// field. A schema refactor can remove a flag with no other test failure, so this file pins the
// surface in two layers:
//   1. The dispatch arguments for each flag of the subcommand.
//   2. The option list of the Commander subcommand, which gives a clear message for a missing flag.
//
// The CLI surface must mirror the MCP surface: each flag name is the kebab-case of the camelCase
// argument key. The `dispatch` mock is the default. The `cli-format` mock stops table output,
// and its `toCliResult` still writes the `--json` envelope.

import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { ToolResult } from '../../../../src/format.js';
import type { DispatchContext } from '../../../../src/dispatch/core/dispatch.js';

vi.mock('../../../../src/dispatch/core/dispatch.js', () => ({
  dispatch: vi.fn<(tool: string, args: Record<string, unknown>, ctx: unknown) => Promise<ToolResult>>(
    async () => ({ success: true, data: { mocked: true } }),
  ),
}));

vi.mock('../../../../src/adapters/cli/cli-format.js', () => ({
  prettyPrint: vi.fn(),
  printError: vi.fn(),
  toCliResult: vi.fn((env: unknown, format: string) => {
    if (format === 'json') {
      process.stdout.write(JSON.stringify(env, null, 2) + '\n');
    }
  }),
}));

import { buildCli } from '../../../../src/adapters/cli/cli.js';
import { dispatch } from '../../../../src/dispatch/core/dispatch.js';
import { expectedTrustedContext } from '../../../../tools/test-helpers/trusted-context.js';

function createTestContext(): DispatchContext {
  return {
    stateDir: '/tmp/test-state',
    eventStore: {} as DispatchContext['eventStore'],
    enableTelemetry: false,
  };
}

/** The kept view subcommand that takes the correlation filters. The CLI alias of `exarchos_view` is `vw`. */
const VIEW_SUBCOMMANDS = ['delegation_timeline'] as const;

/** The flag and argument-key pairs. Each flag name must be the kebab-case of its argument key. */
const CORRELATION_FLAGS: ReadonlyArray<{
  flag: `--${string}`;
  argKey: 'operationId' | 'correlationId' | 'causationId';
  value: string;
}> = [
  { flag: '--operation-id', argKey: 'operationId', value: 'op-xyz' },
  { flag: '--correlation-id', argKey: 'correlationId', value: 'cor-abc' },
  { flag: '--causation-id', argKey: 'causationId', value: 'cau-def' },
];

/**
 * One test for each subcommand and flag. The test name holds both, so a failure names the broken cell.
 * A test fails when a schema loses a correlation field, or when `addFlagsFromSchema` stops deriving
 * the flag for an optional string.
 */
describe('CLI correlation filter flags — dispatch-args wiring (#1448 item 4)', () => {
  let ctx: DispatchContext;

  beforeEach(() => {
    vi.clearAllMocks();
    ctx = createTestContext();
  });

  for (const subcommand of VIEW_SUBCOMMANDS) {
    for (const { flag, argKey, value } of CORRELATION_FLAGS) {
      const subcommandPascal = subcommand
        .split('_')
        .map((s) => s[0].toUpperCase() + s.slice(1))
        .join('');
      const argKeyPascal = argKey[0].toUpperCase() + argKey.slice(1);

      it(`Cli_View${subcommandPascal}_${argKeyPascal}Flag_ProducesCamelCaseArg`, async () => {
        const program = buildCli(ctx);

        await program.parseAsync([
          'node',
          'exarchos',
          'vw',
          subcommand,
          flag,
          value,
          '--json',
        ]);

        expect(dispatch).toHaveBeenCalledWith(
          'exarchos_view',
          expect.objectContaining({
            action: subcommand,
            [argKey]: value,
          }),
          expectedTrustedContext(ctx),
        );
      });
    }
  }
});

/**
 * When a flag is not registered, `parseAsync` gives an `unknown option` error, and the
 * dispatch-arguments tests fail with an unclear message. This test reads the option lists and
 * names every missing subcommand and flag in one run.
 */
describe('CLI correlation filter flags — Commander option registration', () => {
  it('Cli_AllViewSubcommands_RegisterAllThreeCorrelationFlags', () => {
    const program = buildCli(createTestContext());
    const viewCmd = program.commands.find((c) => c.name() === 'vw');
    expect(viewCmd).toBeDefined();

    const missing: string[] = [];

    for (const subcommand of VIEW_SUBCOMMANDS) {
      const subCmd = viewCmd!.commands.find((c) => c.name() === subcommand);
      if (!subCmd) {
        missing.push(`${subcommand} (subcommand not registered)`);
        continue;
      }
      const optionFlags = subCmd.options.map((o) => o.flags);

      for (const { flag } of CORRELATION_FLAGS) {
        if (!optionFlags.some((f) => f.includes(flag))) {
          missing.push(`${subcommand}: missing ${flag}`);
        }
      }
    }

    expect(missing).toEqual([]);
  });
});
