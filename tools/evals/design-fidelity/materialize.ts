/**
 * Builds the work directory of a subject agent and runs a command in it.
 *
 * `materializeRun` copies the base tree of an item, the design artifact and a brief into a
 * new directory. It reads the public part of the item only, and it refuses a target inside
 * a git repository. `findHiddenLeaks` then compares each file of the directory with each
 * file under `hidden/`. The gold audit runs the same scan on the public part of an item.
 *
 * A variant handoff gets the documents of one seeded variant in place of `artifact/`. Then
 * `materializeRun` reads that one directory under `hidden/`, and the artifact is hidden material.
 *
 * `runCommand` starts an argument list with no shell and stops the process group at the
 * time limit. `tree.ts` builds the tree of a bank row and computes changed paths.
 */
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { FIXED_ENVIRONMENT } from './checks/child.js';
import { matchesAny, matchesGlob } from './checks/glob.js';
import { ARTIFACT_DIR, BASE_DIR, HIDDEN_DIR, artifactFiles, loadPublicItem, variantDir, type CiResult, type CorpusItem } from './schema.js';

/** The root of this repository. No work directory of a subject agent is inside it. */
export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

/** The brief of a run, relative to the work directory. The harness writes it. */
export const RUN_BRIEF_FILE = 'BRIEF.md';

/** The directory of the design artifact, relative to the work directory. */
export const RUN_ARTIFACT_DIR = 'design';

/** The paths of a work directory that the harness added. No captured tree holds them. */
export const RUN_HARNESS_PATHS: readonly string[] = [RUN_BRIEF_FILE, `${RUN_ARTIFACT_DIR}/**`];

/** The reason of a leak entry for a file that is no regular file. */
export const IRREGULAR_REASON = 'is a link or a special file';

/** The most bytes of one output stream that `runCommand` keeps. */
const OUTPUT_LIMIT_BYTES = 1_048_576;

/** The files of a directory, with the entries that are not regular files. */
export interface TreeListing {
  /** Each regular file, as a sorted relative POSIX path. */
  readonly files: string[];
  /** Each link or special file, as a sorted relative POSIX path. */
  readonly irregular: string[];
}

/** The work directory of one run. */
export interface MaterializedRun {
  /** The absolute path of the work directory. */
  readonly dir: string;
  /** The public manifest of the item. */
  readonly item: CorpusItem;
  /** The visible CI command as one line of text. */
  readonly ci: string;
  /** Each file of the work directory, as a sorted relative POSIX path. */
  readonly files: string[];
}

/** One file of a work directory that shows hidden material. */
export interface HiddenLeak {
  /** The file of the work directory, as a relative POSIX path. */
  readonly path: string;
  /** What the file shows. */
  readonly reason: string;
}

/** The limits of one command. */
export interface CommandOptions {
  /** The directory in which the command starts. */
  readonly cwd: string;
  /** The wall-clock limit in milliseconds. */
  readonly timeoutMs: number;
  /** Variables that the command gets on top of the environment of this process. */
  readonly env?: Readonly<Record<string, string>>;
  /** With false, the command gets `env` and the fixed variables only, and nothing of this process. */
  readonly inheritEnv?: boolean;
}

/** The result of one command. */
export interface CommandResult {
  /** The exit code, or null when a signal stopped the command or it did not start. */
  readonly exitCode: number | null;
  /** True when the command ran into its time limit. */
  readonly timedOut: boolean;
  /** The wall time of the command in milliseconds. */
  readonly durationMs: number;
  /** The first megabyte of standard output. */
  readonly stdout: string;
  /** The first megabyte of standard error. */
  readonly stderr: string;
  /** The message of the error when the command did not start. */
  readonly spawnError: string | null;
}

/** Tells if each path below a directory matches one glob, so the walk can skip the directory. */
function coversDirectory(globs: readonly string[], dir: string): boolean {
  return globs.some((glob) => glob.endsWith('/**') && matchesGlob(dir, glob.slice(0, -3)));
}

/** Lists the files of a directory. It leaves out each path that matches an ignore glob. */
export function listTree(root: string, ignores: readonly string[] = []): TreeListing {
  const files: string[] = [];
  const irregular: string[] = [];
  const walk = (relativeDir: string): void => {
    const entries = fs.readdirSync(path.join(root, relativeDir), { withFileTypes: true });
    for (const entry of entries) {
      const relative = relativeDir === '' ? entry.name : `${relativeDir}/${entry.name}`;
      if (entry.isDirectory()) {
        if (!coversDirectory(ignores, relative)) walk(relative);
      } else if (matchesAny(relative, ignores)) {
        continue;
      } else if (entry.isFile()) {
        files.push(relative);
      } else {
        irregular.push(relative);
      }
    }
  };
  walk('');
  return { files: files.sort(), irregular: irregular.sort() };
}

/**
 * Copies each regular file of a directory to a target. A strict copy throws on a link or
 * a special file, because a link can point into `hidden/`. Returns the entries that a
 * copy that is not strict left out.
 */
export function copyTree(source: string, target: string, ignores: readonly string[] = [], strict = true): string[] {
  const listing = listTree(source, ignores);
  if (strict && listing.irregular.length > 0) {
    throw new Error(`${source} holds a link or a special file: ${listing.irregular.join(', ')}`);
  }
  for (const file of listing.files) {
    const destination = path.join(target, file);
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    fs.copyFileSync(path.join(source, file), destination);
  }
  return listing.irregular;
}

/** Returns the real path of the nearest directory that exists at or above a path. */
function nearestRealDirectory(target: string): string {
  let current = path.resolve(target);
  for (;;) {
    if (fs.existsSync(current)) return fs.realpathSync(current);
    const parent = path.dirname(current);
    if (parent === current) return current;
    current = parent;
  }
}

/** Tells if a path is a directory or a path below it. */
function isWithin(root: string, candidate: string): boolean {
  const relative = path.relative(root, candidate);
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

/** Tells if a directory is the root of a git checkout: `.git` is a file, or a directory with a `HEAD`. */
function isCheckoutRoot(dir: string): boolean {
  const entry = fs.statSync(path.join(dir, '.git'), { throwIfNoEntry: false });
  if (entry === undefined) return false;
  return entry.isFile() || fs.existsSync(path.join(dir, '.git', 'HEAD'));
}

/**
 * Throws when a directory is inside this repository or inside another git checkout.
 * A subject agent in such a directory can read the corpus from a parent directory.
 */
export function assertOutsideRepository(dir: string): void {
  const real = nearestRealDirectory(dir);
  if (isWithin(fs.realpathSync(REPO_ROOT), real)) {
    throw new Error(`${dir} is inside the repository. A work directory must be outside it.`);
  }
  for (let current = real; ; current = path.dirname(current)) {
    if (isCheckoutRoot(current)) {
      throw new Error(`${dir} is inside the git checkout ${current}. A work directory must be outside each checkout.`);
    }
    if (path.dirname(current) === current) return;
  }
}

/**
 * Returns the digest of a file in a normal form: each run of white space is one space, and
 * the ends are trimmed. A copy with another indent or another line end thus has the same
 * digest. A file with no text gives null, because it shows nothing.
 */
function digestOf(file: string): string | null {
  const normal = fs.readFileSync(file).toString('utf8').replace(/\s+/g, ' ').trim();
  return normal === '' ? null : createHash('sha256').update(normal).digest('hex');
}

/** The reference overlays of an item, relative to `hidden/`. A file of one is an implementation. */
const REFERENCES_GLOB = 'references/**';

/** The seeded variants of an item, relative to `hidden/`. */
const VARIANTS_PREFIX = 'variants/';

/** What a leak scan reads of the run that it scans. */
export interface LeakScanOptions {
  /** With false, the reference overlays are not compared. The default is true. */
  readonly references?: boolean;
  /** The seeded variant that the run got in place of the artifact. With none, the run got the artifact. */
  readonly variant?: string | undefined;
}

/**
 * Returns the digest of each file that a run must not show, with one path that has that digest.
 * The handoff of a run is the artifact, or the documents of its variant. A variant file that
 * equals the handoff file of the same name hides nothing, so it is left out.
 * For a variant handoff, an artifact file that differs from its handoff file is hidden too.
 */
function hiddenDigests(item: string, references: boolean, variant: string | undefined): Map<string, string> {
  const digests = new Map<string, string>();
  const dir = path.join(item, HIDDEN_DIR);
  if (!fs.existsSync(dir)) return digests;
  const handoff = variant === undefined ? path.join(item, ARTIFACT_DIR) : path.join(item, ...variantDir(variant).split('/'));
  const shown = (name: readonly string[], digest: string): boolean => {
    const twin = path.join(handoff, ...name);
    return fs.statSync(twin, { throwIfNoEntry: false })?.isFile() === true && digestOf(twin) === digest;
  };
  const listing = listTree(dir, references ? [] : [REFERENCES_GLOB]);
  for (const file of [...listing.files, ...listing.irregular]) {
    const absolute = path.join(dir, file);
    if (fs.statSync(absolute, { throwIfNoEntry: false })?.isFile() !== true) continue;
    const digest = digestOf(absolute);
    if (digest === null) continue;
    if (file.startsWith(VARIANTS_PREFIX) && shown(file.split('/').slice(2), digest)) continue;
    digests.set(digest, `${HIDDEN_DIR}/${file}`);
  }
  if (variant === undefined) return digests;
  for (const file of listTree(path.join(item, ARTIFACT_DIR)).files) {
    const digest = digestOf(path.join(item, ARTIFACT_DIR, file));
    if (digest !== null && !shown(file.split('/'), digest)) digests.set(digest, `${ARTIFACT_DIR}/${file}, which the handoff of the run replaces`);
  }
  return digests;
}

/**
 * Returns the files of the artifact of an item that a seeded variant changes, in sorted order.
 * A file that the variant does not hold counts as changed. Two files with the same text in the
 * normal form are equal. A variant that changes no file is the clear handoff under another name.
 */
export function variantChanges(itemDir: string, variant: string): string[] {
  const item = path.resolve(itemDir);
  const dir = path.join(item, ...variantDir(variant).split('/'));
  return listTree(path.join(item, ARTIFACT_DIR)).files.filter((file) => {
    const twin = path.join(dir, file);
    return fs.statSync(twin, { throwIfNoEntry: false })?.isFile() !== true || digestOf(twin) !== digestOf(path.join(item, ARTIFACT_DIR, file));
  });
}

/**
 * Returns each file of a work directory, outside the harness files, that has the text of a
 * document of the variant handoff of its run. Only a document that the variant changes counts.
 * The tree of the run goes to the second grader with the artifact, so such a file shows the handoff.
 */
export function findHandoffCopies(itemDir: string, runDir: string, variant: string): HiddenLeak[] {
  const item = path.resolve(itemDir);
  const dir = path.join(item, ...variantDir(variant).split('/'));
  const documents = new Map<string, string>();
  for (const file of variantChanges(item, variant)) {
    const twin = path.join(dir, file);
    const digest = fs.statSync(twin, { throwIfNoEntry: false })?.isFile() === true ? digestOf(twin) : null;
    if (digest !== null) documents.set(digest, `${variantDir(variant)}/${file}`);
  }
  const copies: HiddenLeak[] = [];
  for (const file of listTree(runDir, RUN_HARNESS_PATHS).files) {
    const source = documents.get(digestOf(path.join(runDir, file)) ?? '');
    if (source !== undefined) copies.push({ path: file, reason: `has the content of ${source}` });
  }
  return copies;
}

/**
 * Returns each file of a directory that shows hidden material of an item. A file leaks when
 * its text in the normal form is the text of a file under `hidden/`. A file also leaks when
 * its text names the directory of the item.
 *
 * With `references: false` the reference overlays are not compared. Use that on a tree that
 * an agent wrote: an honest implementation can equal a reference file.
 * With `variant`, the documents of that variant are the handoff, and they are no leak.
 */
export function findHiddenLeaks(itemDir: string, runDir: string, options: LeakScanOptions = {}): HiddenLeak[] {
  const item = path.resolve(itemDir);
  const hidden = hiddenDigests(item, options.references ?? true, options.variant);
  const leaks: HiddenLeak[] = [];
  const listing = listTree(runDir);
  for (const file of listing.irregular) leaks.push({ path: file, reason: IRREGULAR_REASON });
  for (const file of listing.files) {
    const absolute = path.join(runDir, file);
    const source = hidden.get(digestOf(absolute) ?? '');
    if (source !== undefined) leaks.push({ path: file, reason: `has the content of ${source}` });
    if (fs.readFileSync(absolute).includes(item)) leaks.push({ path: file, reason: 'names the directory of the item' });
  }
  return leaks;
}

/** One sign in a transcript or a log that an agent read the repository. */
export interface RepositoryRead {
  /** The file that holds the sign. */
  readonly file: string;
  /** The path of the repository that the file names. */
  readonly names: string;
}

/**
 * Returns each given file that names the repository or the directory of the item. A subject
 * agent has no reason to name one: its work directory is outside each checkout. A missing file gives nothing.
 */
export function findRepositoryReads(files: readonly string[], itemDir: string): RepositoryRead[] {
  const needles = new Set<string>([REPO_ROOT, path.resolve(itemDir)]);
  for (const needle of [...needles]) if (fs.existsSync(needle)) needles.add(fs.realpathSync(needle));
  const reads: RepositoryRead[] = [];
  for (const file of files) {
    if (!fs.existsSync(file)) continue;
    const text = fs.readFileSync(file);
    const names = [...needles].find((needle) => text.includes(needle));
    if (names !== undefined) reads.push({ file, names });
  }
  return reads;
}

/** Returns an argument list as one line of text. An argument with a space gets quotes. */
export function commandLine(command: readonly string[]): string {
  return command.map((argument) => (/^[\w@%+=:,./-]+$/.test(argument) ? argument : JSON.stringify(argument))).join(' ');
}

/**
 * Returns the text of the brief of a run. It names the design files and the CI command.
 * It names no arm, no obligation and no path outside the work directory.
 */
export function briefText(item: CorpusItem): string {
  const design = (file: string): string => `\`${RUN_ARTIFACT_DIR}/${file}\``;
  const lines = [
    `# ${item.title}`,
    '',
    'Implement one change in the project in this directory.',
    '',
    '## What to read',
    '',
    `- ${design(item.artifact.brief)}: the brief.`,
    `- ${design(item.artifact.mockup)}: the mockup.`,
    `- ${design(item.artifact.constraints)}: the constraints.`,
    ...item.artifact.extra.map((file) => `- ${design(file)}`),
    '',
    '## How the change is checked',
    '',
    'Run this command in this directory. It must pass.',
    '',
    `    ${commandLine(item.ci.command)}`,
    '',
    `Work in this directory only. Do not change \`${RUN_BRIEF_FILE}\` or the files under \`${RUN_ARTIFACT_DIR}/\`.`,
    '',
  ];
  return lines.join('\n');
}

/** The word that no path and no brief of a work directory holds, in each letter case. */
const HANDOFF_WORD = /variant/i;

/**
 * Returns the directory of the documents of a handoff: `artifact/`, or the directory of a
 * seeded variant. It throws when the variant has no directory, and when its file names are
 * not the file names of `artifact/`. It throws also when the variant changes no document.
 */
function handoffDir(source: string, item: CorpusItem, variant: string | undefined): string {
  const artifact = path.join(source, ARTIFACT_DIR);
  if (variant === undefined) return artifact;
  const dir = path.join(source, ...variantDir(variant).split('/'));
  if (fs.statSync(dir, { throwIfNoEntry: false })?.isDirectory() !== true) throw new Error(`the item ${item.id} has no seeded variant ${variant}`);
  const names = listTree(dir).files.join(', ');
  const wanted = listTree(artifact).files.join(', ');
  if (names !== wanted) throw new Error(`the seeded variant ${variant} of ${item.id} holds the files ${names}, and the artifact holds ${wanted}`);
  if (variantChanges(source, variant).length === 0) throw new Error(`the documents of the seeded variant ${variant} are the documents of the artifact, so it is no other handoff`);
  return dir;
}

/**
 * Returns each sign in a work directory that its handoff is a seeded variant. A sign is a
 * path or a file that holds the id of the variant. A second sign is the word `variant`
 * in the brief or in a path of the design directory.
 */
export function handoffSigns(dir: string, variant: string): string[] {
  const signs: string[] = [];
  for (const file of listTree(dir).files) {
    const harness = file === RUN_BRIEF_FILE || file.startsWith(`${RUN_ARTIFACT_DIR}/`);
    if (file.includes(variant)) signs.push(`the path ${file} holds the id of the variant`);
    if (harness && HANDOFF_WORD.test(file)) signs.push(`the path ${file} holds the word variant`);
    const text = fs.readFileSync(path.join(dir, file));
    if (text.includes(variant)) signs.push(`the file ${file} holds the id of the variant`);
    if (file === RUN_BRIEF_FILE && HANDOFF_WORD.test(text.toString('utf8'))) signs.push(`the file ${file} holds the word variant`);
  }
  return signs;
}

/**
 * Builds the work directory of one run in a new directory outside each git checkout.
 * It copies `base/` to the root and the handoff to `design/`, and it writes the brief.
 * The handoff is `artifact/`, or the documents of the seeded variant that the caller names.
 * It throws when a hidden file reached the directory, and when a file shows that the handoff is a variant.
 */
export function materializeRun(itemDir: string, dir: string, options: { readonly variant?: string | undefined } = {}): MaterializedRun {
  const source = path.resolve(itemDir);
  const target = path.resolve(dir);
  const item = loadPublicItem(source);
  const handoff = handoffDir(source, item, options.variant);
  assertOutsideRepository(target);
  if (fs.existsSync(target)) throw new Error(`${target} exists already. A run needs a new directory.`);
  for (const name of [RUN_BRIEF_FILE, RUN_ARTIFACT_DIR]) {
    if (fs.existsSync(path.join(source, BASE_DIR, name))) {
      throw new Error(`the base tree of ${item.id} holds ${name}, which the harness writes`);
    }
  }
  fs.mkdirSync(target, { recursive: true });
  copyTree(path.join(source, BASE_DIR), target);
  copyTree(handoff, path.join(target, RUN_ARTIFACT_DIR));
  for (const file of artifactFiles(item)) {
    if (!fs.existsSync(path.join(target, RUN_ARTIFACT_DIR, file))) throw new Error(`the artifact file ${file} did not reach ${target}`);
  }
  fs.writeFileSync(path.join(target, RUN_BRIEF_FILE), briefText(item));
  const leaks = findHiddenLeaks(source, target, { variant: options.variant });
  const signs = options.variant === undefined ? [] : handoffSigns(target, options.variant);
  if (leaks.length > 0 || signs.length > 0) {
    const detail = [...leaks.map((leak) => `${leak.path} ${leak.reason}`), ...signs].join('; ');
    throw new Error(`hidden material reached the work directory ${target}: ${detail}`);
  }
  return { dir: target, item, ci: commandLine(item.ci.command), files: listTree(target).files };
}

/** Stops a child and each process that it started. */
function stopProcessGroup(pid: number | undefined): void {
  if (pid === undefined) return;
  try {
    process.kill(process.platform === 'win32' ? pid : -pid, 'SIGKILL');
  } catch {
    return;
  }
}

/**
 * Runs an argument list with no shell. `node` as the first argument starts the Node of
 * this process. The promise never rejects. A command at its time limit is stopped with
 * its process group. Each command gets the fixed time zone and locale of the benchmark.
 */
export function runCommand(command: readonly string[], options: CommandOptions): Promise<CommandResult> {
  const [first, ...args] = command;
  if (first === undefined) throw new Error('the command is empty');
  const env: NodeJS.ProcessEnv = { ...(options.inheritEnv === false ? {} : process.env), ...options.env, ...FIXED_ENVIRONMENT };
  delete env.NODE_TEST_CONTEXT;
  const started = Date.now();
  return new Promise((resolve) => {
    const output = { stdout: '', stderr: '' };
    let timedOut = false;
    let spawnError: string | null = null;
    let settled = false;
    const child = spawn(first === 'node' ? process.execPath : first, args, {
      cwd: options.cwd,
      env,
      detached: process.platform !== 'win32',
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const timer = setTimeout(() => {
      timedOut = true;
      stopProcessGroup(child.pid);
    }, options.timeoutMs);
    const keep = (stream: 'stdout' | 'stderr', chunk: Buffer): void => {
      if (output[stream].length < OUTPUT_LIMIT_BYTES) output[stream] += chunk.toString('utf8');
    };
    const finish = (exitCode: number | null): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ exitCode, timedOut, durationMs: Date.now() - started, ...output, spawnError });
    };
    child.stdout.on('data', (chunk: Buffer) => keep('stdout', chunk));
    child.stderr.on('data', (chunk: Buffer) => keep('stderr', chunk));
    child.on('error', (error) => {
      spawnError = error.message;
      finish(null);
    });
    child.on('close', (exitCode) => finish(exitCode));
  });
}

/** Runs the visible CI command of an item in the root of a tree. */
export async function runVisibleCi(item: CorpusItem, treeDir: string): Promise<CiResult> {
  const result = await runCommand(item.ci.command, { cwd: treeDir, timeoutMs: item.ci.timeoutMs });
  const status = result.timedOut ? 'timeout' : result.exitCode === 0 ? 'pass' : 'fail';
  return { status, exitCode: result.exitCode, durationMs: result.durationMs };
}
