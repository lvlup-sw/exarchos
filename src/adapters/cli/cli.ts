/**
 * CLI adapter. It builds the Commander command tree from the composite-tool registry and runs it.
 * The adapter does not import the runtime `dispatch`. Every action call goes through `invokeContractAction` with a contract ActionId.
 * The generated client rejects an id that the compiled contract does not hold, so the CLI and MCP run the same action.
 * The Commander tree holds only presentation: groups, command names, and flags.
 *
 * `./schema-introspection.js`, `../mcp/mcp.js` and `../../contract/sdk/seam.js` load only inside their sub-commands.
 * They pull several MB of modules, and the cold start of a CLI command such as `wf status` does not need them.
 */
import { readFileSync } from 'node:fs';
import { Command, CommanderError } from 'commander';
import { getFullRegistry } from '../../registry.js';
import type { CompositeTool, ToolAction } from '../../registry.js';
import { invokeContractAction } from '../../contract/cli/generated-client.js';
import type { DispatchContext } from '../../dispatch/core/dispatch.js';
import { deriveLocalOperatorIdentity } from '../../dispatch/caller-identity.js';
import type { ToolResult } from '../../format.js';
import { toEnvelope } from '../../format.js';
import { CONTRACT_EXIT_CODES, exitCodeForResult } from '../../contract/error-families.js';
import {
  addFlagsFromSchema,
  coerceFlags,
  missingRequiredFlags,
  resolveFlagSources,
  type ValidationError,
  toKebab,
  formatValidationError,
  buildInvalidInput,
  VALIDATION_ERROR_CODE,
} from './schema-to-flags.js';
import { prettyPrint, printError, toCliResult } from './cli-format.js';
import { resolvePackageVersion } from './version.js';

/**
 * Contract ActionIds of the hand-written top-level verbs.
 * Each `program.command(...)` callback below passes its literal id to `invokeContractAction`.
 * Every other action command derives its id in `registerActionCommand` as `<tool>.<action>`.
 * A conformance test checks each id against `deriveCliSurface(compileForCli())`, so a renamed action fails the build.
 * The table shrinks when a verb moves to a registry `cli.topLevel` hint.
 *
 * `cli-derivation-guard.test.ts` needs at least one comment line with the call form `.command(`. Each such line must start with `*` or `//` and hold the call form once.
 */
export const CLI_PROMOTED_ACTION_IDS = Object.freeze({
  doctor: 'exarchos_orchestrate.doctor',
  feedback: 'exarchos_workflow.feedback',
  onboard: 'exarchos_orchestrate.onboard',
} as const);

/**
 * Contract ActionIds whose top-level command takes `--input <path|->`. The flag reads one JSON request object from a file, or from stdin for `-`.
 * A large settle batch does not fit in the argument limit of some shells, so the request can come from a file.
 * An explicit flag wins over a key of the file, and the schema of the action validates the merged request.
 */
export const INPUT_FILE_ACTION_IDS: ReadonlySet<string> = new Set([
  'exarchos_orchestrate.prepare',
  'exarchos_orchestrate.settle',
]);

export { CONTRACT_EXIT_CODES as CLI_EXIT_CODES };
const CLI_EXIT_CODES = CONTRACT_EXIT_CODES;

export type CliExitCode = (typeof CLI_EXIT_CODES)[keyof typeof CLI_EXIT_CODES];

/** Build the trusted CLI context from the configured local installation. */
export function createCliDispatchContext(ctx: DispatchContext): DispatchContext {
  return {
    ...ctx,
    callerIdentity: deriveLocalOperatorIdentity(ctx.stateDir),
  };
}

/**
 * Maps a dispatched {@link ToolResult} to its exit code. It delegates to {@link exitCodeForResult}, the one contract authority.
 * Thus the CLI and the MCP wire use the same function.
 * `success: false` never exits 0, also without an `error`, because `ToolResult` permits an error-less failure.
 * Named codes: INVALID_INPUT 1, PRESENTER_ERROR 3, and HANDLER_ERROR 2 for an unregistered code.
 */
export function resolveExitCode(result: ToolResult, actionId?: string): number {
  return exitCodeForResult(result, actionId);
}

/**
 * Writes a ToolResult. With `--json` or `--format json`, stdout carries the envelope from `toCliResult(toEnvelope(...))`.
 * That envelope is the MCP `structuredContent` except for timestamps. Otherwise `prettyPrint` writes the result.
 */
function emitResult(result: ToolResult, json: boolean, format?: 'table' | 'json' | 'tree'): void {
  if (json || format === 'json') {
    toCliResult(toEnvelope(result), 'json');
    return;
  }
  prettyPrint(result, format);
}

function parseCliFlags(
  opts: Record<string, unknown>,
  action: ToolAction,
  context: string,
  fileRequest: Record<string, unknown> = {},
  stdinAlreadyUsed = false,
): { data: Record<string, unknown> } | { error: ValidationError } {
  let coerced: Record<string, unknown>;
  try {
    coerced = coerceFlags(resolveFlagSources(opts, action.schema, stdinAlreadyUsed), action.schema);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { error: buildInvalidInput(`${context}: ${message}`) };
  }
  const input = { ...fileRequest, ...coerced };
  const parsed = action.schema.safeParse(input);
  if (parsed.success) return { data: parsed.data };
  return {
    error: formatValidationError(parsed.error, context, missingRequiredFlags(input, action.schema)),
  };
}

/**
 * Interval between `[heartbeat]` stderr lines for long-running actions.
 * It is shorter than about 5 seconds, the time after which a person suspects a hang. Fast actions finish before the first heartbeat.
 */
const HEARTBEAT_INTERVAL_MS = 2000;

/**
 * Writes a `[heartbeat] ` line to stderr every {@link HEARTBEAT_INTERVAL_MS}. Consumers can match that prefix as a liveness signal.
 * The rest of the line is unstable, so consumers must not parse it.
 * Heartbeats go to stderr, so `--json` stdout stays one ToolResult line.
 *
 * It returns a disposer. Callers must call it on every exit path.
 */
function startHeartbeat(actionName: string): () => void {
  const startedAt = Date.now();
  const timer = setInterval(() => {
    const elapsedSec = Math.round((Date.now() - startedAt) / 1000);
    process.stderr.write(
      `[heartbeat] ${actionName} still running... ${elapsedSec}s elapsed\n`,
    );
  }, HEARTBEAT_INTERVAL_MS);
  timer.unref?.();
  return () => clearInterval(timer);
}

export { resolvePackageVersion } from './version.js';

/** Options for {@link buildCli}. Production callers pass none. */
export interface BuildCliOptions {
  /**
   * Test seam: the registry for the generated command tree and the top-level hoist loop. The default is {@link getFullRegistry}.
   * Tests stamp `cli.topLevel` on a real action to test the hoist and its collision check.
   */
  readonly registry?: readonly CompositeTool[];
}

/**
 * Builds the Commander program. Each composite tool is a command group without the `exarchos_` prefix.
 * Each action is a subcommand with flags from its Zod schema. A tool with a short alias also accepts its full name.
 *
 * The hand-written verbs `doctor`, `feedback` and `onboard` dispatch the same registry action as their subcommand form.
 * `doctor` exits 2 when its summary has a failed check. Warnings alone exit 0.
 * `onboard` adds `surface: 'cli'`. The CLI runs the full install step because its context carries the local operator identity.
 *
 * `init` and `install-skills` are rename stubs. They accept any arguments, print the new name `onboard`, and exit 2.
 *
 * The `cli.topLevel` hoist runs last, so its collision check sees every top-level name and alias. A collision throws.
 */
export function buildCli(ctx: DispatchContext, options?: BuildCliOptions): Command {
  ctx = createCliDispatchContext(ctx);
  const packageVersion = resolvePackageVersion();
  const program = new Command('exarchos')
    .description('Agent governance for AI coding — event-sourced SDLC workflows')
    .version(packageVersion)
    .enablePositionalOptions()
    .option('--json', 'List commands and options as JSON');

  const cliRegistry = options?.registry ?? getFullRegistry();

  for (const tool of cliRegistry) {
    const toolName = tool.name.replace(/^exarchos_/, '');
    const cliName = tool.cli?.alias ?? toolName;
    const toolCmd = program
      .command(cliName)
      .description(tool.description)
      .helpGroup('Command groups:');

    if (cliName !== toolName) {
      toolCmd.alias(toolName);
    }

    for (const action of tool.actions) {
      registerActionCommand(
        toolCmd,
        tool,
        action,
        action.cli?.alias ?? action.name,
        ctx,
      );
    }
  }

  const orchestrateTool = getFullRegistry().find((t) => t.name === 'exarchos_orchestrate');
  const doctorAction = orchestrateTool?.actions.find((a) => a.name === 'doctor');
  if (doctorAction) {
    const doctorCmd = program
      .command('doctor')
      .description(doctorAction.description)
      .option('--migrate-store', 'Move a closed legacy plugin store to the canonical state directory');
    addFlagsFromSchema(doctorCmd, doctorAction.schema, doctorAction.cli?.flags);

    doctorCmd.action(async (opts: Record<string, unknown>) => {
      const { json, migrateStore, ...flagOpts } = opts;
      const isJson = Boolean(json);
      const defaultFormat = doctorAction.cli?.format;
      if (migrateStore) {
        emitResult({
          success: false,
          error: buildInvalidInput('Use doctor --migrate-store with only the optional --json flag'),
        }, isJson, defaultFormat);
        process.exitCode = CLI_EXIT_CODES.INVALID_INPUT;
        return;
      }

      const parsed = parseCliFlags(flagOpts, doctorAction, 'exarchos_orchestrate/doctor');
      if ('error' in parsed) {
        emitResult({ success: false, error: parsed.error }, isJson, defaultFormat);
        process.exitCode = CLI_EXIT_CODES.INVALID_INPUT;
        return;
      }

      const format =
        (parsed.data as { format?: 'table' | 'json' }).format ?? defaultFormat;

      let result: ToolResult;
      try {
        result = await invokeContractAction(CLI_PROMOTED_ACTION_IDS.doctor, parsed.data, ctx);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        const errResult: ToolResult = {
          success: false,
          error: { code: 'UNCAUGHT_EXCEPTION', message },
        };
        emitResult(errResult, isJson, format);
        process.exitCode = CLI_EXIT_CODES.UNCAUGHT_EXCEPTION;
        return;
      }

      emitResult(result, isJson, format);

      if (!result.success) {
        process.exitCode = resolveExitCode(result);
        return;
      }
      const data = result.data as { summary?: { failed?: number } } | undefined;
      const failed = data?.summary?.failed ?? 0;
      process.exitCode = failed > 0
        ? CLI_EXIT_CODES.HANDLER_ERROR
        : CLI_EXIT_CODES.SUCCESS;
    });
  }

  program
    .command('version')
    .description('Print version and (optionally) verify plugin-root compatibility')
    .option('--check-plugin-root <path>', 'Check plugin.json minBinaryVersion against the running binary')
    .action(async (opts: { checkPluginRoot?: string }) => {
      if (!opts.checkPluginRoot) {
        process.stdout.write(`${packageVersion}\n`);
        process.exitCode = CLI_EXIT_CODES.SUCCESS;
        return;
      }

      const { handleVersionCheck } = await import('../../lifecycle/version.js');
      const exitCode = await handleVersionCheck({
        pluginRoot: opts.checkPluginRoot,
        binaryVersion: packageVersion,
      });
      process.exitCode = exitCode;
    });

  const workflowTool = getFullRegistry().find((t) => t.name === 'exarchos_workflow');
  const feedbackAction = workflowTool?.actions.find((a) => a.name === 'feedback');
  if (feedbackAction) {
    program
      .command('feedback <message>')
      .description('File an agent→runtime friction report (records feedback.recorded; optional upstream POST).')
      .option('--session-context <json>', 'Optional provenance JSON: { workflow?, action?, errorCode? }')
      .option('--json', 'Output raw JSON')
      .action(async (message: string, opts: Record<string, unknown>) => {
        const isJson = Boolean(opts.json);

        const flagOpts: Record<string, unknown> = { message };
        if (opts.sessionContext !== undefined) flagOpts.sessionContext = opts.sessionContext;
        const parsed = parseCliFlags(flagOpts, feedbackAction, 'exarchos_workflow/feedback');
        if ('error' in parsed) {
          emitResult({ success: false, error: parsed.error }, isJson);
          process.exitCode = CLI_EXIT_CODES.INVALID_INPUT;
          return;
        }

        let result: ToolResult;
        try {
          result = await invokeContractAction(CLI_PROMOTED_ACTION_IDS.feedback, parsed.data, ctx);
        } catch (err) {
          const messageStr = err instanceof Error ? err.message : String(err);
          emitResult(
            { success: false, error: { code: 'UNCAUGHT_EXCEPTION', message: messageStr } },
            isJson,
          );
          process.exitCode = CLI_EXIT_CODES.UNCAUGHT_EXCEPTION;
          return;
        }

        emitResult(result, isJson);
        process.exitCode = resolveExitCode(result);
      });
  }

  program
    .command('schema [ref]')
    .description('Inspect action schemas. Without args, lists all. With "tool.action", shows JSON Schema.')
    .action(async (ref?: string) => {
      const { listSchemas, resolveSchemaRef } = await import('./schema-introspection.js');
      if (!ref) {
        const schemas = listSchemas();
        for (const tool of schemas) {
          const marker = tool.hidden ? ' (hidden)' : '';
          process.stdout.write(`\n${tool.tool}${marker}:\n`);
          for (const action of tool.actions) {
            process.stdout.write(`  ${action.name} — ${action.description}\n`);
          }
        }
      } else {
        try {
          const schema = resolveSchemaRef(ref);
          process.stdout.write(JSON.stringify(schema, null, 2) + '\n');
        } catch (err) {
          printError({
            code: 'INVALID_SCHEMA_REF',
            message: err instanceof Error ? err.message : String(err),
          });
          process.exitCode = 1;
        }
      }
    });

  program
    .command('emissions')
    .description('Show event emission catalog grouped by source.')
    .action(async () => {
      const { resolveEmissionCatalog } = await import('./schema-introspection.js');
      const result = resolveEmissionCatalog();
      process.stdout.write(JSON.stringify(result, null, 2) + '\n');
    });

  program
    .command('mcp')
    .description('Start Exarchos as an MCP server (stdio). Sessions are read-only unless --operator is set.')
    .option('--operator', 'Give each session the local operator grant. Set it only for the orchestrator server entry.')
    .action(async (opts: { operator?: boolean }) => {
      const [
        { createMcpServer },
        { createV2StdioServerTransport, connectV2Server },
      ] = await Promise.all([import('../mcp/mcp.js'), import('../../contract/sdk/seam.js')]);
      const server = createMcpServer(ctx, { grant: opts.operator === true ? 'operator' : 'read-only' });
      await connectV2Server(server, createV2StdioServerTransport());
    });

  const onboardAction = orchestrateTool?.actions.find((a) => a.name === 'onboard');
  if (onboardAction) {
    const onboardCmd = program
      .command('onboard')
      .description(onboardAction.description);
    addFlagsFromSchema(onboardCmd, onboardAction.schema, onboardAction.cli?.flags);

    onboardCmd.action(async (opts: Record<string, unknown>) => {
      const { json, ...flagOpts } = opts;
      const isJson = Boolean(json);
      const defaultFormat = onboardAction.cli?.format;

      const parsed = parseCliFlags(flagOpts, onboardAction, 'exarchos_orchestrate/onboard');
      if ('error' in parsed) {
        emitResult({ success: false, error: parsed.error }, isJson, defaultFormat);
        process.exitCode = CLI_EXIT_CODES.INVALID_INPUT;
        return;
      }

      const format =
        (parsed.data as { format?: 'table' | 'json' }).format ?? defaultFormat;

      let result: ToolResult;
      try {
        result = await invokeContractAction(
          CLI_PROMOTED_ACTION_IDS.onboard,
          { surface: 'cli', ...parsed.data },
          ctx,
        );
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        const errResult: ToolResult = {
          success: false,
          error: { code: 'UNCAUGHT_EXCEPTION', message },
        };
        emitResult(errResult, isJson, format);
        process.exitCode = CLI_EXIT_CODES.UNCAUGHT_EXCEPTION;
        return;
      }

      emitResult(result, isJson, format);

      process.exitCode = resolveExitCode(result);
    });
  }

  program
    .command('init')
    .description("[renamed] use 'exarchos onboard' — init was consolidated into the onboard verb (DR-5)")
    .allowUnknownOption(true)
    .allowExcessArguments(true)
    .argument('[ignored...]', 'legacy init arguments (ignored by the rename stub)')
    .action(() => {
      process.stderr.write(
        "exarchos init: renamed → use 'exarchos onboard'\n",
      );
      process.exitCode = CLI_EXIT_CODES.HANDLER_ERROR;
    });

  program
    .command('install-skills')
    .description("[renamed] use 'exarchos onboard' — install-skills was consolidated into the onboard verb (DR-5)")
    .allowUnknownOption(true)
    .allowExcessArguments(true)
    .argument('[ignored...]', 'legacy install-skills arguments (ignored by the rename stub)')
    .action(() => {
      process.stderr.write(
        "exarchos install-skills: renamed → use 'exarchos onboard'\n",
      );
      process.exitCode = CLI_EXIT_CODES.HANDLER_ERROR;
    });

  for (const tool of cliRegistry) {
    for (const action of tool.actions) {
      const topLevel = action.cli?.topLevel;
      if (topLevel === undefined) continue;
      const clash = program.commands.find(
        (c) => c.name() === topLevel || c.aliases().includes(topLevel),
      );
      if (clash) {
        throw new Error(
          `buildCli: CliActionHints.topLevel '${topLevel}' on action ` +
            `'${tool.name}/${action.name}' collides with the existing top-level ` +
            `command '${clash.name()}'. Choose a non-colliding top-level name ` +
            `or drop the promotion.`,
        );
      }
      registerActionCommand(program, tool, action, topLevel, ctx, true);
    }
  }

  return program;
}

interface CliDiscoveryCommand {
  name: string;
  aliases: string[];
  description: string;
  usage: string;
  options: Array<{ flags: string; description: string }>;
  commands: CliDiscoveryCommand[];
}

function describeCliCommand(command: Command): CliDiscoveryCommand {
  return {
    name: command.name(),
    aliases: command.aliases(),
    description: command.description(),
    usage: command.usage(),
    options: command.options.map((option) => ({
      flags: option.flags,
      description: option.description,
    })),
    commands: command.commands.map(describeCliCommand),
  };
}

/**
 * Registers one action as a command under `parent`, with flags from its Zod schema. `parent` is a tool group or the root program.
 * The subcommand form and the top-level hoist both use it, so both parse the same way.
 * `invokeContractAction` checks the id `<tool>.<action>` against the compiled contract before anything runs.
 *
 * The `follow` flag of `view inspect` is in its schema, and it tails the raw event stream of one workflow.
 * The follow handler does not call `process.exit`. It awaits the follow loop, so the loop finishes its cleanup first.
 * A SIGINT ends an inspect follow session with exit 0.
 */
function registerActionCommand(
  parent: Command,
  tool: CompositeTool,
  action: ToolAction,
  commandName: string,
  ctx: DispatchContext,
  hoisted = false,
): Command {
  const actionCmd = parent
    .command(commandName)
    .description(action.description);
  if (hoisted) {
    actionCmd.helpGroup(action.annotations.readOnly ? 'Read commands:' : 'Workflow commands:');
  }

  const actionId = `${tool.name}.${action.name}`;

  addFlagsFromSchema(actionCmd, action.schema, action.cli?.flags);
  actionCmd.addHelpText(
    'after',
    '\nString and JSON options accept @<path> to read a file, or - to read stdin. Use @@ for a literal leading @.',
  );
  const describesSchema = hoisted && action.name === 'inspect';
  if (describesSchema) {
    actionCmd.argument('[action]', 'Show the input and output schemas of a named action');
  }

  const acceptsInputFile = hoisted && INPUT_FILE_ACTION_IDS.has(actionId);
  if (acceptsInputFile) {
    actionCmd.option(
      '--input <path|->',
      'Read the request as one JSON object from a file, or from stdin for -. An explicit flag wins over a key of the file.',
    );
  }

  const isInspectFollow =
    tool.name === 'exarchos_view' && action.name === 'inspect';

  async function runAction(opts: Record<string, unknown>): Promise<void> {
    const { json, follow, ...flagOpts } = opts;
    const isJson = Boolean(json);
    const format = action.cli?.format;

    let fileRequest: Record<string, unknown> = {};
    let stdinAlreadyUsed = false;
    if (acceptsInputFile) {
      const source = flagOpts.input;
      delete flagOpts.input;
      if (typeof source === 'string') {
        stdinAlreadyUsed = source === '-';
        const read = await readRequestInput(source);
        if (!read.ok) {
          const err = buildInvalidInput(`${tool.name}/${action.name}: --input ${read.message}`);
          emitResult({ success: false, error: err }, isJson, format);
          process.exitCode = CLI_EXIT_CODES.INVALID_INPUT;
          return;
        }
        fileRequest = read.value;
      }
    }

    const parsed = parseCliFlags(flagOpts, action, `${tool.name}/${action.name}`, fileRequest, stdinAlreadyUsed);
    if ('error' in parsed) {
      emitResult({ success: false, error: parsed.error }, isJson, format);
      process.exitCode = CLI_EXIT_CODES.INVALID_INPUT;
      return;
    }

    if (isInspectFollow && follow === true) {
      const featureId =
        typeof parsed.data.featureId === 'string'
          ? parsed.data.featureId
          : undefined;
      if (!featureId) {
        const err = buildInvalidInput(
          `${tool.name}/${action.name}: --follow requires featureId`,
        );
        emitResult({ success: false, error: err }, isJson, format);
        process.exitCode = CLI_EXIT_CODES.INVALID_INPUT;
        return;
      }

      const controller = new AbortController();
      const onSigint = (): void => controller.abort();
      process.once('SIGINT', onSigint);
      try {
        const { runInspectFollow, defaultFollowClock } = await import(
          '../../cli/follow-loop.js'
        );
        const { NdjsonEncoder } = await import('../../ndjson/encoder.js');
        const encoder = new NdjsonEncoder(process.stdout);
        const handle = runInspectFollow({
          subscribe: (filter, onEvent, options) =>
            ctx.eventStore.subscribe(filter, onEvent, options),
          featureId,
          fromSequence: 0,
          onFrame: (frame) => encoder.write(frame),
          signal: controller.signal,
          clock: defaultFollowClock(),
        });
        await handle.done;
        process.exitCode = CLI_EXIT_CODES.SUCCESS;
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        emitResult(
          { success: false, error: { code: 'UNCAUGHT_EXCEPTION', message } },
          isJson,
          format,
        );
        process.exitCode = CLI_EXIT_CODES.UNCAUGHT_EXCEPTION;
      } finally {
        process.off('SIGINT', onSigint);
      }
      return;
    }

    const heartbeatEnabled = isJson && action.longRunning === true;
    const stopHeartbeat = heartbeatEnabled
      ? startHeartbeat(action.name)
      : null;
    let result: ToolResult;
    try {
      try {
        result = await invokeContractAction(actionId, parsed.data, ctx);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        const errResult: ToolResult = {
          success: false,
          error: { code: 'UNCAUGHT_EXCEPTION', message },
        };
        emitResult(errResult, isJson, format);
        process.exitCode = CLI_EXIT_CODES.UNCAUGHT_EXCEPTION;
        return;
      }
    } finally {
      stopHeartbeat?.();
    }

    emitResult(result, isJson, format);
    process.exitCode = resolveExitCode(result, actionId);
  }

  if (describesSchema) {
    actionCmd.action(async (ref: string | undefined, opts: Record<string, unknown>) => {
      if (ref === undefined) {
        await runAction(opts);
        return;
      }
      const { json, ...flags } = opts;
      try {
        if (Object.keys(flags).length > 0) throw new Error('An action name cannot be combined with workflow flags');
        const { resolveCliActionSchemas } = await import('./schema-introspection.js');
        const schemas = resolveCliActionSchemas(ref);
        emitResult({ success: true, data: schemas }, Boolean(json));
        process.exitCode = CLI_EXIT_CODES.SUCCESS;
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        emitResult({ success: false, error: buildInvalidInput(message) }, Boolean(json));
        process.exitCode = CLI_EXIT_CODES.INVALID_INPUT;
      }
    });
  } else {
    actionCmd.action(runAction);
  }

  return actionCmd;
}

function isRequestObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** The result of {@link readRequestInput}: the request object, or the reason that it cannot be read. */
type RequestInputRead =
  | { readonly ok: true; readonly value: Record<string, unknown> }
  | { readonly ok: false; readonly message: string };

/**
 * Reads the `--input` request of a hoisted verb. The source `-` reads stdin to its end, and any other value is a file path.
 * The text must parse as one JSON object. An array, a scalar or a parse error gives a reason and no value.
 */
async function readRequestInput(source: string): Promise<RequestInputRead> {
  let text: string;
  try {
    if (source === '-') {
      const chunks: Uint8Array[] = [];
      for await (const chunk of process.stdin) {
        if (typeof chunk === 'string') chunks.push(Buffer.from(chunk));
        else if (chunk instanceof Uint8Array) chunks.push(chunk);
        else return { ok: false, message: 'stdin must supply text or bytes' };
      }
      text = Buffer.concat(chunks).toString('utf8');
    } else {
      text = readFileSync(source, 'utf8');
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { ok: false, message: `cannot read ${source === '-' ? 'stdin' : source}: ${message}` };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { ok: false, message: `is not valid JSON: ${message}` };
  }
  if (!isRequestObject(parsed)) return { ok: false, message: 'must hold one JSON object' };
  return { ok: true, value: parsed };
}

/**
 * Converts a Commander error into a ToolResult and an exit code. Parity tests and {@link runCli} share this table.
 *
 * Help and version codes give success, so `exarchos --help` in a script is not a failure.
 * `commander.help` is in that set, because plain `exarchos` with no arguments shows help through that code.
 * Parse errors give INVALID_INPUT, the same `error.code` as the MCP path. Other codes give UNCAUGHT_EXCEPTION.
 * The parse-error set keeps the older `commander.invalidOptionArgument`, because custom argument parsers can still throw it.
 */
export function commanderErrorToResult(err: CommanderError): {
  result: ToolResult;
  exitCode: CliExitCode;
} {
  if (
    err.code === 'commander.helpDisplayed' ||
    err.code === 'commander.help' ||
    err.code === 'commander.version'
  ) {
    return {
      result: { success: true },
      exitCode: CLI_EXIT_CODES.SUCCESS,
    };
  }

  const invalidCodes = new Set([
    'commander.missingMandatoryOptionValue',
    'commander.missingArgument',
    'commander.optionMissingArgument',
    'commander.invalidArgument',
    'commander.invalidOptionArgument',
    'commander.unknownCommand',
    'commander.unknownOption',
    'commander.excessArguments',
    'commander.conflictingOption',
  ]);
  if (invalidCodes.has(err.code)) {
    return {
      result: {
        success: false,
        error: { code: VALIDATION_ERROR_CODE, message: err.message },
      },
      exitCode: CLI_EXIT_CODES.INVALID_INPUT,
    };
  }

  return {
    result: {
      success: false,
      error: { code: 'UNCAUGHT_EXCEPTION', message: err.message },
    },
    exitCode: CLI_EXIT_CODES.UNCAUGHT_EXCEPTION,
  };
}

/**
 * Applies `exitOverride()` to a command and to every nested subcommand, at any depth.
 * Thus bad input throws a `CommanderError` and does not call `process.exit()`. Parity test harnesses and {@link runCli} share it.
 */
export function applyExitOverrideRecursively(cmd: Command): void {
  cmd.exitOverride();
  for (const sub of cmd.commands) {
    applyExitOverrideRecursively(sub);
  }
}

/**
 * Parse-and-run entry point of the production binary. Commander errors go through {@link commanderErrorToResult}.
 * Thus bad CLI input gives the same INVALID_INPUT contract as the MCP path.
 * Under `--json`, a Commander error goes through the same envelope path as a dispatch failure, so consumers see one shape.
 */
export async function runCli(program: Command, argv: readonly string[]): Promise<void> {
  if (argv.length === 3 && argv[2] === '--json') {
    emitResult({
      success: true,
      data: {
        ...describeCliCommand(program),
        exitCodes: CONTRACT_EXIT_CODES,
      },
    }, true);
    process.exitCode = CLI_EXIT_CODES.SUCCESS;
    return;
  }
  applyExitOverrideRecursively(program);

  try {
    await program.parseAsync([...argv]);
  } catch (err) {
    if (err instanceof CommanderError) {
      const { result, exitCode } = commanderErrorToResult(err);
      const isJson = argv.includes('--json');
      if (result.success && exitCode === CLI_EXIT_CODES.SUCCESS) {
        process.exitCode = exitCode;
        return;
      }
      if (isJson) {
        toCliResult(toEnvelope(result), 'json');
      } else if (!result.success && result.error) {
        printError(result.error);
      }
      process.exitCode = exitCode;
      return;
    }
    throw err;
  }
}
