/**
 * The skills install hook behind {@link ApplyCtx.installStep}.
 * The reconciler calls it only on the CLI surface, and converts the step to an {@link Advisory} elsewhere. So this hook has no surface guard.
 *
 * It first removes stale skill directories from a skill rename, when provenance proves that Remit installed them.
 * Then it copies the skills bundle from a local source through `installSkills`.
 * It starts no process and makes no network call. It does not install the dependencies of the project.
 * When no local source has skills for the runtime, the step fails with a refusal that names the plugin and `remit skills get`.
 */

import { createHash } from 'node:crypto';
import * as fs from 'node:fs';
import { homedir } from 'node:os';
import * as path from 'node:path';

import { orchestrateLogger } from '../../logger.js';
import { atomicCopyTreeSync } from '../../install/atomic-promotion.js';
import { SKILLS_MANIFEST_FILENAME } from '../../install/install-skills.js';

import type { ApplyCtx } from '../../dispatch/core/onboarding/reconcile.js';
import type { PlanStep } from '../../dispatch/core/onboarding/types.js';

/**
 * The injected side effects for {@link makeInstallStep}. Production uses {@link installStep}, with all defaults.
 * Most fields match the injection points of `installSkills`, and the bridge forwards them.
 */
export interface InstallStepDeps {
  /**
   * Resolves the skills source tree, the parent of `<runtime>/<skill>/SKILL.md`.
   * `undefined` makes the step fail with the missing-source refusal. When absent, the bridge uses `findSkillsSourceDir()`.
   */
  readonly resolveSkillsSource?: () => string | undefined;
  /** Resolves the `command-aliases/` source tree, so opencode aliases install with the skills. When absent, the bridge uses `findCommandAliasesSourceDir()`. */
  readonly resolveAliasesSource?: () => string | undefined;
  /** Target runtime id, such as `claude` or `codex`. When absent, `installSkills` detects the runtime. */
  readonly agent?: string;
  /** The runtime maps for the skills install. When absent, the bridge uses the generated `EMBEDDED_RUNTIMES`. */
  readonly runtimes?: readonly unknown[];
  /** Resolves the home directory of the user. Default `os.homedir`. */
  readonly homeDir?: () => string;
  /** Recursive directory copy for the fast path. Default `atomicCopyTreeSync`. */
  readonly copyDir?: (src: string, dest: string) => void;
  /** Single-file copy (command aliases). Default `fs.copyFileSync`. */
  readonly copyFile?: (src: string, dest: string) => void;
  /** Information log sink. */
  readonly log?: (msg: string) => void;
  /** Error logging sink. Default `console.error`. */
  readonly errLog?: (msg: string) => void;
  /**
   * Install scope for the `.agents/skills` path and the provenance manifest. Default `'project'`.
   * The manifest then goes under `<repoRoot>/.agents/`, so `doctor` can find layout drift per project.
   */
  readonly scope?: 'user' | 'project';
  /** Project root for `scope: 'project'`. Defaults to the apply `ctx.repoRoot`. */
  readonly projectRoot?: string;
  /** Host platform. On `win32`, the canonical placement is a file copy, never a symlink. */
  readonly platform?: NodeJS.Platform;
  /** Remit version for the provenance manifest. */
  readonly version?: string;
  /** Replaces the bridge call. Default is a dynamic import of `lifecycle/install-skills-bridge.js`. */
  readonly runSkillsInstall?: (opts: SkillsInstallOpts) => Promise<void>;
  /**
   * The skill directory cleanup. It runs after a local skill set is found and before its copy, so old and new names never exist together.
   * A refused install does not run it. Default {@link defaultReconcileSkillDirs}.
   */
  readonly reconcileSkillDirs?: (ctx: ApplyCtx) => void;
}

/** The options forwarded to `installSkills` through the bridge, a subset of `InstallSkillsOpts`. */
export interface SkillsInstallOpts {
  /** Target runtime id. When absent, `installSkills` detects the runtime. */
  readonly agent?: string;
  readonly runtimes?: readonly unknown[];
  /** Override the skills source tree (only when {@link skillsSourceOverridden}). */
  readonly skillsSource?: string | undefined;
  /** True when the caller injected a `resolveSkillsSource` (override the bridge's). */
  readonly skillsSourceOverridden?: boolean;
  /** Override the alias source tree (only when {@link aliasesSourceOverridden}). */
  readonly aliasesSource?: string | undefined;
  /** True when the caller injected a `resolveAliasesSource` (override the bridge's). */
  readonly aliasesSourceOverridden?: boolean;
  readonly homeDir?: () => string;
  readonly copyDir?: (src: string, dest: string) => void;
  readonly copyFile?: (src: string, dest: string) => void;
  readonly log?: (msg: string) => void;
  readonly errLog?: (msg: string) => void;
  /** Install scope. See {@link InstallStepDeps.scope}. */
  readonly scope?: 'user' | 'project';
  /** Project root for `scope: 'project'` canonical/manifest paths. */
  readonly projectRoot?: string;
  /** Host platform. On `win32`, the canonical placement is a copy. */
  readonly platform?: NodeJS.Platform;
  /** Remit version recorded in the provenance manifest. */
  readonly version?: string;
  /** Always true from the onboard step, so `installSkills` refuses and never runs `npx skills add`. */
  readonly localSourceOnly: true;
  /** Runs once a local skill set is found, before its copy. See `InstallSkillsOpts.beforeLocalCopy`. */
  readonly beforeLocalCopy?: () => void;
}

/**
 * Calls `runInstallSkills` of the bridge, and passes the injected hooks through its `installSkillsOpts`.
 * The bridge resolves the runtime and the source trees. A source field goes in only when a `resolve*Source` seam was injected.
 * The bridge is JavaScript and imported dynamically, so tsc (`allowJs: false`) does not resolve it, but the bun `--compile` bundler follows it.
 */
async function defaultRunSkillsInstall(opts: SkillsInstallOpts): Promise<void> {
  const bridge = (await import('../../lifecycle/install-skills-bridge.js')) as {
    runInstallSkills: (
      o: { agent?: string },
      deps?: {
        embedded?: readonly unknown[];
        installSkillsOpts?: Record<string, unknown>;
      },
    ) => Promise<void>;
  };

  const installSkillsOpts: Record<string, unknown> = {
    ...(opts.skillsSourceOverridden ? { skillsSource: opts.skillsSource } : {}),
    ...(opts.aliasesSourceOverridden ? { aliasesSource: opts.aliasesSource } : {}),
    ...(opts.homeDir ? { homeDir: opts.homeDir } : {}),
    ...(opts.copyDir ? { copyDir: opts.copyDir } : {}),
    ...(opts.copyFile ? { copyFile: opts.copyFile } : {}),
    ...(opts.log ? { log: opts.log } : {}),
    ...(opts.errLog ? { errLog: opts.errLog } : {}),
    ...(opts.scope ? { scope: opts.scope } : {}),
    ...(opts.projectRoot ? { projectRoot: opts.projectRoot } : {}),
    ...(opts.platform ? { platform: opts.platform } : {}),
    ...(opts.version ? { version: opts.version } : {}),
    localSourceOnly: opts.localSourceOnly,
    ...(opts.beforeLocalCopy ? { beforeLocalCopy: opts.beforeLocalCopy } : {}),
  };

  await bridge.runInstallSkills(
    opts.agent !== undefined ? { agent: opts.agent } : {},
    {
      ...(opts.runtimes ? { embedded: opts.runtimes } : {}),
      installSkillsOpts,
    },
  );
}

/**
 * The former names of nine renamed skills. A directory with one of these names is residue from an older release.
 * No current skill name is in the list, so the cleanup can only delete a directory with a former name.
 */
export const RENAMED_AWAY_SKILL_DIRS: readonly string[] = [
  /** The new name is `ideate`. */
  'brainstorming',
  /** The new name is `plan`. */
  'implementation-planning',
  /** The new name is `delegate`. */
  'delegation',
  /** The new name is `synthesize`. */
  'synthesis',
  /** The new name is `discover`. */
  'discovery',
  /** The new name is `oneshot`. */
  'oneshot-workflow',
  /** The new name is `prune`. */
  'prune-workflows',
  /** The new name is `invariants`. */
  'authoring-invariants',
  /** The new names are `rehydrate` and `checkpoint`. */
  'workflow-state',
];

/** The subset of a runtime map the cleanup reads (its native skills dir). */
export interface RuntimeSkillsTarget {
  readonly name: string;
  readonly skillsInstallPath: string;
}

/** One placement record from an install provenance manifest. */
export interface ProvenancePlacement {
  readonly path: string;
  readonly hashes: Record<string, string>;
}

/** The part of an install provenance manifest that the cleanup reads. */
export interface ProvenanceManifest {
  readonly placements: readonly ProvenancePlacement[];
}

/** One stale dir the cleanup acted on (removed) or declined to act on (preserved). */
export interface StaleDirOutcome {
  /** Absolute path of the old-name skill dir. */
  readonly path: string;
  /** The install scope / harness the dir belonged to (for reporting). */
  readonly location: string;
  /** Whether the on-disk entry was a symlink (link removed, target untouched). */
  readonly symlink: boolean;
}

/** A preserved dir, with the reason it was NOT removed. */
export interface PreservedDirOutcome extends StaleDirOutcome {
  readonly reason: 'no-provenance-match';
}

/** A removed dir, with which provenance source vouched for it. */
export interface RemovedDirOutcome extends StaleDirOutcome {
  readonly via: 'install-manifest';
}

export interface SkillDirReconcileResult {
  readonly removed: RemovedDirOutcome[];
  readonly preserved: PreservedDirOutcome[];
  readonly warnings: string[];
}

/** Injected filesystem seam so the cleanup is unit-testable without real I/O. */
export interface SkillDirFs {
  /** Lists directory entries. It returns no entries for an absent directory and does not throw. */
  readonly readdir: (dir: string) => Array<{ name: string; isDirectory: boolean; isSymbolicLink: boolean }>;
  /** Runs lstat on a path, so it does not follow symlinks. */
  readonly lstat: (p: string) => { isSymbolicLink: boolean };
  /** Content hash of the whole directory, through symlinks, for install-manifest provenance. */
  readonly hashDir: (dir: string) => string;
  /** Removes a real directory recursively. */
  readonly removeDir: (dir: string) => void;
  /** Removes a symlink, never its target. */
  readonly removeLink: (link: string) => void;
}

export interface SkillDirReconcileOptions {
  /** Per-harness native skills dirs to scan. */
  readonly runtimes?: readonly RuntimeSkillsTarget[];
  /** Resolves the home directory for `~` and `$HOME` expansion and for the user-scope directory. */
  readonly homeDir: () => string;
  /** Project root for the project-scope canonical `.agents/skills` dir. */
  readonly projectRoot: string;
  /** Install manifests, one for each scope, for the first provenance source. */
  readonly installManifests?: readonly ProvenanceManifest[];
  /** Fold skill-name keys case-insensitively (case-insensitive filesystems). */
  readonly caseInsensitive?: boolean;
  /** Filesystem seam. Default is the real `node:fs`. */
  readonly fsSeam?: SkillDirFs;
  /** Warning sink for preserved directories. Default is silent. */
  readonly warn?: (msg: string) => void;
}

/** Expands a leading `~` or `$HOME`, the same as `expandTilde` in `install-skills`. */
function expandHome(p: string, home: string): string {
  if (p === '~') return home;
  if (p.startsWith('~/')) return path.join(home, p.slice(2));
  if (p === '$HOME') return home;
  if (p.startsWith('$HOME/')) return path.join(home, p.slice('$HOME/'.length));
  return p;
}

/** Converts a path to POSIX separators for stable deduplication keys. */
function toPosix(p: string): string {
  return p.replace(/\\/g, '/');
}

/**
 * Content hash of a whole directory, the same as `hashSkillDirContent` in `src/install/install-skills.ts`.
 * It hashes the sorted relative paths and the LF-normalized contents. It reads through symlinks, so a symlinked install hashes to its target.
 * `install.test.ts` guards it against drift.
 */
export function hashInstalledSkillDir(skillDir: string): string {
  const rels: string[] = [];
  const walk = (dir: string, rel: string): void => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const childRel = rel ? `${rel}/${e.name}` : e.name;
      const abs = path.join(dir, e.name);
      const st = fs.statSync(abs);
      if (st.isDirectory()) walk(abs, childRel);
      else if (st.isFile()) rels.push(childRel);
    }
  };
  walk(skillDir, '');
  rels.sort();
  const h = createHash('sha256');
  for (const rel of rels) {
    const content = fs.readFileSync(path.join(skillDir, rel)).toString('utf8');
    h.update(rel);
    h.update('\0');
    h.update(content.replace(/\r\n/g, '\n'));
    h.update('\0');
  }
  return h.digest('hex');
}

/** The real `node:fs`-backed cleanup filesystem seam. */
function defaultSkillDirFs(): SkillDirFs {
  return {
    readdir: (dir) => {
      let entries: fs.Dirent[];
      try {
        entries = fs.readdirSync(dir, { withFileTypes: true });
      } catch {
        return [];
      }
      return entries.map((e) => ({
        name: e.name,
        isDirectory: e.isDirectory(),
        isSymbolicLink: e.isSymbolicLink(),
      }));
    },
    lstat: (p) => ({ isSymbolicLink: fs.lstatSync(p).isSymbolicLink() }),
    hashDir: (dir) => hashInstalledSkillDir(dir),
    removeDir: (dir) => fs.rmSync(dir, { recursive: true, force: true }),
    removeLink: (link) => fs.unlinkSync(link),
  };
}

/**
 * Returns the directories that the cleanup scans: the user and project `.agents/skills` directories, and each harness `skillsInstallPath`.
 * It removes duplicates by resolved POSIX path, so a harness directory that is the user directory appears once.
 */
export function resolveSkillScanLocations(
  opts: Pick<SkillDirReconcileOptions, 'runtimes' | 'homeDir' | 'projectRoot'>,
): string[] {
  const home = opts.homeDir();
  const raw: string[] = [
    expandHome('~/.agents/skills', home),
    path.join(opts.projectRoot, '.agents', 'skills'),
  ];
  for (const rt of opts.runtimes ?? []) {
    raw.push(expandHome(rt.skillsInstallPath, home));
  }
  const seen = new Set<string>();
  const locations: string[] = [];
  for (const loc of raw) {
    const key = toPosix(path.resolve(loc));
    if (seen.has(key)) continue;
    seen.add(key);
    locations.push(loc);
  }
  return locations;
}

/**
 * Removes the stale skill directories with a {@link RENAMED_AWAY_SKILL_DIRS} name from every scan location, when provenance proves them.
 * A whole-directory hash must match the skill in an install manifest.
 *
 * For a symlink it removes only the link. A real directory is deleted recursively.
 * A directory with no provenance match stays, with a warning, and the `doctor` check `stale-skill-dirs` reports it.
 * A second run writes nothing.
 */
export function reconcileStaleSkillDirs(opts: SkillDirReconcileOptions): SkillDirReconcileResult {
  const seam = opts.fsSeam ?? defaultSkillDirFs();
  const warn = opts.warn ?? ((_msg: string) => {});
  const manifests = opts.installManifests ?? [];
  const caseInsensitive = opts.caseInsensitive ?? false;
  const stale = new Set(
    RENAMED_AWAY_SKILL_DIRS.map((n) => (caseInsensitive ? n.toLowerCase() : n)),
  );

  const removed: RemovedDirOutcome[] = [];
  const preserved: PreservedDirOutcome[] = [];
  const warnings: string[] = [];

  const locations = resolveSkillScanLocations(opts);
  for (const location of locations) {
    for (const entry of seam.readdir(location)) {
      const nameKey = caseInsensitive ? entry.name.toLowerCase() : entry.name;
      if (!entry.isDirectory && !entry.isSymbolicLink) continue;
      if (!stale.has(nameKey)) continue;

      const skillDir = path.join(location, entry.name);
      const symlink = entry.isSymbolicLink || (() => {
        try {
          return seam.lstat(skillDir).isSymbolicLink;
        } catch {
          return false;
        }
      })();

      let via: RemovedDirOutcome['via'] | undefined;
      let dirHash: string | undefined;
      try {
        dirHash = seam.hashDir(skillDir);
      } catch {
        dirHash = undefined;
      }
      if (dirHash !== undefined && manifestVouches(manifests, entry.name, dirHash, caseInsensitive)) {
        via = 'install-manifest';
      }

      if (via !== undefined) {
        if (symlink) seam.removeLink(skillDir);
        else seam.removeDir(skillDir);
        removed.push({ path: skillDir, location, symlink, via });
      } else {
        const msg =
          `Preserved stale skill directory "${skillDir}" — it matches no Remit ` +
          `install manifest (modified or unrecognized). Review ` +
          `and remove it by hand if it is safe to delete.`;
        preserved.push({ path: skillDir, location, symlink, reason: 'no-provenance-match' });
        warnings.push(msg);
        warn(msg);
      }
    }
  }

  return { removed, preserved, warnings };
}

/** Whether an install manifest placement records `dirHash` for `skillName`. */
function manifestVouches(
  manifests: readonly ProvenanceManifest[],
  skillName: string,
  dirHash: string,
  caseInsensitive: boolean,
): boolean {
  const wanted = caseInsensitive ? skillName.toLowerCase() : skillName;
  for (const manifest of manifests) {
    for (const placement of manifest.placements) {
      for (const [recordedSkill, recordedHash] of Object.entries(placement.hashes)) {
        const key = caseInsensitive ? recordedSkill.toLowerCase() : recordedSkill;
        if (key === wanted && recordedHash === dirHash) return true;
      }
    }
  }
  return false;
}

/** Reads one install manifest and checks its shape. It returns `undefined` when the file is absent or malformed. */
export function loadInstallManifest(manifestPath: string): ProvenanceManifest | undefined {
  let parsed: unknown;
  try {
    parsed = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  } catch {
    return undefined;
  }
  if (parsed === null || typeof parsed !== 'object') return undefined;
  const placements = (parsed as { placements?: unknown }).placements;
  if (!Array.isArray(placements)) return undefined;
  return parsed as ProvenanceManifest;
}

/** Loads the install manifests of the user scope under `home` and the project scope under `projectRoot`. */
function loadInstallManifests(home: string, projectRoot: string): ProvenanceManifest[] {
  const candidates = [
    path.join(expandHome('~/.agents', home), SKILLS_MANIFEST_FILENAME),
    path.join(projectRoot, '.agents', SKILLS_MANIFEST_FILENAME),
  ];
  const manifests: ProvenanceManifest[] = [];
  for (const c of candidates) {
    const m = loadInstallManifest(c);
    if (m) manifests.push(m);
  }
  return manifests;
}

/** Treats `win32` and `darwin` as case-insensitive, the same as `defaultCaseInsensitiveFs` in `install-skills`. */
function caseInsensitiveSkillFs(platform: NodeJS.Platform): boolean {
  return platform === 'win32' || platform === 'darwin';
}

/**
 * The production cleanup hook. It loads the install manifests from disk, then runs {@link reconcileStaleSkillDirs}.
 * A missing manifest or directory removes nothing. The hook never throws, so a cleanup fault does not block the skills install.
 */
function defaultReconcileSkillDirs(deps: InstallStepDeps): (ctx: ApplyCtx) => void {
  return (ctx: ApplyCtx): void => {
    try {
      const home = (deps.homeDir ?? (() => homedir()))();
      const projectRoot = deps.projectRoot ?? ctx.repoRoot;
      const platform = deps.platform ?? process.platform;
      reconcileStaleSkillDirs({
        ...(deps.runtimes
          ? { runtimes: deps.runtimes as readonly RuntimeSkillsTarget[] }
          : {}),
        homeDir: () => home,
        projectRoot,
        installManifests: loadInstallManifests(home, projectRoot),
        caseInsensitive: caseInsensitiveSkillFs(platform),
        warn: deps.errLog ?? ((msg: string) => orchestrateLogger.warn(msg)),
      });
    } catch {
    }
  };
}

/**
 * Builds the {@link ApplyCtx.installStep} hook over the injected {@link InstallStepDeps}.
 * The returned function runs the local skills copy, and the cleanup just before the copy. It does not read `step`.
 * The skills copy defaults to `atomicCopyTreeSync`, which stages the tree and swaps it in with a rename.
 * An interrupted copy then leaves no half-populated skill directory, and a second onboard run converges.
 * The install scope defaults to `'project'` under `ctx.repoRoot`.
 */
export function makeInstallStep(
  deps: InstallStepDeps = {},
): (step: PlanStep, ctx: ApplyCtx) => Promise<void> {
  return async (_step: PlanStep, ctx: ApplyCtx): Promise<void> => {
    const runSkillsInstall = deps.runSkillsInstall ?? defaultRunSkillsInstall;
    const homeDir = deps.homeDir ?? (() => homedir());
    const reconcileSkillDirs = deps.reconcileSkillDirs ?? defaultReconcileSkillDirs(deps);

    const skillsSourceOverridden = deps.resolveSkillsSource !== undefined;
    const aliasesSourceOverridden = deps.resolveAliasesSource !== undefined;

    await runSkillsInstall({
      ...(deps.agent !== undefined ? { agent: deps.agent } : {}),
      ...(deps.runtimes ? { runtimes: deps.runtimes } : {}),
      ...(skillsSourceOverridden
        ? { skillsSourceOverridden: true, skillsSource: deps.resolveSkillsSource!() }
        : {}),
      ...(aliasesSourceOverridden
        ? { aliasesSourceOverridden: true, aliasesSource: deps.resolveAliasesSource!() }
        : {}),
      homeDir,
      copyDir: deps.copyDir ?? atomicCopyTreeSync,
      ...(deps.copyFile ? { copyFile: deps.copyFile } : {}),
      ...(deps.log ? { log: deps.log } : {}),
      ...(deps.errLog ? { errLog: deps.errLog } : {}),
      scope: deps.scope ?? 'project',
      projectRoot: deps.projectRoot ?? ctx.repoRoot,
      ...(deps.platform ? { platform: deps.platform } : {}),
      ...(deps.version ? { version: deps.version } : {}),
      localSourceOnly: true,
      beforeLocalCopy: () => reconcileSkillDirs(ctx),
    });
  };
}

/** The production {@link ApplyCtx.installStep}, with all I/O on the real seams. */
export const installStep: (step: PlanStep, ctx: ApplyCtx) => Promise<void> =
  makeInstallStep();
