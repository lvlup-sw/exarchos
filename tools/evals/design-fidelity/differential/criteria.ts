/**
 * Runs criterion test files on the trees of one corpus item, with no model.
 *
 * The base tree is the work directory of a subject for one variant. The other targets add the
 * conforming overlay, each violating overlay of a latent obligation, or a given directory.
 * A counter overlay of a test file goes over the conforming tree and over each given tree.
 * Each run gets its own temporary copy of the tree. The module prints no content of an overlay.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { materializeRun, runCommand } from '../materialize.js';
import { loadCorpusItem, referenceDir } from '../schema.js';
import { materializeOverlay } from '../tree.js';

/** The suffix of the name of a criterion test file. */
const TEST_SUFFIX = '.test.js';

/** The suffix of the name of the counter overlay directory of a test file. */
const COUNTER_SUFFIX = '.counter';

/** The time limit of one test run in milliseconds. */
const RUN_TIMEOUT_MS = 60_000;

/** The count of characters of the output that a result keeps. */
const TAIL_CHARS = 400;

/** The kinds of target that `--only` selects. */
export const CRITERIA_TARGET_KINDS = ['base', 'conforming', 'violating', 'tree'] as const;

/** One kind of target. */
export type CriteriaTargetKind = (typeof CRITERIA_TARGET_KINDS)[number];

/** What `runCriteria` needs. */
export interface CriteriaRequest {
  /** The absolute path of the item directory. */
  readonly itemDir: string;
  /** The id of the seeded variant of the handoff. */
  readonly variant: string;
  /** The directory of the criterion test files. */
  readonly criteriaDir: string;
  /** The given trees, as a label and a directory. */
  readonly trees: readonly { readonly label: string; readonly dir: string }[];
  /** The kinds of target to run. With none, each kind runs. */
  readonly only?: readonly CriteriaTargetKind[] | undefined;
}

/** The result of one test file on one target. */
export interface CriteriaResult {
  readonly outcome: 'pass' | 'fail' | 'timeout';
  readonly tail: string;
}

/** The results of one test file. */
export interface CriteriaFileReport {
  readonly file: string;
  readonly counter: boolean;
  readonly results: Record<string, CriteriaResult>;
}

/** The report that `runCriteria` returns. */
export interface CriteriaReport {
  readonly itemId: string;
  readonly variant: string;
  readonly latent: readonly { readonly obligationId: string; readonly violatedBy: string }[];
  readonly files: readonly CriteriaFileReport[];
}

/** One target before its tree is built. */
interface TargetSpec {
  readonly name: string;
  readonly kind: CriteriaTargetKind;
  readonly counterable: boolean;
  readonly build: (parent: string, base: string) => string;
}

/** Returns the kinds of `--only`, or throws on an unknown kind. */
export function parseOnly(value: string | undefined): CriteriaTargetKind[] | undefined {
  if (value === undefined) return undefined;
  const kinds = value.split(',').map((entry) => entry.trim()).filter((entry) => entry !== '');
  const known = new Set<string>(CRITERIA_TARGET_KINDS);
  for (const kind of kinds) if (!known.has(kind)) throw new Error(`the target kind ${kind} is unknown. Use ${CRITERIA_TARGET_KINDS.join(', ')}.`);
  return kinds as CriteriaTargetKind[];
}

/** Returns a given tree flag as a label and an absolute directory, or throws on a wrong form. */
export function parseTreeFlag(value: string): { label: string; dir: string } {
  const at = value.indexOf('=');
  if (at <= 0 || at === value.length - 1) throw new Error(`the tree ${value} is not in the form <label>=<dir>`);
  const label = value.slice(0, at);
  const dir = path.resolve(value.slice(at + 1));
  if (!/^[\w.-]+$/.test(label)) throw new Error(`the tree label ${label} holds a character that is not a letter, a digit, a dot, a hyphen or an underscore`);
  if (fs.statSync(dir, { throwIfNoEntry: false })?.isDirectory() !== true) throw new Error(`the tree ${dir} is not a directory`);
  return { label, dir };
}

/** Returns the criterion test files of a directory, in sorted order. */
function testFiles(dir: string): string[] {
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith(TEST_SUFFIX))
    .map((entry) => entry.name)
    .sort();
}

/** Returns the counter overlay directory of a test file, or null when it has none. */
function counterDir(criteriaDir: string, file: string): string | null {
  const dir = path.join(criteriaDir, `${file.slice(0, -TEST_SUFFIX.length)}${COUNTER_SUFFIX}`);
  return fs.statSync(dir, { throwIfNoEntry: false })?.isDirectory() === true ? dir : null;
}

/** Runs one test file in a fresh copy of a tree and returns its result. */
async function runOne(parent: string, tree: string, testFile: string): Promise<CriteriaResult> {
  const copy = materializeOverlay({ baseDir: tree, overlayDir: null, parent });
  try {
    const target = path.join(copy, 'criteria', path.basename(testFile));
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(testFile, target);
    const result = await runCommand(['node', '--test', `criteria/${path.basename(testFile)}`], { cwd: copy, timeoutMs: RUN_TIMEOUT_MS });
    const output = `${result.stdout}${result.stderr}${result.spawnError ?? ''}`;
    const outcome = result.timedOut ? 'timeout' : result.exitCode === 0 ? 'pass' : 'fail';
    return { outcome, tail: output.slice(-TAIL_CHARS) };
  } finally {
    fs.rmSync(copy, { recursive: true, force: true });
  }
}

/**
 * Runs each criterion test file on each target and returns the report. The order of files and
 * of targets is fixed. It removes each temporary tree, and it writes into no given directory.
 */
export async function runCriteria(request: CriteriaRequest): Promise<CriteriaReport> {
  const loaded = loadCorpusItem(request.itemDir);
  const variant = loaded.references.variants.find((entry) => entry.id === request.variant);
  if (variant === undefined) throw new Error(`the item ${loaded.item.id} has no seeded variant ${request.variant}`);
  const open = new Set([...variant.blurred, ...variant.removed]);
  const violating = loaded.references.violating.filter((reference) => open.has(reference.violates));
  const only = new Set<CriteriaTargetKind>(request.only ?? CRITERIA_TARGET_KINDS);
  const overlay = (dir: string, deleted: readonly string[]) => (parent: string, base: string): string =>
    materializeOverlay({ baseDir: base, overlayDir: path.join(loaded.dir, dir), delete: deleted, parent });
  const all: TargetSpec[] = [
    { name: 'base', kind: 'base', counterable: false, build: (parent, base) => materializeOverlay({ baseDir: base, overlayDir: null, parent }) },
    { name: 'conforming', kind: 'conforming', counterable: true, build: overlay(referenceDir('conforming'), loaded.references.conforming.delete) },
    ...violating.map((reference): TargetSpec => ({ name: `violating:${reference.id}`, kind: 'violating', counterable: false, build: overlay(referenceDir('violating', reference.id), reference.delete) })),
    ...request.trees.map((tree): TargetSpec => ({ name: tree.label, kind: 'tree', counterable: true, build: (parent) => materializeOverlay({ baseDir: tree.dir, overlayDir: null, parent }) })),
  ];
  const specs = all.filter((spec) => only.has(spec.kind));
  const names = specs.map((spec) => spec.name);
  if (new Set(names).size !== names.length) throw new Error(`two targets have one name: ${names.join(', ')}`);
  const files = testFiles(request.criteriaDir);
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'design-fidelity-criteria-'));
  try {
    const base = materializeRun(loaded.dir, path.join(root, 'work'), { variant: request.variant }).dir;
    const trees = specs.map((spec) => ({ spec, dir: spec.build(root, base) }));
    const reports: CriteriaFileReport[] = [];
    for (const file of files) {
      const testFile = path.join(request.criteriaDir, file);
      const counter = counterDir(request.criteriaDir, file);
      const results: Record<string, CriteriaResult> = {};
      for (const { spec, dir } of trees) {
        results[spec.name] = await runOne(root, dir, testFile);
        if (counter === null || !spec.counterable) continue;
        const countered = materializeOverlay({ baseDir: dir, overlayDir: counter, parent: root });
        try {
          results[`${spec.name}+counter`] = await runOne(root, countered, testFile);
        } finally {
          fs.rmSync(countered, { recursive: true, force: true });
        }
      }
      reports.push({ file, counter: counter !== null, results });
    }
    return {
      itemId: loaded.item.id,
      variant: request.variant,
      latent: violating.map((reference) => ({ obligationId: reference.violates, violatedBy: reference.id })),
      files: reports,
    };
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}
