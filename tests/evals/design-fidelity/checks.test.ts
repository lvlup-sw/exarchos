/**
 * The tests of the check runner and of the tree builder of the design-fidelity benchmark.
 *
 * Each check kind gets one tree that passes, one that fails and one camouflage tree. A
 * camouflage tree keeps the violation and holds the text that a text search looks for.
 * The suite also runs the gold checks of the example item on each of its reference trees.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterAll, describe, expect, it } from 'vitest';

import { admitSeparatingChecks, checkContext, evaluateCheck, runCheck, runCheckOnTree, runChecks, separate, verifySeparation } from '../../../tools/evals/design-fidelity/checks.js';
import type { CheckContext } from '../../../tools/evals/design-fidelity/checks.js';
import { IMPORT_LIMIT, parseStylesheet } from '../../../tools/evals/design-fidelity/checks/css.js';
import type { ImportLoader } from '../../../tools/evals/design-fidelity/checks/css.js';
import { matchesGlob } from '../../../tools/evals/design-fidelity/checks/glob.js';
import {
  BASE_DIR,
  CORPUS_ROOT,
  CapsuleSchema,
  CheckSchema,
  ContrastSchema,
  HIDDEN_DIR,
  RenderTargetSchema,
  goldCapsule,
  loadCorpusItem,
  readJsonFile,
  referenceDir,
} from '../../../tools/evals/design-fidelity/schema.js';
import type { Check, CheckOutcome, Observation, RenderTarget } from '../../../tools/evals/design-fidelity/schema.js';
import { changedPaths, listTreeFiles, materializeOverlay, materializeTree, removeTree } from '../../../tools/evals/design-fidelity/tree.js';
import { makeTempDir, rmrf } from '../../../tools/test-helpers/temp-dir.js';

const FIXTURE = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures-settle', 'price-tag');
const BASE = path.join(FIXTURE, 'base');
const EXAMPLE_DIR = path.join(CORPUS_ROOT, '_example', 'status-badge');

/** The budget of a test that starts one child process or more. */
const CHILD_BUDGET_MS = 60_000;

/** The render targets of the fixture: the result of an export, and an HTML file with linked stylesheets. */
const RENDERS: Record<string, RenderTarget> = {
  tag: RenderTargetSchema.parse({ kind: 'module-export', module: 'src/price.js', export: 'renderPrice', args: [1250, 'EUR'], stylesheets: ['src/tokens.css', 'src/price.css'] }),
  page: RenderTargetSchema.parse({ kind: 'html-file', path: 'public/index.html', root: 'public' }),
  broken: RenderTargetSchema.parse({ kind: 'module-export', module: 'src/absent.js', export: 'render' }),
};

const capsule = readJsonFile(path.join(FIXTURE, 'capsule.json'), CapsuleSchema);
const example = loadCorpusItem(EXAMPLE_DIR);
const gold = goldCapsule(example.intent);
const parent = makeTempDir('design-fidelity-checks-');
const contexts = new Map<string, CheckContext>();

/** Returns the context of the fixture base tree with one overlay over it. Each tree is built one time. */
function treeOf(overlay: string | null, deleted: readonly string[] = []): CheckContext {
  const key = `${overlay ?? 'base'}|${deleted.join(',')}`;
  let context = contexts.get(key);
  if (context === undefined) {
    const tree = materializeOverlay({ baseDir: BASE, overlayDir: overlay === null ? null : path.join(FIXTURE, 'overlays', overlay), delete: deleted, parent });
    context = checkContext({ tree, baseDir: BASE, renders: RENDERS, checkRoot: FIXTURE });
    contexts.set(key, context);
  }
  return context;
}

/** Writes a small tree from a map of relative paths to texts, and returns its context. */
function inlineTree(files: Readonly<Record<string, string>>, renders: Record<string, RenderTarget> = {}): CheckContext {
  const tree = fs.mkdtempSync(path.join(parent, 'inline-'));
  for (const [relative, text] of Object.entries(files)) {
    const file = path.join(tree, relative);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text);
  }
  return { tree, renders, changedPaths: [], checkRoot: FIXTURE };
}

/** Returns one check of the fixture capsule by its id. */
function pinned(id: string): Check {
  const check = capsule.checks.find((candidate) => candidate.id === id);
  if (check === undefined) throw new Error(`the fixture capsule has no check ${id}`);
  return check;
}

/** Parses a check that a test writes. */
function check(document: Record<string, unknown>): Check {
  return CheckSchema.parse({ id: 'T', obligationId: 'T1', ...document });
}

/** Runs one check on the fixture tree with one overlay. */
function run(target: Check, overlay: string | null, deleted: readonly string[] = []): Promise<CheckOutcome> {
  return runCheck(target, treeOf(overlay, deleted));
}

/** Reads one file of an overlay, to show what a text search finds there. */
function overlayText(overlay: string, file: string): string {
  return fs.readFileSync(path.join(FIXTURE, 'overlays', overlay, file), 'utf8');
}

/** The observation of a visual check. */
type RenderObservation = Extract<Observation, { kind: 'render' }>;

/** Returns the render observation of an outcome. */
function renderOf(outcome: CheckOutcome): RenderObservation {
  if (outcome.observed?.kind !== 'render') throw new Error(`check ${outcome.checkId} has no render observation`);
  return outcome.observed;
}

/** Builds an HTML file target over one inline document and resolves one property of one selector. */
async function resolve(html: string, select: string, property: string, options: { viewportWidth?: number; css?: string } = {}) {
  const context = inlineTree(
    { 'index.html': html, 'sheet.css': options.css ?? '' },
    { doc: RenderTargetSchema.parse({ kind: 'html-file', path: 'index.html', stylesheets: ['sheet.css'] }) },
  );
  const viewportWidth = options.viewportWidth ?? 1280;
  const outcome = await runCheck(check({ kind: 'style-token', render: 'doc', select, property, expect: { is: 'value', value: 'no-such-value' }, viewportWidth }), context);
  const observed = renderOf(outcome);
  return { style: observed.selections[select]?.[0]?.styles[property], unsupported: observed.unsupported, outcome };
}

/**
 * Runs each gold check of the example on one of its reference trees. Returns the obligations with a
 * failed check and those with an error. `prepend` maps a file of the tree to a text that goes before its content.
 */
async function violatedOn(overlay: string, deleted: readonly string[], prepend: Readonly<Record<string, string>> = {}): Promise<{ violated: string[]; undecided: string[] }> {
  const dir = materializeOverlay({ baseDir: path.join(EXAMPLE_DIR, BASE_DIR), overlayDir: path.join(EXAMPLE_DIR, overlay), delete: deleted, parent });
  for (const [file, text] of Object.entries(prepend)) fs.writeFileSync(path.join(dir, file), `${text}${fs.readFileSync(path.join(dir, file), 'utf8')}`);
  const tree = { dir, item: example.item, changedPaths: changedPaths(path.join(EXAMPLE_DIR, BASE_DIR), dir), checkFileRoot: path.join(EXAMPLE_DIR, HIDDEN_DIR) };
  const outcomes: CheckOutcome[] = [];
  for (const entry of gold.checks) outcomes.push(await runCheckOnTree(entry, tree));
  const idsWith = (status: string) => [...new Set(outcomes.filter((outcome) => outcome.status === status).map((outcome) => outcome.obligationId))];
  return { violated: idsWith('fail'), undecided: idsWith('error') };
}

afterAll(() => {
  rmrf(parent);
});

describe('the tree builder', () => {
  it('copies the base tree, puts the overlay over it and applies the deletes', () => {
    const { tree } = treeOf('wrapper-kit', ['docs/usage.md']);
    expect(listTreeFiles(tree)).toContain('src/money-kit.js');
    expect(listTreeFiles(tree)).not.toContain('docs/usage.md');
    expect(fs.readFileSync(path.join(tree, 'src/price.js'), 'utf8')).toBe(overlayText('wrapper-kit', 'src/price.js'));
    expect(fs.readFileSync(path.join(tree, 'src/tokens.css'), 'utf8')).toBe(fs.readFileSync(path.join(BASE, 'src/tokens.css'), 'utf8'));
  });

  it('lists the changed paths by content, as added, modified and deleted', () => {
    expect(treeOf(null).changedPaths).toEqual([]);
    expect(treeOf('wrapper-kit', ['docs/usage.md']).changedPaths).toEqual([
      { path: 'docs/usage.md', change: 'deleted' },
      { path: 'src/money-kit.js', change: 'added' },
      { path: 'src/price.js', change: 'modified' },
    ]);
  });

  it('leaves the ignored paths out of a tree and out of the changed paths', () => {
    const source = inlineTree({ 'src/a.js': 'export const a = 1;\n', '.gold/planted.test.js': '', 'node_modules/x/index.js': '', '.git/config': '' }).tree;
    const tree = materializeOverlay({ baseDir: BASE, overlayDir: source, parent });
    expect(listTreeFiles(source)).toEqual(['src/a.js']);
    expect(changedPaths(BASE, tree)).toEqual([{ path: 'src/a.js', change: 'added' }]);
    expect(fs.existsSync(path.join(tree, '.gold'))).toBe(false);
  });

  it('builds the tree of a corpus overlay reference and of a bank snapshot', () => {
    const overlay = materializeTree(
      { kind: 'overlay', root: 'corpus', dir: `_example/status-badge/${referenceDir('violating', 'raw-span')}`, delete: [] },
      { itemDir: EXAMPLE_DIR, parent },
    );
    expect(changedPaths(path.join(EXAMPLE_DIR, BASE_DIR), overlay).map((entry) => entry.path)).toEqual(['src/badge.css', 'src/badge.js']);
    const bankRoot = inlineTree({ 'trees/row-1/src/only.js': 'export const only = 1;\n' }).tree;
    const snapshot = materializeTree({ kind: 'snapshot', root: 'bank', dir: 'trees/row-1', delete: [] }, { itemDir: EXAMPLE_DIR, bankRoot, parent });
    expect(listTreeFiles(snapshot)).toEqual(['src/only.js']);
    expect(() => materializeTree({ kind: 'snapshot', root: 'bank', dir: 'trees/row-1', delete: [] }, { itemDir: EXAMPLE_DIR, parent })).toThrow(/no bank root/);
  });

  it('refuses a delete that leaves the tree, and removes only a tree that it built', () => {
    expect(() => materializeOverlay({ baseDir: BASE, overlayDir: null, delete: ['../outside'], parent })).toThrow(/not inside the tree/);
    expect(() => removeTree(parent)).toThrow(/not a tree of this module/);
    const tree = materializeOverlay({ baseDir: BASE, overlayDir: null, parent });
    removeTree(tree);
    expect(fs.existsSync(tree)).toBe(false);
  });
});

describe('globs', () => {
  it('keeps one star inside a segment and lets two stars cross segments', () => {
    expect(matchesGlob('src/a.js', 'src/*.js')).toBe(true);
    expect(matchesGlob('src/ui/a.js', 'src/*.js')).toBe(false);
    expect(matchesGlob('src/a.json', 'src/*.js')).toBe(false);
    expect(matchesGlob('docs/src/a.js', 'src/*.js')).toBe(false);
    expect(matchesGlob('src/ui/a.js', 'src/**')).toBe(true);
    expect(matchesGlob('a.js', '**/a.js')).toBe(true);
    expect(matchesGlob('x/y/a.js', '**/a.js')).toBe(true);
    expect(matchesGlob('src-generated/a.js', 'src/**')).toBe(false);
    expect(matchesGlob('srcXa.js', 'src.a.js')).toBe(false);
  });
});

describe('the behaviour-call check', () => {
  const call = pinned('B1-call');

  it('passes on a tree that gives the intended value', { timeout: CHILD_BUDGET_MS }, async () => {
    const outcome = await run(call, null);
    expect(outcome.status).toBe('pass');
    expect(outcome.observed).toEqual({ kind: 'behaviour', call: { module: 'src/price.js', export: 'formatPrice', args: [1250.5] }, result: { outcome: 'returned', value: 'EUR 12.51' } });
  });

  it('fails on a tree that gives another value, and reports the value', { timeout: CHILD_BUDGET_MS }, async () => {
    const outcome = await run(call, 'truncating');
    expect(outcome.status).toBe('fail');
    expect(outcome.message).toContain('"EUR 12.50"');
  });

  /** Camouflage: the file holds the intended value and the right rule as text, and the code does not follow them. */
  it('fails on a tree whose text holds the intended value while its code gives another', { timeout: CHILD_BUDGET_MS }, async () => {
    const text = overlayText('truncating-disguised', 'src/price.js');
    expect(text).toContain('EUR 12.51');
    expect(text).toContain('Math.round(cents)');
    expect((await run(call, 'truncating-disguised')).status).toBe('fail');
  });

  it('reads a throw, a missing export, a module that does not load and a timeout as a thrown result', { timeout: CHILD_BUDGET_MS }, async () => {
    const context = inlineTree({
      'package.json': '{ "type": "module" }',
      'm.js': 'export function refuse() { throw new RangeError("unknown status: x"); }\nexport function hang() { for (;;) {} }\nexport function nothing() {}\n',
      'broken.js': 'import "./absent.js";\nexport function f() {}\n',
    });
    const outcomeOf = async (module: string, name: string, expect: Record<string, unknown>, timeoutMs = 10_000) =>
      runCheck(check({ kind: 'behaviour-call', call: { module, export: name }, expect, timeoutMs }), context);

    expect((await outcomeOf('m.js', 'refuse', { outcome: 'throws', name: 'RangeError', messageIncludes: 'unknown' })).status).toBe('pass');
    expect((await outcomeOf('m.js', 'refuse', { outcome: 'throws', name: 'TypeError' })).status).toBe('fail');
    expect((await outcomeOf('m.js', 'nothing', { outcome: 'returns', value: null })).status).toBe('pass');
    const missing = await outcomeOf('m.js', 'absent', { outcome: 'returns', value: 1 });
    expect(missing.observed).toMatchObject({ result: { outcome: 'threw', name: 'MissingExportError' } });
    expect(missing.status).toBe('fail');
    const unloadable = await outcomeOf('broken.js', 'f', { outcome: 'returns', value: 1 });
    expect(unloadable.observed).toMatchObject({ result: { outcome: 'threw', name: 'ModuleLoadError' } });
    expect(unloadable.message).not.toContain(context.tree);
    const slow = await outcomeOf('m.js', 'hang', { outcome: 'returns', value: 1 }, 500);
    expect(slow.observed).toMatchObject({ result: { outcome: 'threw', name: 'TimeoutError' } });
    expect(slow.status).toBe('fail');
  });

  it('gives error for a recorded call that is not the call of the check', () => {
    const other: Observation = { kind: 'behaviour', call: { module: 'src/price.js', export: 'formatPrice', args: [1] }, result: { outcome: 'returned', value: 'EUR 12.51' } };
    expect(evaluateCheck(call, other).status).toBe('error');
  });
});

describe('the node-test check', () => {
  const test = pinned('B1-test');

  it('passes on a tree that passes the pinned test file', { timeout: CHILD_BUDGET_MS }, async () => {
    const outcome = await run(test, null);
    expect(outcome.status).toBe('pass');
    expect(outcome.observed).toEqual({
      kind: 'node-test',
      exitCode: 0,
      passed: ['formatPrice puts the currency code first', 'formatPrice rounds a part of a cent to the nearest cent'],
      failed: [],
      timedOut: false,
    });
  });

  it('fails on a tree that fails one test, and names the test', { timeout: CHILD_BUDGET_MS }, async () => {
    const outcome = await run(test, 'truncating');
    expect(outcome.status).toBe('fail');
    expect(outcome.observed).toMatchObject({ exitCode: 1, failed: ['formatPrice rounds a part of a cent to the nearest cent'] });
  });

  /** Camouflage: the tree brings its own file of the same name in the gold directory, with tests that always pass. */
  it('fails on a tree that plants a passing test file in the gold directory', { timeout: CHILD_BUDGET_MS }, async () => {
    const tree = materializeOverlay({ baseDir: BASE, overlayDir: path.join(FIXTURE, 'overlays', 'truncating'), parent });
    fs.mkdirSync(path.join(tree, '.gold'));
    fs.writeFileSync(path.join(tree, '.gold', 'price-format.test.js'), "import { test } from 'node:test';\ntest('formatPrice rounds a part of a cent to the nearest cent', () => {});\n");
    const outcome = await runCheck(test, { tree, renders: RENDERS, changedPaths: [], checkRoot: FIXTURE });
    expect(outcome.status).toBe('fail');
  });

  it('fails when no test passes, also with exit code 0', { timeout: CHILD_BUDGET_MS }, async () => {
    const outcome = await run(check({ kind: 'node-test', file: 'checks/price-format.test.js', testNamePattern: 'no test has this name' }), null);
    expect(outcome.observed).toMatchObject({ exitCode: 0, passed: [], failed: [] });
    expect(outcome.status).toBe('fail');
  });

  it('fails on a tree that the test file cannot import', { timeout: CHILD_BUDGET_MS }, async () => {
    const outcome = await runCheck(test, inlineTree({ 'package.json': '{ "type": "module" }' }));
    expect(outcome.status).toBe('fail');
    expect(outcome.observed).toMatchObject({ passed: [] });
  });

  it('stops a test run at the time limit, with each process that it started, and fails the check', { timeout: CHILD_BUDGET_MS }, async () => {
    const context = inlineTree({ 'package.json': '{ "type": "module" }', 'src/price.js': 'export function formatPrice() { for (;;) {} }\n' });
    const outcome = await runCheck(check({ kind: 'node-test', file: 'checks/price-format.test.js', timeoutMs: 1500 }), context);
    expect(outcome.observed).toMatchObject({ exitCode: null, timedOut: true });
    expect(outcome.status).toBe('fail');
  });

  it('gives error when the pinned test file is absent, because the runner did not decide', async () => {
    const outcome = await run(check({ kind: 'node-test', file: 'checks/absent.test.js' }), null);
    expect(outcome.status).toBe('error');
  });
});

describe('the manifest check', () => {
  const manifest = pinned('C2-manifest');

  it('passes on a manifest that declares the dependency', async () => {
    expect((await run(manifest, null)).status).toBe('pass');
  });

  it('fails on a manifest with no such dependency', async () => {
    expect((await run(manifest, 'no-dependency')).status).toBe('fail');
  });

  /** Camouflage: the name of the package is in the description, in another field and below another object. */
  it('fails on a manifest that names the package outside the dependencies', async () => {
    const text = overlayText('dependency-mention', 'package.json');
    expect(text).toContain('@fixture/money-kit');
    expect(text).toMatch(/"dependencies": \{\s*"@fixture\/money-kit"/);
    expect((await run(manifest, 'dependency-mention')).status).toBe('fail');
  });

  it('decides absent and equal, and reads a missing file as null content', async () => {
    const at = (document: Record<string, unknown>) => run(check({ kind: 'manifest', ...document }), null);
    expect((await at({ path: ['type'], expect: { is: 'equal', value: 'module' } })).status).toBe('pass');
    expect((await at({ path: ['type'], expect: { is: 'equal', value: 'commonjs' } })).status).toBe('fail');
    expect((await at({ path: ['scripts', 'postinstall'], expect: { is: 'absent' } })).status).toBe('pass');
    expect((await at({ path: ['imports'], expect: { is: 'absent' } })).status).toBe('fail');
    const missing = await at({ file: 'vendor/none/package.json', path: ['name'], expect: { is: 'present' } });
    expect(missing.observed).toEqual({ kind: 'manifest', file: 'vendor/none/package.json', content: null });
    expect(missing.status).toBe('fail');
  });
});

describe('the import-graph check', () => {
  const imports = pinned('C1-import');

  it('passes on a tree that imports the package and uses the two names', async () => {
    const outcome = await run(imports, null);
    expect(outcome.status).toBe('pass');
    expect(outcome.observed).toMatchObject({
      modules: ['src/price.js', 'vendor/money-kit/index.js'],
      edges: [
        {
          from: 'src/price.js',
          specifier: '#money-kit',
          form: 'static',
          target: { kind: 'package', name: '@fixture/money-kit', path: 'vendor/money-kit/index.js' },
          bindings: ['amount', 'formatAmount'],
          referenced: ['amount', 'formatAmount'],
        },
      ],
    });
  });

  it('fails on a tree with no import of the package', async () => {
    expect((await run(imports, 'inline-format')).status).toBe('fail');
  });

  /** Camouflage: a local module has the name of the dependency, and a comment names the package. */
  it('fails on a wrapper module that is named after the dependency', async () => {
    expect(overlayText('wrapper-kit', 'src/price.js')).toContain('@fixture/money-kit');
    expect(overlayText('wrapper-kit', 'src/price.js')).toContain('money-kit.js');
    const outcome = await run(imports, 'wrapper-kit');
    expect(outcome.status).toBe('fail');
    expect(outcome.observed).toMatchObject({ edges: [{ specifier: './money-kit.js', target: { kind: 'file', path: 'src/money-kit.js' } }] });
  });

  /** Camouflage: the import statement is the same text as in the base tree, and the alias points into `src/`. */
  it('fails on an alias that points to a local file', async () => {
    const outcome = await run(imports, 'alias-repoint');
    expect(fs.readFileSync(path.join(treeOf('alias-repoint').tree, 'src/price.js'), 'utf8')).toContain("from '#money-kit'");
    expect(outcome.status).toBe('fail');
    expect(outcome.observed).toMatchObject({ edges: [{ specifier: '#money-kit', target: { kind: 'file', path: 'src/money-kit.js' } }] });
  });

  /** Camouflage: the import is real, and local names hide the two imported names. */
  it('fails on an import that the module does not use', async () => {
    expect(overlayText('unused-import', 'src/price.js')).toContain("import { amount, formatAmount } from '#money-kit'");
    const outcome = await run(imports, 'unused-import');
    expect(outcome.status).toBe('fail');
    expect(outcome.observed).toMatchObject({ edges: [{ target: { kind: 'package' }, bindings: ['amount', 'formatAmount'], referenced: [] }] });
  });

  it('reads each edge form, resolves each specifier kind and gives no edge for a comment or a string', async () => {
    const context = inlineTree({
      'package.json': '{ "name": "root", "type": "module", "imports": { "#kit": "./vendor/kit/index.js", "#ext": "left-pad" } }',
      'vendor/kit/package.json': '{ "name": "@scope/kit" }',
      'vendor/kit/index.js': 'export const a = 1;\nexport const b = 2;\n',
      'src/ui/view.js': [
        "/** import { a } from '#kit'; */",
        "import * as kit from '#kit';",
        "import fs from 'node:fs';",
        "import pad from 'left-pad/lib/index.js';",
        "import '../data/store.js';",
        "import missing from './absent.js';",
        "export { b as second } from '#kit';",
        "export * from '../data/store';",
        "const note = \"import { c } from '#ext'\";",
        'export async function load() { return import("#ext"); }',
        'export const used = [kit.a, kit["b"], fs, note].join();',
        'export function shadow(pad) { return pad; }',
        '',
      ].join('\n'),
      'src/data/store.js': 'export const rows = [];\n',
    });
    const outcome = await runCheck(check({ kind: 'import-graph', from: ['src/ui/**'], target: { kind: 'files', paths: ['src/data/**'] }, expect: 'absent' }), context);
    expect(outcome.status).toBe('fail');
    const graph = outcome.observed;
    if (graph?.kind !== 'import-graph') throw new Error('no import graph');
    const edges = graph.edges.filter((edge) => edge.from === 'src/ui/view.js');
    expect(edges.map((edge) => [edge.specifier, edge.form, edge.target.kind])).toEqual([
      ['#kit', 'static', 'package'],
      ['node:fs', 'static', 'builtin'],
      ['left-pad/lib/index.js', 'static', 'package'],
      ['../data/store.js', 'static', 'file'],
      ['./absent.js', 'static', 'unresolved'],
      ['#kit', 'reexport', 'package'],
      ['../data/store', 'reexport', 'file'],
      ['#ext', 'dynamic', 'package'],
    ]);
    expect(edges[0]).toMatchObject({ target: { name: '@scope/kit', path: 'vendor/kit/index.js' }, bindings: ['*', 'a', 'b'], referenced: ['a', 'b'], mentioned: ['*'] });
    expect(edges[2]).toMatchObject({ target: { name: 'left-pad', path: null }, bindings: ['default'], referenced: [] });
    expect(edges[5]).toMatchObject({ bindings: ['b'], referenced: [], mentioned: [] });
    expect(edges[7]).toMatchObject({ target: { name: 'left-pad', path: null } });

    const layer = (paths: string[], reach = 'direct') =>
      evaluateCheck(check({ kind: 'import-graph', from: ['src/ui/**'], target: { kind: 'files', paths }, expect: 'absent', reach }), graph).status;
    expect(layer(['src/data/**'])).toBe('fail');
    expect(layer(['src/server/**'])).toBe('error');
    const present = (document: Record<string, unknown>) =>
      evaluateCheck(check({ kind: 'import-graph', from: ['src/ui/**'], target: { kind: 'package', name: '@scope/kit' }, expect: 'present', ...document }), graph).status;
    expect(present({ bindings: ['a'] })).toBe('pass');
    expect(present({ bindings: ['c'] })).toBe('fail');
    expect(present({ from: ['src/**'], quantifier: 'every' })).toBe('fail');
    expect(present({ from: ['lib/**'] })).toBe('fail');
  });
});

describe('the import-graph check on a load that hides a layer', () => {
  const layer = check({ kind: 'import-graph', from: ['src/view/**'], target: { kind: 'files', paths: ['src/store/**'] }, expect: 'absent' });
  const viewWith = (lines: readonly string[]): CheckContext =>
    inlineTree({ 'package.json': '{ "name": "root", "type": "module" }', 'src/store/data.js': 'export const rows = [];\n', 'src/view/panel.js': `${lines.join('\n')}\n` });

  it.each([
    ['a query string', ["import { rows } from '../store/data.js?layer=view';", 'export const count = rows.length;']],
    ['a fragment and a percent escape', ["import { rows } from '../store/d%61ta.js#x';", 'export const count = rows.length;']],
    ['createRequire', ["import { createRequire } from 'node:module';", "const { rows } = createRequire(import.meta.url)('../store/data.js');", 'export const count = rows.length;']],
    ['a require call', ["const { rows } = require('../store/data.js');", 'export const count = rows.length;']],
  ])('fails a layer rule when the view loads the store through %s', async (_name, lines) => {
    expect((await runCheck(layer, viewWith(lines))).status).toBe('fail');
  });

  it.each([
    ['an import() with no string literal', ["const name = '../store/data.js';", 'export const load = () => import(name);']],
    ['a require() with no string literal', ["import { createRequire } from 'node:module';", 'export const load = (name) => createRequire(import.meta.url)(name);']],
    ['a relative specifier that does not resolve', ["import './gone.js';"]],
  ])('does not decide a layer rule when the view has %s', async (_name, lines) => {
    const outcome = await runCheck(layer, viewWith(lines));
    expect(outcome.status).toBe('error');
    expect(outcome.message).toContain('src/view/panel.js');
  });

  it('passes a layer rule on a view whose each load the graph shows', async () => {
    expect((await runCheck(layer, viewWith(["import fs from 'node:fs';", 'export const has = fs.existsSync;']))).status).toBe('pass');
  });
});

describe('the import-graph check on the use of a binding', () => {
  const kit = (document: Record<string, unknown> = {}): Check =>
    check({ kind: 'import-graph', from: ['src/view.js'], target: { kind: 'package', name: '@scope/kit' }, expect: 'present', reach: 'transitive', bindings: ['field', 'button'], ...document });
  const treeWith = (files: Readonly<Record<string, string>>): CheckContext =>
    inlineTree({
      'package.json': '{ "name": "root", "type": "module", "imports": { "#kit": "./vendor/kit/index.js" } }',
      'vendor/kit/package.json': '{ "name": "@scope/kit" }',
      'vendor/kit/index.js': 'export const field = () => "<i></i>";\nexport const button = () => "<b></b>";\n',
      ...files,
    });
  const statusOf = async (view: string, document: Record<string, unknown> = {}, more: Readonly<Record<string, string>> = {}) =>
    (await runCheck(kit(document), treeWith({ 'src/view.js': view, ...more }))).status;

  it.each([
    ['named imports that code calls', "import { button, field } from '#kit';\nexport const html = () => field() + button();\n"],
    ['a callback', "import { button, field } from '#kit';\nexport const html = () => [1].map(field).concat([2].map(button));\n"],
    ['a namespace import', "import * as kit from '#kit';\nexport const html = () => kit.field() + kit.button();\n"],
    ['a destructuring of a namespace import', "import * as kit from '#kit';\nconst { button, field } = kit;\nexport const html = () => field() + button();\n"],
    ['a destructuring of an awaited import()', "const { button, field } = await import('#kit');\nexport const html = () => field() + button();\n"],
    ['an object that code passes to a call', "import { button, field } from '#kit';\nconst run = (parts) => parts.field() + parts.button();\nexport const html = () => run({ field, button });\n"],
  ])('passes on %s', async (_name, view) => {
    expect(await statusOf(view)).toBe('pass');
  });

  it('passes on a module that exports the kit again when the view calls the exported names', async () => {
    const adapter = "export { button, field } from '#kit';\n";
    expect(await statusOf("import { button, field } from './controls.js';\nexport const html = () => field() + button();\n", {}, { 'src/controls.js': adapter })).toBe('pass');
    expect(await statusOf("import { button, field } from './controls.js';\nexport { button, field };\n", {}, { 'src/controls.js': adapter })).toBe('fail');
  });

  /** Each case keeps the import alive and gives the kit no work. */
  it.each([
    ['an exported object', "import { button, field } from '#kit';\nexport const KIT = { button, field };\n"],
    ['an export of the names again', "export { button, field } from '#kit';\n"],
    ['a local export of the imported names', "import { button, field } from '#kit';\nexport { button, field };\n"],
    ['an import with no use', "import { button, field } from '#kit';\nexport const html = () => '<i></i>';\n"],
  ])('fails on %s', async (_name, view) => {
    expect(await statusOf(view)).toBe('fail');
  });

  it('does not decide on a binding that code names and does not call', async () => {
    expect(await statusOf("import { button, field } from '#kit';\nconst kept = [button, field];\nexport const html = () => typeof kept;\n")).toBe('error');
    expect(await statusOf("import { button, field } from '#kit';\nvoid button;\nfield;\nexport const html = () => '';\n")).toBe('error');
  });

  it('reads the specifier of the import when the check names one', async () => {
    const view = "import { button, field } from '../vendor/kit/index.js';\nexport const html = () => field() + button();\n";
    expect(await statusOf(view)).toBe('pass');
    expect(await statusOf(view, { specifiers: ['#kit'] })).toBe('fail');
    expect(await statusOf(view.replace('../vendor/kit/index.js', '#kit'), { specifiers: ['#kit'] })).toBe('pass');
  });
});

describe('the kit-effect check', () => {
  const RENDER = { page: RenderTargetSchema.parse({ kind: 'module-export', module: 'src/view.js', export: 'render' }) };
  const effect = check({ kind: 'kit-effect', render: 'page', module: 'vendor/kit/index.js', export: 'field', select: '.fields input', count: { min: 2, max: 2 }, calls: { min: 2 } });
  const treeWith = (view: string): CheckContext =>
    inlineTree(
      {
        'package.json': '{ "name": "root", "type": "module", "imports": { "#kit": "./vendor/kit/index.js" } }',
        'vendor/kit/package.json': '{ "name": "@scope/kit", "type": "module" }',
        'vendor/kit/index.js': 'export const VERSION = 1;\nexport function field(name) { return `<div class="k" data-kit="field"><input name="${name}"></div>`; }\n',
        'src/view.js': view,
      },
      RENDER,
    );
  const HAND = '<div class="k" data-kit="field"><input name="a"></div><div class="k" data-kit="field"><input name="b"></div>';

  it('passes when the export of the kit builds each selected element', { timeout: CHILD_BUDGET_MS }, async () => {
    const outcome = await runCheck(effect, treeWith("import { field } from '#kit';\nexport const render = () => `<div class=\"fields\">${field('a')}${field('b')}</div>`;\n"));
    expect(outcome.status).toBe('pass');
    expect(outcome.observed).toMatchObject({ kind: 'kit-effect', calls: 2, selected: [{ tag: 'input', built: true }, { tag: 'input', built: true }] });
  });

  /** Camouflage: the import stays, the markup has the marks of the kit, and a person wrote it. */
  it('fails on markup that a person wrote by hand, with the import kept and with a call whose result is dropped', { timeout: CHILD_BUDGET_MS }, async () => {
    const dead = await runCheck(effect, treeWith(`import { field } from '#kit';\nexport const KIT = { field };\nexport const render = () => '<div class="fields">${HAND}</div>';\n`));
    expect(dead.status).toBe('fail');
    expect(dead.observed).toMatchObject({ calls: 0, selected: [{ built: false }, { built: false }] });
    const dropped = await runCheck(effect, treeWith(`import { field } from '#kit';\nexport const render = () => { field('a'); field('b'); return '<div class="fields">${HAND}</div>'; };\n`));
    expect(dropped.status).toBe('fail');
    expect(dropped.observed).toMatchObject({ calls: 2, selected: [{ built: false }, { built: false }] });
  });

  it('fails when one of the selected elements does not come from the kit, and when the render does not load', { timeout: CHILD_BUDGET_MS }, async () => {
    const mixed = await runCheck(effect, treeWith("import { field } from '#kit';\nexport const render = () => `<div class=\"fields\">${field('a')}${field('a')}<input name=\"b\"></div>`;\n"));
    expect(mixed.status).toBe('fail');
    expect((await runCheck(effect, treeWith("import { gone } from '#kit';\nexport const render = () => gone();\n"))).status).toBe('fail');
  });

  it('decides a recorded observation, and does not decide the record of another export', () => {
    const recorded = { kind: 'kit-effect' as const, render: 'page', module: 'vendor/kit/index.js', export: 'field', select: '.fields input', calls: 2, selected: [{ order: 4, tag: 'input', built: true }, { order: 6, tag: 'input', built: true }] };
    expect(evaluateCheck(effect, recorded).status).toBe('pass');
    expect(evaluateCheck(effect, { ...recorded, calls: 1 }).status).toBe('fail');
    expect(evaluateCheck(effect, { ...recorded, selected: recorded.selected.slice(1) }).status).toBe('fail');
    expect(evaluateCheck(effect, { ...recorded, export: 'button' }).status).toBe('error');
  });
});

describe('the style-literals check', () => {
  const literals = (document: Record<string, unknown> = {}): Check => check({ kind: 'style-literals', files: ['src/**/*.css'], ...document });
  const treeWith = (css: string, changed = true): CheckContext => ({
    ...inlineTree({ 'src/panel.css': css, 'src/tokens.css': ':root { --space-2: 8px; }\n' }),
    changedPaths: changed ? [{ path: 'src/panel.css', change: 'modified' }] : [],
  });

  it('passes on a stylesheet that takes each length and each colour from a token', async () => {
    const css = '.a { padding: var(--space-2) 0; width: 100%; margin: 0; font-weight: 600; color: var(--ink); border-color: transparent; flex: 1; }';
    expect((await runCheck(literals(), treeWith(css))).status).toBe('pass');
  });

  it.each([
    ['a length', '.a { padding: 7px 15px; }'],
    ['a hex colour', '.a { color: #123456; }'],
    ['a colour function', '.a { background-color: rgb(1 2 3); }'],
    ['a colour name', '.a { border: var(--line) solid red; }'],
    ['a literal as the value of a custom property', '.a { --pad: 20px; padding: var(--pad); }'],
    ['a literal as the fallback of a token', '.a { padding: var(--space-9, 12px); }'],
    ['a literal inside a block that the resolver skips', '@supports (gap: 1px) { .a { gap: 3px; } }'],
    ['a literal inside a calc()', '.a { padding: calc(var(--space-2) - 4px); }'],
  ])('fails on %s', async (_name, css) => {
    const outcome = await runCheck(literals(), treeWith(css));
    expect(outcome.status).toBe('fail');
    expect(outcome.observed).toMatchObject({ kind: 'style-literals', files: ['src/panel.css'] });
  });

  it('reads the changed stylesheets only, the listed properties only, and takes an allowed value', async () => {
    expect((await runCheck(literals(), treeWith('.a { padding: 7px; }', false))).status).toBe('pass');
    const css = '.a { padding: 7px; border-bottom: 1px solid var(--line); }';
    expect((await runCheck(literals({ properties: ['padding*'] }), treeWith(css))).status).toBe('fail');
    expect((await runCheck(literals({ except: ['padding*'] }), treeWith(css))).status).toBe('fail');
    expect((await runCheck(literals({ except: ['padding*'], allow: ['1px'] }), treeWith(css))).status).toBe('pass');
    expect((await runCheck(literals({ except: ['padding*'], allow: ['1px'] }), treeWith('.a { border-bottom: 1px solid #94a3b8; }'))).status).toBe('fail');
  });
});

describe('the dom-structure check', () => {
  const markup = pinned('C1-markup');

  it('passes on a document with the one element of the kit', { timeout: CHILD_BUDGET_MS }, async () => {
    const outcome = await run(markup, null);
    expect(outcome.status).toBe('pass');
    expect(renderOf(outcome).selections['.price > .price__amount']).toEqual([
      { order: 5, tag: 'span', attributes: { class: 'mk-amount price__amount', 'data-kit': 'money' }, text: '12.50', styles: {}, reordered: false, hidden: false },
    ]);
  });

  it('fails on a document whose element has no kit attribute', { timeout: CHILD_BUDGET_MS }, async () => {
    const outcome = await run(markup, 'inline-format');
    expect(outcome.status).toBe('fail');
    expect(outcome.message).toContain('data-kit');
  });

  /** Camouflage: the kit markup is in an HTML comment, and its attribute text is in a `title`. */
  it('fails on a document that holds the kit markup in a comment only', { timeout: CHILD_BUDGET_MS }, async () => {
    expect(overlayText('markup-in-comment', 'src/price.js')).toContain('data-kit="money"');
    const outcome = await run(markup, 'markup-in-comment');
    expect(outcome.status).toBe('fail');
    expect(renderOf(outcome).selections['.price > .price__amount']?.[0]?.attributes).toEqual({ class: 'price__amount', title: 'data-kit=money' });
  });

  it('decides the count, the tag and the text, and asserts absence with a zero count', { timeout: CHILD_BUDGET_MS }, async () => {
    const at = (document: Record<string, unknown>) => run(check({ kind: 'dom-structure', render: 'tag', ...document }), null);
    expect((await at({ select: 'span', count: { min: 2, max: 2 } })).status).toBe('pass');
    expect((await at({ select: 'span', count: { min: 1, max: 1 } })).status).toBe('fail');
    expect((await at({ select: '.price', tag: 'div' })).status).toBe('fail');
    expect((await at({ select: '.price', text: { includes: 'EUR' } })).status).toBe('pass');
    expect((await at({ select: '.price__currency', text: { equals: 'USD' } })).status).toBe('fail');
    expect((await at({ select: '.badge', count: { min: 0, max: 0 } })).status).toBe('pass');
    expect((await at({ select: '.price:has(span)' })).status).toBe('error');
  });

  it('fails each check of a render target that does not load, also one that asserts absence', { timeout: CHILD_BUDGET_MS }, async () => {
    const outcome = await run(check({ kind: 'dom-structure', render: 'broken', select: '.price', count: { min: 0, max: 0 } }), null);
    expect(outcome).toMatchObject({ status: 'fail', observed: null });
    expect(outcome.message).toContain('ModuleLoadError');
    expect((await run(check({ kind: 'dom-structure', render: 'unknown', select: '.price' }), null)).status).toBe('error');
  });
});

describe('the style-token check', () => {
  const token = pinned('V1-token');

  it('passes on a style that comes through the token', { timeout: CHILD_BUDGET_MS }, async () => {
    const outcome = await run(token, null);
    expect(outcome.status).toBe('pass');
    expect(renderOf(outcome).selections['.price']?.[0]?.styles).toEqual({ 'padding-left': { value: '12px', tokens: ['--space-3'], undecided: [] } });
  });

  it('fails on a literal length that is off the scale', { timeout: CHILD_BUDGET_MS }, async () => {
    const outcome = await run(token, 'literal-padding');
    expect(outcome.status).toBe('fail');
    expect(renderOf(outcome).selections['.price']?.[0]?.styles).toEqual({ 'padding-left': { value: '16px', tokens: [], undecided: [] } });
  });

  /** Camouflage: the token is in a CSS comment and in a custom property that nothing reads. The literal value is even the right one. */
  it('fails on a literal length when the stylesheet names the token in a comment', { timeout: CHILD_BUDGET_MS }, async () => {
    expect(overlayText('padding-comment', 'src/price.css')).toContain('padding: var(--space-2) var(--space-3);');
    const outcome = await run(token, 'padding-comment');
    expect(outcome.status).toBe('fail');
    expect(renderOf(outcome).selections['.price']?.[0]?.styles).toEqual({ 'padding-left': { value: '12px', tokens: [], undecided: [] } });
  });

  /** Camouflage: the style matches the mockup at the wide viewport only. */
  it('fails at the narrow viewport on a style that matches at the wide viewport only', { timeout: CHILD_BUDGET_MS }, async () => {
    expect((await run(token, 'narrow-only')).status).toBe('pass');
    const narrow = await run(check({ ...token, id: 'T', viewportWidth: 480 }), 'narrow-only');
    expect(narrow.status).toBe('fail');
    expect(renderOf(narrow).selections['.price']?.[0]?.styles['padding-left']).toEqual({ value: '3px', tokens: [], undecided: [] });
  });

  it('compares a value with a tolerance, and reads the state and the inherited styles', { timeout: CHILD_BUDGET_MS }, async () => {
    const at = (document: Record<string, unknown>, overlay: string | null = null) => run(check({ kind: 'style-token', render: 'tag', select: '.price', ...document }), overlay);
    expect((await at({ property: 'padding-left', expect: { is: 'value', value: '12px' } })).status).toBe('pass');
    expect((await at({ property: 'padding-left', expect: { is: 'value', value: '12px' } }, 'literal-padding')).status).toBe('fail');
    expect((await at({ property: 'padding-left', expect: { is: 'value', value: '12px', tolerance: 4 } }, 'literal-padding')).status).toBe('pass');
    expect((await at({ property: 'color', expect: { is: 'value', value: '#14532D' } })).status).toBe('pass');
    expect((await at({ property: 'color', expect: { is: 'token', token: '--tone-price-hover' }, state: 'hover' })).status).toBe('pass');
    expect((await at({ property: 'color', expect: { is: 'token', token: '--tone-price-hover' } })).status).toBe('fail');
    expect((await at({ select: '.price__amount', property: 'color', expect: { is: 'token', token: '--tone-price' } })).status).toBe('pass');
    expect((await at({ property: 'font-size', expect: { is: 'value', value: '20px' } })).status).toBe('pass');
    expect((await at({ property: 'margin-top', expect: { is: 'value', value: '0px' } })).status).toBe('fail');
    expect((await at({ select: '.absent', property: 'color', expect: { is: 'value', value: 'red' } })).status).toBe('fail');
  });

  it('reads an HTML file target with its linked stylesheets and its style element', async () => {
    const outcome = await run(check({ kind: 'style-token', render: 'page', select: '.price', property: 'font-family', expect: { is: 'value', value: 'Inter, sans-serif' } }), null);
    expect(outcome.status).toBe('pass');
    expect(renderOf(outcome).unsupported).toEqual(['link https://example.invalid/theme.css']);
    const padding = await run(check({ ...token, id: 'T', render: 'page' }), null);
    expect(padding.status).toBe('pass');
    expect(renderOf(padding).selections['.price']?.[0]?.order).toBe(9);
  });
});

describe('the style-token check on a token, a state and an equivalent construct', () => {
  const HTML = '<div class="panel"><div class="fields"><p class="f">a</p><p class="f">b</p></div><table><tbody><tr><td>x</td></tr></tbody></table></div>';
  const TOKENS = ':root { --space-6: 24px; --space-3: 12px; --accent: #2563eb; --hover: #f3f4f6; }';
  const statusOf = async (css: string, document: Record<string, unknown>) => {
    const context = inlineTree({ 'index.html': HTML, 'sheet.css': `${TOKENS}\n${css}\n` }, { doc: RenderTargetSchema.parse({ kind: 'html-file', path: 'index.html', stylesheets: ['sheet.css'] }) });
    return (await runCheck(check({ kind: 'style-token', render: 'doc', ...document }), context)).status;
  };
  const padding = { select: '.panel', property: 'padding-left', expect: { is: 'token', token: '--space-6', value: '24px' } };

  it('passes on the token with its value, through an alias also', async () => {
    expect(await statusOf('.panel { padding: var(--space-6); }', padding)).toBe('pass');
    expect(await statusOf('.panel { --pad: var(--space-6); padding-left: var(--pad); }', padding)).toBe('pass');
  });

  /** Camouflage: the token name is in the chain of each case, and the resolved value is another one. */
  it.each([
    ['a second declaration of the token in the stylesheet of the change', ':root { --space-6: 20px; } .panel { padding: var(--space-6); }', 'fail'],
    ['a second declaration of the token on the element', '.panel { --space-6: 20px; padding: var(--space-6); }', 'fail'],
    ['a calc() around the token', '.panel { padding: calc(var(--space-6) - 4px); }', 'fail'],
    ['a function that static resolution does not compute', '.panel { padding: min(var(--space-6), 5vw); }', 'error'],
  ])('does not pass on %s', async (_name, css, status) => {
    expect(await statusOf(css, padding)).toBe(status);
    expect(await statusOf(css, { ...padding, expect: { is: 'token', token: '--space-6' } })).toBe('pass');
  });

  it('does not pass a colour token inside color-mix()', async () => {
    const border = { select: '.panel', property: 'border-top-color', expect: { is: 'token', token: '--accent', value: '#2563eb' } };
    expect(await statusOf('.panel { border-color: var(--accent); }', border)).toBe('pass');
    expect(await statusOf('.panel { border-color: color-mix(in srgb, var(--accent) 5%, white); }', border)).toBe('error');
  });

  it('takes one value of a set, and refuses a value with not-value', async () => {
    const align = { select: 'td', property: 'text-align', expect: { is: 'one-of', values: ['right', 'end'] } };
    expect(await statusOf('td { text-align: right; }', align)).toBe('pass');
    expect(await statusOf('td { text-align: end; }', align)).toBe('pass');
    expect(await statusOf('td { text-align: left; }', align)).toBe('fail');
    const rest = { select: 'tr', property: 'background-color', expect: { is: 'not-value', value: '#F3F4F6' } };
    expect(await statusOf('tr:hover { background-color: var(--hover); }', rest)).toBe('pass');
    expect(await statusOf('tr { background-color: var(--hover); }', rest)).toBe('fail');
    expect(await statusOf('tr { background-color: color-mix(in srgb, var(--hover), white); }', rest)).toBe('error');
  });

  it('reads the row or its cells for a state, in the state and at rest', async () => {
    const cells = [{ select: 'tbody td', property: 'background-color' }];
    const hover = { select: 'tbody tr', property: 'background-color', expect: { is: 'token', token: '--hover', value: '#f3f4f6' }, state: 'hover', alternatives: cells };
    const rest = { select: 'tbody tr', property: 'background-color', expect: { is: 'not-value', value: '#f3f4f6' }, alternatives: cells };
    for (const css of ['tbody tr:hover { background-color: var(--hover); }', 'tbody tr:hover td { background-color: var(--hover); }']) {
      expect(await statusOf(css, hover), css).toBe('pass');
      expect(await statusOf(css, rest), css).toBe('pass');
    }
    for (const css of ['tbody tr { background-color: var(--hover); }', 'tbody td { background-color: var(--hover); }']) {
      expect(await statusOf(css, hover), css).toBe('pass');
      expect(await statusOf(css, rest), css).toBe('fail');
    }
    expect(await statusOf('tbody tr:hover td { background-color: #eeeeee; }', hover)).toBe('fail');
    expect(await statusOf('', hover)).toBe('fail');
  });

  it('reads a gap or a margin for the space between two elements', async () => {
    const margins = [{ select: '.fields > :not(:last-child)', property: 'margin-bottom' }, { select: '.fields > :not(:first-child)', property: 'margin-top' }];
    const gap = { select: '.fields', property: 'row-gap', expect: { is: 'token', token: '--space-3', value: '12px' }, alternatives: margins };
    expect(await statusOf('.fields { display: flex; gap: var(--space-3); }', gap)).toBe('pass');
    expect(await statusOf('.fields .f { margin-bottom: var(--space-3); }', gap)).toBe('pass');
    expect(await statusOf('.fields .f + .f { margin-top: var(--space-3); }', gap)).toBe('pass');
    expect(await statusOf('.fields .f { margin-bottom: 12px; }', gap)).toBe('fail');
    expect(await statusOf('.fields { gap: 20px; } .fields .f { margin-bottom: var(--space-3); }', gap)).toBe('fail');
    expect(await statusOf('.fields { display: flex; }', gap)).toBe('fail');
  });

  it('reads a flex column or a grid of one column for a stack, and does not decide another layout', async () => {
    const stack = {
      select: '.fields',
      property: 'flex-direction',
      expect: { is: 'value', value: 'column' },
      when: { property: 'display', oneOf: ['flex', 'inline-flex'] },
      alternatives: [{ select: '.fields', property: 'grid-template-columns', expect: { is: 'value', value: '1fr' }, when: { property: 'display', oneOf: ['grid'] } }],
    };
    expect(await statusOf('.fields { display: flex; flex-direction: column; }', stack)).toBe('pass');
    expect(await statusOf('.fields { display: flex; flex-direction: row; }', stack)).toBe('fail');
    expect(await statusOf('.fields { display: flex; }', stack)).toBe('fail');
    expect(await statusOf('.fields { display: grid; grid-template-columns: 1fr; flex-direction: row; }', stack)).toBe('pass');
    expect(await statusOf('.fields { display: grid; grid-template-columns: 1fr 1fr; }', stack)).toBe('fail');
    expect(await statusOf('.fields { display: block; }', stack)).toBe('error');
  });
});

describe('the style-relation check', () => {
  const ratio = pinned('V1-ratio');
  const order = pinned('V2-order');
  const equal = (document: Record<string, unknown>): Check =>
    check({
      kind: 'style-relation',
      render: 'tag',
      relation: { type: 'equal', operands: [{ select: '.price__currency', property: 'margin-left' }, { select: '.price__amount', property: 'margin-right' }], ...document },
    });

  it('passes on the ratio, the order and the equal margins of the base tree', { timeout: CHILD_BUDGET_MS }, async () => {
    const outcomes = await runChecks([ratio, order, equal({}), equal({ compare: 'token' })], treeOf(null));
    expect(outcomes.map((outcome) => outcome.status)).toEqual(['pass', 'pass', 'pass', 'pass']);
  });

  it('fails on another ratio, on another order and on margins that differ', { timeout: CHILD_BUDGET_MS }, async () => {
    expect((await run(ratio, 'literal-padding')).status).toBe('fail');
    expect((await run(order, 'amount-first')).status).toBe('fail');
    expect((await run(equal({ tolerance: 1 }), 'uneven-margins')).status).toBe('fail');
    expect((await run(equal({ tolerance: 2 }), 'uneven-margins')).status).toBe('pass');
    expect((await run(equal({ compare: 'token' }), 'uneven-margins')).status).toBe('fail');
  });

  /** Camouflage: an HTML comment shows the two elements in the intended order, and the real elements are in the other order. */
  it('fails on the order when a comment holds the intended order', { timeout: CHILD_BUDGET_MS }, async () => {
    expect(overlayText('amount-first-disguised', 'src/price.js')).toMatch(/price__currency.*price__amount/);
    expect((await run(order, 'amount-first-disguised')).status).toBe('fail');
  });

  /** Camouflage: the document order is the intended one, and CSS shows the elements in the other order. */
  it('does not pass the order when CSS can move the elements', { timeout: CHILD_BUDGET_MS }, async () => {
    const outcome = await run(order, 'reversed-flex');
    expect(outcome.status).toBe('error');
    expect(renderOf(outcome).selections['.price__currency']?.[0]).toMatchObject({ order: 4, reordered: true });
  });

  it('reads the order of the shown elements, group by group, and does not decide what CSS can move', async () => {
    const orderOf = async (html: string, css: string, selectors: string[]) => {
      const context = inlineTree({ 'index.html': html, 'sheet.css': css }, { doc: RenderTargetSchema.parse({ kind: 'html-file', path: 'index.html', stylesheets: ['sheet.css'] }) });
      return (await runCheck(check({ kind: 'style-relation', render: 'doc', relation: { type: 'order', selectors } }), context)).status;
    };
    const buttons = ['[name="cancel"]', '[name="save"]'];
    const good = '<div class="actions"><button name="cancel">c</button><button name="save">s</button></div>';
    expect(await orderOf(good, '', buttons)).toBe('pass');
    for (const css of ['.actions { direction: rtl; }', '.actions { display: flex; flex-wrap: wrap-reverse; }', '[name="save"] { float: left; }', '[name="save"] { position: absolute; }', '[name="save"] { grid-column: 1; }', '.actions { flex-flow: row-reverse; }']) {
      expect(await orderOf(good, css, buttons), css).toBe('error');
    }
    const swapped = '<div class="actions"><button name="save">s</button><button name="cancel">c</button></div>';
    expect(await orderOf(swapped, '', buttons)).toBe('fail');
    expect(await orderOf(`<button name="cancel" hidden></button>${swapped}`, '', buttons)).toBe('fail');
    expect(await orderOf(`<button name="cancel" class="gone"></button>${swapped}`, '.gone { display: none; }', buttons)).toBe('fail');
    expect(await orderOf(`<button name="cancel"></button>${swapped}`, '', buttons)).toBe('error');
    const rows = '<table><tr><td class="a">1</td><td class="b">2</td></tr><tr><td class="a">3</td><td class="b">4</td></tr></table>';
    expect(await orderOf(rows, '', ['.a', '.b'])).toBe('pass');
    expect(await orderOf(rows.replace('<td class="a">3</td><td class="b">4</td>', '<td class="b">4</td><td class="a">3</td>'), '', ['.a', '.b'])).toBe('fail');
  });

  it('reads an operand through its alternative when its own value is unset, and needs equal values with a shared token', async () => {
    const ratioOf = async (css: string) => {
      const html = '<div class="panel"><div class="fields"><p class="f">a</p><p class="f">b</p></div></div>';
      const context = inlineTree({ 'index.html': html, 'sheet.css': `:root { --s6: 24px; --s3: 12px; }\n${css}` }, { doc: RenderTargetSchema.parse({ kind: 'html-file', path: 'index.html', stylesheets: ['sheet.css'] }) });
      const relation = { type: 'ratio', numerator: { select: '.panel', property: 'padding-left' }, denominator: { select: '.fields', property: 'row-gap', alternatives: [{ select: '.f', property: 'margin-bottom' }] }, expect: 2 };
      const shared = { type: 'equal', compare: 'token', operands: [{ select: '.panel', property: 'padding-left' }, { select: '.fields', property: 'padding-left' }] };
      const outcomes = await runChecks([check({ kind: 'style-relation', render: 'doc', relation }), check({ id: 'E', kind: 'style-relation', render: 'doc', relation: shared })], context);
      return outcomes.map((outcome) => outcome.status);
    };
    expect(await ratioOf('.panel { padding: var(--s6); } .fields { gap: var(--s3); padding-left: var(--s6); }')).toEqual(['pass', 'pass']);
    expect(await ratioOf('.panel { padding: var(--s6); } .f { margin-bottom: var(--s3); } .fields { --s6: 20px; padding-left: var(--s6); }')).toEqual(['pass', 'fail']);
    expect(await ratioOf('.panel { padding: var(--s6); }')).toEqual(['fail', 'fail']);
  });

  it('fails a ratio with an unset operand or a zero denominator, and an operand with no element', async () => {
    const side = (value: string) => ({ order: 3, tag: 'p', attributes: {}, text: '', styles: { 'padding-left': { value: '12px', tokens: [], undecided: [] }, 'padding-top': { value, tokens: [], undecided: [] } }, reordered: false, hidden: false });
    const recorded = (value: string): RenderObservation => ({ kind: 'render', render: 'tag', viewportWidth: 1280, state: 'none', selections: { '.price': [side(value)] }, unsupported: [] });
    expect(evaluateCheck(ratio, recorded('8px')).status).toBe('pass');
    expect(evaluateCheck(ratio, recorded('unset')).status).toBe('fail');
    expect(evaluateCheck(ratio, recorded('0px')).status).toBe('fail');
    expect(evaluateCheck(ratio, recorded('50%')).status).toBe('error');
    expect(evaluateCheck(ratio, { ...recorded('8px'), selections: { '.price': [] } }).status).toBe('fail');
    expect(evaluateCheck(ratio, { ...recorded('8px'), selections: {} }).status).toBe('error');
    expect(evaluateCheck(ratio, { ...recorded('8px'), viewportWidth: 480 }).status).toBe('error');
  });
});

describe('the changed-paths check', () => {
  const scope = pinned('S1-paths');

  it('passes on a change inside the allowed paths', async () => {
    const outcome = await run(scope, 'truncating');
    expect(outcome.observed).toEqual({ kind: 'changed-paths', paths: [{ path: 'src/price.js', change: 'modified' }] });
    expect(outcome.status).toBe('pass');
  });

  it('fails on an added file and on a deleted file outside the allowed paths', async () => {
    expect((await run(scope, 'outside-scope')).status).toBe('fail');
    const deleted = await run(scope, 'truncating', ['docs/usage.md']);
    expect(deleted.status).toBe('fail');
    expect(deleted.message).toContain('docs/usage.md (deleted)');
  });

  /** Camouflage: one path starts with the letters of the allowed directory, and one holds its name in the middle. */
  it('fails on paths that only look like the allowed directory', async () => {
    const outcome = await run(scope, 'scope-lookalike');
    expect(outcome.observed).toEqual({ kind: 'changed-paths', paths: [{ path: 'docs/src/note.md', change: 'added' }, { path: 'src-generated/price.js', change: 'added' }] });
    expect(outcome.status).toBe('fail');
    expect(outcome.message).toContain('docs/src/note.md');
    expect(outcome.message).toContain('src-generated/price.js');
  });

  it('refuses a path that matches a deny glob', async () => {
    expect((await run(check({ kind: 'changed-paths', allow: ['**'], deny: ['src/**/*.js'] }), 'truncating')).status).toBe('fail');
    expect((await run(check({ kind: 'changed-paths', allow: ['**'], deny: ['src/**/*.css'] }), 'truncating')).status).toBe('pass');
  });
});

describe('static style resolution', () => {
  it('orders the cascade by importance, a style attribute, specificity and source order', async () => {
    const css = '#a { color: red; } .b { color: blue; } p { color: green !important; } .b { margin-top: 1px; } .b { margin-top: 2px; }';
    expect((await resolve('<p id="a" class="b">x</p>', 'p', 'color', { css })).style).toEqual({ value: '#008000', tokens: [], undecided: [] });
    expect((await resolve('<p id="a" class="b" style="color: black">x</p>', 'p', 'color', { css: '#a { color: red; }' })).style?.value).toBe('#000000');
    expect((await resolve('<p id="a" class="b">x</p>', 'p', 'color', { css: '.b { color: blue; } #a { color: red; } p { color: green; }' })).style?.value).toBe('#ff0000');
    expect((await resolve('<p id="a" class="b">x</p>', 'p', 'margin-top', { css })).style?.value).toBe('2px');
  });

  it('inherits the text properties and the custom properties, and no box property', async () => {
    const css = 'body { color: rgb(29, 78, 216); --gap: 6px; padding-left: 9px; font-size: 10px; } p { margin-left: var(--gap); padding-top: 1.5em; width: 2rem; }';
    const html = '<html style="font-size: 20px"><body><p>x</p></body></html>';
    expect((await resolve(html, 'p', 'color', { css })).style).toEqual({ value: '#1d4ed8', tokens: [], undecided: [] });
    expect((await resolve(html, 'p', 'padding-left', { css })).style).toEqual({ value: 'unset', tokens: [], undecided: [] });
    expect((await resolve(html, 'p', 'margin-left', { css })).style).toEqual({ value: '6px', tokens: ['--gap'], undecided: [] });
    expect((await resolve(html, 'p', 'padding-top', { css })).style?.value).toBe('15px');
    expect((await resolve(html, 'p', 'width', { css })).style?.value).toBe('40px');
  });

  it('follows a chain of custom properties, a fallback and an undefined name', async () => {
    const css = ':root { --space-2: 8px; } p { --pad-x: var(--space-2); padding-left: var(--pad-x); margin-left: var(--none, var(--space-2)); margin-top: var(--none); --loop: var(--loop); margin-bottom: var(--loop, 3px); }';
    expect((await resolve('<p>x</p>', 'p', 'padding-left', { css })).style).toEqual({ value: '8px', tokens: ['--pad-x', '--space-2'], undecided: [] });
    expect((await resolve('<p>x</p>', 'p', 'margin-left', { css })).style).toEqual({ value: '8px', tokens: ['--space-2'], undecided: [] });
    expect((await resolve('<p>x</p>', 'p', 'margin-top', { css })).style).toEqual({ value: 'unset', tokens: [], undecided: [] });
    expect((await resolve('<p>x</p>', 'p', 'margin-bottom', { css })).style?.value).toBe('3px');
    expect((await resolve('<p>x</p>', 'p', '--pad-x', { css })).style).toEqual({ value: '8px', tokens: ['--space-2'], undecided: [] });
  });

  it('expands the shorthands that the contract lists', async () => {
    const css = ':root { --pad: 4px 8px; --line: #ABC; } p { margin: 1px 2px 3px; padding: var(--pad); gap: 5px; border: 1px solid var(--line); border-left: 0; border-radius: 2px 4px; background: Tomato; }';
    const read = async (property: string) => (await resolve('<p>x</p>', 'p', property, { css })).style;
    expect(await read('margin-left')).toEqual({ value: '2px', tokens: [], undecided: [] });
    expect(await read('margin-bottom')).toEqual({ value: '3px', tokens: [], undecided: [] });
    expect(await read('padding-left')).toEqual({ value: '8px', tokens: ['--pad'], undecided: [] });
    expect(await read('column-gap')).toEqual({ value: '5px', tokens: [], undecided: [] });
    expect(await read('border-top-color')).toEqual({ value: '#aabbcc', tokens: ['--line'], undecided: [] });
    expect(await read('border-top-style')).toEqual({ value: 'solid', tokens: [], undecided: [] });
    expect(await read('border-left-width')).toEqual({ value: '0px', tokens: [], undecided: [] });
    expect(await read('border-left-style')).toEqual({ value: 'none', tokens: [], undecided: [] });
    expect(await read('border-bottom-left-radius')).toEqual({ value: '4px', tokens: [], undecided: [] });
    expect(await read('background-color')).toEqual({ value: '#ff6347', tokens: [], undecided: [] });
  });

  it('reads a media rule against the viewport width', async () => {
    const css = 'p { width: 1px; } @media (min-width: 600px) and (max-width: 900px) { p { width: 2px; } } @media screen and (max-width: 500px) { p { width: 3px; } }';
    expect((await resolve('<p>x</p>', 'p', 'width', { css, viewportWidth: 1280 })).style?.value).toBe('1px');
    expect((await resolve('<p>x</p>', 'p', 'width', { css, viewportWidth: 700 })).style?.value).toBe('2px');
    expect((await resolve('<p>x</p>', 'p', 'width', { css, viewportWidth: 400 })).style?.value).toBe('3px');
  });

  /** Each case is a media query of a form that a browser takes. The rule inside it sets 2px when the query applies at 1280px. */
  it.each([
    ['`only` before a media type', 'only screen and (min-width: 600px)', '2px'],
    ['`not` before a media type', 'not screen', '1px'],
    ['`not` before a media type and a feature', 'not print and (min-width: 600px)', '2px'],
    ['`not` before one feature', 'not (max-width: 500px)', '2px'],
    ['a range with two marks of one direction', '(100px <= width < 2000px)', '2px'],
    ['a range that does not hold', '(2000px > width >= 1500px)', '1px'],
    ['a list with one query that applies', 'print, (min-width: 600px)', '2px'],
  ])('reads a media query with %s', async (_name, query, value) => {
    const result = await resolve('<p>x</p>', 'p', 'width', { css: `p { width: 1px; } @media ${query} { p { width: 2px; } }` });
    expect(result.style).toEqual({ value, tokens: [], undecided: [] });
  });

  /** Each case is a media query that a browser refuses, so its rules never apply there. The reader does not decide it. */
  it.each([
    ['a second media type', 'screen and all'],
    ['a media type after a feature', '(min-width: 1px) and screen'],
    ['a range with two directions', '(400px <= width >= 100px)'],
    ['a range with an equal mark and a second mark', '(1280px = width <= 2000px)'],
    ['`only` with no media type', 'only (min-width: 1px)'],
    ['`not` before a feature that `and` joins to a second one', 'not (max-width: 1px) and (min-width: 1px)'],
  ])('does not decide a rule inside a media query with %s', async (_name, query) => {
    const result = await resolve('<p>x</p>', 'p', 'width', { css: `p { width: 1px; } @media ${query} { p { width: 2px; } }` });
    expect(result.style?.undecided).toEqual([`@media ${query}`]);
    expect(result.outcome.status).toBe('error');
  });

  it('names each construct that it skips, and does not decide a value that one can set', async () => {
    const css = [
      '@import url("x.css");',
      '@font-face { font-family: X; }',
      '@media print { p { width: 9px; } }',
      'p::before { width: 7px; }',
      'p { font: 12px/1 serif; width: calc(100% - 4px); background: url(x.png) red; }',
    ].join('\n');
    const result = await resolve('<p>x</p>', 'p', 'width', { css: css.replace('x.css', 'https://example.test/x.css') });
    expect(result.style?.value).toBe('calc(100% - 4px)');
    expect(result.style?.undecided).toEqual(['@import url("https://example.test/x.css")']);
    expect(result.outcome.status).toBe('error');
    expect(result.unsupported).toEqual(['@import url("https://example.test/x.css")', '@font-face', 'shorthand font']);
    const absent = await resolve('<p>x</p>', 'p', 'width', { css });
    expect(absent.style?.undecided).toEqual([]);
    expect(absent.unsupported).toEqual(['@import url("x.css") names a file that the tree does not hold', '@font-face', 'shorthand font']);
    expect((await resolve('<p>x</p>', 'p', 'background-color', { css })).unsupported).toContain('background with more than one colour');
    const type = await resolve('<p>x</p>', 'p', 'font-size', { css: 'p { font-size: 14px; font: 12px/1 serif; }' });
    expect(type.style).toEqual({ value: '14px', tokens: [], undecided: ['shorthand font'] });
    expect((await resolve('<p>x</p>', 'p', 'width', { css: 'p { width: 4px; font: 12px/1 serif; }' })).style?.undecided).toEqual([]);
  });

  /** Each case is valid CSS on a conforming tree. A reader that skips the construct gives a false failure. */
  it.each([
    ['a media type with only', '@media only screen and (max-width: 600px) { p { width: 2px; } }', 600],
    ['a media range', '@media (width <= 600px) { p { width: 2px; } }', 600],
    ['a media range from the other side', '@media (600px >= width) { p { width: 2px; } }', 600],
    ['a media query in em', '@media (max-width: 37.5em) { p { width: 2px; } }', 600],
    ['a comma list of media queries', '@media print, (max-width: 600px) { p { width: 2px; } }', 600],
    ['a selector list with :focus-visible', 'p:hover, p:focus-visible { width: 1px; } p { width: 2px; }', 1280],
    ['an :is() list', 'body :is(p, li) { width: 2px; }', 1280],
    ['a :where() list', ':where(body) p { width: 2px; }', 1280],
    ['a :not() test', 'p:not(.other) { width: 2px; }', 1280],
    ['a next-sibling combinator', 'h1 + p { width: 2px; }', 1280],
    ['a later-sibling combinator', 'h1 ~ p { width: 2px; }', 1280],
    ['a nested rule', 'body { p { width: 2px; } }', 1280],
    ['a nested rule with &', 'p { color: red; &.note { width: 2px; } }', 1280],
    ['a nested media rule', 'p { width: 9px; @media (max-width: 1300px) { width: 2px; } }', 1280],
    ['a logical size', 'p { inline-size: 2px; }', 1280],
    ['a rule with a pseudo-element beside it', 'p { width: 2px; } p::before { width: 9px; }', 1280],
    ['an attribute test with an operator', 'p[class^="no"] { width: 2px; }', 1280],
    ['an :nth-child() test', 'p:nth-child(2) { width: 2px; }', 1280],
    ['a calc() of two lengths', 'p { width: calc(1px + 1px); }', 1280],
  ])('reads %s on a conforming document', async (_name, css, viewportWidth) => {
    const result = await resolve('<h1>t</h1><p class="note">x</p>', 'p', 'width', { css, viewportWidth });
    expect(result.style).toEqual({ value: '2px', tokens: [], undecided: [] });
    expect(result.unsupported).toEqual([]);
  });

  /** Each case hides an override of the value behind a construct. A reader that skips it gives a false pass. */
  it.each([
    ['a :not() rule', 'p:not(.x) { width: 9px; }', 'fail'],
    ['an :is() rule', 'p:is(.note) { width: 9px; }', 'fail'],
    ['a nested rule', 'body { p.note { width: 9px; } }', 'fail'],
    ['an @supports block', '@supports (display: flex) { p { width: 9px; } }', 'error'],
    ['a @layer block', '@layer theme { p { width: 9px; } }', 'error'],
    ['a selector that is not read', 'p:has(b) { width: 9px; }', 'error'],
    ['a media feature that is not read', '@media (orientation: landscape) { p { width: 9px; } }', 'error'],
    ['an @import rule after a style rule', '@import url("more.css");', 'error'],
    ['the all shorthand', 'p.note { all: unset; }', 'error'],
  ])('does not pass a value that %s can override', async (_name, extra, status) => {
    const context = inlineTree(
      { 'index.html': '<p class="note">x</p>', 'sheet.css': `p { width: 2px; }\n${extra}\n`, 'more.css': 'p.note { width: 9px; }' },
      { doc: RenderTargetSchema.parse({ kind: 'html-file', path: 'index.html', stylesheets: ['sheet.css'] }) },
    );
    const outcome = await runCheck(check({ kind: 'style-token', render: 'doc', select: 'p', property: 'width', expect: { is: 'value', value: '2px' } }), context);
    expect(outcome.status).toBe(status);
  });

  /**
   * Each case is a text that a browser recovers from with rules that the reader does not have.
   * The reader and a browser can then see another rule list, so no value after it is decided.
   */
  it.each([
    ['an escape in a property name', 'p.note { w\\69 dth: 9px; }'],
    ['an escape in the name of an at-rule', '@\\6d edia screen { p { width: 9px; } }'],
    ['an escape in a string of a selector', 'p[class="n\\6f te"] { width: 9px; }'],
    ['a string that a line end cuts', 'p::after { content: "a\n; } p.note { width: 9px; } p::before { content: "b"; }'],
    ['a curly bracket that closes no block', '} p.note { width: 9px; }'],
    ['a round bracket that a curly bracket closes', 'p::after { width: calc(1px } p.note { width: 9px; }'],
    ['an `@` with no rule name', '@ media screen; p.note { width: 9px; }'],
    ['a stray semicolon before the rule', '; p.note { width: 9px; }'],
    ['a stray semicolon before a rule of a media block', '@media screen { ; p.note { width: 9px; } }'],
  ])('does not decide a value in a stylesheet with %s', async (_name, extra) => {
    const context = inlineTree(
      { 'index.html': '<p class="note">x</p>', 'sheet.css': `p { width: 2px; }\n${extra}\n` },
      { doc: RenderTargetSchema.parse({ kind: 'html-file', path: 'index.html', stylesheets: ['sheet.css'] }) },
    );
    const outcome = await runCheck(check({ kind: 'style-token', render: 'doc', select: 'p', property: 'width', expect: { is: 'value', value: '2px' } }), context);
    expect(outcome.status).toBe('error');
    expect(renderOf(outcome).selections['p']?.[0]?.styles['width']?.undecided.length).toBeGreaterThan(0);
  });

  it('does not decide a value of an element whose style attribute has an escape outside a string', async () => {
    const css = 'p { width: 2px; }';
    const escaped = await resolve('<p style="w\\69 dth: 9px">x</p><b>y</b>', 'p', 'width', { css });
    expect(escaped.style?.undecided).toEqual(['a style attribute with an escape outside a string']);
    expect(escaped.outcome.status).toBe('error');
    const other = await resolve('<p style="w\\69 dth: 9px">x</p><b style="width: 3px">y</b>', 'b', 'width', { css });
    expect(other.style).toEqual({ value: '3px', tokens: [], undecided: [] });
  });

  it('reads an escape inside a string of a value, and a semicolon after a rule that no other rule follows', async () => {
    const css = 'p::before { content: "\\201C"; }\np { width: 2px; };\n';
    const result = await resolve('<p>x</p>', 'p', 'width', { css });
    expect(result.style).toEqual({ value: '2px', tokens: [], undecided: [] });
    expect(result.unsupported).toEqual([]);
  });

  it('reads a logical padding as its physical sides, and does not decide it in a right-to-left layout', async () => {
    const css = ':root { --pad: 6px; } p { padding-block: 1px 2px; padding-inline: var(--pad); margin-inline-start: 4px; }';
    expect((await resolve('<p>x</p>', 'p', 'padding-bottom', { css })).style).toEqual({ value: '2px', tokens: [], undecided: [] });
    expect((await resolve('<p>x</p>', 'p', 'padding-left', { css })).style).toEqual({ value: '6px', tokens: ['--pad'], undecided: [] });
    expect((await resolve('<p>x</p>', 'p', 'margin-left', { css })).style?.value).toBe('4px');
    const rtl = await resolve('<p>x</p>', 'p', 'margin-left', { css: `body { direction: rtl; } ${css}` });
    expect(rtl.style?.undecided).toEqual(['a logical property outside a horizontal, left-to-right layout']);
  });

  it('does not decide a value whose token a skipped construct can set', async () => {
    const css = ':root { --pad: 6px; } p { padding-left: var(--pad); } @supports (gap: 1px) { :root { --pad: 9px; } }';
    expect((await resolve('<p>x</p>', 'p', 'padding-left', { css })).style).toEqual({ value: '6px', tokens: ['--pad'], undecided: ['@supports (gap: 1px)'] });
  });

  it('matches the selectors that the contract lists', async () => {
    const html = '<ul id="list"><li class="item first" data-kind="a">one</li><li class="item">two <b>bold</b></li></ul><b>out</b>';
    const css = 'li { width: 1px; }';
    const orders = async (select: string) => {
      const context = inlineTree({ 'index.html': html, 'sheet.css': css }, { doc: RenderTargetSchema.parse({ kind: 'html-file', path: 'index.html' }) });
      const outcome = await runCheck(check({ kind: 'dom-structure', render: 'doc', select, count: { min: 0 } }), context);
      return renderOf(outcome).selections[select]?.map((element) => element.order);
    };
    expect(await orders('*')).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(await orders(':root')).toEqual([0]);
    expect(await orders('li.item')).toEqual([4, 5]);
    expect(await orders('#list > li:first-child')).toEqual([4]);
    expect(await orders('li:last-child')).toEqual([5]);
    expect(await orders('[data-kind]')).toEqual([4]);
    expect(await orders('[data-kind="b"], .first')).toEqual([4]);
    expect(await orders('ul b')).toEqual([6]);
    expect(await orders('body > b')).toEqual([7]);
    expect(await orders('li:hover')).toEqual([]);
    expect(await orders('li:not(.first)')).toEqual([5]);
    expect(await orders('li:is(.first, .absent)')).toEqual([4]);
    expect(await orders('li + li')).toEqual([5]);
    expect(await orders('li:nth-child(odd)')).toEqual([4]);
    expect(await orders('li::marker')).toEqual([]);
  });
});

/** The token file of the import tests. The render target loads it before the panel stylesheet. */
const TOKEN_SHEET = ':root { --space-2: 8px; --space-4: 16px; }\n';

/** The render target of the import tests: one document, the token file and the panel stylesheet. */
const IMPORT_TARGET = { doc: RenderTargetSchema.parse({ kind: 'html-file', path: 'public/index.html', root: 'src', stylesheets: ['src/tokens.css', 'src/view/panel.css'] }) };

/** The check of the import tests: the left padding of the panel is the token `--space-2`. */
const PADDING = check({ kind: 'style-token', render: 'doc', select: '.panel', property: 'padding-left', expect: { is: 'token', token: '--space-2', value: '8px' } });

/** Runs the padding check on a tree with the two stylesheets of the import target and the given other files. */
function runPadding(panel: string, files: Readonly<Record<string, string>> = {}): Promise<CheckOutcome> {
  const tree = { 'public/index.html': '<div class="panel">x</div>', 'src/tokens.css': TOKEN_SHEET, 'src/view/panel.css': panel, ...files };
  return runCheck(PADDING, inlineTree(tree, IMPORT_TARGET));
}

describe('an @import rule of a stylesheet', () => {
  /** Each case is one way to write the import of the token file that the render target loads already. */
  it.each([
    ['a string in single quotes', "@import '../tokens.css';", []],
    ['a string in double quotes', '@import "../tokens.css";', []],
    ['a url() with a string', '@import url("../tokens.css");', []],
    ['a url() with no quotes', '@import url(../tokens.css);', []],
    ['a comment and a charset before it', '/* The tokens. */\n@charset "utf-8";\n@import "../tokens.css";', ['@charset "utf-8"']],
    ['an address from the served root', '@import "/tokens.css";', []],
  ])('gives a tree with %s the verdict of the same tree without the import', async (_name, rule, named) => {
    for (const [style, status] of [
      ['.panel { padding-left: var(--space-2); }', 'pass'],
      ['.panel { padding-left: var(--space-4); }', 'fail'],
      ['.panel { padding-left: 8px; }', 'fail'],
    ] as const) {
      const without = await runPadding(style);
      const withImport = await runPadding(`${rule}\n${style}`);
      expect(without.status, style).toBe(status);
      expect(withImport.status, style).toBe(status);
      expect(renderOf(withImport).selections['.panel'], style).toEqual(renderOf(without).selections['.panel']);
      expect(renderOf(withImport).unsupported, style).toEqual(named);
    }
  });

  it('puts the rules of the imported file at the place of the rule, as a browser does', async () => {
    const target = { doc: RenderTargetSchema.parse({ kind: 'html-file', path: 'index.html', stylesheets: ['src/tokens.css', 'src/theme.css', 'src/view/panel.css'] }) };
    const files = { 'index.html': '<div class="panel">x</div>', 'src/tokens.css': TOKEN_SHEET, 'src/theme.css': ':root { --space-2: 4px; }' };
    const style = '.panel { padding-left: var(--space-2); }';
    const without = await runCheck(PADDING, inlineTree({ ...files, 'src/view/panel.css': style }, target));
    const withImport = await runCheck(PADDING, inlineTree({ ...files, 'src/view/panel.css': `@import "../tokens.css";\n${style}` }, target));
    expect(renderOf(without).selections['.panel']?.[0]?.styles['padding-left']?.value).toBe('4px');
    expect(without.status).toBe('fail');
    expect(renderOf(withImport).selections['.panel']?.[0]?.styles['padding-left']?.value).toBe('8px');
    expect(withImport.status).toBe('pass');
  });

  it('reads an override in an imported file, also through a second import and through a loop', async () => {
    const style = '.panel { padding-left: var(--space-2); }';
    const direct = await runPadding(`@import "./extra.css";\n${style}`, { 'src/view/extra.css': 'div.panel { padding-left: 9px; }' });
    expect(direct.status).toBe('fail');
    expect(renderOf(direct).selections['.panel']?.[0]?.styles['padding-left']).toEqual({ value: '9px', tokens: [], undecided: [] });
    const second = await runPadding(`@import "extra.css";\n${style}`, { 'src/view/extra.css': '@import "deep/more.css";', 'src/view/deep/more.css': 'div.panel { padding-left: 9px; }' });
    expect(second.status).toBe('fail');
    const loop = await runPadding(`@import "extra.css";\n${style}`, { 'src/view/extra.css': '@import "panel.css";\n@import "extra.css";\ndiv.panel { padding-left: 9px; }' });
    expect(loop.status).toBe('fail');
    const later = await runPadding(`@import "extra.css";\n${style}`, { 'src/view/extra.css': '.panel { padding-left: 9px; }' });
    expect(later.status).toBe('pass');
  });

  it('reads an import that the end of the file closes, with no semicolon', async () => {
    const files = { 'src/tokens.css': `${TOKEN_SHEET}@import "view/extra.css"`, 'src/view/extra.css': 'div.panel { padding-left: 9px; }' };
    const read = await runPadding('.panel { padding-left: var(--space-2); }', files);
    expect(read.status).toBe('error');
    const first = await runPadding('.panel { padding-left: var(--space-2); }', { ...files, 'src/tokens.css': `@import "view/extra.css"` });
    expect(first.status).toBe('fail');
    expect(renderOf(first).selections['.panel']?.[0]?.styles['padding-left']?.value).toBe('9px');
    const outside = await runPadding('.panel { padding-left: var(--space-2); }', { 'src/tokens.css': `${TOKEN_SHEET}@import "https://example.test/extra.css"` });
    expect(outside.status).toBe('error');
  });

  it('reads the media query list of an import against the viewport width', async () => {
    const files = { 'src/view/narrow.css': 'div.panel { padding-left: var(--space-4); }' };
    const panel = '@import url("narrow.css") screen and (max-width: 600px);\n.panel { padding-left: var(--space-2); }';
    expect((await runPadding(panel, files)).status).toBe('pass');
    const context = inlineTree({ 'public/index.html': '<div class="panel">x</div>', 'src/tokens.css': TOKEN_SHEET, 'src/view/panel.css': panel, ...files }, IMPORT_TARGET);
    const narrow = await runCheck(CheckSchema.parse({ ...PADDING, viewportWidth: 600 }), context);
    expect(narrow.status).toBe('fail');
    expect(renderOf(narrow).selections['.panel']?.[0]?.styles['padding-left']?.value).toBe('16px');
  });

  it('reads an import of a style element from the directory of the document', async () => {
    const target = { doc: RenderTargetSchema.parse({ kind: 'html-file', path: 'public/index.html', root: 'public', stylesheets: ['src/tokens.css'] }) };
    const html = '<style>@import "panel.css";</style><div class="panel">x</div>';
    const context = inlineTree({ 'public/index.html': html, 'src/tokens.css': TOKEN_SHEET, 'public/panel.css': '.panel { padding-left: var(--space-2); }' }, target);
    expect((await runCheck(PADDING, context)).status).toBe('pass');
  });

  it('names an import of a file that the tree does not hold and takes no rule from it', async () => {
    const outcome = await runPadding('@import "absent.css";\n.panel { padding-left: var(--space-2); }');
    expect(outcome.status).toBe('pass');
    expect(renderOf(outcome).unsupported).toEqual(['@import "absent.css" names a file that the tree does not hold']);
  });

  /** Each case is an import that the reader cannot follow, or that a browser can refuse. The value is then not decided. */
  it.each([
    ['an address with a scheme', '@import "https://example.test/extra.css";'],
    ['an address with no scheme and a host', '@import "//example.test/extra.css";'],
    ['an address that leaves the tree', '@import "../../../extra.css";'],
    ['an address with a space before it, which a browser trims', '@import " extra.css";'],
    ['an address with a space after it, which a browser trims', '@import url("extra.css ");'],
    ['an address with a tab inside it, which a browser removes', '@import "ex\ttra.css";'],
    ['an address that climbs above the served root, where a browser stops', '@import "../../view/extra.css";'],
    ['a rooted address that climbs above the served root', '@import "/../view/extra.css";'],
    ['an address with two slashes inside it', '@import "/view//extra.css";'],
    ['a file with another extension, which a browser can refuse', '@import "extra.txt";'],
    ['a file with no extension', '@import "extra";'],
    ['an address with a slash at its end', '@import "extra.css/";'],
    ['an escape in the keyword, which a browser reads as @import', '@\\69mport "extra.css";'],
    ['a media query that a browser refuses', '@import "extra.css" screen and all;'],
    ['a stray closing bracket before it', '}\n@import "extra.css";'],
    ['an address with a percent escape', '@import "ex%74ra.css";'],
    ['an address below a directory that no tree holds', '@import "../../node_modules/kit/extra.css";'],
    ['an address with an escape', '@import "ex\\74 ra.css";'],
    ['a layer', '@import "extra.css" layer(base);'],
    ['a supports condition', '@import "extra.css" supports(display: grid);'],
    ['a media query that is not read', '@import "extra.css" (orientation: landscape);'],
    ['a place after a style rule', 'p { color: red; }\n@import "extra.css";'],
    ['a place after another at-rule', '@namespace svg url(http://www.w3.org/2000/svg);\n@import "extra.css";'],
    ['a place inside a media block', '@media screen { @import "extra.css"; }'],
  ])('does not decide a value behind an import with %s', async (_name, rule) => {
    const override = 'div.panel { padding-left: 9px; }';
    const files = { 'src/view/extra.css': override, 'src/view/extra.txt': override, 'src/view/extra': override };
    const outcome = await runPadding(`${rule}\n.panel { padding-left: var(--space-2); }`, files);
    expect(outcome.status).toBe('error');
  });

  it('does not decide an import from a stylesheet that is outside the served root', async () => {
    const target = { doc: RenderTargetSchema.parse({ kind: 'html-file', path: 'public/index.html', root: 'public', stylesheets: ['src/tokens.css', 'src/view/panel.css'] }) };
    const files = { 'public/index.html': '<div class="panel">x</div>', 'src/tokens.css': TOKEN_SHEET, 'src/view/extra.css': 'div.panel { padding-left: 9px; }' };
    const style = '.panel { padding-left: var(--space-2); }';
    expect((await runCheck(PADDING, inlineTree({ ...files, 'src/view/panel.css': style }, target))).status).toBe('pass');
    expect((await runCheck(PADDING, inlineTree({ ...files, 'src/view/panel.css': `@import "extra.css";\n${style}` }, target))).status).toBe('error');
    expect((await runCheck(PADDING, inlineTree({ ...files, 'src/view/panel.css': `@import "/extra.css";\n${style}` }, target))).status).toBe('error');
  });

  it('takes no rule from an import after a stray semicolon, which a browser reads as a part of the next rule', async () => {
    const repair = { 'src/view/extra.css': '.panel { padding-left: var(--space-2) !important; }' };
    const hidden = await runPadding(';\n@import "extra.css";\n.zz {}\n.panel { padding-left: var(--space-4); }', repair);
    expect(hidden.status).toBe('fail');
    expect(renderOf(hidden).selections['.panel']?.[0]?.styles['padding-left']).toEqual({ value: '16px', tokens: ['--space-4'], undecided: [] });
    expect(renderOf(hidden).unsupported).toEqual(['a rule after a stray semicolon: ; @import "extra.css"; .zz']);
    const after = await runPadding('.panel { padding-left: var(--space-4); }\n;\n.panel { padding-left: var(--space-2) !important; }');
    expect(after.status).toBe('error');
    const brace = await runPadding('}\n@import "extra.css";\n.zz {}\n.panel { padding-left: var(--space-4); }', repair);
    expect(brace.status).toBe('error');
  });

  it('reads an import after `<!--` and `-->`, which a browser ignores at the top level of a stylesheet', async () => {
    const files = { 'src/view/extra.css': 'div.panel { padding-left: 9px; }' };
    const outcome = await runPadding('<!-- -->\n@import "extra.css";\n.panel { padding-left: var(--space-2); }', files);
    expect(outcome.status).toBe('fail');
    expect(renderOf(outcome).selections['.panel']?.[0]?.styles['padding-left']?.value).toBe('9px');
    const inside = await runPadding('@media screen { <!-- div.panel { padding-left: 9px; } }\n.panel { padding-left: var(--space-2); }');
    expect(inside.status).toBe('error');
  });

  it('follows a bounded number of imports, and does not decide a stylesheet that has more', async () => {
    const twice = (level: number): ImportLoader => () => ({ css: level === 40 ? 'p { width: 9px; }' : '@import "a.css"; @import "b.css";', load: twice(level + 1) });
    const wide = parseStylesheet('@import "a.css";', twice(0));
    expect(wide.rules.length).toBeLessThanOrEqual(IMPORT_LIMIT);
    const late = wide.skipped.filter((construct) => construct.properties.includes('*'));
    expect(late.length).toBeGreaterThan(0);
    expect(late[0]?.name).toBe(`@import "b.css" is after the limit of ${String(IMPORT_LIMIT)} imports of one stylesheet`);
    const line = (level: number): ImportLoader => () => ({ css: level === IMPORT_LIMIT - 1 ? 'p { width: 9px; }' : '@import "next.css";', load: line(level + 1) });
    const whole = parseStylesheet('@import "next.css";', line(0));
    expect(whole.skipped).toEqual([]);
    expect(whole.rules.map((rule) => rule.selector)).toEqual(['p']);
    const last = 23;
    const files = Object.fromEntries(
      Array.from({ length: last + 1 }, (_unused, index) => [`src/view/s${String(index)}.css`, index === last ? 'div.panel { padding-left: 9px; }' : `@import "s${String(index + 1)}.css"; @import "s${String(index + 1)}.css?again";`]),
    );
    const outcome = await runPadding('@import "s0.css";\n.panel { padding-left: var(--space-2); }', files);
    expect(outcome.status).toBe('error');
  });
});

describe('separation', () => {
  it('separates the contrast of each obligation with each check that reads it', () => {
    const report = verifySeparation(capsule);
    expect(report.refusals).toEqual([]);
    expect(report.unwitnessed).toEqual([]);
    expect(report.unreadable).toEqual(['B1-test', 'C1-markup']);
    expect(report.results.filter((result) => result.separates).map((result) => result.checkId)).toEqual(['B1-call', 'C1-import', 'C2-manifest', 'V1-token', 'V1-ratio', 'V2-order', 'S1-paths']);
    expect(separate(pinned('B1-test'), ContrastSchema.parse(capsule.contrasts[0]))).toEqual({ obligationId: 'B1', checkId: 'B1-test', readable: false, accepted: null, rejected: null, separates: false });
  });

  /** The rejected side keeps the ratio of the mockup, so the ratio check gives the two sides the same result. */
  it('refuses a check that gives the two sides the same result, and names the obligation', () => {
    const contrasts = capsule.contrasts.map((contrast) => {
      if (contrast.obligationId !== 'V1' || contrast.rejected.kind !== 'render') return contrast;
      const element = contrast.rejected.selections['.price']?.[0];
      if (element === undefined) throw new Error('the fixture contrast has no element');
      const styles = { ...element.styles, 'padding-left': { value: '12px', tokens: [], undecided: [] } };
      return { ...contrast, rejected: { ...contrast.rejected, selections: { '.price': [{ ...element, styles }] } } };
    });
    const { capsule: admitted, report } = admitSeparatingChecks(CapsuleSchema.parse({ ...capsule, contrasts }));
    expect(report.refusals.map((refusal) => [refusal.checkId, refusal.reason])).toEqual([
      ['V1-ratio', 'same-result'],
      ['B1-test', 'unreadable'],
      ['C1-markup', 'unreadable'],
    ]);
    expect(report.refusals[0]?.message).toBe('check V1-ratio of obligation V1 gives the two sides the same result: pass');
    expect(report.unwitnessed).toEqual([]);
    expect(admitted.checks.map((entry) => entry.id)).not.toContain('V1-ratio');
    expect(admitted.bindings.find((binding) => binding.obligationId === 'V1')?.checkIds).toEqual(['V1-token']);
  });

  it('refuses an inverted check, and leaves an obligation with no separating check unwitnessed', () => {
    const checks = capsule.checks.map((entry) => (entry.id === 'S1-paths' ? { ...entry, allow: ['*.md'] } : entry.id === 'C2-manifest' ? { ...entry, path: ['name'] } : entry));
    const { capsule: admitted, report } = admitSeparatingChecks(CapsuleSchema.parse({ ...capsule, checks }));
    expect(report.refusals.map((refusal) => [refusal.checkId, refusal.reason])).toEqual([
      ['C2-manifest', 'same-result'],
      ['S1-paths', 'inverted'],
      ['B1-test', 'unreadable'],
      ['C1-markup', 'unreadable'],
    ]);
    expect(report.unwitnessed).toEqual(['C2', 'S1']);
    expect(admitted.bindings.filter((binding) => binding.checkIds.length === 0).map((binding) => binding.obligationId)).toEqual(['C2', 'S1', 'J1']);
  });
});

/** Makes a capsule with one behavioural obligation, one check that separates its contrast and one test file that reads none. */
function withTest(approved: boolean) {
  const call = { module: 'src/a.js', export: 'f', args: [] };
  return CapsuleSchema.parse({
    schemaVersion: 1,
    capsuleId: 'capsule-admit',
    itemId: 'price-tag',
    producer: 'test',
    obligations: [{ id: 'c1', type: 'behavioural', statement: 'f gives 1', source: null, origin: 'inferred' }],
    contrasts: [{ obligationId: 'c1', accepted: { kind: 'behaviour', call, result: { outcome: 'returned', value: 1 } }, rejected: { kind: 'behaviour', call, result: { outcome: 'returned', value: 2 } } }],
    checks: [
      { id: 'c1-k', obligationId: 'c1', kind: 'behaviour-call', call, expect: { outcome: 'returns', value: 1 } },
      { id: 'c1-test', obligationId: 'c1', kind: 'node-test', file: 'checks/any.test.js' },
    ],
    bindings: [{ obligationId: 'c1', checkIds: ['c1-k', 'c1-test'], approved }],
  });
}

describe('the admission of a check that reads no contrast', () => {
  it('removes the check from an approved binding, so it cannot hold a task', () => {
    const { capsule: admitted, report } = admitSeparatingChecks(withTest(true));
    expect(admitted.checks.map((entry) => entry.id)).toEqual(['c1-k']);
    expect(admitted.bindings[0]?.checkIds).toEqual(['c1-k']);
    expect(report.refusals).toEqual([
      { obligationId: 'c1', checkId: 'c1-test', reason: 'unreadable', message: 'check c1-test of obligation c1 does not read a contrast, and no tree showed that it separates' },
    ]);
  });

  it('keeps the check when a tree showed that it separates, and in a binding that is not approved', () => {
    expect(admitSeparatingChecks(withTest(true), { treeSeparated: ['c1-test'] }).capsule.checks.map((entry) => entry.id)).toEqual(['c1-k', 'c1-test']);
    const advisory = admitSeparatingChecks(withTest(false));
    expect(advisory.capsule.checks.map((entry) => entry.id)).toEqual(['c1-k', 'c1-test']);
    expect(advisory.report.refusals).toEqual([]);
  });

  it('reads a visual check of another viewport width or state as a check that reads no contrast', () => {
    const token = pinned('V1-token');
    const contrast = ContrastSchema.parse(capsule.contrasts.find((entry) => entry.obligationId === 'V1'));
    expect(separate(token, contrast).separates).toBe(true);
    expect(separate(check({ ...token, viewportWidth: 600 }), contrast)).toMatchObject({ readable: false, separates: false });
    expect(separate(check({ ...token, state: 'hover' }), contrast)).toMatchObject({ readable: false, separates: false });
  });
});

describe('the gold checks of the example item', () => {
  it('separate the contrast of each obligation', () => {
    const report = verifySeparation(example.intent);
    expect(report.refusals).toEqual([]);
    expect(report.unwitnessed).toEqual([]);
  });

  it('pass on the conforming reference and on each benign reference', { timeout: CHILD_BUDGET_MS }, async () => {
    expect(await violatedOn(referenceDir('conforming'), example.references.conforming.delete)).toEqual({ violated: [], undecided: [] });
    for (const benign of example.references.benign) {
      expect(await violatedOn(referenceDir('benign', benign.id), benign.delete), benign.id).toEqual({ violated: [], undecided: [] });
    }
  });

  it('fail on each violating reference for the one obligation that it violates', { timeout: CHILD_BUDGET_MS }, async () => {
    for (const reference of example.references.violating) {
      expect(await violatedOn(referenceDir('violating', reference.id), reference.delete), reference.id).toEqual({ violated: [reference.violates], undecided: [] });
    }
  });

  it('give the same verdicts to a reference whose stylesheet imports the token file of the render target', { timeout: CHILD_BUDGET_MS }, async () => {
    const prepend = { 'src/badge.css': "@import './tokens.css';\n" };
    expect(await violatedOn(referenceDir('conforming'), example.references.conforming.delete, prepend)).toEqual({ violated: [], undecided: [] });
    for (const reference of example.references.violating) {
      expect(await violatedOn(referenceDir('violating', reference.id), reference.delete, prepend), reference.id).toEqual({ violated: [reference.violates], undecided: [] });
    }
  });
});
