/**
 * The attribution of the change of a tree to the criterion tests, with no model.
 *
 * It splits the change from a base tree to a tree into units of at most 40 lines. For each unit,
 * it reverts that unit in a copy of the tree and runs each criterion test file and the CI command.
 * A unit is decided, structural or free. The module writes into no given directory.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import { runCommand } from '../materialize.js';
import { listTreeFiles } from '../tree.js';

/** The most lines that one unit holds on each side. */
export const UNIT_LIMIT = 40;

/** The top-level directories that are not part of the change. The run adds `design` to the tree. */
const EXCLUDED_DIRS: ReadonlySet<string> = new Set(['criteria', 'criteria-disputed', 'design', 'node_modules']);

/** The top-level files that are not part of the change. The run adds `BRIEF.md` and `FOLLOWUP.md` to the tree. */
const EXCLUDED_FILES: ReadonlySet<string> = new Set(['ANSWERS.md', 'ANSWERS-2.md', 'DECISIONS.md', 'PRECEDENT.md', 'AGENDA.md', 'BRIEF.md', 'FOLLOWUP.md']);

/** The suffix of the name of a criterion test file. */
const TEST_SUFFIX = '.test.js';

/** The file suffixes that the load check imports. */
const LOADABLE = /\.(m?js|cjs)$/;

/** A line that closes a construct. It starts no top-level block. */
const CLOSER = /^([}\])]|<\/)/;

/** The class of one unit. */
export type UnitClass = 'decided' | 'structural' | 'free';

/** One unit of the change: a slice of the base file that a slice of the tree file replaces. */
export interface ChangeUnit {
  readonly file: string;
  readonly kind: 'hunk' | 'block';
  /** The first line of the tree slice, from 0. */
  readonly treeStart: number;
  /** The count of lines of the tree slice. */
  readonly treeCount: number;
  /** The first line of the base slice, from 0. */
  readonly baseStart: number;
  /** The count of lines of the base slice. */
  readonly baseCount: number;
  /** The first changed line, with a minus sign when the unit only removes lines. */
  readonly firstLine: string;
}

/** The result of one unit. */
export interface UnitResult {
  readonly file: string;
  readonly kind: 'hunk' | 'block';
  /** The tree lines of the unit, from 1 and inclusive, or null when the unit adds no tree line. */
  readonly lines: readonly [number, number] | null;
  /** The base lines of the unit, from 1 and inclusive, or null when the unit removes no base line. */
  readonly baseLines: readonly [number, number] | null;
  /** The tree line after which the unit sits, from 1. It is 0 for the start of the file. */
  readonly after: number;
  /** The added lines plus the removed lines. */
  readonly changed: number;
  readonly firstLine: string;
  readonly class: UnitClass;
  /** The criterion test files that pass on the whole tree and fail without the unit. */
  readonly failed: readonly string[];
  readonly ci: 'pass' | 'fail' | 'timeout';
  /** False when the file of the unit loads on the whole tree and does not load without the unit. */
  readonly loads: boolean;
}

/** What `attributeChange` needs. */
export interface AttributeRequest {
  readonly baseDir: string;
  readonly treeDir: string;
  readonly criteriaDir: string;
  readonly ci: readonly string[];
  readonly timeoutMs: number;
  readonly concurrency?: number;
}

/** The report that `attributeChange` returns. */
export interface AttributeReport {
  readonly baseDir: string;
  readonly treeDir: string;
  readonly criteriaDir: string;
  readonly ci: readonly string[];
  readonly baseline: { readonly passing: readonly string[]; readonly failing: readonly string[]; readonly ci: 'pass' | 'fail' | 'timeout' };
  readonly units: readonly UnitResult[];
}

/** Returns an argument list from a command text. Single and double quotes group words. */
export function splitCommand(text: string): string[] {
  const words: string[] = [];
  let current = '';
  let quote: string | null = null;
  let started = false;
  for (const char of text) {
    if (quote !== null) {
      if (char === quote) quote = null;
      else current += char;
    } else if (char === '"' || char === "'") {
      quote = char;
      started = true;
    } else if (/\s/.test(char)) {
      if (started) words.push(current);
      current = '';
      started = false;
    } else {
      current += char;
      started = true;
    }
  }
  if (quote !== null) throw new Error(`the command ${text} has a quote with no end`);
  if (started) words.push(current);
  if (words.length === 0) throw new Error('the CI command is empty');
  return words;
}

/** Tells if a relative file path is part of the change. */
function inScope(relative: string): boolean {
  const parts = relative.split('/');
  if (parts.length === 1) return !EXCLUDED_FILES.has(relative);
  return !EXCLUDED_DIRS.has(parts[0] ?? '') && !parts.includes('node_modules');
}

/** Returns the lines of a file, or null when the file is absent. */
function linesOf(file: string): string[] | null {
  if (!fs.existsSync(file)) return null;
  return fs.readFileSync(file, 'utf8').split('\n');
}

/** Returns the line pairs that two lists share, as a longest common subsequence. */
function commonPairs(a: readonly string[], b: readonly string[]): [number, number][] {
  let head = 0;
  while (head < a.length && head < b.length && a[head] === b[head]) head += 1;
  let tail = 0;
  while (tail < a.length - head && tail < b.length - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail += 1;
  const n = a.length - head - tail;
  const m = b.length - head - tail;
  const width = m + 1;
  const table = new Uint32Array((n + 1) * width);
  for (let i = n - 1; i >= 0; i -= 1) {
    for (let j = m - 1; j >= 0; j -= 1) {
      table[i * width + j] = a[head + i] === b[head + j] ? (table[(i + 1) * width + j + 1] ?? 0) + 1 : Math.max(table[(i + 1) * width + j] ?? 0, table[i * width + j + 1] ?? 0);
    }
  }
  const pairs: [number, number][] = [];
  for (let k = 0; k < head; k += 1) pairs.push([k, k]);
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[head + i] === b[head + j]) {
      pairs.push([head + i, head + j]);
      i += 1;
      j += 1;
    } else if ((table[(i + 1) * width + j] ?? 0) >= (table[i * width + j + 1] ?? 0)) i += 1;
    else j += 1;
  }
  for (let k = 0; k < tail; k += 1) pairs.push([a.length - tail + k, b.length - tail + k]);
  return pairs;
}

/** Returns the first changed line of a slice pair, cut to 160 characters. */
function firstLineOf(tree: readonly string[], treeStart: number, treeCount: number, base: readonly string[], baseStart: number): string {
  const line = treeCount > 0 ? (tree[treeStart] ?? '') : `-${base[baseStart] ?? ''}`;
  const trimmed = line.trim();
  return trimmed.length > 160 ? `${trimmed.slice(0, 160)}…` : trimmed;
}

/** Splits one slice pair into units of at most `UNIT_LIMIT` lines on each side. */
function cut(file: string, kind: ChangeUnit['kind'], base: readonly string[], tree: readonly string[], baseStart: number, baseCount: number, treeStart: number, treeCount: number): ChangeUnit[] {
  const pieces = Math.max(1, Math.ceil(Math.max(baseCount, treeCount) / UNIT_LIMIT));
  const baseStep = Math.ceil(baseCount / pieces);
  const treeStep = Math.ceil(treeCount / pieces);
  const units: ChangeUnit[] = [];
  for (let piece = 0; piece < pieces; piece += 1) {
    const b0 = Math.min(baseCount, piece * baseStep);
    const b1 = Math.min(baseCount, (piece + 1) * baseStep);
    const t0 = Math.min(treeCount, piece * treeStep);
    const t1 = Math.min(treeCount, (piece + 1) * treeStep);
    if (b1 === b0 && t1 === t0) continue;
    units.push({
      file,
      kind,
      treeStart: treeStart + t0,
      treeCount: t1 - t0,
      baseStart: baseStart + b0,
      baseCount: b1 - b0,
      firstLine: firstLineOf(tree, treeStart + t0, t1 - t0, base, baseStart + b0),
    });
  }
  return units;
}

/** Returns the units of a changed file: each hunk of the line diff, cut to the limit. */
export function hunkUnits(file: string, base: readonly string[], tree: readonly string[]): ChangeUnit[] {
  const pairs = [...commonPairs(base, tree), [base.length, tree.length] as [number, number]];
  const units: ChangeUnit[] = [];
  let a = 0;
  let b = 0;
  for (const [i, j] of pairs) {
    if (i > a || j > b) units.push(...cut(file, 'hunk', base, tree, a, i - a, b, j - b));
    a = i + 1;
    b = j + 1;
  }
  return units;
}

/** Returns the units of a new file: each top-level block, cut to the limit. The empty end after a last newline is in no block. */
export function blockUnits(file: string, tree: readonly string[]): ChangeUnit[] {
  const end = tree.length > 0 && tree[tree.length - 1] === '' ? tree.length - 1 : tree.length;
  const starts: number[] = [];
  for (let line = 0; line < end; line += 1) {
    const text = tree[line] ?? '';
    if (line === 0 || (text.trim() !== '' && !/^\s/.test(text) && !CLOSER.test(text))) starts.push(line);
  }
  return starts.flatMap((start, index) => cut(file, 'block', [], tree, 0, 0, start, (starts[index + 1] ?? end) - start));
}

/** Returns each unit of the change from the base tree to the tree, in file order. */
export function changeUnits(baseDir: string, treeDir: string): ChangeUnit[] {
  const files = [...new Set([...listTreeFiles(baseDir), ...listTreeFiles(treeDir)])].filter(inScope).sort();
  return files.flatMap((file) => {
    const base = linesOf(path.join(baseDir, file));
    const tree = linesOf(path.join(treeDir, file));
    if (base === null) return blockUnits(file, tree ?? []);
    if (tree !== null && base.join('\n') === tree.join('\n')) return [];
    return hunkUnits(file, base, tree ?? []);
  });
}

/** Writes a copy of the tree with the unit reverted, and the criterion directory at `criteria/`. */
function revertedCopy(request: AttributeRequest, parent: string, unit: ChangeUnit | null): string {
  const copy = fs.mkdtempSync(path.join(parent, 'unit-'));
  fs.cpSync(request.treeDir, copy, {
    recursive: true,
    filter: (source) => {
      const relative = path.relative(request.treeDir, source).split(path.sep);
      return !(relative.length === 1 && (relative[0] === 'criteria' || relative[0] === 'criteria-disputed')) && !relative.includes('node_modules') && !relative.includes('.git');
    },
  });
  const modules = path.join(request.treeDir, 'node_modules');
  if (fs.existsSync(modules)) fs.symlinkSync(modules, path.join(copy, 'node_modules'));
  fs.cpSync(request.criteriaDir, path.join(copy, 'criteria'), { recursive: true });
  if (unit !== null) {
    const target = path.join(copy, unit.file);
    const tree = linesOf(target) ?? [];
    const base = linesOf(path.join(request.baseDir, unit.file));
    const next = [...tree.slice(0, unit.treeStart), ...(base ?? []).slice(unit.baseStart, unit.baseStart + unit.baseCount), ...tree.slice(unit.treeStart + unit.treeCount)];
    if (base === null && next.every((line) => line === '')) fs.rmSync(target, { force: true });
    else {
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, next.join('\n'));
    }
  }
  return copy;
}

/** The outcome of one command. */
type Outcome = 'pass' | 'fail' | 'timeout';

/** The observations of one copy of the tree. */
interface Observation {
  readonly tests: Record<string, Outcome>;
  readonly ci: Outcome;
  readonly loads: boolean | null;
}

/** Tells if one file of a copy loads as a module. It returns null for a file that is not a script. */
async function loadCheck(copy: string, file: string, timeoutMs: number): Promise<boolean | null> {
  if (!LOADABLE.test(file)) return null;
  const target = path.join(copy, file);
  if (!fs.existsSync(target)) return false;
  return (await outcomeOf(['node', '--input-type=module', '-e', `await import(${JSON.stringify(pathToFileURL(target).href)});`], copy, timeoutMs)) === 'pass';
}

/** Runs one argument list in a copy and returns its outcome. */
async function outcomeOf(command: readonly string[], cwd: string, timeoutMs: number): Promise<Outcome> {
  const result = await runCommand(command, { cwd, timeoutMs });
  return result.timedOut ? 'timeout' : result.exitCode === 0 ? 'pass' : 'fail';
}

/** Runs each criterion test file, the CI command and the load check of one file in a copy. */
async function observe(request: AttributeRequest, copy: string, tests: readonly string[], loadFile: string | null): Promise<Observation> {
  const outcomes: Record<string, Outcome> = {};
  for (const test of tests) outcomes[test] = await outcomeOf(['node', '--test', `criteria/${test}`], copy, request.timeoutMs);
  const ci = await outcomeOf(request.ci, copy, request.timeoutMs);
  const loads = loadFile === null ? null : await loadCheck(copy, loadFile, request.timeoutMs);
  return { tests: outcomes, ci, loads };
}

/** Runs a list of jobs with at most `limit` at one time, and keeps the order of the results. */
async function pool<T, R>(items: readonly T[], limit: number, job: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array<R>(items.length);
  let next = 0;
  const worker = async (): Promise<void> => {
    while (next < items.length) {
      const index = next;
      next += 1;
      results[index] = await job(items[index] as T);
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, worker));
  return results;
}

/** Splits the change into units, reverts each unit in its own copy, and classifies it. */
export async function attributeChange(request: AttributeRequest): Promise<AttributeReport> {
  const tests = fs
    .readdirSync(request.criteriaDir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith(TEST_SUFFIX))
    .map((entry) => entry.name)
    .sort();
  if (tests.length === 0) throw new Error(`the directory ${request.criteriaDir} holds no criterion test file`);
  const units = changeUnits(request.baseDir, request.treeDir);
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'design-fidelity-attribute-'));
  try {
    const wholeCopy = revertedCopy(request, root, null);
    const whole = await observe(request, wholeCopy, tests, null);
    const loadsWhole = new Map<string, boolean>();
    for (const file of new Set(units.map((unit) => unit.file))) loadsWhole.set(file, (await loadCheck(wholeCopy, file, request.timeoutMs)) === true);
    fs.rmSync(wholeCopy, { recursive: true, force: true });
    const passing = tests.filter((test) => whole.tests[test] === 'pass');
    const results = await pool(units, request.concurrency ?? 4, async (unit): Promise<UnitResult> => {
      const copy = revertedCopy(request, root, unit);
      try {
        const seen = await observe(request, copy, tests, unit.file);
        const failed = passing.filter((test) => seen.tests[test] !== 'pass');
        const loads = !(loadsWhole.get(unit.file) === true && seen.loads === false);
        const ciRegressed = seen.ci !== 'pass' && (whole.ci === 'pass' || seen.ci !== whole.ci);
        const unitClass: UnitClass = failed.length > 0 ? 'decided' : ciRegressed || !loads ? 'structural' : 'free';
        return {
          file: unit.file,
          kind: unit.kind,
          lines: unit.treeCount > 0 ? [unit.treeStart + 1, unit.treeStart + unit.treeCount] : null,
          baseLines: unit.baseCount > 0 ? [unit.baseStart + 1, unit.baseStart + unit.baseCount] : null,
          after: unit.treeStart,
          changed: unit.treeCount + unit.baseCount,
          firstLine: unit.firstLine,
          class: unitClass,
          failed,
          ci: seen.ci,
          loads,
        };
      } finally {
        fs.rmSync(copy, { recursive: true, force: true });
      }
    });
    return {
      baseDir: request.baseDir,
      treeDir: request.treeDir,
      criteriaDir: request.criteriaDir,
      ci: request.ci,
      baseline: { passing, failing: tests.filter((test) => whole.tests[test] !== 'pass'), ci: whole.ci },
      units: results,
    };
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}

/** Returns the counts of units and of changed lines of each class. */
export function attributeSummary(report: AttributeReport): Record<string, unknown> {
  const classes: UnitClass[] = ['decided', 'structural', 'free'];
  const of = (unitClass: UnitClass): UnitResult[] => report.units.filter((unit) => unit.class === unitClass);
  return {
    units: report.units.length,
    ...Object.fromEntries(classes.map((unitClass) => [unitClass, of(unitClass).length])),
    lines: Object.fromEntries(classes.map((unitClass) => [unitClass, of(unitClass).reduce((sum, unit) => sum + unit.changed, 0)])),
    baseline: { passing: report.baseline.passing.length, failing: report.baseline.failing.length, ci: report.baseline.ci },
  };
}

/** Returns the Markdown list of the free units for an engineer. It names no other class. */
export function freeUnitsText(report: AttributeReport): string {
  const free = report.units.filter((unit) => unit.class === 'free');
  const range = (unit: UnitResult): string => (unit.lines === null ? `removal after line ${String(unit.after)}` : unit.lines[0] === unit.lines[1] ? `line ${String(unit.lines[0])}` : `lines ${String(unit.lines[0])}-${String(unit.lines[1])}`);
  const code = (text: string): string => `\`${text.replace(/`/g, "'")}\``;
  const rows = free.map((unit) => `- ${code(unit.file)} ${range(unit)}: ${code(unit.firstLine)}`);
  return `# Changes that no criterion test needs\n\nNo criterion test and no CI step fails when one of these changes is reverted. Read each one.\n\n${rows.length === 0 ? '- None.' : rows.join('\n')}\n`;
}
