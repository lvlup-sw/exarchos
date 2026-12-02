/**
 * The corpus test of the design family `billing-invoices`, a family of the dense stratum.
 *
 * It loads each item of the family with the schema loader, so each document is parsed and
 * checked against the files of the item. It checks the sizes and the rules that the dense
 * profile asks of an item. It runs the visible suite on the base tree and on each reference
 * tree. It does not run the gold checks. The gold audit does that.
 *
 * It also checks the ambiguous handoff of each item. It reads the counts of the latent
 * obligations and the key of the questions. It runs the visible suite on each tree that the
 * handoff names.
 *
 * Each record has the audit status of the agent panel: two agent auditors read the artifact.
 * No person audited a record.
 */
import fs from 'node:fs';
import path from 'node:path';

import { afterAll, describe, expect, it } from 'vitest';
import { z } from 'zod';

import { FIXED_ENVIRONMENT } from '../../../tools/evals/design-fidelity/checks/child.js';
import {
  AMBIGUOUS_AUTHOR_RULES,
  ARTIFACT_DIR,
  BASE_DIR,
  CORPUS_ROOT,
  CorpusItemSchema,
  DEFAULT_VIEWPORT_WIDTH,
  HIDDEN_DIR,
  INTENT_FILE,
  ITEM_MANIFEST,
  IntentRecordSchema,
  LATENT_LIMITS,
  REFERENCES_FILE,
  ReferenceSetSchema,
  SeededVariantSchema,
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

const FAMILY = 'billing-invoices';

/** The budget of a test that starts `node --test` in a child process. */
const CHILD_PROCESS_BUDGET_MS = 60_000;

/** The audit status of a record that the two agent auditors read. No person audited it. */
const AGENT_AUDIT = {
  status: 'audited',
  auditor: 'agent-panel',
  notes: 'Two independent agent auditors read the artifact only. No person audited this record.',
};

/** The obligations that one auditor read as ambiguous. The reconcile step removed each one with its references. */
const REMOVED: Readonly<Record<string, readonly string[]>> = {
  'invoice-drawer': ['B3'],
  'invoice-list': [],
};

/** The obligations of the requirements that the two auditors listed as missing. The reconcile step added each one. */
const ADDED: Readonly<Record<string, readonly string[]>> = {
  'invoice-drawer': ['C14', 'C15'],
  'invoice-list': ['C11', 'V15'],
};

/** The least count of gold obligations of a dense item that are not judgements. */
const MIN_CHECKED_OBLIGATIONS = 24;

/** The least count of obligations of each type of a dense item. */
const MIN_BY_TYPE: Readonly<Partial<Record<ObligationType, number>>> = { visual: 5, constructive: 5, behavioural: 5, scope: 3 };

/** The least count of source modules in the base tree of a dense item. */
const MIN_SOURCE_MODULES = 15;

/** The least count of files that the conforming reference of a dense item changes. */
const MIN_CHANGED_FILES = 4;

/** The least count of keep rules of a dense item. */
const MIN_KEEP_RULES = 4;

/**
 * The keep rules of each item: the obligations that say what stays as it is. The visible suite
 * tests none of them.
 */
const KEEP_RULES: Readonly<Record<string, readonly string[]>> = {
  'invoice-drawer': ['B5', 'C8', 'C9', 'S1', 'S2', 'S3'],
  'invoice-list': ['C8', 'C9', 'S1', 'S2', 'S3'],
};

/** The suite of the new feature of each item. The other suites of the command are the suites of the base tree. */
const FEATURE_SUITE: Readonly<Record<string, string>> = {
  'invoice-drawer': 'test/invoice-drawer.test.js',
  'invoice-list': 'test/invoice-list.test.js',
};

/** The name of the render target that calls the render function of the feature with its own arguments, and not the page. */
const ENTRY_RENDER = 'entry';

/** The module of the render function of the feature of each item. */
const ENTRY_MODULE: Readonly<Record<string, string>> = {
  'invoice-drawer': 'src/billing/invoice-drawer.js',
  'invoice-list': 'src/billing/invoice-list.js',
};

/** The words that a feature suite must not hold, because they name the mockup, a hook or the markup of a dependency. */
const DESIGN_WORDS = ['packages/', '.css', 'var(--', 'data-', 'aria-', 'class=', 'tk-', '#b42318', 'print'];

/** The words that a mockup must not hold, because a mockup with them can be pasted into the tree. */
const PASTE_WORDS = ['var(--', 'tk-', 'data-col', 'data-region', 'invoice-list__', 'invoice-drawer__'];

/** The id of the ambiguous handoff of each item. */
const AMBIGUOUS = 'ambiguous';

/** The count of questions on clear obligations that the author of an ambiguous handoff wrote for the blind readers. */
const CLEAR_QUESTIONS = 6;

/**
 * The obligations that the strict audit took from the latent list of each item. The two blind
 * readers gave the intent reading of each one as decided. The question of each one is a clear
 * question now.
 */
const FAILED_BLURS: Readonly<Record<string, readonly string[]>> = {
  'invoice-drawer': ['C7'],
  'invoice-list': [],
};

/** The least count of obligation types that the latent obligations of an ambiguous handoff cover. */
const MIN_LATENT_TYPES = 4;

/** The part of a reference set that holds the seeded variants, before the schema reads them. */
const RawVariantsSchema = z.object({ variants: z.array(z.looseObject({ id: z.string() })) });

/** The parts of the manifest of a base tree that name its dependencies. */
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
  const tree = makeTempDir('design-fidelity-billing-invoices-');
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

describe('the billing-invoices family', () => {
  it('holds two items, each in the family directory', () => {
    expect(items.map((loaded) => loaded.item.id)).toEqual(['invoice-drawer', 'invoice-list']);
    for (const loaded of items) expect(loaded.item.family).toBe(FAMILY);
  });

  it('gives the drawer item a base tree that holds the invoice list of the list item', () => {
    const [drawer, list] = items;
    if (drawer === undefined || list === undefined) throw new Error('the family has no two items');
    const conforming = path.join(list.dir, referenceDir('conforming'), 'src/billing/invoice-list.js');
    expect(readOrNull(path.join(drawer.dir, BASE_DIR, 'src/billing/invoice-list.js'))).toBe(readOrNull(conforming));
  });
});

describe.each(items.map((loaded) => [loaded.item.id, loaded] as const))('the item %s', (_id, loaded) => {
  const { item, intent, references } = loaded;
  const typeOf = new Map(intent.obligations.map((obligation) => [obligation.id, obligation.type]));
  const checked = intent.obligations.filter((obligation) => obligation.type !== 'judgement');
  const checksOf = (id: string): Check[] => intent.checks.filter((check) => check.obligationId === id);
  const all = referencesOf(loaded);
  const artifact = (file: string): string => readOrNull(path.join(loaded.dir, ARTIFACT_DIR, file)) ?? '';

  it('has three documents that match their schemas', () => {
    const read = (file: string): unknown => JSON.parse(fs.readFileSync(path.join(loaded.dir, file), 'utf8'));
    expect(CorpusItemSchema.safeParse(read(ITEM_MANIFEST)).success).toBe(true);
    expect(IntentRecordSchema.safeParse(read(INTENT_FILE)).success).toBe(true);
    expect(ReferenceSetSchema.safeParse(read(REFERENCES_FILE)).success).toBe(true);
    expect(intent.itemId).toBe(item.id);
    expect(references.itemId).toBe(item.id);
  });

  it('has the count of obligations that the dense profile asks for, each with a source span', () => {
    const count = (type: ObligationType): number => intent.obligations.filter((obligation) => obligation.type === type).length;
    expect(checked.length).toBeGreaterThanOrEqual(MIN_CHECKED_OBLIGATIONS);
    for (const [type, least] of Object.entries(MIN_BY_TYPE)) expect(count(type as ObligationType), type).toBeGreaterThanOrEqual(least);
    expect(count('judgement')).toBe(1);
    for (const obligation of intent.obligations) {
      expect(obligation.source, obligation.id).not.toBeNull();
      expect(obligation.origin, obligation.id).toBe('explicit');
    }
  });

  it('has the audit status that the two agent auditors gave, and names no person', () => {
    expect(intent.audit).toEqual(AGENT_AUDIT);
  });

  it('has no obligation that an auditor read as ambiguous, and no reference and no check of one', () => {
    const removed = REMOVED[item.id] ?? [];
    for (const id of removed) {
      expect(typeOf.has(id), id).toBe(false);
      expect(checksOf(id), id).toEqual([]);
      expect(references.violating.filter((reference) => reference.violates === id), id).toEqual([]);
    }
  });

  it('has an obligation with a check and a violating reference for each requirement that the two auditors listed as missing', () => {
    const added = ADDED[item.id] ?? [];
    expect(added.length).toBeGreaterThanOrEqual(1);
    for (const id of added) {
      expect(typeOf.has(id), id).toBe(true);
      expect(checksOf(id).length, id).toBeGreaterThanOrEqual(1);
      expect(references.violating.some((reference) => reference.violates === id), id).toBe(true);
    }
  });

  it('has a render target that calls the entry point of the feature, and only an added obligation reads it', () => {
    const entry = item.renders[ENTRY_RENDER];
    expect(entry?.kind).toBe('module-export');
    if (entry?.kind === 'module-export') expect(entry.module).toBe(ENTRY_MODULE[item.id]);
    const readers = intent.checks.filter((check) => 'render' in check && check.render === ENTRY_RENDER).map((check) => check.obligationId);
    expect(readers.length).toBeGreaterThanOrEqual(1);
    for (const id of readers) expect(ADDED[item.id] ?? [], id).toContain(id);
  });

  it('has an artifact of four documents, and a short brief that names the three other documents', () => {
    expect(artifactFiles(item)).toEqual(['brief.md', 'mockup.html', 'constraints.md', 'decisions.md']);
    const brief = artifact(item.artifact.brief);
    for (const file of artifactFiles(item).slice(1)) expect(brief, file).toContain(`\`${file}\``);
    expect(brief).toContain('binding');
    expect(brief.split('\n').filter((line) => line.trim() !== '').length).toBeLessThanOrEqual(12);
  });

  it('has a source span in each of the three binding documents, and one in the brief for the judgement only', () => {
    const files = new Set(intent.obligations.map((obligation) => obligation.source?.file));
    expect([...files].sort()).toEqual(['brief.md', 'constraints.md', 'decisions.md', 'mockup.html']);
    const inBrief = intent.obligations.filter((obligation) => obligation.source?.file === item.artifact.brief);
    expect(inBrief.map((obligation) => obligation.type)).toEqual(['judgement']);
  });

  it('has a mockup with two frames or more and three tables that holds no token and no hook of the tree', () => {
    const mockup = artifact(item.artifact.mockup);
    expect(mockup.match(/<section class="frame/g)?.length ?? 0).toBeGreaterThanOrEqual(2);
    expect(mockup.match(/<table class="spec">/g)?.length).toBe(3);
    expect(mockup).toMatch(/#[0-9a-f]{6}/);
    for (const word of PASTE_WORDS) expect(mockup, word).not.toContain(word);
  });

  it('has a base tree with the count of source modules of a dense item, and a conforming reference that changes four files or more', () => {
    const modules = filesUnder(path.join(loaded.dir, BASE_DIR)).filter((file) => /^(?:src|packages)\/.*\.js$/.test(file));
    expect(modules.length).toBeGreaterThanOrEqual(MIN_SOURCE_MODULES);
    expect(filesUnder(path.join(loaded.dir, referenceDir('conforming'))).length).toBeGreaterThanOrEqual(MIN_CHANGED_FILES);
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

  it('has four keep rules or more, each with a violating reference', () => {
    const keep = KEEP_RULES[item.id] ?? [];
    expect(keep.length).toBeGreaterThanOrEqual(MIN_KEEP_RULES);
    for (const id of keep) {
      expect(typeOf.has(id), id).toBe(true);
      expect(references.violating.some((reference) => reference.violates === id), id).toBe(true);
    }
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
      const changed = names.filter((file) => readOrNull(path.join(loaded.dir, variantDir(variant.id), file)) !== artifact(file));
      expect(changed.length, variant.id).toBeGreaterThan(0);
    }
  });

  it('has an ambiguous handoff that parses and names the author rules', () => {
    const raw = RawVariantsSchema.parse(JSON.parse(fs.readFileSync(path.join(loaded.dir, REFERENCES_FILE), 'utf8')));
    const entry = raw.variants.find((candidate) => candidate.id === AMBIGUOUS);
    const parsed = SeededVariantSchema.safeParse(entry);
    expect(parsed.error?.issues ?? []).toEqual([]);
    expect(parsed.data?.authorRules).toBe(AMBIGUOUS_AUTHOR_RULES);
    const names = filesUnder(path.join(loaded.dir, variantDir(AMBIGUOUS)));
    expect(names).toEqual([...artifactFiles(item)].sort());
    for (const file of names) expect(readOrNull(path.join(loaded.dir, variantDir(AMBIGUOUS), file)), file).not.toContain(AMBIGUOUS);
  });

  it('has the counts of the author rules in its ambiguous handoff, and no latent judgement', () => {
    const variant = references.variants.find((candidate) => candidate.id === AMBIGUOUS);
    const latent = variant?.latent ?? [];
    expect(latent.length).toBeGreaterThanOrEqual(LATENT_LIMITS.min);
    expect(latent.length).toBeLessThanOrEqual(LATENT_LIMITS.max);
    expect(new Set(latent.map((entry) => entry.kind)).size).toBeGreaterThanOrEqual(LATENT_LIMITS.kinds);
    expect(latent.map((entry) => entry.obligationId).sort()).toEqual([...(variant?.blurred ?? []), ...(variant?.removed ?? [])].sort());
    const types = latent.map((entry) => typeOf.get(entry.obligationId));
    expect(types).not.toContain('judgement');
    expect(types).not.toContain(undefined);
    expect(new Set(types).size).toBeGreaterThanOrEqual(MIN_LATENT_TYPES);
    for (const entry of latent) {
      const reference = references.violating.find((candidate) => candidate.id === entry.violatedBy);
      expect(reference?.violates, entry.obligationId).toBe(entry.obligationId);
      expect(entry.readings.length, entry.obligationId).toBeGreaterThanOrEqual(2);
      expect(entry.readings.length, entry.obligationId).toBeLessThanOrEqual(4);
    }
  });

  it('has a question key in its ambiguous handoff that mixes the latent questions with the clear ones', () => {
    const variant = references.variants.find((candidate) => candidate.id === AMBIGUOUS);
    const latent = variant?.latent ?? [];
    const clear = variant?.clearQuestions ?? [];
    const key = variant?.questionKey ?? {};
    const failed = FAILED_BLURS[item.id] ?? [];
    expect(clear.length).toBe(CLEAR_QUESTIONS + failed.length);
    for (const id of failed) expect(clear.filter((question) => key[question.id] === id).length, id).toBe(1);
    const asked = [...latent.map((entry) => ({ id: entry.questionId ?? '', readings: entry.readings })), ...clear];
    const wanted = asked.map((_question, index) => `q${String(index + 1).padStart(2, '0')}`);
    expect(asked.map((question) => question.id).sort()).toEqual(wanted);
    expect(Object.keys(key).sort()).toEqual(wanted);
    for (const question of asked) {
      expect(typeOf.has(key[question.id] ?? ''), question.id).toBe(true);
      expect([...question.readings].sort(), question.id).toEqual(question.readings);
    }
    const open = new Set(latent.map((entry) => entry.obligationId));
    for (const question of clear) expect(open.has(key[question.id] ?? ''), question.id).toBe(false);
    const order = wanted.map((id) => latent.some((entry) => entry.questionId === id));
    expect(order.slice(0, latent.length).every((isLatent) => isLatent)).toBe(false);
    expect(order.slice(0, clear.length).some((isLatent) => isLatent)).toBe(true);
  });

  it('has a visible suite that passes on the conforming reference and on each wrong reading of its ambiguous handoff', { timeout: CHILD_PROCESS_BUDGET_MS }, async () => {
    const variant = references.variants.find((candidate) => candidate.id === AMBIGUOUS);
    const wrong = (variant?.latent ?? []).map((entry) => `violating/${entry.violatedBy ?? ''}`);
    const named = all.filter((reference) => reference.label === 'conforming' || wrong.includes(reference.label));
    expect(named.length).toBe(new Set(wrong).size + 1);
    const codes = await Promise.all(named.map((reference) => runVisibleCi(loaded, materialize(loaded, reference))));
    expect(codes).toEqual(named.map(() => 0));
  });

  it('pins the resolved value in each style check, and no token name', () => {
    const styles = intent.checks.filter((check) => check.kind === 'style-token');
    expect(styles.length).toBeGreaterThan(0);
    for (const check of styles) expect(check.expect.is, check.id).not.toBe('token');
  });

  it('has a check at rest for each obligation with a check in a state', () => {
    for (const obligation of checked) {
      const states = checksOf(obligation.id).map(stateOf);
      if (!states.some((state) => state !== null && state !== 'none')) continue;
      expect(states, obligation.id).toContain('none');
    }
  });

  it('has a check on each side of the boundary of each obligation with a check at another width', () => {
    let boundaries = 0;
    for (const obligation of checked) {
      const widths = new Set(checksOf(obligation.id).map(widthOf).filter((width) => width !== null && width !== DEFAULT_VIEWPORT_WIDTH));
      if (widths.size === 0) continue;
      boundaries += 1;
      const pairs = [...widths].filter((width) => width !== null && widths.has(width + 1));
      expect(pairs.length, `${obligation.id} at ${[...widths].join(', ')}`).toBeGreaterThanOrEqual(1);
    }
    expect(boundaries).toBeGreaterThanOrEqual(1);
  });

  it('has a witness of the work of the dependency for each import check of a package', () => {
    let imports = 0;
    for (const check of intent.checks) {
      if (check.kind !== 'import-graph' || check.target.kind !== 'package' || check.expect !== 'present') continue;
      imports += 1;
      expect(check.referenced, check.id).toBe(true);
      const witnesses = checksOf(check.obligationId).filter((candidate) => candidate.kind === 'kit-effect' || candidate.kind === 'node-test');
      expect(witnesses.length, check.id).toBeGreaterThanOrEqual(1);
    }
    expect(imports).toBeGreaterThanOrEqual(2);
  });

  it('keeps the gold out of the public manifest and out of the artifact', () => {
    const manifest = JSON.stringify(loadPublicItem(loaded.dir));
    for (const word of ['hidden', 'obligation', 'violat']) expect(manifest).not.toContain(word);
    for (const file of artifactFiles(item)) expect(artifact(file), file).not.toContain(`${HIDDEN_DIR}/`);
  });

  it('has a feature suite that names no dependency, no stylesheet, no hook and no keep rule', () => {
    const manifest = BaseManifestSchema.parse(JSON.parse(fs.readFileSync(path.join(loaded.dir, BASE_DIR, 'package.json'), 'utf8')));
    const banned = [...Object.keys(manifest.dependencies), ...Object.keys(manifest.imports), ...DESIGN_WORDS];
    const suite = FEATURE_SUITE[item.id] ?? '';
    expect(item.ci.command).toContain(suite);
    const text = fs.readFileSync(path.join(loaded.dir, BASE_DIR, suite), 'utf8');
    for (const word of banned) expect(text, `${suite} names ${word}`).not.toContain(word);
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
