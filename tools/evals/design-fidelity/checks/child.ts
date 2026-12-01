/**
 * Child processes of the check runner.
 *
 * Each check that runs code of a tree starts one Node process in the root of that tree.
 * The process has a time limit. The runner never runs tree code in its own process.
 * The path of the tree becomes `<tree>` in each message of an outcome. Two copies of one
 * tree thus give the same bytes.
 */
import { spawn } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

import type { BehaviourCall, BehaviourResult } from '../schema.js';
import { BehaviourResultSchema } from '../schema.js';

/** The most output that the runner keeps from one stream of a child. */
const OUTPUT_LIMIT = 1_000_000;

/** On POSIX each child starts in its own process group, so one signal reaches each process that it started. */
const OWN_PROCESS_GROUP = process.platform !== 'win32';

/** How long the runner waits for the streams of a killed child to close. */
const KILL_GRACE_MS = 2_000;

/** The environment variable that carries the call to the child. */
const CALL_VARIABLE = 'DESIGN_FIDELITY_CALL';

/** What one child process did. */
export interface ChildResult {
  /** The exit code, or null when a signal ended the process. */
  readonly exitCode: number | null;
  readonly stdout: string;
  readonly stderr: string;
  /** True when the runner killed the process at the time limit. */
  readonly timedOut: boolean;
}

/**
 * The program of the child that calls one export. It prints one line that starts with a
 * marker and holds the result as JSON. It ends the process after that line is written.
 */
const CALL_PROGRAM = `
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const request = JSON.parse(process.env.${CALL_VARIABLE});
const finish = (result) => process.stdout.write('\\n' + request.marker + JSON.stringify(result) + '\\n', () => process.exit(0));
const thrown = (error, name) => ({
  outcome: 'threw',
  name: name ?? (error instanceof Error ? String(error.name) : 'NonErrorThrow'),
  message: error instanceof Error ? String(error.message) : String(error),
});
let loaded;
try {
  loaded = await import(pathToFileURL(path.resolve(request.module)).href);
} catch (error) {
  finish(thrown(error, 'ModuleLoadError'));
}
if (loaded !== undefined) {
  if (typeof loaded[request.export] !== 'function') {
    finish({ outcome: 'threw', name: 'MissingExportError', message: request.module + ' has no function export ' + request.export });
  } else {
    try {
      const value = await loaded[request.export](...request.args);
      const text = JSON.stringify(value);
      finish({ outcome: 'returned', value: text === undefined ? null : JSON.parse(text) });
    } catch (error) {
      finish(thrown(error));
    }
  }
}
`;

/**
 * The variables that each child process of the benchmark gets. The time zone and the locale
 * of the host can decide how a tree prints a date or a number. So the two are fixed.
 */
export const FIXED_ENVIRONMENT: Readonly<Record<string, string>> = { TZ: 'UTC', LANG: 'C.UTF-8', LC_ALL: 'C.UTF-8' };

/** Returns the environment of a child. A child of a `node --test` process must not see `NODE_TEST_CONTEXT`. */
function childEnvironment(extra: Readonly<Record<string, string>>): NodeJS.ProcessEnv {
  const environment: NodeJS.ProcessEnv = { ...process.env, ...extra, ...FIXED_ENVIRONMENT };
  delete environment['NODE_TEST_CONTEXT'];
  return environment;
}

/** Kills a child and each process that it started. Windows has no process group, so only the child is killed there. */
function killTree(child: ChildProcess): void {
  try {
    if (OWN_PROCESS_GROUP && child.pid !== undefined) process.kill(-child.pid, 'SIGKILL');
    else child.kill('SIGKILL');
  } catch {
    child.kill('SIGKILL');
  }
}

/**
 * Starts Node with the given arguments in a directory and waits for it to end. At the time
 * limit it kills the process and each process that the child started. A stream that stays
 * open after the kill does not make the wait longer than a short grace time.
 */
export function runNode(
  args: readonly string[],
  options: { readonly cwd: string; readonly timeoutMs: number; readonly env?: Readonly<Record<string, string>> },
): Promise<ChildResult> {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [...args], {
      cwd: options.cwd,
      env: childEnvironment(options.env ?? {}),
      stdio: ['ignore', 'pipe', 'pipe'],
      detached: OWN_PROCESS_GROUP,
    });
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    let grace: NodeJS.Timeout | undefined;
    const finish = (exitCode: number | null): void => {
      clearTimeout(timer);
      clearTimeout(grace);
      resolve({ exitCode: timedOut ? null : exitCode, stdout, stderr, timedOut });
    };
    const timer = setTimeout(() => {
      timedOut = true;
      killTree(child);
      grace = setTimeout(() => finish(null), KILL_GRACE_MS);
    }, options.timeoutMs);
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (chunk: string) => {
      if (stdout.length < OUTPUT_LIMIT) stdout += chunk;
    });
    child.stderr.on('data', (chunk: string) => {
      if (stderr.length < OUTPUT_LIMIT) stderr += chunk;
    });
    child.on('error', (error) => {
      stderr += error.message;
      finish(null);
    });
    child.on('close', finish);
  });
}

/** Returns a text with each form of the path of a tree replaced by `<tree>`. */
export function scrubTreePath(text: string, tree: string): string {
  const forms = new Set<string>([tree, pathToFileURL(tree).href]);
  if (fs.existsSync(tree)) {
    const real = fs.realpathSync(tree);
    forms.add(real);
    forms.add(pathToFileURL(real).href);
  }
  let scrubbed = text;
  for (const form of [...forms].sort((left, right) => right.length - left.length)) scrubbed = scrubbed.split(form).join('<tree>');
  return scrubbed;
}

/** Parses a JSON text. A text that does not parse gives `undefined`. */
export function parseJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

/** Returns a thrown result with the path of the tree removed from its message. */
function threw(name: string, message: string, tree: string): BehaviourResult {
  return { outcome: 'threw', name, message: scrubTreePath(message, tree) };
}

/**
 * Calls one export of one module of a tree in a child process and returns what it did.
 * A module that does not load, a missing export, an early exit and a timeout each give a
 * thrown result. Each one has its own name.
 */
export async function callExport(tree: string, call: BehaviourCall, timeoutMs: number): Promise<BehaviourResult> {
  const marker = `@@design-fidelity:${randomBytes(12).toString('hex')}@@`;
  const request = JSON.stringify({ module: call.module, export: call.export, args: call.args, marker });
  const child = await runNode(['--input-type=module', '--eval', CALL_PROGRAM], {
    cwd: tree,
    timeoutMs,
    env: { [CALL_VARIABLE]: request },
  });
  if (child.timedOut) return threw('TimeoutError', `the call gave no result in ${timeoutMs} ms`, tree);
  const line = child.stdout
    .split('\n')
    .filter((candidate) => candidate.startsWith(marker))
    .at(-1);
  if (line === undefined) {
    return threw('ProcessExitError', `the process ended with exit code ${child.exitCode ?? 'null'} and no result`, tree);
  }
  const parsed = BehaviourResultSchema.safeParse(parseJson(line.slice(marker.length)));
  if (!parsed.success) return threw('ProcessExitError', 'the process gave a result that is not valid', tree);
  if (parsed.data.outcome === 'returned') return parsed.data;
  return threw(parsed.data.name, parsed.data.message, tree);
}
