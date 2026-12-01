/**
 * The `kit-effect` check: the effect of a dependency on the rendered document.
 *
 * The observer copies the tree and puts a marked copy in the place of one module of the
 * dependency. Each function export of the copy counts its calls. It also writes a mark with
 * a random name on the first element of the HTML that it returns. The observer then renders
 * the target and reads which selected elements carry the mark.
 *
 * An import that stays unused and markup that a person wrote by hand give no mark. The
 * tree cannot know the name of the mark, because each run draws a new one.
 */
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import { GOLD_TEST_DIR } from '../schema.js';
import type { RenderTarget } from '../schema.js';
import { materializeOverlay, removeTree } from '../tree.js';
import { callExport, parseJson, runNode } from './child.js';
import { fail, pass, undecided } from './decision.js';
import type { CheckOf, Decision, ObservationOf } from './decision.js';
import { parseDocument } from './html.js';
import type { DomElement } from './html.js';
import { parseSelectorList, selectorMatches } from './selectors.js';

/** The time limit of the child process that lists the exports of the module. */
const LIST_TIMEOUT_MS = 10_000;

/** The program of the child that prints the name of each function export of one module. */
const LIST_PROGRAM = `
const loaded = await import(process.env.DESIGN_FIDELITY_MODULE);
const names = Object.keys(loaded).filter((name) => typeof loaded[name] === 'function');
process.stdout.write('\\n' + process.env.DESIGN_FIDELITY_MARK + JSON.stringify({ names, all: Object.keys(loaded) }) + '\\n', () => process.exit(0));
`;

/** Returns the text of the marked copy of a module. `original` is the file name of the moved module. */
function markedModule(original: string, exports: { names: readonly string[]; all: readonly string[] }, mark: string, log: string): string {
  const lines = [
    "import { appendFileSync } from 'node:fs';",
    `import * as original from './${original}';`,
    `const MARK = ${JSON.stringify(`data-${mark}`)};`,
    `const LOG = ${JSON.stringify(log)};`,
    'const stamp = (name, value) => {',
    "  if (typeof value === 'string') return value.replace(/^(\\s*<[a-zA-Z][\\w-]*)/, `$1 ${MARK}=\"${name}\"`);",
    '  return value instanceof Promise ? value.then((inner) => stamp(name, inner)) : value;',
    '};',
    'const wrap = (name) => function wrapped(...args) {',
    "  appendFileSync(LOG, name + '\\n');",
    '  return stamp(name, original[name].apply(this, args));',
    '};',
  ];
  for (const name of exports.all) {
    if (name === 'default') lines.push(`export default ${exports.names.includes(name) ? "wrap('default')" : 'original.default'};`);
    else lines.push(`export const ${name} = ${exports.names.includes(name) ? `wrap(${JSON.stringify(name)})` : `original[${JSON.stringify(name)}]`};`);
  }
  return `${lines.join('\n')}\n`;
}

/** Lists the exports of one module of a tree in a child process. A module that does not load gives null. */
async function listExports(tree: string, file: string): Promise<{ names: string[]; all: string[] } | null> {
  const mark = `@@design-fidelity:${randomBytes(12).toString('hex')}@@`;
  const child = await runNode(['--input-type=module', '--eval', LIST_PROGRAM], {
    cwd: tree,
    timeoutMs: LIST_TIMEOUT_MS,
    env: { DESIGN_FIDELITY_MODULE: pathToFileURL(file).href, DESIGN_FIDELITY_MARK: mark },
  });
  const line = child.stdout.split('\n').find((candidate) => candidate.startsWith(mark));
  const parsed = line === undefined ? undefined : parseJson(line.slice(mark.length));
  if (typeof parsed !== 'object' || parsed === null) return null;
  const { names, all } = parsed as { names?: unknown; all?: unknown };
  const strings = (value: unknown): value is string[] => Array.isArray(value) && value.every((entry) => typeof entry === 'string' && /^[A-Za-z_$][\w$]*$/.test(entry));
  return strings(names) && strings(all) ? { names, all } : null;
}

/** Tells if an element or an ancestor carries the mark of one export. */
function builtBy(element: DomElement, attribute: string, name: string): boolean {
  for (let current: DomElement | null = element; current !== null; current = current.parent) {
    if (current.attributes[attribute] === name) return true;
  }
  return false;
}

/**
 * Renders a target of a copy of the tree with the marked module, and records the calls of
 * the export and the selected elements. A target that does not render gives no element.
 */
export async function observeKitEffect(tree: string, check: CheckOf<'kit-effect'>, target: RenderTarget | undefined): Promise<ObservationOf<'kit-effect'>> {
  if (target === undefined) throw new Error(`the item has no render target ${check.render}`);
  if (target.kind !== 'module-export') throw new Error(`the render target ${check.render} is a file, and a kit-effect check needs a module export`);
  const selectors = parseSelectorList(check.select);
  if (selectors === null) throw new Error(`the selector ${check.select} of the check is not one that static resolution reads`);
  const copy = materializeOverlay({ baseDir: tree, overlayDir: null });
  try {
    const module = path.join(copy, ...check.module.split('/'));
    const mark = `df${randomBytes(8).toString('hex')}`;
    const log = path.join(copy, GOLD_TEST_DIR, `${mark}.log`);
    const base = { kind: 'kit-effect' as const, render: check.render, module: check.module, export: check.export, select: check.select };
    const exports = fs.existsSync(module) ? await listExports(copy, module) : null;
    if (exports !== null) {
      const original = `${mark}${path.extname(module)}`;
      fs.renameSync(module, path.join(path.dirname(module), original));
      fs.mkdirSync(path.dirname(log), { recursive: true });
      fs.writeFileSync(module, markedModule(original, exports, mark, log));
    }
    const result = await callExport(copy, { module: target.module, export: target.export, args: target.args }, check.timeoutMs);
    const calls = fs.existsSync(log) ? fs.readFileSync(log, 'utf8').split('\n').filter((line) => line === check.export).length : 0;
    if (result.outcome !== 'returned' || typeof result.value !== 'string') return { ...base, calls, selected: [] };
    const elements = parseDocument(result.value).elements.filter((element) => selectors.some((selector) => selectorMatches(selector, element, 'none')));
    return { ...base, calls, selected: elements.map((element) => ({ order: element.order, tag: element.tag, built: builtBy(element, `data-${mark}`, check.export) })) };
  } finally {
    removeTree(copy);
  }
}

/** Tells if a number is inside a range with an optional upper limit. */
function inRange(value: number, range: { readonly min: number; readonly max?: number | undefined }): boolean {
  return value >= range.min && (range.max === undefined || value <= range.max);
}

/** Decides a `kit-effect` check: the calls and the selected elements are in range, and the export made each selected element. */
export function decideKitEffect(check: CheckOf<'kit-effect'>, observed: ObservationOf<'kit-effect'>): Decision {
  if (observed.render !== check.render || observed.module !== check.module || observed.export !== check.export || observed.select !== check.select) {
    return undecided(`the observation is of ${observed.export} of ${observed.module} on ${observed.select}, not of this check`);
  }
  if (!inRange(observed.calls, check.calls)) return fail(`the render called ${check.export} ${String(observed.calls)} times`);
  if (!inRange(observed.selected.length, check.count)) return fail(`${check.select} matches ${String(observed.selected.length)} elements`);
  const foreign = observed.selected.filter((element) => !element.built);
  return foreign.length === 0 ? pass() : fail(`${String(foreign.length)} of ${String(observed.selected.length)} elements of ${check.select} do not come from ${check.export}`);
}
