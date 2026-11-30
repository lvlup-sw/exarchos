import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/**
 * Convert path separators to POSIX forward slashes.
 *
 * Callers store and compare the paths that this module resolves, so the paths
 * must be identical on every platform. `path.join` emits backslashes on Windows.
 * Node `fs` accepts `/` on Windows, so this form is safe for file access.
 */
export function toPosix(p: string): string {
  return p.replace(/\\/g, '/');
}

/**
 * Injectable seams for {@link deriveRepoKey}. The defaults are the process-free
 * walk {@link gitCommonDirOf} and `fs.realpathSync.native`. Tests inject them to
 * cover each branch on a host without git, and to count calls for the memo.
 */
export interface DeriveRepoKeyDeps {
  /**
   * Returns the absolute git common dir for `cwd`. All linked worktrees of one
   * repository share this dir, so they get one key. It must throw when `cwd` is
   * not inside a git repository.
   */
  readonly gitCommonDir?: (cwd: string) => string;
  /** Resolves symlinks and Windows 8.3 short names. Default: `fs.realpathSync.native`. */
  readonly realpath?: (p: string) => string;
}

/**
 * Maximum entries in the repo-key memo. A client can supply `repoRoot` (see
 * `handleViewPipeline`), so an unbounded memo can grow for the life of the process.
 */
const REPO_KEY_MEMO_MAX = 500;
/**
 * Memo of derived repo keys, keyed by the raw input path. Later calls for one path
 * cost a map lookup, not a filesystem walk. Eviction is oldest-first.
 */
const repoKeyMemo = new Map<string, string>();

/** Insert a memo entry, evicting the oldest key once the cap is exceeded. */
function memoSet(inputPath: string, key: string): void {
  repoKeyMemo.set(inputPath, key);
  if (repoKeyMemo.size > REPO_KEY_MEMO_MAX) {
    const oldest = repoKeyMemo.keys().next().value;
    if (oldest !== undefined) repoKeyMemo.delete(oldest);
  }
}

/**
 * Clear the repo-key memo. Only tests call this. The memo key is the input path
 * alone, so two tests that use one path with different `deps` can get a stale hit.
 */
export function resetRepoKeyMemo(): void {
  repoKeyMemo.clear();
}

/** The largest `.git` pointer file or `commondir` file that the walk reads. A larger file is not Git metadata. */
const GIT_POINTER_MAX_BYTES = 64 * 1024;

/** The first line of a bounded Git pointer file. It throws for a file that is not a regular file of bounded size. */
function pointerFileLine(file: string): string {
  const info = fs.lstatSync(file);
  if (!info.isFile() || info.size > GIT_POINTER_MAX_BYTES) throw new Error('Unsupported Git pointer file');
  return fs.readFileSync(file, 'utf8').replace(/\r?\n$/, '');
}

/**
 * The git common dir of the checkout that holds `cwd`, found with no process. It climbs from the real path of `cwd` to the first `.git` entry.
 * A `.git` directory is the Git directory. A `gitdir:` file names a Git directory that must hold `HEAD`.
 * A relative `commondir` resolves against the Git directory, and a Git directory with no `commondir` is its own common dir.
 * The result is a real path, as `git rev-parse --path-format=absolute --git-common-dir` gives.
 *
 * A missing real path, a missing `.git` entry and a missing repository throw, so the key stays the canonical input.
 * A symlinked `.git`, another file type and a file without a `gitdir:` prefix throw too, so no ancestor repository gives the key.
 * An empty `.git` directory is a repository for this walk. Git also differs for a start inside `.git` or a bare repository.
 * Git differs for `safe.directory`, `GIT_CEILING_DIRECTORIES`, `GIT_DIR`, `GIT_COMMON_DIR` and a filesystem boundary that it stops at.
 */
export function gitCommonDirOf(cwd: string): string {
  let dir = fs.realpathSync.native(path.resolve(cwd));
  for (;;) {
    const marker = path.join(dir, '.git');
    let info: fs.Stats | undefined;
    try {
      info = fs.lstatSync(marker);
    } catch (error) {
      if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) throw error;
    }
    if (info !== undefined) {
      let gitDir: string;
      if (info.isDirectory()) gitDir = fs.realpathSync.native(marker);
      else if (info.isFile()) {
        const match = /^gitdir: (.+)$/.exec(pointerFileLine(marker));
        if (match?.[1] === undefined) throw new Error('Malformed .git pointer file');
        gitDir = fs.realpathSync.native(path.resolve(dir, match[1]));
        if (!fs.statSync(gitDir).isDirectory() || !fs.statSync(path.join(gitDir, 'HEAD')).isFile()) throw new Error('The .git pointer names no repository');
      } else throw new Error('Unsupported .git entry');
      const commonFile = path.join(gitDir, 'commondir');
      if (!fs.existsSync(commonFile)) return gitDir;
      return fs.realpathSync.native(path.resolve(gitDir, pointerFileLine(commonFile)));
    }
    const parent = path.dirname(dir);
    if (parent === dir) throw new Error('No .git entry above the directory');
    dir = parent;
  }
}

/**
 * Default canonicalizer. `fs.realpathSync.native` expands Windows 8.3 short names
 * (`RUNNER~1` to `runneradmin`), so test keys and git keys agree on win32.
 * It does not use the shared `defaultRealpath`, because `path-containment.ts`
 * imports {@link toPosix} from this module and that import makes a cycle.
 */
function defaultNativeRealpath(p: string): string {
  return fs.realpathSync.native(p);
}

/**
 * Reduce a path to an absolute, lexical form with POSIX separators. The function reads no file.
 *
 * A POSIX-absolute input keeps its POSIX form, so it gets no drive on win32. The function
 * normalizes a win32 `C:\…` input with `path.win32`, so the Windows contract is testable on a
 * POSIX host. Only a relative input resolves against the working directory.
 */
export function lexicalRepoPath(p: string): string {
  const posix = toPosix(p);
  if (path.posix.isAbsolute(posix)) return path.posix.normalize(posix);
  if (path.win32.isAbsolute(p)) return toPosix(path.win32.normalize(p));
  return toPosix(path.resolve(p));
}

/**
 * Reduce a path to an absolute, canonical form with POSIX separators.
 *
 * The function applies `realpath` to the lexical form of {@link lexicalRepoPath}. When `realpath`
 * fails, for example on a path that does not exist yet, the function returns the lexical form and
 * does not throw. `realpath` defaults to `fs.realpathSync.native`.
 */
export function normalizeRepoPath(
  p: string,
  realpath: (x: string) => string = defaultNativeRealpath,
): string {
  const absolute = lexicalRepoPath(p);
  try {
    return toPosix(realpath(absolute));
  } catch {
    return absolute;
  }
}

/**
 * Derive a stable repository identity key for `inputPath`.
 *
 * The key is the git common root, so the main checkout and its linked worktrees
 * share one key. A bare repository reports its own root as the common dir. Thus
 * the function takes the parent only when the common dir is named `.git`.
 * Outside a git repository, the key is the canonical input path. Keys use POSIX
 * separators and are memoized per input path.
 */
export function deriveRepoKey(inputPath: string, deps: DeriveRepoKeyDeps = {}): string {
  const memoized = repoKeyMemo.get(inputPath);
  if (memoized !== undefined) return memoized;

  const gitCommonDir = deps.gitCommonDir ?? gitCommonDirOf;
  const realpath = deps.realpath ?? defaultNativeRealpath;

  let key: string;
  try {
    const commonDir = gitCommonDir(inputPath);
    const root =
      path.basename(commonDir) === '.git' ? path.dirname(commonDir) : commonDir;
    key = normalizeRepoPath(root, realpath);
  } catch {
    key = normalizeRepoPath(inputPath, realpath);
  }

  memoSet(inputPath, key);
  return key;
}

/**
 * Expand a leading `~` to the home directory, because Node `fs` does not expand it.
 * `home` defaults to `os.homedir()`, and tests inject a fixed value. An expanded
 * result uses POSIX separators. Other paths return unchanged.
 */
export function expandTilde(p: string, home: string = os.homedir()): string {
  if (p === '~') return toPosix(home);
  if (p.startsWith('~/')) return toPosix(path.join(home, p.slice(2)));
  return p;
}

/**
 * The environment keys that turn on plugin mode. A child process that must not select the plugin store gets none of them.
 */
export const PLUGIN_MODE_ENV_KEYS: readonly string[] = ['CLAUDE_PLUGIN_ROOT', 'EXARCHOS_PLUGIN_ROOT', 'REMIT_PLUGIN_ROOT'];

/**
 * True when the process runs as a Claude Code plugin, which a key of
 * {@link PLUGIN_MODE_ENV_KEYS} signals. `env` defaults to the live `process.env`.
 */
export function isClaudeCodePlugin(
  env: Readonly<Record<string, string | undefined>> = process.env,
): boolean {
  return !!(env.CLAUDE_PLUGIN_ROOT || (env.REMIT_PLUGIN_ROOT ?? env.EXARCHOS_PLUGIN_ROOT));
}

/**
 * Injectable inputs for state-dir and store-path resolution.
 *
 * Production leaves every field unset, so the CLI and the plugin MCP server share
 * one resolver over live process state. The `store-path-divergence` doctor check
 * injects them to compute the path that each surface resolves on this machine,
 * without changes to `process.env`.
 */
export interface StorePathResolutionInputs {
  /** Environment snapshot. Default: live `process.env`. */
  readonly env?: Readonly<Record<string, string | undefined>>;
  /** Claude Code plugin mode. Default: {@link isClaudeCodePlugin} over `env`. */
  readonly pluginMode?: boolean;
  /** Home directory. Default: `os.homedir()`. */
  readonly homedir?: string;
}

/** A store location that an environment key can set. */
export type StoreLocation = 'state' | 'teams' | 'tasks' | 'cache' | 'installIdentity';

/**
 * The environment key of each store location. Each store resolver of this file reads its key from this record.
 * A child process that must not reach a live store gets each key set to a scratch directory.
 * A key that is only deleted is not safe, because the resolver then falls back to a store under the home directory.
 * The record leaves out `XDG_STATE_HOME` and the home directory on purpose. A resolver reads them only when its own key is absent.
 */
export const STORE_LOCATION_ENV_KEYS: Readonly<Record<StoreLocation, string>> = {
  state: 'WORKFLOW_STATE_DIR',
  teams: 'EXARCHOS_TEAMS_DIR',
  tasks: 'EXARCHOS_TASKS_DIR',
  cache: 'EXARCHOS_CACHE_DIR',
  installIdentity: 'EXARCHOS_INSTALL_STATE_DIR',
};

/** Alternative public roots for one installation. Both executables share the selected root. */
export function installationRoots(env: Readonly<NodeJS.ProcessEnv>, home: string) {
  const xdg = env.XDG_STATE_HOME;
  return xdg
    ? { legacy: path.join(expandTilde(xdg, home), 'exarchos'), remit: path.join(expandTilde(xdg, home), 'remit') }
    : { legacy: path.join(home, '.exarchos'), remit: path.join(home, '.remit') };
}

export function installationRoot(env: Readonly<NodeJS.ProcessEnv>, home: string): string {
  const { legacy, remit } = installationRoots(env, home);
  if (fs.lstatSync(legacy, { throwIfNoEntry: false })) {
    if (fs.lstatSync(remit, { throwIfNoEntry: false }) && fs.realpathSync(legacy) !== fs.realpathSync(remit)) {
      throw new Error(`Conflicting installation roots: ${remit} and ${legacy}. Select the intended store explicitly.`);
    }
    return legacy;
  }
  return remit;
}

/**
 * Resolve a directory with this precedence:
 *   1. The explicit env var, with `~` expanded.
 *   2. Plugin mode: `~/.claude/<claudeSubdir>`.
 *   3. `XDG_STATE_HOME`: `$XDG_STATE_HOME/exarchos/<exarchosSubdir>`, with `~` expanded.
 *   4. Default: `~/.exarchos/<exarchosSubdir>`.
 *
 * Without the expansion, `XDG_STATE_HOME=~/state` opens a store relative to the cwd.
 * This is the only implementation of the precedence.
 */
function resolveDir(
  envKey: string,
  claudeSubdir: string,
  exarchosSubdir: string,
  inputs: StorePathResolutionInputs = {},
): string {
  const env = inputs.env ?? process.env;
  const home = inputs.homedir ?? os.homedir();
  const pluginMode = inputs.pluginMode ?? isClaudeCodePlugin(env);

  const envValue = env[envKey.replace(/^EXARCHOS_/, 'REMIT_')] ?? env[envKey];
  if (envValue) {
    return toPosix(expandTilde(envValue, home));
  }

  if (pluginMode) {
    return toPosix(path.join(home, '.claude', claudeSubdir));
  }

  return toPosix(path.join(installationRoot(env, home), exarchosSubdir));
}

/**
 * Resolve the workflow state directory.
 * Env: `WORKFLOW_STATE_DIR` | XDG state home | Default: `~/.exarchos/state`
 */
export function resolveStateDir(inputs?: StorePathResolutionInputs): string {
  return resolveDir(STORE_LOCATION_ENV_KEYS.state, 'workflow-state', 'state', { ...inputs, pluginMode: false });
}

export function resolveLegacyStateDir(inputs?: StorePathResolutionInputs): string {
  return toPosix(path.join(inputs?.homedir ?? os.homedir(), '.claude', 'workflow-state'));
}

/**
 * Event-store SQLite filename. `index.ts` and `atomic-appender.ts` both import it,
 * so their store paths cannot drift.
 */
export const STORE_DB_FILENAME = 'exarchos.db';

/**
 * Run-bundle directory name, under the same state directory as {@link STORE_DB_FILENAME}.
 * The bundle blobs and the ledger that references them must share a state directory.
 * Otherwise a store in one directory reports each digest written under the other as missing.
 */
export const RUN_BUNDLE_DIRNAME = 'run-bundles';

/**
 * Directory of the guard-input diagnostics files under the state directory. Each feature gets one append-only file.
 * No reader decides on a file, and no state-directory listing reads the directory.
 */
export const GUARD_INPUT_DIAGNOSTICS_DIRNAME = 'guard-input-diagnostics';

/**
 * Directory of evidence-artifact blobs under the state directory. A reference
 * carries no root. A blob read under the wrong root looks the same as a blob that
 * nobody wrote. The durable-evidence check must tell these cases apart, so one
 * constant names the directory.
 */
export const EVIDENCE_ARTIFACT_DIRNAME = 'admission-evidence';

/**
 * Resolve the absolute event-store database path. The CLI and the plugin MCP server
 * share this one resolver: the precedence of {@link resolveStateDir} plus
 * {@link STORE_DB_FILENAME}. `WORKFLOW_STATE_DIR` wins in plugin and non-plugin
 * mode, so setting it pins the CLI and the plugin to one store.
 */
export function resolveStorePath(inputs?: StorePathResolutionInputs): string {
  return toPosix(path.join(resolveStateDir(inputs), STORE_DB_FILENAME));
}

/** The canonical and legacy candidates for the store diagnostic. */
export interface StorePathDivergence {
  /** Canonical database path for this invocation. */
  readonly cliPath: string;
  /** Database path that previous plugin releases used. An explicit override collapses the candidates. */
  readonly pluginPath: string;
  /** True when the two surfaces resolve DIFFERENT stores (state silently splits). */
  readonly diverges: boolean;
}

/** An explicit WORKFLOW_STATE_DIR selects one store and excludes the legacy candidate. */
export function computeStorePathDivergence(
  inputs?: Omit<StorePathResolutionInputs, 'pluginMode'>,
): StorePathDivergence {
  const env = inputs?.env ?? process.env;
  const cliPath = resolveStorePath(inputs);
  const pluginPath = env[STORE_LOCATION_ENV_KEYS.state]
    ? cliPath
    : toPosix(path.join(resolveLegacyStateDir(inputs), STORE_DB_FILENAME));
  return { cliPath, pluginPath, diverges: cliPath !== pluginPath };
}

/** Env var by which an operator accepts a divergent store deliberately. */
export const ALLOW_STORE_DIVERGENCE_ENV = 'EXARCHOS_ALLOW_STORE_DIVERGENCE';

/** A divergence that is actually splitting live state, with the evidence for saying so. */
export interface ActiveStoreDivergence extends StorePathDivergence {
  /** The store THIS process will read and write. */
  readonly activePath: string;
  /** The store the OTHER surface resolves. */
  readonly otherPath: string;
  /** True when the store of the other surface exists on disk. */
  readonly otherExists: boolean;
  /** True when the operator opts in to two stores. */
  readonly acknowledged: boolean;
  /**
   * True when state is genuinely splitting: the surfaces diverge, the other
   * store EXISTS, and the operator has not opted in.
   */
  readonly active: boolean;
  /**
   * True when a read must carry the divergence warning. Same condition as
   * {@link active}. The opt-in silences the warning and the refusal, because an
   * operator who sets an ALLOW variable accepts the split. `doctor` still reports it.
   */
  readonly shouldWarn: boolean;
}

/**
 * Decide whether this process writes to a store that the other surface never reads.
 *
 * Divergence alone is not that condition. With `WORKFLOW_STATE_DIR` unset, the CLI
 * resolves `~/.exarchos/state` and the plugin resolves `~/.claude/workflow-state`.
 * Thus each standalone CLI call diverges, even for a user without the plugin. The
 * split is active only when the other store exists and the operator does not opt in.
 * An opt-in value of `0`, `false`, `no`, or `off` keeps the guard armed.
 */
export function detectActiveStoreDivergence(
  inputs?: StorePathResolutionInputs & { readonly storeExists?: (p: string) => boolean },
): ActiveStoreDivergence {
  const env = inputs?.env ?? process.env;
  const exists = inputs?.storeExists ?? ((p: string): boolean =>
    fs.existsSync(p) || fs.existsSync(path.join(path.dirname(p), 'events.db')));

  const base = computeStorePathDivergence({
    ...(inputs?.env !== undefined ? { env: inputs.env } : {}),
    ...(inputs?.homedir !== undefined ? { homedir: inputs.homedir } : {}),
  });

  const activePath = base.cliPath;
  const otherPath = base.pluginPath;
  const otherExists = base.diverges && exists(otherPath);
  const raw = (env.REMIT_ALLOW_STORE_DIVERGENCE ?? env[ALLOW_STORE_DIVERGENCE_ENV] ?? '').trim().toLowerCase();
  const acknowledged = raw !== '' && raw !== '0' && raw !== 'false' && raw !== 'no' && raw !== 'off';

  return {
    ...base,
    activePath,
    otherPath,
    otherExists,
    acknowledged,
    active: base.diverges && otherExists && !acknowledged,
    shouldWarn: base.diverges && otherExists && !acknowledged,
  };
}

/**
 * Operator-facing message for a live split. It names the store in use and the store
 * that this surface ignores. It also names the env var that pins one store, and the
 * env var that accepts two.
 */
export function describeStoreDivergence(d: ActiveStoreDivergence): string {
  return (
    `Event-store divergence: the canonical store is ${d.activePath}. A legacy store also exists at ${d.otherPath}. ` +
    `Use exarchos doctor --migrate-store to move a legacy-only store. If both stores contain ` +
    `state, use WORKFLOW_STATE_DIR to select one explicitly, or set ${ALLOW_STORE_DIVERGENCE_ENV}=1 to accept the split.`
  );
}

/**
 * Resolve the teams directory.
 * Env: `EXARCHOS_TEAMS_DIR` | Claude: `~/.claude/teams` | Default: `~/.exarchos/teams`
 */
export function resolveTeamsDir(): string {
  return resolveDir(STORE_LOCATION_ENV_KEYS.teams, 'teams', 'teams');
}

/**
 * Resolve the tasks directory.
 * Env: `EXARCHOS_TASKS_DIR` | Claude: `~/.claude/tasks` | Default: `~/.exarchos/tasks`
 */
export function resolveTasksDir(): string {
  return resolveDir(STORE_LOCATION_ENV_KEYS.tasks, 'tasks', 'tasks');
}

/**
 * Resolve the runtime cache directory. The install-identity gate tracks its
 * freshness and blocks a cache that an earlier install left after a binary upgrade.
 * Env: `EXARCHOS_CACHE_DIR` | Claude: `~/.claude/cache` | Default: `~/.exarchos/cache`
 */
export function resolveCacheDir(inputs?: StorePathResolutionInputs): string {
  return resolveDir(STORE_LOCATION_ENV_KEYS.cache, 'cache', 'cache', inputs);
}

/**
 * Resolve the directory of the recorded install-identity lock.
 *
 * This function does not use {@link resolveDir}. Install freshness is a property
 * of the installed binary, plugin, and cache. Thus the verdict must not change
 * with `WORKFLOW_STATE_DIR` or with the surface that asks. A lock in the event
 * store makes one install fresh in one store and stale in all others.
 */
export function resolveInstallIdentityDir(
  inputs?: Omit<StorePathResolutionInputs, 'pluginMode'>,
): string {
  const env = inputs?.env ?? process.env;
  const home = inputs?.homedir ?? os.homedir();

  const explicit = env.REMIT_INSTALL_STATE_DIR ?? env[STORE_LOCATION_ENV_KEYS.installIdentity];
  if (explicit) return toPosix(expandTilde(explicit, home));

  return toPosix(path.join(installationRoot(env, home), 'install'));
}
