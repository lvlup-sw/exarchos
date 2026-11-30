#!/usr/bin/env node

/**
 * The entry point of the Remit CLI.
 * The top-level imports are light, to keep CLI startup fast.
 * The store, the registry, the dispatch context and the CLI builder load with a dynamic import after the fast-path checks.
 * `tests/architecture/entry-static-imports.test.ts` keeps them out of the static import graph.
 */

import * as path from 'node:path';
import * as fs from 'node:fs';
import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { logger } from './logger.js';
import { resolveStateDir as resolveStateDirFromPaths, STORE_DB_FILENAME } from './utils/paths.js';

import type { StorageBackend } from './storage/backend.js';

import { resolvePackageVersion } from './adapters/cli/version.js';
import type { DispatchContext } from './dispatch/core/dispatch.js';

/**
 * The loader of the SQLite backend module. Tests inject a stub that simulates a driver that fails to load.
 *
 * @internal
 */
export type SqliteBackendLoader = () => Promise<{
  SqliteBackend: typeof import('./storage/sqlite-backend.js').SqliteBackend;
}>;

const defaultSqliteBackendLoader: SqliteBackendLoader = () =>
  import('./storage/sqlite-backend.js');

/**
 * Opens the SQLite backend for a state directory, or throws. SQLite is the only event-store backend.
 *
 * It throws when the directory holds `*.events.jsonl` files and no SQLite database. That is v2.10 state, and a new empty database next to it orphans the old workflows.
 * It throws when neither `better-sqlite3` nor `bun:sqlite` loads.
 *
 * It does not catch a `SqliteCorruptError` from `initialize()`. A corrupt database has no recovery path, and an automatic rebuild destroys the evidence.
 * The file name comes from `STORE_DB_FILENAME`, so this path cannot drift from the other store-path computations.
 */
export async function initializeBackend(
  stateDir: string,
  loadSqliteBackend: SqliteBackendLoader = defaultSqliteBackendLoader,
): Promise<StorageBackend> {
  const dbPath = path.join(stateDir, STORE_DB_FILENAME);

  let stateEntries: string[];
  try {
    stateEntries = fs.readdirSync(stateDir);
  } catch {
    stateEntries = [];
  }
  const hasLegacyJsonl = stateEntries.some((name) => name.endsWith('.events.jsonl'));
  const hasSqliteDb = stateEntries.some(
    (name) => name === STORE_DB_FILENAME || name === 'events.db',
  );
  if (hasLegacyJsonl && !hasSqliteDb) {
    throw new Error(
      `Legacy v2.10 JSONL state directory detected at ${stateDir}. ` +
        `v2.11 has removed the JSONL importer — either stay on v2.10 ` +
        `to use this state, or wipe the state directory to start fresh on v2.11.`,
    );
  }

  let SqliteBackend: typeof import('./storage/sqlite-backend.js').SqliteBackend;
  try {
    ({ SqliteBackend } = await loadSqliteBackend());
  } catch (importErr) {
    const reason = importErr instanceof Error ? importErr.message : String(importErr);
    throw new Error(
      `SQLite driver unavailable — install better-sqlite3 (Node) or run under bun (bun:sqlite). ` +
        `Both drivers failed to load: ${reason}.`,
    );
  }

  const backend = new SqliteBackend(dbPath);
  backend.initialize();
  return backend;
}

/**
 * Register a process exit handler that closes the storage backend.
 */
export function registerBackendCleanup(backend: StorageBackend): void {
  process.on('exit', () => {
    try {
      backend.close();
    } catch (err) {
      logger.warn({ err: err instanceof Error ? err.message : String(err) }, 'Failed to close storage backend on exit');
    }
  });
}

export async function resolveStateDir(): Promise<string> {
  return resolveStateDirFromPaths();
}

async function emitStoreResult(storeResult: import('./format.js').ToolResult, args: string[]): Promise<void> {
  const [{ toCliResult }, { toEnvelope }, { exitCodeForResult }] = await Promise.all([
    import('./adapters/cli/cli-format.js'),
    import('./format.js'),
    import('./contract/error-families.js'),
  ]);
  toCliResult(toEnvelope(storeResult), args.includes('--json') ? 'json' : 'tree');
  process.exitCode = exitCodeForResult(storeResult);
}

/**
 * Runs the binary. Some commands take a fast path and never open the SQLite backend.
 *
 * `--version`, `-V` and a plain `version` print the version with no backend, because concurrent backend opens can race on WAL recovery and fail with SQLITE_BUSY_RECOVERY.
 *
 * `run-tests` runs the consumer test command.
 * It runs the command in the local approved-check executor with no store.
 *
 * A call of a retired action gets its refusal before the backend opens or configuration loads.
 *
 * Other commands open the backend and go through Commander.
 * Before the context starts, it primes the observational Git path from PATH only, with no process. It reads no provisioning file.
 */
async function main() {
  const firstArg = process.argv[2];
  if (firstArg === '--version' || firstArg === '-V') {
    process.stdout.write(`${resolvePackageVersion()}\n`);
    return;
  }

  if (firstArg === 'version' && process.argv[3] === undefined) {
    process.stdout.write(`${resolvePackageVersion()}\n`);
    return;
  }

  if (firstArg === 'skills' || firstArg === 'testgen' || firstArg === 'plugin') {
    const { runComponentCommand } = await import('./adapters/cli/component-commands.js');
    process.exitCode = await runComponentCommand(firstArg, process.argv.slice(3));
    return;
  }

  if (process.argv[2] === 'run-tests') {
    const [{ handleRunTests }, { standaloneTestHost }] = await Promise.all([
      import('./lifecycle/run-tests.js'),
      import('./verbs/verification/lifecycle-check.js'),
    ]);
    process.exitCode = await handleRunTests(process.argv.slice(3), { cwd: process.cwd(), host: standaloneTestHost() });
    return;
  }

  const { refuseRetiredCliCall } = await import('./adapters/cli/retired-call.js');
  if (await refuseRetiredCliCall(process.argv)) return;

  const args = process.argv.slice(2);
  if (args[0] === 'doctor' && args.includes('--import-store')) {
    const index = args.indexOf('--import-store');
    const source = args[index + 1];
    const valid = source && !source.startsWith('-') && args.slice(1).every((arg, i) =>
      i + 1 === index || i === index || arg === '--json' || arg === '--dry-run');
    const { importStore } = await import('./storage/import-store.js');
    const result: import('./format.js').ToolResult = valid ? importStore(source, args.includes('--dry-run')) : {
      success: false, error: { code: 'INVALID_INPUT', message: 'Use doctor --import-store <database> [--dry-run] [--json].' },
    };
    return emitStoreResult(result, args);
  }
  const stateDir = await resolveStateDir();
  const { legacyStorePreflight, migrateLegacyState } = await import('./storage/legacy-state.js');
  const migrationFlags = args[0] === 'doctor' && args.includes('--migrate-store')
    && args.slice(1).every((arg) => arg === '--migrate-store' || arg === '--json');
  const storeResult = migrationFlags ? migrateLegacyState(stateDir) : legacyStorePreflight(stateDir);
  if (storeResult !== undefined) return emitStoreResult(storeResult, args);

  fs.mkdirSync(stateDir, { recursive: true });

  const { withImportedCustody } = await import('./storage/imported-custody.js');
  return withImportedCustody(stateDir, () => runStoreCli(stateDir));
}

async function runStoreCli(stateDir: string): Promise<void> {
  const backend = await initializeBackend(stateDir);
  registerBackendCleanup(backend);

  const { primeObservationalGitPath } = await import('./utils/git-tree.js');
  primeObservationalGitPath();

  const { initializeContext } = await import('./dispatch/core/context.js');
  const { buildCli, runCli } = await import('./adapters/cli/cli.js');

  const ctx: DispatchContext = {
    ...(await initializeContext(stateDir, {
      backend,
      projectRoot: process.cwd(),
    })),
    enableTelemetry: process.env.REMIT_TELEMETRY === 'true',
  };

  const program = buildCli(ctx);

  await runCli(program, process.argv);
}

/**
 * Returns true when this module runs directly, not as an import. It compares `import.meta.url` with `process.argv[1]`.
 * `fileURLToPath()` decodes the percent-encoded URL. Both sides use forward slashes, because a Windows launcher can give either separator.
 * `argv[1]` goes through `realpathSync`, because ESM reports the real path of an `npm link` symlink target.
 * Without these steps, `main()` silently does not run.
 */
export function isDirectExecution(metaUrl: string, argv1: string | undefined): boolean {
  if (!argv1) return false;
  const modulePath = fileURLToPath(metaUrl).replace(/\\/g, '/');
  const resolvedArgv = (() => {
    try {
      return realpathSync(argv1).replace(/\\/g, '/');
    } catch {
      return argv1.replace(/\\/g, '/');
    }
  })();
  return (
    modulePath.endsWith(resolvedArgv) ||
    modulePath.endsWith(resolvedArgv.replace(/\.ts$/, '.js'))
  );
}

if (isDirectExecution(import.meta.url, process.argv[1])) {
  main().catch((err) => {
    logger.fatal({ err }, 'Remit CLI failed');
    process.exit(1);
  });
}
