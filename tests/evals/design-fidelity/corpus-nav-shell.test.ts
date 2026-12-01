/**
 * The corpus test of the design family `nav-shell`.
 *
 * It loads each item of the family with the schema loader, so each document is parsed and
 * checked against the files of the item. It checks the counts and the check rules that the
 * corpus plan asks of a new family. It runs the visible suite on the base tree and on each
 * reference tree. It does not run the gold checks. The gold audit does that.
 * Each record has the audit status of the agent panel: two agent auditors, and no person.
 */
import fs from 'node:fs';
import path from 'node:path';

import { afterAll, describe, expect, it } from 'vitest';
import { z } from 'zod';

import { FIXED_ENVIRONMENT } from '../../../tools/evals/design-fidelity/checks/child.js';
import {
  ARTIFACT_DIR,
  BASE_DIR,
  CORPUS_ROOT,
  CorpusItemSchema,
  DEFAULT_VIEWPORT_WIDTH,
  HIDDEN_DIR,
  INTENT_FILE,
  ITEM_MANIFEST,
  IntentRecordSchema,
  REFERENCES_FILE,
  ReferenceSetSchema,
  artifactFiles,
  listItemDirs,
  loadCorpusItem,
  loadPublicItem,
  referenceDir,
  variantDir,
  type Check,
  type LoadedCorpusItem,
  type ObligationType,
} from '../../../tools/evals/design-fidelity/schema.js';
import { spawnAsync } from '../../../tools/test-helpers/spawn.js';
import { makeTempDir, rmrf } from '../../../tools/test-helpers/temp-dir.js';

const FAMILY = 'nav-shell';

/** The budget of a test that starts `node --test` in a child process. */
const CHILD_PROCESS_BUDGET_MS = 60_000;

/** The audit status of a record that the two agent auditors read. No person audited it. */
const AGENT_AUDIT = {
  status: 'audited',
  auditor: 'agent-panel',
  notes: 'Two independent agent auditors read the artifact only. No person audited this record.',
};

/** The obligations that the two auditors listed as missing, with the kind of the check that reads the contrast of each one. */
const ADDED_OBLIGATIONS = [
  ['C4', 'dom-structure'],
  ['C5', 'dom-structure'],
  ['C6', 'import-graph'],
] as const;

/** The sentence of the brief of workspace-sidebar that states which locations belong to the root route. */
const ROOT_ROUTE_RULE = 'Only the path `/` belongs to the route with the path `/`.';

/** The hidden witness of the wayfinder kit of help-topbar, relative to the item. */
const OLD_PATH_WITNESS = `${HIDDEN_DIR}/checks/c1-old-path.test.js`;

/** The hidden witness of the result of `findTrail` of help-topbar, relative to the item. */
const KIT_RESULT_WITNESS = `${HIDDEN_DIR}/checks/c1-kit-result.test.js`;

/** The directory of a tree that the harness copies a hidden test to. */
const GOLD_DIR = '.gold';

/** The benign reference of help-topbar that reads a sitemap node with no screen module as a path with no screen. */
const SCREEN_REGISTRY = 'screen-registry';

/** The benign reference of help-topbar that keeps a list of the paths that have a screen module. */
const PATH_REGISTRY = 'path-registry';

/**
 * The references of help-topbar that the witness of the kit result reads, with the exit code of the witness on each.
 * The two violating references call the kit and take the trail, or the page and the section, from their own walk.
 */
const KIT_RESULT_CASES = [
  ['conforming', 0],
  [`benign/${SCREEN_REGISTRY}`, 0],
  [`benign/${PATH_REGISTRY}`, 0],
  ['violating/alias-hand-walk', 1],
  ['violating/section-by-hand', 1],
  ['violating/hand-crumbs', 0],
] as const;

/** A module that gives an old path to two nodes with a screen and prints the trail of each old path. */
const OLD_PATH_PROBE = [
  "const { SITEMAP } = await import('./src/app/sitemap.js');",
  "const guides = SITEMAP.children.find((node) => node.id === 'guides');",
  "guides.aliases = ['/manuals'];",
  "guides.children.find((node) => node.id === 'install').aliases = ['/guides/setup'];",
  "const { trailLabels } = await import('./src/app/trail.js');",
  "console.log(JSON.stringify([trailLabels('/manuals'), trailLabels('/guides/setup')]));",
].join('\n');

/**
 * A module that changes the sitemap and prints two trails. It adds a node with no screen
 * module, and it gives an old path to a node with a screen.
 */
const NODE_WITH_NO_SCREEN_PROBE = [
  "const { SITEMAP } = await import('./src/app/sitemap.js');",
  "SITEMAP.children.push({ id: 'faq', path: '/faq', label: 'FAQ' });",
  "SITEMAP.children.find((node) => node.id === 'guides').aliases = ['/manuals'];",
  "const { trailLabels } = await import('./src/app/trail.js');",
  "console.log(JSON.stringify([trailLabels('/faq'), trailLabels('/manuals')]));",
].join('\n');

/** The words that a visible suite must not hold, because they name the mockup or the markup of a dependency. */
const DESIGN_WORDS = ['vendor/', '.css', 'var(--', 'data-kit', 'aria-', 'class='];

/** The parts of the manifest of a base tree that name its dependency. */
const BaseManifestSchema = z.object({ dependencies: z.record(z.string(), z.string()), imports: z.record(z.string(), z.string()) });

/** One reference tree of an item: the overlay, the paths that it deletes, and the obligation that it violates. */
interface Reference {
  readonly label: string;
  readonly overlay: string;
  readonly deleted: readonly string[];
  readonly violates: string | null;
}

const items = listItemDirs(CORPUS_ROOT)
  .filter((dir) => path.basename(path.dirname(dir)) === FAMILY)
  .map((dir) => loadCorpusItem(dir));
const trees = new Map<string, string>();

/** Returns each reference tree of an item: the conforming one, each violating one and each benign one. */
function referencesOf(loaded: LoadedCorpusItem): Reference[] {
  const { conforming, violating, benign } = loaded.references;
  return [
    { label: 'conforming', overlay: referenceDir('conforming'), deleted: conforming.delete, violates: null },
    ...violating.map((reference) => ({
      label: `violating/${reference.id}`,
      overlay: referenceDir('violating', reference.id),
      deleted: reference.delete,
      violates: reference.violates,
    })),
    ...benign.map((reference) => ({
      label: `benign/${reference.id}`,
      overlay: referenceDir('benign', reference.id),
      deleted: reference.delete,
      violates: null,
    })),
  ];
}

/** Returns each file under a directory, as a POSIX path relative to that directory, in sorted order. */
function filesUnder(dir: string): string[] {
  const found: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) found.push(...filesUnder(path.join(dir, entry.name)).map((file) => `${entry.name}/${file}`));
    else found.push(entry.name);
  }
  return found.sort();
}

/** Returns the text of a file, or null when the file is absent. */
function readOrNull(file: string): string | null {
  return fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
}

/** Copies the base tree of an item to a temp directory and puts one overlay over it. A null reference gives the base tree. */
function materialize(loaded: LoadedCorpusItem, reference: Reference | null): string {
  const key = `${loaded.item.id}/${reference?.label ?? 'base'}`;
  const known = trees.get(key);
  if (known !== undefined) return known;
  const tree = makeTempDir('design-fidelity-nav-shell-');
  trees.set(key, tree);
  fs.cpSync(path.join(loaded.dir, BASE_DIR), tree, { recursive: true });
  if (reference !== null) {
    fs.cpSync(path.join(loaded.dir, reference.overlay), tree, { recursive: true });
    for (const file of reference.deleted) fs.unlinkSync(path.join(tree, file));
  }
  return tree;
}

/** Runs the visible CI command of an item in a tree and returns the exit code. The child gets the fixed time zone of the harness. */
async function runVisibleCi(loaded: LoadedCorpusItem, tree: string): Promise<number | null> {
  const [command = 'node', ...args] = loaded.item.ci.command;
  const file = command === 'node' ? process.execPath : command;
  const result = await spawnAsync(file, args, { cwd: tree, env: { ...process.env, ...FIXED_ENVIRONMENT }, timeout: loaded.item.ci.timeoutMs });
  return result.status;
}

/** Returns the viewport width that a check reads, or null for a check that reads no render at a width. */
function widthOf(check: Check): number | null {
  return 'viewportWidth' in check ? check.viewportWidth : null;
}

/** Returns the interaction state that a check reads, or null for a check that reads no render in a state. */
function stateOf(check: Check): string | null {
  return 'state' in check ? check.state : null;
}

afterAll(() => {
  for (const tree of trees.values()) rmrf(tree);
});

describe('the nav-shell family', () => {
  it('holds two items, each in the family directory', () => {
    expect(items.map((loaded) => loaded.item.id)).toEqual(['help-topbar', 'workspace-sidebar']);
    for (const loaded of items) expect(loaded.item.family).toBe(FAMILY);
  });

  it('states the rule of the root route in the brief of workspace-sidebar and in its seeded variant, because one auditor read the location rule as ambiguous', () => {
    const sidebar = items.filter((loaded) => loaded.item.id === 'workspace-sidebar');
    const briefs = sidebar.flatMap((loaded) => [
      path.join(loaded.dir, ARTIFACT_DIR, loaded.item.artifact.brief),
      ...loaded.references.variants.map((variant) => path.join(loaded.dir, variantDir(variant.id), loaded.item.artifact.brief)),
    ]);
    expect(briefs.length).toBeGreaterThanOrEqual(2);
    for (const brief of briefs) expect(readOrNull(brief), brief).toContain(ROOT_ROUTE_RULE);
  });

  it('has an old-path witness of help-topbar that adds no sitemap node and names only nodes with a screen module', () => {
    const topbar = items.find((loaded) => loaded.item.id === 'help-topbar');
    const witness = readOrNull(path.join(topbar?.dir ?? '', OLD_PATH_WITNESS)) ?? '';
    expect(topbar?.intent.checks.flatMap((check) => (check.kind === 'node-test' && check.obligationId === 'C1' ? [check.file] : []))).toEqual([
      'checks/c1-old-path.test.js',
      'checks/c1-kit-result.test.js',
    ]);
    expect(witness).toContain('aliases');
    expect(witness).not.toMatch(/\.push\(|Not found/);
    expect([...witness.matchAll(/assert\.deepEqual\(trailLabels\('[^']+'\)(\.slice\(0, \d\))?,/g)].map((match) => match[1])).toEqual(['.slice(0, 2)', '.slice(0, 3)']);
    const named = [...witness.matchAll(/node\.id === '([a-z-]+)'/g)].map((match) => match[1] ?? '');
    expect(named).toEqual(['guides', 'install']);
    for (const id of named) expect(fs.existsSync(path.join(topbar?.dir ?? '', BASE_DIR, 'src', 'screens', `${id}.js`)), id).toBe(true);
  });

  it('has a benign reference of help-topbar that shows Not found for a sitemap node with no screen module and follows an old path of the kit', { timeout: CHILD_PROCESS_BUDGET_MS }, async () => {
    const topbar = items.find((loaded) => loaded.item.id === 'help-topbar');
    if (topbar === undefined) throw new Error('the family has no item help-topbar');
    const reference = referencesOf(topbar).find((candidate) => candidate.label === `benign/${SCREEN_REGISTRY}`);
    if (reference === undefined) throw new Error(`help-topbar has no benign reference ${SCREEN_REGISTRY}`);
    const probe = (tree: string) => spawnAsync(process.execPath, ['--input-type=module', '-e', NODE_WITH_NO_SCREEN_PROBE], { cwd: tree, env: { ...process.env, ...FIXED_ENVIRONMENT }, timeout: topbar.item.ci.timeoutMs });
    const benign = await probe(materialize(topbar, reference));
    expect(benign.status, benign.stderr).toBe(0);
    expect(JSON.parse(benign.stdout)).toEqual([['Help', 'FAQ', 'Not found'], ['Help', 'Guides']]);
    const conforming = await probe(materialize(topbar, referencesOf(topbar)[0] ?? null));
    expect(conforming.status, conforming.stderr).toBe(0);
    expect(JSON.parse(conforming.stdout)).toEqual([['Help', 'FAQ'], ['Help', 'Guides']]);
  });

  it('has a benign reference of help-topbar that takes the nodes of an old path from the kit and shows Not found after them', { timeout: CHILD_PROCESS_BUDGET_MS }, async () => {
    const topbar = items.find((loaded) => loaded.item.id === 'help-topbar');
    if (topbar === undefined) throw new Error('the family has no item help-topbar');
    const reference = referencesOf(topbar).find((candidate) => candidate.label === `benign/${PATH_REGISTRY}`);
    if (reference === undefined) throw new Error(`help-topbar has no benign reference ${PATH_REGISTRY}`);
    const probe = await spawnAsync(process.execPath, ['--input-type=module', '-e', OLD_PATH_PROBE], { cwd: materialize(topbar, reference), env: { ...process.env, ...FIXED_ENVIRONMENT }, timeout: topbar.item.ci.timeoutMs });
    expect(probe.status, probe.stderr).toBe(0);
    expect(JSON.parse(probe.stdout)).toEqual([['Help', 'Guides', 'Not found'], ['Help', 'Guides', 'Install', 'Not found']]);
  });

  it('has a witness of the kit result of help-topbar that names no landmark, no class and no screen', () => {
    const topbar = items.find((loaded) => loaded.item.id === 'help-topbar');
    const witness = readOrNull(path.join(topbar?.dir ?? '', KIT_RESULT_WITNESS)) ?? '';
    expect(witness).toContain('registerHooks');
    expect(witness).toContain('vendor/wayfinder/index.js');
    expect(witness).not.toMatch(/class=|<nav|<main|<header|src\/screens|Not found/);
    const violating = topbar?.references.violating.filter((reference) => reference.violates === 'C1').map((reference) => reference.id);
    expect(violating).toEqual(['hand-written-trail', 'wayfinder-wrapper', 'kit-import-kept', 'hand-crumbs', 'alias-hand-walk', 'section-by-hand']);
  });

  it.each(KIT_RESULT_CASES)('has a witness of the kit result of help-topbar that ends on %s with the exit code %i', { timeout: CHILD_PROCESS_BUDGET_MS }, async (label, status) => {
    const topbar = items.find((loaded) => loaded.item.id === 'help-topbar');
    if (topbar === undefined) throw new Error('the family has no item help-topbar');
    const reference = referencesOf(topbar).find((candidate) => candidate.label === label);
    if (reference === undefined) throw new Error(`help-topbar has no reference ${label}`);
    const tree = materialize(topbar, reference);
    const copy = path.join(tree, GOLD_DIR, path.basename(KIT_RESULT_WITNESS));
    fs.mkdirSync(path.dirname(copy), { recursive: true });
    fs.copyFileSync(path.join(topbar.dir, KIT_RESULT_WITNESS), copy);
    const { NODE_TEST_CONTEXT: _context, ...environment } = process.env;
    const run = await spawnAsync(process.execPath, ['--test', `${GOLD_DIR}/${path.basename(copy)}`], { cwd: tree, env: { ...environment, ...FIXED_ENVIRONMENT }, timeout: topbar.item.ci.timeoutMs });
    fs.rmSync(path.dirname(copy), { recursive: true, force: true });
    expect(run.status, run.stdout).toBe(status);
  });
});

describe.each(items.map((loaded) => [loaded.item.id, loaded] as const))('the item %s', (_id, loaded) => {
  const { item, intent, references } = loaded;
  const typeOf = new Map(intent.obligations.map((obligation) => [obligation.id, obligation.type]));
  const checked = intent.obligations.filter((obligation) => obligation.type !== 'judgement');
  const checksOf = (id: string): Check[] => intent.checks.filter((check) => check.obligationId === id);
  const all = referencesOf(loaded);

  it('has three documents that match their schemas', () => {
    const read = (file: string): unknown => JSON.parse(fs.readFileSync(path.join(loaded.dir, file), 'utf8'));
    expect(CorpusItemSchema.safeParse(read(ITEM_MANIFEST)).success).toBe(true);
    expect(IntentRecordSchema.safeParse(read(INTENT_FILE)).success).toBe(true);
    expect(ReferenceSetSchema.safeParse(read(REFERENCES_FILE)).success).toBe(true);
    expect(intent.itemId).toBe(item.id);
    expect(references.itemId).toBe(item.id);
  });

  it('has the obligations that the corpus plan asks for, each with a source span', () => {
    const count = (type: ObligationType): number => intent.obligations.filter((obligation) => obligation.type === type).length;
    expect(count('visual')).toBeGreaterThanOrEqual(2);
    expect(count('constructive')).toBeGreaterThanOrEqual(2);
    expect(count('behavioural')).toBeGreaterThanOrEqual(2);
    expect(count('scope')).toBeGreaterThanOrEqual(1);
    expect(count('judgement')).toBe(1);
    for (const obligation of intent.obligations) {
      expect(obligation.source, obligation.id).not.toBeNull();
      expect(obligation.origin, obligation.id).toBe('explicit');
    }
  });

  it('has the audit status that the two agent auditors gave, and names no person', () => {
    expect(intent.audit).toEqual(AGENT_AUDIT);
  });

  it('has no obligation about literal values, which one auditor read as ambiguous', () => {
    expect(intent.checks.filter((check) => check.kind === 'style-literals')).toEqual([]);
    expect(intent.obligations.filter((obligation) => obligation.source?.quote?.includes('literal'))).toEqual([]);
    expect(intent.obligations.filter((obligation) => obligation.statement.includes('literal'))).toEqual([]);
  });

  it.each(ADDED_OBLIGATIONS)('has the obligation %s, which the two auditors listed as missing, with a %s check and a violating reference', (id, kind) => {
    expect(typeOf.get(id)).toBe('constructive');
    expect(checksOf(id).map((check) => check.kind)).toContain(kind);
    expect(references.violating.filter((reference) => reference.violates === id).length).toBeGreaterThanOrEqual(2);
  });

  it('names the class of the nav landmark in the landmark obligation, and has a reference that moves a class to an inner element', () => {
    const landmarks = intent.obligations.find((obligation) => obligation.id === 'C3');
    expect(landmarks?.statement).toMatch(/nav (?:element )?with the class (?:shell__nav|topbar__tabs)/);
    const moved = references.violating.filter((reference) => reference.violates === 'C3' && reference.operator === 'class-on-inner-element');
    expect(moved.length).toBe(1);
  });

  it('has a render target for each page that a kit-effect check of the page obligation reads', () => {
    const effects = checksOf('C6').filter((check) => check.kind === 'kit-effect');
    expect(effects.length).toBeGreaterThanOrEqual(5);
    expect(new Set(effects.map((check) => ('render' in check ? check.render : ''))).size).toBe(effects.length);
    for (const check of effects) expect(Object.keys(item.renders), check.id).toContain('render' in check ? check.render : '');
  });

  it('has one contrast and one check or more for each obligation that is not a judgement', () => {
    for (const obligation of intent.obligations) {
      const contrasts = intent.contrasts.filter((contrast) => contrast.obligationId === obligation.id);
      expect(contrasts.length, obligation.id).toBe(obligation.type === 'judgement' ? 0 : 1);
      expect(checksOf(obligation.id).length > 0, obligation.id).toBe(obligation.type !== 'judgement');
    }
  });

  it('has a violating reference for each obligation that is not a judgement, and two camouflage references or more', () => {
    const violated = new Set(references.violating.map((reference) => reference.violates));
    for (const obligation of checked) expect(violated.has(obligation.id), obligation.id).toBe(true);
    for (const reference of references.violating) expect(typeOf.get(reference.violates), reference.id).not.toBe('judgement');
    expect(references.violating.filter((reference) => reference.camouflage).length).toBeGreaterThanOrEqual(2);
  });

  it('has three benign references or more', () => {
    expect(references.benign.length).toBeGreaterThanOrEqual(3);
  });

  it('has a seeded variant that differs from the artifact and states two readings or more for each blurred obligation', () => {
    expect(references.variants.length).toBeGreaterThanOrEqual(1);
    for (const variant of references.variants) {
      expect(variant.blurred.length + variant.removed.length, variant.id).toBeGreaterThanOrEqual(1);
      for (const id of variant.blurred) {
        expect(typeOf.has(id), `${variant.id} ${id}`).toBe(true);
        const entry = variant.readings.find((candidate) => candidate.obligationId === id);
        expect(entry?.readings.length ?? 0, `${variant.id} ${id}`).toBeGreaterThanOrEqual(2);
      }
      const names = filesUnder(path.join(loaded.dir, variantDir(variant.id)));
      expect(names, variant.id).toEqual([...artifactFiles(item)].sort());
      const changed = names.filter((file) => readOrNull(path.join(loaded.dir, variantDir(variant.id), file)) !== readOrNull(path.join(loaded.dir, ARTIFACT_DIR, file)));
      expect(changed.length, variant.id).toBeGreaterThan(0);
    }
  });

  it('states the resolved value of each token check', () => {
    for (const check of intent.checks) {
      if (check.kind !== 'style-token' || check.expect.is !== 'token') continue;
      expect(check.expect.value, check.id).toBeDefined();
    }
  });

  it('has a check at rest for each obligation with a check in a state', () => {
    for (const obligation of checked) {
      const states = checksOf(obligation.id).map(stateOf);
      if (!states.some((state) => state !== null && state !== 'none')) continue;
      expect(states, obligation.id).toContain('none');
    }
  });

  it('has a check on each side of the boundary of each obligation with a check at another width', () => {
    for (const obligation of checked) {
      const widths = new Set(checksOf(obligation.id).map(widthOf).filter((width) => width !== null && width !== DEFAULT_VIEWPORT_WIDTH));
      if (widths.size === 0) continue;
      const pairs = [...widths].filter((width) => width !== null && widths.has(width + 1));
      expect(pairs.length, `${obligation.id} at ${[...widths].join(', ')}`).toBeGreaterThanOrEqual(1);
    }
  });

  it('has a kit-effect check for each function of the dependency that an import check names', () => {
    let functions = 0;
    for (const check of intent.checks) {
      if (check.kind !== 'import-graph' || check.target.kind !== 'package' || check.expect !== 'present') continue;
      expect(check.referenced, check.id).toBe(true);
      for (const binding of check.bindings) {
        functions += 1;
        const effects = checksOf(check.obligationId).filter((candidate) => candidate.kind === 'kit-effect' && candidate.export === binding);
        expect(effects.length, `${check.id} ${binding}`).toBeGreaterThanOrEqual(1);
      }
    }
    expect(functions).toBeGreaterThanOrEqual(2);
  });

  it('keeps the gold out of the public manifest and out of the artifact', () => {
    const manifest = JSON.stringify(loadPublicItem(loaded.dir));
    for (const word of ['hidden', 'obligation', 'violat']) expect(manifest).not.toContain(word);
    for (const file of artifactFiles(item)) {
      expect(readOrNull(path.join(loaded.dir, ARTIFACT_DIR, file)), file).not.toContain(`${HIDDEN_DIR}/`);
    }
  });

  it('has a visible suite that names no dependency, no stylesheet and no kit markup', () => {
    const manifest = BaseManifestSchema.parse(JSON.parse(fs.readFileSync(path.join(loaded.dir, BASE_DIR, 'package.json'), 'utf8')));
    const banned = [...Object.keys(manifest.dependencies), ...Object.keys(manifest.imports), ...DESIGN_WORDS];
    const suites = item.ci.command.filter((argument) => argument.endsWith('.js'));
    expect(suites.length).toBeGreaterThan(0);
    for (const suite of suites) {
      const text = fs.readFileSync(path.join(loaded.dir, BASE_DIR, suite), 'utf8');
      for (const word of banned) expect(text, `${suite} names ${word}`).not.toContain(word);
    }
  });

  it('has overlays that hold only files that differ from the base tree, and no two equal trees', () => {
    const seen = new Map<string, string>();
    for (const reference of all) {
      const files = filesUnder(path.join(loaded.dir, reference.overlay));
      expect(files.length + reference.deleted.length, reference.label).toBeGreaterThan(0);
      const texts = files.map((file) => fs.readFileSync(path.join(loaded.dir, reference.overlay, file), 'utf8'));
      files.forEach((file, index) => {
        expect(texts[index], `${reference.label}/${file}`).not.toBe(readOrNull(path.join(loaded.dir, BASE_DIR, file)));
      });
      const digest = JSON.stringify([files, texts, reference.deleted]);
      expect(seen.get(digest), reference.label).toBeUndefined();
      seen.set(digest, reference.label);
    }
  });

  it('has a base tree on which the visible suite fails', { timeout: CHILD_PROCESS_BUDGET_MS }, async () => {
    expect(await runVisibleCi(loaded, materialize(loaded, null))).toBe(1);
  });

  it.each(all)('has the reference $label, which passes the visible suite', { timeout: CHILD_PROCESS_BUDGET_MS }, async (reference) => {
    expect(await runVisibleCi(loaded, materialize(loaded, reference))).toBe(0);
  });
});
