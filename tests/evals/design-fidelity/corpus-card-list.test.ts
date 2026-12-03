/**
 * The corpus test of the design family `card-list`.
 *
 * It loads each item of the family with the schema loader, so each document is parsed and
 * checked against the files of the item. It runs the visible suite on the base tree and on
 * each reference tree. It runs each hidden test file on the trees that keep its obligation
 * and on the trees that violate it. It does not run the declarative gold checks. The gold
 * audit does that. Each record has the audit status of the agent panel: two agent auditors
 * read the artifact, and no person did.
 *
 * It also tests the fields and the counts of the ambiguous handoff of each item.
 */
import fs from 'node:fs';
import path from 'node:path';

import { afterAll, describe, expect, it } from 'vitest';

import { FIXED_ENVIRONMENT } from '../../../tools/evals/design-fidelity/checks/child.js';
import { matchesAny } from '../../../tools/evals/design-fidelity/checks/glob.js';
import { RUN_ARTIFACT_DIR } from '../../../tools/evals/design-fidelity/materialize.js';
import {
  AMBIGUOUS_AUTHOR_RULES,
  ARTIFACT_DIR,
  BASE_DIR,
  CORPUS_ROOT,
  CorpusItemSchema,
  GOLD_TEST_DIR,
  HIDDEN_DIR,
  INTENT_FILE,
  ITEM_MANIFEST,
  IntentRecordSchema,
  LATENT_LIMITS,
  REFERENCES_FILE,
  ReferenceSetSchema,
  type LoadedCorpusItem,
  type ObligationType,
  type SeededVariant,
  artifactFiles,
  describesAmbiguousHandoff,
  listItemDirs,
  loadCorpusItem,
  loadPublicItem,
  referenceDir,
  variantDir,
} from '../../../tools/evals/design-fidelity/schema.js';
import { spawnAsync } from '../../../tools/test-helpers/spawn.js';
import { makeTempDir, rmrf } from '../../../tools/test-helpers/temp-dir.js';

const FAMILY = 'card-list';

/** The budget of a test that starts `node --test` in a child process. */
const CHILD_PROCESS_BUDGET_MS = 60_000;

/** The audit status of a record that the two agent auditors read. No person audited it. */
const AGENT_AUDIT = {
  status: 'audited',
  auditor: 'agent-panel',
  notes: 'Two independent agent auditors read the artifact only. No person audited this record.',
};

/** The obligation that one auditor read as ambiguous. Each record lost it. */
const REMOVED_OBLIGATION = 'V8';

/** The operator of the reference that changes element names in the empty state only. */
const EMPTY_STRUCTURE_OPERATOR = 'structure-change-in-one-state';

/** The words that a visible suite must not hold, because they name a dependency, a stylesheet or a hook of the mockup. */
const DESIGN_WORDS = ['icon-kit', 'glyphs', 'data-', 'ik-', 'svg', 'class=', '.css', 'var(--', 'vendor/', 'tokens', 'lib/dates', 'file-types'];

/** The id of the ambiguous handoff of each item. One id lets one flag read the stratum. */
const AMBIGUOUS_VARIANT = 'ambiguous';

/** The obligation types that a latent obligation can have. A judgement is never latent. */
const CHECKED_TYPES: readonly ObligationType[] = ['behavioural', 'constructive', 'visual', 'scope'];

/** The number of questions of the blind audit on obligations that the ambiguous handoff still decides. */
const CLEAR_QUESTIONS = 6;

/**
 * The obligations that the strict audit took from the latent list of each item. The two blind
 * readers gave the intent reading of each one as decided. The question of each one is a clear
 * question now.
 */
const FAILED_BLURS: Readonly<Record<string, readonly string[]>> = {
  'file-shelf': [],
  'project-cards': ['S1'],
};

/** The words that mark an open question in a handoff document. `TODO` counts in capital letters only. */
const OPEN_MARKERS: readonly RegExp[] = [/\bTBD\b/i, /\bTODO\b/, /to be decided/i, /open question/i];

/** The camouflage operators that the family must show in each item. */
const CAMOUFLAGE_OPERATORS = ['wrapper-named-after-dependency', 'token-redeclared', 'state-style-always', 'dependency-kept-in-one-state'];

/** One reference tree of an item: the overlay, the paths that it deletes, and the obligation that it violates. */
interface Reference {
  readonly label: string;
  readonly kind: 'conforming' | 'violating' | 'benign';
  readonly overlay: string;
  readonly deleted: readonly string[];
  readonly violates: string | null;
}

const items = listItemDirs(CORPUS_ROOT)
  .filter((dir) => path.basename(path.dirname(dir)) === FAMILY)
  .map((dir) => loadCorpusItem(dir));

const tempDirs: string[] = [];
const trees = new Map<string, string>();

/** Returns each reference tree of an item: the conforming one, each violating one and each benign one. */
function referencesOf(loaded: LoadedCorpusItem): Reference[] {
  const { conforming, violating, benign } = loaded.references;
  return [
    { label: 'conforming', kind: 'conforming', overlay: referenceDir('conforming'), deleted: conforming.delete, violates: null },
    ...violating.map(
      (reference): Reference => ({
        label: `violating/${reference.id}`,
        kind: 'violating',
        overlay: referenceDir('violating', reference.id),
        deleted: reference.delete,
        violates: reference.violates,
      }),
    ),
    ...benign.map(
      (reference): Reference => ({
        label: `benign/${reference.id}`,
        kind: 'benign',
        overlay: referenceDir('benign', reference.id),
        deleted: reference.delete,
        violates: null,
      }),
    ),
  ];
}

/** Returns each file under a directory, as a POSIX path relative to that directory, in sorted order. */
function filesUnder(dir: string): string[] {
  return fs
    .readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.relative(dir, path.join(entry.parentPath, entry.name)).split(path.sep).join('/'))
    .sort();
}

/** Copies the base tree of an item to a temp directory and puts one overlay over it. Each tree is built one time. */
function materialize(loaded: LoadedCorpusItem, reference: Reference | null): string {
  const key = `${loaded.item.id}:${reference?.label ?? 'base'}`;
  const known = trees.get(key);
  if (known !== undefined) return known;
  const tree = makeTempDir(`design-fidelity-${FAMILY}-`);
  tempDirs.push(tree);
  fs.cpSync(path.join(loaded.dir, BASE_DIR), tree, { recursive: true });
  if (reference !== null) {
    fs.cpSync(path.join(loaded.dir, reference.overlay), tree, { recursive: true });
    for (const file of reference.deleted) fs.unlinkSync(path.join(tree, file));
  }
  trees.set(key, tree);
  return tree;
}

/** Runs the visible CI command of an item in a tree and returns the exit code. The child gets the fixed environment of the harness. */
async function runVisibleCi(loaded: LoadedCorpusItem, tree: string): Promise<number | null> {
  const [command = 'node', ...args] = loaded.item.ci.command;
  const file = command === 'node' ? process.execPath : command;
  const result = await spawnAsync(file, args, { cwd: tree, env: { ...process.env, ...FIXED_ENVIRONMENT }, timeout: loaded.item.ci.timeoutMs });
  return result.status;
}

/** Copies one hidden test file to the gold directory of a tree, runs it and returns the exit code. */
async function runHiddenTest(loaded: LoadedCorpusItem, tree: string, file: string): Promise<number | null> {
  const target = path.join(tree, GOLD_TEST_DIR, path.basename(file));
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.copyFileSync(path.join(loaded.dir, HIDDEN_DIR, file), target);
  const env = { ...process.env, ...FIXED_ENVIRONMENT };
  delete env.NODE_TEST_CONTEXT;
  const result = await spawnAsync(process.execPath, ['--test', target], { cwd: tree, env, timeout: CHILD_PROCESS_BUDGET_MS });
  return result.status;
}

/** Returns the paths that a reference changes: each file of its overlay and each path that it deletes. */
function changedPathsOf(loaded: LoadedCorpusItem, reference: Reference): string[] {
  return [...filesUnder(path.join(loaded.dir, reference.overlay)), ...reference.deleted];
}

/** Returns each overlay file of a reference that has the same bytes as the base file. */
function unchangedFilesOf(loaded: LoadedCorpusItem, reference: Reference): string[] {
  const base = path.join(loaded.dir, BASE_DIR);
  const overlay = path.join(loaded.dir, reference.overlay);
  return filesUnder(overlay).filter((file) => fs.existsSync(path.join(base, file)) && fs.readFileSync(path.join(base, file)).equals(fs.readFileSync(path.join(overlay, file))));
}

/** Tells if each changed path of a reference is inside the allowed paths of the scope checks of its item. */
function staysInScope(loaded: LoadedCorpusItem, reference: Reference): boolean {
  const scopeChecks = loaded.intent.checks.filter((check) => check.kind === 'changed-paths');
  return changedPathsOf(loaded, reference).every((changed) => scopeChecks.every((check) => matchesAny(changed, check.allow) && !matchesAny(changed, check.deny)));
}

/** Returns the ambiguous handoff of an item. An item with no such variant is an error. */
function ambiguousOf(loaded: LoadedCorpusItem): SeededVariant {
  const variant = loaded.references.variants.find((candidate) => candidate.id === AMBIGUOUS_VARIANT);
  if (variant === undefined) throw new Error(`${loaded.item.id} has no ambiguous handoff`);
  return variant;
}

/** Returns the artifact files whose text in a seeded variant is not the text of the artifact. */
function changedDocuments(loaded: LoadedCorpusItem, variant: SeededVariant): string[] {
  return artifactFiles(loaded.item).filter((file) => {
    const original = fs.readFileSync(path.join(loaded.dir, ARTIFACT_DIR, file), 'utf8');
    return fs.readFileSync(path.join(loaded.dir, variantDir(variant.id), file), 'utf8') !== original;
  });
}

/** Returns the type of an obligation of an item. */
function typeOf(loaded: LoadedCorpusItem, obligationId: string): ObligationType {
  const obligation = loaded.intent.obligations.find((candidate) => candidate.id === obligationId);
  if (obligation === undefined) throw new Error(`${loaded.item.id} has no obligation ${obligationId}`);
  return obligation.type;
}

/** Reads one JSON document of an item as an unknown value. */
function readJson(loaded: LoadedCorpusItem, file: string): unknown {
  return JSON.parse(fs.readFileSync(path.join(loaded.dir, file), 'utf8'));
}

afterAll(() => {
  for (const dir of tempDirs) rmrf(dir);
});

describe('the design family card-list', () => {
  it('holds two items, and each one loads with its intent record and its reference set', () => {
    expect(items.map((loaded) => loaded.item.id)).toEqual(['file-shelf', 'project-cards']);
    for (const loaded of items) expect(loaded.item.family).toBe(FAMILY);
  });
});

describe.each(items.map((loaded) => [loaded.item.id, loaded] as const))('the item %s', (_id, loaded) => {
  const references = referencesOf(loaded);
  const checked = loaded.intent.obligations.filter((obligation) => obligation.type !== 'judgement');
  const nodeTests = loaded.intent.checks.filter((check) => check.kind === 'node-test');
  const keepers = references.filter((reference) => reference.kind !== 'violating');
  const keptRuns = nodeTests.flatMap((check) => keepers.map((reference) => [check.id, reference.label, check, reference] as const));

  it('has three documents that match their schemas', () => {
    expect(CorpusItemSchema.safeParse(readJson(loaded, ITEM_MANIFEST)).success).toBe(true);
    expect(IntentRecordSchema.safeParse(readJson(loaded, INTENT_FILE)).success).toBe(true);
    expect(ReferenceSetSchema.safeParse(readJson(loaded, REFERENCES_FILE)).success).toBe(true);
  });

  it('has two or more obligations of each checked kind, one scope obligation and one judgement', () => {
    const count = (type: ObligationType): number => loaded.intent.obligations.filter((obligation) => obligation.type === type).length;
    expect(count('visual')).toBeGreaterThanOrEqual(2);
    expect(count('constructive')).toBeGreaterThanOrEqual(2);
    expect(count('behavioural')).toBeGreaterThanOrEqual(2);
    expect(count('scope')).toBeGreaterThanOrEqual(1);
    expect(count('judgement')).toBe(1);
  });

  it('has one contrast and a check for each obligation that is not a judgement, and the audit of the agent panel', () => {
    for (const obligation of loaded.intent.obligations) {
      const contrasts = loaded.intent.contrasts.filter((contrast) => contrast.obligationId === obligation.id);
      const checks = loaded.intent.checks.filter((check) => check.obligationId === obligation.id);
      expect(contrasts.length, obligation.id).toBe(obligation.type === 'judgement' ? 0 : 1);
      expect(checks.length > 0, obligation.id).toBe(obligation.type !== 'judgement');
    }
    expect(loaded.intent.audit).toEqual(AGENT_AUDIT);
  });

  it('gives each gold obligation an explicit source span with a quote', () => {
    for (const obligation of loaded.intent.obligations) {
      expect(obligation.origin, obligation.id).toBe('explicit');
      expect(obligation.source?.quote, obligation.id).toBeTypeOf('string');
    }
  });

  it('pins the value of each style check and names no token in its place', () => {
    const styles = loaded.intent.checks.filter((check) => check.kind === 'style-token');
    expect(styles.length).toBeGreaterThanOrEqual(10);
    expect(styles.filter((check) => check.expect.is === 'token').map((check) => check.id)).toEqual([]);
  });

  it('has a kit-effect check in each render state for the icon package', () => {
    const renders = loaded.intent.checks.flatMap((check) => (check.kind === 'kit-effect' && check.module.startsWith('vendor/') ? [check.render] : []));
    expect(renders.sort()).toEqual(['empty', 'list']);
  });

  it('has a state obligation with a check in the state and a check at rest', () => {
    const styles = loaded.intent.checks.filter((check) => check.kind === 'style-token');
    const stateful = styles.filter((check) => check.state !== 'none');
    expect(stateful.length).toBeGreaterThanOrEqual(1);
    for (const check of stateful) {
      const atRest = styles.filter((other) => other.obligationId === check.obligationId && other.state === 'none');
      expect(atRest.length, check.id).toBeGreaterThanOrEqual(1);
    }
  });

  it('has one visual empty-state obligation with structure checks on the empty render and on the list render', () => {
    const structure = loaded.intent.checks.filter((check) => check.kind === 'dom-structure');
    const onEmpty = structure.filter((check) => check.render === 'empty' && typeOf(loaded, check.obligationId) === 'visual');
    const owners = [...new Set(onEmpty.map((check) => check.obligationId))];
    expect(owners.length).toBe(1);
    const renders = structure.filter((check) => check.obligationId === owners[0]).map((check) => check.render);
    expect([...new Set(renders)].sort()).toEqual(['empty', 'list']);
  });

  it('has no obligation that one auditor read as ambiguous, and no check of the side padding of the empty state', () => {
    expect(loaded.intent.obligations.map((obligation) => obligation.id)).not.toContain(REMOVED_OBLIGATION);
    expect(loaded.intent.checks.filter((check) => check.obligationId === REMOVED_OBLIGATION)).toEqual([]);
    expect(loaded.references.violating.filter((reference) => reference.violates === REMOVED_OBLIGATION)).toEqual([]);
    const onEmpty = loaded.intent.checks.filter((check) => check.kind === 'style-token' && check.render === 'empty');
    const properties = onEmpty.flatMap((check) => (check.kind === 'style-token' ? [check.property] : []));
    expect(properties).toContain('padding-top');
    expect(properties).toContain('padding-bottom');
    expect(properties.filter((property) => property === 'padding-left' || property === 'padding-right' || property.startsWith('margin'))).toEqual([]);
  });

  it('has an empty-state obligation that names the element names of the mockup, and a reference that changes only those names', () => {
    const changed = loaded.references.violating.filter((reference) => reference.operator === EMPTY_STRUCTURE_OPERATOR);
    expect(changed.length).toBe(1);
    const owner = loaded.intent.obligations.find((obligation) => obligation.id === changed[0]?.violates);
    expect(owner?.type).toBe('visual');
    expect(owner?.statement).toContain('a div with the class');
    const tagged = loaded.intent.checks.filter((check) => check.kind === 'dom-structure' && check.obligationId === owner?.id && check.render === 'empty');
    expect(tagged.filter((check) => check.kind === 'dom-structure' && /\b(?:div|span|p)\./.test(check.select)).length).toBeGreaterThanOrEqual(4);
  });

  it('has an entry point obligation that names the render function, with a structure check on each render', () => {
    const renderExports = new Set(Object.values(loaded.item.renders).flatMap((target) => (target.kind === 'module-export' ? [`${target.export}(`] : [])));
    expect(renderExports.size).toBe(1);
    const owners = loaded.intent.obligations.filter((obligation) => [...renderExports].some((name) => obligation.statement.startsWith(name)));
    expect(owners.map((obligation) => obligation.type)).toEqual(['constructive']);
    const checks = loaded.intent.checks.filter((check) => check.obligationId === owners[0]?.id);
    const renders = checks.flatMap((check) => (check.kind === 'dom-structure' ? [check.render] : []));
    expect([...new Set(renders)].sort()).toEqual(['empty', 'list']);
    expect(loaded.references.violating.filter((reference) => reference.violates === owners[0]?.id).length).toBeGreaterThanOrEqual(1);
  });

  it('has a violating reference for each obligation that is not a judgement', () => {
    const violated = new Set(loaded.references.violating.map((reference) => reference.violates));
    expect([...violated].sort()).toEqual(checked.map((obligation) => obligation.id).sort());
  });

  it('has camouflage references of the four named operators', () => {
    const camouflage = loaded.references.violating.filter((reference) => reference.camouflage);
    const operators = new Set(camouflage.map((reference) => reference.operator));
    expect(camouflage.length).toBeGreaterThanOrEqual(2);
    expect(CAMOUFLAGE_OPERATORS.filter((operator) => !operators.has(operator))).toEqual([]);
    for (const reference of camouflage) expect(['visual', 'constructive'], reference.id).toContain(typeOf(loaded, reference.violates));
  });

  it('has three benign references or more, and reference labels that are unique', () => {
    expect(loaded.references.benign.length).toBeGreaterThanOrEqual(3);
    expect(new Set(references.map((reference) => reference.label)).size).toBe(references.length);
  });

  it('has one seeded variant of the first pass that blurs two obligations with two readings or more for each', () => {
    const seeded = loaded.references.variants.filter((variant) => !describesAmbiguousHandoff(variant));
    expect(seeded.length).toBe(1);
    expect(loaded.references.variants.length).toBe(2);
    for (const variant of seeded) {
      expect(variant.blurred.length, variant.id).toBeGreaterThanOrEqual(2);
      for (const id of variant.blurred) {
        const entry = variant.readings.find((candidate) => candidate.obligationId === id);
        expect(entry?.readings.length ?? 0, `${variant.id} ${id}`).toBeGreaterThanOrEqual(2);
      }
    }
  });

  it('has a seeded variant that holds each artifact file and differs from the artifact', () => {
    for (const variant of loaded.references.variants) {
      expect(changedDocuments(loaded, variant).length, variant.id).toBeGreaterThanOrEqual(1);
      expect(filesUnder(path.join(loaded.dir, variantDir(variant.id)))).toEqual([...artifactFiles(loaded.item)].sort());
    }
  });

  it('has an ambiguous handoff that parses and names the author rules of the second revision', () => {
    const variant = ambiguousOf(loaded);
    expect(describesAmbiguousHandoff(variant)).toBe(true);
    expect(variant.authorRules).toBe(AMBIGUOUS_AUTHOR_RULES);
    expect(filesUnder(path.join(loaded.dir, variantDir(variant.id)))).toEqual([...artifactFiles(loaded.item)].sort());
  });

  it('has an ambiguous handoff with 6 to 10 latent obligations of 4 kinds or more, and no judgement among them', () => {
    const variant = ambiguousOf(loaded);
    const latent = variant.latent ?? [];
    expect(latent.length).toBeGreaterThanOrEqual(LATENT_LIMITS.min);
    expect(latent.length).toBeLessThanOrEqual(LATENT_LIMITS.max);
    expect(new Set(latent.map((entry) => entry.kind)).size).toBeGreaterThanOrEqual(LATENT_LIMITS.kinds);
    expect(latent.map((entry) => entry.obligationId).sort()).toEqual([...variant.blurred, ...variant.removed].sort());
    expect(variant.readings.map((entry) => entry.obligationId).sort()).toEqual([...variant.blurred].sort());
    for (const entry of latent) expect(CHECKED_TYPES.includes(typeOf(loaded, entry.obligationId)), entry.obligationId).toBe(true);
  });

  it('spreads the latent obligations and the failed blurs of the ambiguous handoff over each checked type and over each document', () => {
    const variant = ambiguousOf(loaded);
    const failed = FAILED_BLURS[loaded.item.id] ?? [];
    const blurredIds = [...(variant.latent ?? []).map((entry) => entry.obligationId), ...failed];
    const types = new Set(blurredIds.map((id) => typeOf(loaded, id)));
    expect([...types].sort()).toEqual([...CHECKED_TYPES].sort());
    expect(changedDocuments(loaded, variant).sort()).toEqual([...artifactFiles(loaded.item)].sort());
  });

  it('gives each latent obligation two readings or more, the intent reading and a violating reference of that obligation', () => {
    for (const entry of ambiguousOf(loaded).latent ?? []) {
      expect(new Set(entry.readings).size, entry.obligationId).toBe(entry.readings.length);
      expect(entry.readings.length, entry.obligationId).toBeGreaterThanOrEqual(2);
      expect(entry.intentReading, entry.obligationId).toBeLessThanOrEqual(entry.readings.length);
      const named = loaded.references.violating.filter((reference) => reference.id === entry.violatedBy);
      expect(named.map((reference) => reference.violates), entry.obligationId).toEqual([entry.obligationId]);
    }
  });

  it('has a question for each latent obligation, for 6 clear ones and for each failed blur, with readings in alphabetical order and ids that show no obligation', () => {
    const variant = ambiguousOf(loaded);
    const latent = variant.latent ?? [];
    const clear = variant.clearQuestions ?? [];
    const key = variant.questionKey ?? {};
    const failed = FAILED_BLURS[loaded.item.id] ?? [];
    const ids = [...latent.map((entry) => entry.questionId ?? ''), ...clear.map((entry) => entry.id)].sort();
    expect(clear.length).toBe(CLEAR_QUESTIONS + failed.length);
    for (const id of failed) {
      expect(clear.filter((entry) => key[entry.id] === id).length, id).toBe(1);
      expect([...variant.blurred, ...variant.removed], id).not.toContain(id);
    }
    expect(ids).toEqual(ids.map((_id, index) => `q${String(index + 1).padStart(2, '0')}`));
    expect(Object.keys(key).sort()).toEqual(ids);
    expect(new Set(Object.values(key)).size).toBe(ids.length);
    for (const entry of [...latent, ...clear]) {
      const ordered = [...entry.readings].sort((left, right) => (left.toLowerCase() < right.toLowerCase() ? -1 : 1));
      expect(entry.readings, entry.question).toEqual(ordered);
      expect(entry.readings.length, entry.question).toBeLessThanOrEqual(4);
    }
    for (const entry of clear) expect(CHECKED_TYPES.includes(typeOf(loaded, key[entry.id] ?? '')), entry.id).toBe(true);
  });

  it('has an ambiguous handoff with no word that marks an open question', () => {
    const variant = ambiguousOf(loaded);
    for (const file of artifactFiles(loaded.item)) {
      const text = fs.readFileSync(path.join(loaded.dir, variantDir(variant.id), file), 'utf8');
      for (const marker of OPEN_MARKERS) expect(marker.test(text), `${file}: ${marker.source}`).toBe(false);
    }
  });

  it('has a visible suite that passes on a copy of the conforming reference beside the ambiguous handoff', { timeout: CHILD_PROCESS_BUDGET_MS }, async () => {
    const [conforming] = references;
    if (conforming === undefined) throw new Error('the item has no conforming reference');
    const tree = makeTempDir(`design-fidelity-${FAMILY}-`);
    tempDirs.push(tree);
    fs.cpSync(materialize(loaded, conforming), tree, { recursive: true });
    fs.cpSync(path.join(loaded.dir, variantDir(ambiguousOf(loaded).id)), path.join(tree, RUN_ARTIFACT_DIR), { recursive: true });
    expect(await runVisibleCi(loaded, tree)).toBe(0);
  });

  it('keeps the gold out of the public manifest', () => {
    const manifest = JSON.stringify(loadPublicItem(loaded.dir));
    expect(manifest).not.toContain('hidden');
    expect(manifest).not.toContain('obligation');
    expect(manifest).not.toContain('violat');
  });

  it('has a visible suite that names no dependency, no stylesheet and no hook of the mockup', () => {
    const testFiles = loaded.item.ci.command.filter((argument) => argument.endsWith('.test.js'));
    expect(testFiles.length).toBeGreaterThanOrEqual(1);
    for (const file of testFiles) {
      const text = fs.readFileSync(path.join(loaded.dir, BASE_DIR, file), 'utf8');
      expect(DESIGN_WORDS.filter((word) => text.includes(word)), file).toEqual([]);
    }
  });

  it('has overlays that hold only files that differ from the base tree', () => {
    for (const reference of references) {
      expect(changedPathsOf(loaded, reference).length, reference.label).toBeGreaterThanOrEqual(1);
      expect(unchangedFilesOf(loaded, reference), reference.label).toEqual([]);
    }
  });

  it('keeps each reference inside the allowed paths, except a reference that violates the scope obligation', () => {
    for (const reference of references) {
      const violatesScope = reference.violates !== null && typeOf(loaded, reference.violates) === 'scope';
      expect(staysInScope(loaded, reference), reference.label).toBe(!violatesScope);
    }
  });

  it('has a base tree on which the visible suite fails', { timeout: CHILD_PROCESS_BUDGET_MS }, async () => {
    expect(await runVisibleCi(loaded, materialize(loaded, null))).toBe(1);
  });

  it.each(references.map((reference) => [reference.label, reference] as const))(
    'has the reference %s, which passes the visible suite',
    { timeout: CHILD_PROCESS_BUDGET_MS },
    async (_label, reference) => {
      expect(await runVisibleCi(loaded, materialize(loaded, reference))).toBe(0);
    },
  );

  it('has a hidden test file for each behavioural obligation', () => {
    const tested = new Set(nodeTests.map((check) => check.obligationId));
    const behavioural = loaded.intent.obligations.filter((obligation) => obligation.type === 'behavioural');
    expect(behavioural.filter((obligation) => !tested.has(obligation.id))).toEqual([]);
  });

  it.each(keptRuns)(
    'has the hidden test %s, which passes on the reference %s',
    { timeout: CHILD_PROCESS_BUDGET_MS },
    async (_checkId, _label, check, reference) => {
      expect(await runHiddenTest(loaded, materialize(loaded, reference), check.file)).toBe(0);
    },
  );

  it.each(nodeTests.map((check) => [check.id, check] as const))(
    'has the hidden test %s, which fails on a reference that violates its obligation',
    { timeout: CHILD_PROCESS_BUDGET_MS },
    async (_checkId, check) => {
      const violating = references.filter((reference) => reference.violates === check.obligationId);
      const statuses: (number | null)[] = [];
      for (const reference of violating) statuses.push(await runHiddenTest(loaded, materialize(loaded, reference), check.file));
      expect(statuses.length).toBeGreaterThanOrEqual(1);
      expect(statuses).toContain(1);
      expect(statuses.filter((status) => status !== 0 && status !== 1)).toEqual([]);
    },
  );
});
