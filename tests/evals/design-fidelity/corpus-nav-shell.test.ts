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
