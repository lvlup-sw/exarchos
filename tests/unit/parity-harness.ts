/**
 * The shared harness for the suites that compare the CLI envelope with the `dispatch()` envelope.
 *
 * - `callCli` parses Commander in-process and returns the JSON envelope from stdout.
 * - `callDispatch` calls `dispatch()` with the verb and returns the same envelope shape.
 * - `normalize` replaces timestamps and UUIDs with placeholders and drops the keys that a caller
 *   names, so two runs give equal trees.
 */
import { vi } from 'vitest';
import { CommanderError } from 'commander';

import type { DispatchContext } from '../../src/dispatch/core/dispatch.js';
import { dispatch } from '../../src/dispatch/core/dispatch.js';
import { deriveLocalOperatorIdentity } from '../../src/dispatch/caller-identity.js';
import { toEnvelope } from '../../src/format.js';
import {
  buildCli,
  commanderErrorToResult,
  applyExitOverrideRecursively,
} from '../../src/adapters/cli/cli.js';

/** The fields that a suite reads from a success envelope or an error envelope. */
export interface EnvelopeView {
  readonly success: boolean;
  readonly data?: unknown;
  readonly error?: { readonly code: string; readonly message: string; readonly [k: string]: unknown };
}

/** The envelope that `--json` prints, and the exit code of the CLI run. */
export interface CliCallResult {
  readonly result: EnvelopeView;
  readonly exitCode: number;
}

/**
 * Runs one verb through Commander in-process and returns the parsed `--json` envelope.
 *
 * `flags` keys are camelCase and become kebab-case options. An object value becomes a JSON string.
 * A boolean becomes `--flag` or `--no-flag`. A Commander error, such as a missing mandatory
 * option, maps through `commanderErrorToResult`, so each path gives an envelope. The function
 * restores `process.exitCode`, because a non-zero value corrupts the exit codes of later tests.
 */
export async function callCli(
  ctx: DispatchContext,
  verb: string,
  flags: Record<string, unknown>,
): Promise<CliCallResult> {
  const program = buildCli(ctx);
  applyExitOverrideRecursively(program);

  const capturedStdout: string[] = [];
  const stdoutSpy = vi.spyOn(process.stdout, 'write').mockImplementation((chunk: unknown) => {
    capturedStdout.push(typeof chunk === 'string' ? chunk : String(chunk));
    return true;
  });
  const stderrSpy = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);

  const savedExitCode = process.exitCode;
  process.exitCode = undefined;

  const argv: string[] = ['node', 'remit', verb];
  for (const [key, value] of Object.entries(flags)) {
    if (value === undefined) continue;
    const kebab = key.replace(/([a-z])([A-Z])/g, '$1-$2').toLowerCase();
    if (typeof value === 'boolean') {
      argv.push(value ? `--${kebab}` : `--no-${kebab}`);
    } else if (typeof value === 'object' && value !== null) {
      argv.push(`--${kebab}`, JSON.stringify(value));
    } else {
      argv.push(`--${kebab}`, String(value));
    }
  }
  argv.push('--json');

  let commanderError: CommanderError | undefined;
  try {
    await program.parseAsync(argv);
  } catch (err) {
    if (!(err instanceof CommanderError)) {
      process.exitCode = savedExitCode;
      throw err;
    }
    commanderError = err;
  } finally {
    stdoutSpy.mockRestore();
    stderrSpy.mockRestore();
  }

  const exitCode =
    typeof process.exitCode === 'number' ? process.exitCode : commanderError?.exitCode ?? 0;
  process.exitCode = savedExitCode;

  const stdoutText = capturedStdout.join('').trim();
  if (stdoutText) {
    const firstBrace = stdoutText.indexOf('{');
    if (firstBrace < 0) {
      throw new Error(`CLI produced non-JSON stdout for ${verb}: ${stdoutText}`);
    }
    const parsed: EnvelopeView = JSON.parse(stdoutText.slice(firstBrace));
    return { result: parsed, exitCode };
  }

  if (commanderError) {
    const { result, exitCode: mappedExit } = commanderErrorToResult(commanderError);
    return { result: toEnvelope(result), exitCode: mappedExit };
  }

  throw new Error(`CLI emitted no stdout for ${verb} ${JSON.stringify(flags)}, exit code ${exitCode}`);
}

/**
 * Calls one verb through `dispatch()` and wraps the result with `toEnvelope`, as the CLI does.
 *
 * When `ctx` has no `callerIdentity`, the helper binds the local-operator identity that `buildCli`
 * binds. Without it, admission denies this arm and grants the CLI arm.
 */
export async function callDispatch(
  ctx: DispatchContext,
  verb: string,
  args: Record<string, unknown>,
): Promise<EnvelopeView> {
  const trusted =
    ctx.callerIdentity === undefined
      ? { ...ctx, callerIdentity: deriveLocalOperatorIdentity(ctx.stateDir) }
      : ctx;
  return toEnvelope(await dispatch(verb, { action: verb, ...args }, trusted));
}

export const ISO_TIMESTAMP_RE =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-]\d{2}:?\d{2})$/;
export const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Options for {@link normalize}. */
export interface NormalizeOptions {
  /** A map from a key to its fixed placeholder, such as `durationMs` to `<MS>`. */
  readonly keyPlaceholders?: Readonly<Record<string, string>>;
  /** Keys that each object node loses, such as the telemetry fields `_perf` and `_meta`. */
  readonly dropKeys?: ReadonlySet<string>;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Replaces each ISO timestamp with `<TS>` and each UUID with `<UUID>` at each depth. It also
 * applies the key placeholders and drops the keys that {@link NormalizeOptions} names.
 */
export function normalize(value: unknown, options: NormalizeOptions = {}): unknown {
  const keyPlaceholders = options.keyPlaceholders ?? {};
  const dropKeys = options.dropKeys ?? new Set<string>();

  const visit = (node: unknown): unknown => {
    if (Array.isArray(node)) return node.map(visit);
    if (isPlainObject(node)) {
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(node)) {
        if (dropKeys.has(k)) continue;
        out[k] = keyPlaceholders[k] ?? visit(v);
      }
      return out;
    }
    if (typeof node === 'string') {
      if (ISO_TIMESTAMP_RE.test(node)) return '<TS>';
      if (UUID_RE.test(node)) return '<UUID>';
    }
    return node;
  };

  return visit(value);
}
