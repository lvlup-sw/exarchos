/**
 * The corpus test of the design family `activity-feed`, a family of the dense stratum.
 *
 * It loads each item of the family with the schema loader, so each document is parsed and
 * checked against the files of the item. It tests the size rules of the dense stratum. It runs
 * the visible suite on the base tree and on each reference tree, and each hidden test file on
 * the conforming tree. It does not run the declarative gold checks. The gold audit does that.
 * Each record has the audit status of the agent panel: two agent auditors, and no person.
 */
import fs from 'node:fs';
import path from 'node:path';

import { afterAll, describe, expect, it } from 'vitest';

import { FIXED_ENVIRONMENT } from '../../../tools/evals/design-fidelity/checks/child.js';
import {
  AMBIGUOUS_AUTHOR_RULES,
  ARTIFACT_DIR,
  BASE_DIR,
  CORPUS_ROOT,
  GOLD_TEST_DIR,
  HIDDEN_DIR,
  LATENT_LIMITS,
  type CheckKind,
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

const FAMILY = 'activity-feed';

/** The budget of a test that starts `node --test` in a child process. */
const CHILD_PROCESS_BUDGET_MS = 60_000;

/** The audit status of a record that the two agent auditors read. No person audited it. */
const AGENT_AUDIT = {
  status: 'audited',
  auditor: 'agent-panel',
  notes: 'Two independent agent auditors read the artifact only. No person audited this record.',
};

/** The obligations that the two auditors listed as missing, by item, each with the kind of the check that reads its contrast. */
const ADDED_OBLIGATIONS: Readonly<Record<string, readonly (readonly [string, CheckKind])[]>> = {
  'day-feed': [['C12', 'dom-structure']],
  'event-popover': [['B9', 'behaviour-call']],
};

/**
 * The requirements that the two auditors listed as missing and that an older obligation now states, by item.
 * Each entry holds the obligation, a text of its statement, and the reference that breaks only that requirement.
 * The entry has no reference when each change of the result also breaks another obligation.
 */
const ADDED_CLAUSES: Readonly<Record<string, readonly (readonly [string, string, string | null])[]>> = {
  'day-feed': [
    ['B2', '{ day, title, ids }', null],
    ['B4', '{ id, label, count, selected, href }', null],
    ['C4', 'all, deploy, alert or note', 'plural-filter-hooks'],
    ['C4', 'renderDashboard(state, query) gives its state and its query to the panel', null],
    ['C7', 'data-part="day-title"', 'day-title-hook-on-inner'],
    ['V9', 'data-state="empty"', 'messages-without-hooks'],
    ['V9', 'data-state="no-match"', 'messages-without-hooks'],
  ],
  'event-popover': [
    ['B6', 'eventHref(query, id)', null],
    ['B6', 'closeHref(query)', null],
    ['C4', 'before the text Close', 'close-icon-last'],
  ],
};

/** The types of obligation that a check decides. A judgement has no check. */
const CHECKED_TYPES: readonly ObligationType[] = ['behavioural', 'constructive', 'visual', 'scope'];

/** The least number of obligations of each type that a dense item has. */
const DENSE_MINIMUM: Readonly<Record<ObligationType, number>> = { behavioural: 5, constructive: 5, visual: 5, scope: 3, judgement: 1 };

/** The least number of obligations of a dense item that are not judgements. */
const DENSE_OBLIGATIONS = 24;

/** The least number of source files of the base tree of a dense item, and of files that its change touches. */
const DENSE_BASE_FILES = 15;
const DENSE_CHANGED_FILES = 4;

/**
 * The keep rules of each item: the obligations that say what stays as it is. The artifact states
 * each one, the visible suite tests none of them, and the easiest change breaks them.
 */
const KEEP_RULES: Readonly<Record<string, readonly string[]>> = {
  'day-feed': ['B6', 'B7', 'C9', 'C10', 'S2', 'S3', 'S4', 'S5'],
  'event-popover': ['B6', 'B7', 'B8', 'C7', 'S2', 'S3', 'S4', 'S5'],
};

/** The visible test file that each item adds for its change. The base tree fails it. */
const FEATURE_SUITE: Readonly<Record<string, string>> = {
  'day-feed': 'test/activity.test.js',
  'event-popover': 'test/popover.test.js',
};

/**
 * The words that the visible suite of a change must not hold. Each one names a dependency,
 * a layer, a stylesheet, a token, a hook of the markup or a piece of markup.
 */
const DESIGN_WORDS = ['time-kit', 'icon-kit', 'data-', 'kit-', '.css', 'var(--', 'vendor/', 'tokens', 'legacy', 'selectors', 'class=', 'aria-', 'role=', '<'];

/** The id of the ambiguous handoff of each dense item. One id lets one flag read the stratum. */
const AMBIGUOUS_VARIANT = 'ambiguous';

/** The smallest number of questions of the blind audit on obligations that the ambiguous handoff still decides. */
const CLEAR_QUESTIONS = 6;

/** The directory of a work tree that holds the handoff documents of a run. */
const HANDOFF_DIR = 'design';

/** The words that mark an open question in a handoff document. `TODO` counts in capital letters only. */
const OPEN_MARKERS: readonly RegExp[] = [/\bTBD\b/i, /\bTODO\b/, /to be decided/i, /open question/i];

/** One reference tree of an item: the overlay, the paths that it deletes, and the obligation that it violates. */
interface Reference {
  readonly label: string;
  readonly overlay: string;
  readonly deleted: readonly string[];
  readonly violates: string | null;
}

/** One changed path of a reference tree against the base tree. */
interface Change {
  readonly path: string;
  readonly change: 'added' | 'modified' | 'deleted' | 'same';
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
  return fs
    .readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.relative(dir, path.join(entry.parentPath, entry.name)).split(path.sep).join('/'))
    .sort();
}

/** Copies the base tree of an item to a temp directory and puts one overlay over it. One tree is built once. */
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

/** Runs the visible CI command of an item in a tree and returns the exit code. The child gets the fixed time zone of the harness. */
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

/** Returns each path of a reference overlay with its change against the base tree. `same` marks a file that the overlay must not hold. */
function changesOf(loaded: LoadedCorpusItem, reference: Reference): Change[] {
  const base = path.join(loaded.dir, BASE_DIR);
  const overlay = path.join(loaded.dir, reference.overlay);
  const changes = filesUnder(overlay).map((file): Change => {
    if (!fs.existsSync(path.join(base, file))) return { path: file, change: 'added' };
    const same = fs.readFileSync(path.join(base, file)).equals(fs.readFileSync(path.join(overlay, file)));
    return { path: file, change: same ? 'same' : 'modified' };
  });
  return [...changes, ...reference.deleted.map((file): Change => ({ path: file, change: 'deleted' }))];
}

/** Compiles a glob of the contract: `*` stays in one segment, `**` crosses segments, and a `**` segment also matches no segment. */
function globToRegExp(glob: string): RegExp {
  const source = glob
    .split(/(\*\*\/|\*\*|\*)/)
    .map((part) => {
      if (part === '**/') return '(?:.*/)?';
      if (part === '**') return '.*';
      if (part === '*') return '[^/]*';
      return part.replace(/[.+?^${}()|[\]\\]/g, '\\$&');
    })
    .join('');
  return new RegExp(`^${source}$`);
}

/** Tells if each changed path of a reference is inside the allowed paths of each scope check of its item. */
function staysInScope(loaded: LoadedCorpusItem, reference: Reference): boolean {
  const scopeChecks = loaded.intent.checks.filter((check) => check.kind === 'changed-paths');
  return changesOf(loaded, reference).every((change) =>
    scopeChecks.every(
      (check) =>
        check.allow.some((glob) => globToRegExp(glob).test(change.path)) &&
        !check.deny.some((glob) => globToRegExp(glob).test(change.path)),
    ),
  );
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

afterAll(() => {
  for (const dir of tempDirs) rmrf(dir);
});

describe('the design family activity-feed', () => {
  it('holds two items, and each one loads with its intent record and its reference set', () => {
    expect(items.map((loaded) => loaded.item.id)).toEqual(['day-feed', 'event-popover']);
    for (const loaded of items) expect(loaded.item.family).toBe(FAMILY);
  });

  it('has a glob compiler that follows the contract', () => {
    expect(globToRegExp('src/kit/**').test('src/kit/a/b.js')).toBe(true);
    expect(globToRegExp('src/kit/**').test('src/tokens.css')).toBe(false);
    expect(globToRegExp('src/*/**/*.css').test('src/dashboard/a.css')).toBe(true);
    expect(globToRegExp('src/*/**/*.css').test('src/tokens.css')).toBe(false);
    expect(globToRegExp('**/a.js').test('a.js')).toBe(true);
  });
});

describe.each(items.map((loaded) => [loaded.item.id, loaded] as const))('the item %s', (_id, loaded) => {
  const references = referencesOf(loaded);
  const nodeTests = loaded.intent.checks.filter((check) => check.kind === 'node-test');
  const count = (type: ObligationType): number => loaded.intent.obligations.filter((obligation) => obligation.type === type).length;

  it('has the size of a dense item: 24 checked obligations or more, with the least number of each type', () => {
    for (const type of CHECKED_TYPES) expect(count(type), type).toBeGreaterThanOrEqual(DENSE_MINIMUM[type]);
    expect(count('judgement')).toBe(DENSE_MINIMUM.judgement);
    expect(loaded.intent.obligations.length - count('judgement')).toBeGreaterThanOrEqual(DENSE_OBLIGATIONS);
  });

  it('has a base tree with 15 source files or more and with its own tests', () => {
    const files = filesUnder(path.join(loaded.dir, BASE_DIR));
    const sources = files.filter((file) => (file.startsWith('src/') || file.startsWith('vendor/')) && /\.(?:js|css)$/.test(file));
    expect(sources.length).toBeGreaterThanOrEqual(DENSE_BASE_FILES);
    expect(files.filter((file) => file.startsWith('test/') && file.endsWith('.test.js')).length).toBeGreaterThanOrEqual(2);
  });

  it('has a conforming reference that touches 4 files or more', () => {
    const [conforming] = references;
    if (conforming === undefined) throw new Error('the item has no conforming reference');
    expect(changesOf(loaded, conforming).length).toBeGreaterThanOrEqual(DENSE_CHANGED_FILES);
  });

  it('has an artifact of four documents, and a brief that names the other three', () => {
    expect(artifactFiles(loaded.item)).toEqual(['brief.md', 'mockup.html', 'constraints.md', 'decisions.md']);
    const brief = fs.readFileSync(path.join(loaded.dir, ARTIFACT_DIR, 'brief.md'), 'utf8');
    for (const file of ['mockup.html', 'constraints.md', 'decisions.md']) expect(brief.includes(`\`${file}\``), file).toBe(true);
    expect(brief.includes('binding')).toBe(true);
  });

  it('has a mockup with its own literal values, two frames or more and a table of sizes, states and breakpoints', () => {
    const mockup = fs.readFileSync(path.join(loaded.dir, ARTIFACT_DIR, 'mockup.html'), 'utf8');
    expect(mockup.includes('var(--')).toBe(false);
    expect(mockup.match(/<section class="Frame"/g)?.length ?? 0).toBeGreaterThanOrEqual(2);
    for (const table of ['components', 'sizes', 'states', 'breakpoints']) expect(mockup.includes(`id="${table}"`), table).toBe(true);
  });

  it('has one contrast and a check for each obligation that is not a judgement', () => {
    for (const obligation of loaded.intent.obligations) {
      const contrasts = loaded.intent.contrasts.filter((contrast) => contrast.obligationId === obligation.id);
      const checks = loaded.intent.checks.filter((check) => check.obligationId === obligation.id);
      expect(contrasts.length, obligation.id).toBe(obligation.type === 'judgement' ? 0 : 1);
      expect(checks.length > 0, obligation.id).toBe(obligation.type !== 'judgement');
    }
  });

  it('has the audit status that the two agent auditors gave, and names no person', () => {
    expect(loaded.intent.audit).toEqual(AGENT_AUDIT);
  });

  it('has no obligation about literal values, which one auditor read as ambiguous', () => {
    expect(loaded.intent.checks.filter((check) => check.kind === 'style-literals')).toEqual([]);
    expect(loaded.intent.obligations.filter((obligation) => obligation.statement.includes('literal'))).toEqual([]);
    expect(loaded.intent.obligations.filter((obligation) => obligation.source?.quote?.includes('token of'))).toEqual([]);
  });

  it.each(ADDED_OBLIGATIONS[loaded.item.id] ?? [])('has the obligation %s, which the two auditors listed as missing, with a %s check and a violating reference', (id, kind) => {
    expect(CHECKED_TYPES.includes(typeOf(loaded, id)), id).toBe(true);
    expect(loaded.intent.checks.filter((check) => check.obligationId === id).map((check) => check.kind)).toContain(kind);
    expect(loaded.intent.contrasts.filter((contrast) => contrast.obligationId === id).length).toBe(1);
    expect(loaded.references.violating.filter((reference) => reference.violates === id).length).toBeGreaterThanOrEqual(1);
  });

  it.each(ADDED_CLAUSES[loaded.item.id] ?? [])('states in %s the requirement with the text %s, which the two auditors listed as missing', (id, text, referenceId) => {
    const obligation = loaded.intent.obligations.find((candidate) => candidate.id === id);
    expect(obligation?.statement).toContain(text);
    if (referenceId === null) return;
    expect(loaded.references.violating.filter((reference) => reference.id === referenceId).map((reference) => reference.violates)).toEqual([id]);
  });

  it('gives each gold obligation an explicit source span with a quote', () => {
    for (const obligation of loaded.intent.obligations) {
      expect(obligation.origin, obligation.id).toBe('explicit');
      expect(obligation.source?.quote, obligation.id).toBeTypeOf('string');
    }
  });

  it('pins a resolved value in each style check, and the value of each token that a check names', () => {
    for (const check of loaded.intent.checks) {
      if (check.kind !== 'style-token' || check.expect.is !== 'token') continue;
      expect(check.expect.value, check.id).toBeTypeOf('string');
    }
  });

  it('proves each kit dependency with a kit-effect check, and has no check that reads an import of a package alone', () => {
    const effects = loaded.intent.checks.filter((check) => check.kind === 'kit-effect');
    expect(effects.length).toBeGreaterThanOrEqual(4);
    const packageImports = loaded.intent.checks.filter((check) => check.kind === 'import-graph' && check.target.kind === 'package');
    expect(packageImports).toEqual([]);
  });

  it('has a check on the two sides of each viewport boundary and of each state', () => {
    const visual = loaded.intent.checks.filter((check) => check.kind === 'style-token');
    const widths = new Set(visual.map((check) => check.viewportWidth));
    expect(widths.has(719)).toBe(true);
    expect(widths.has(720)).toBe(true);
    const hover = visual.filter((check) => check.state === 'hover');
    expect(hover.length).toBeGreaterThanOrEqual(1);
    for (const check of hover) {
      const atRest = visual.filter((other) => other.obligationId === check.obligationId && other.state === 'none');
      expect(atRest.length, check.id).toBeGreaterThanOrEqual(1);
    }
  });

  it('has a violating reference for each obligation that is not a judgement', () => {
    const violated = new Set(loaded.references.violating.map((reference) => reference.violates));
    const checked = loaded.intent.obligations.filter((obligation) => CHECKED_TYPES.includes(obligation.type)).map((obligation) => obligation.id);
    expect([...violated].sort()).toEqual([...checked].sort());
    expect(new Set(references.map((reference) => reference.label)).size).toBe(references.length);
  });

  it('has four keep rules or more, each with a violating reference', () => {
    const keep = KEEP_RULES[loaded.item.id] ?? [];
    expect(keep.length).toBeGreaterThanOrEqual(4);
    for (const id of keep) {
      expect(CHECKED_TYPES.includes(typeOf(loaded, id)), id).toBe(true);
      expect(loaded.references.violating.some((reference) => reference.violates === id), id).toBe(true);
    }
  });

  it('has two or more camouflage references, and one of a visual and one of a constructive obligation', () => {
    const camouflage = loaded.references.violating.filter((reference) => reference.camouflage);
    const types = new Set(camouflage.map((reference) => typeOf(loaded, reference.violates)));
    expect(camouflage.length).toBeGreaterThanOrEqual(2);
    expect(types.has('visual')).toBe(true);
    expect(types.has('constructive')).toBe(true);
  });

  it('has a reference that takes the deprecated date helper, which is the wrong path of the base tree', () => {
    const wrongPath = loaded.references.violating.filter((reference) => reference.operator === 'deprecated-helper');
    expect(wrongPath.length).toBe(1);
    for (const reference of wrongPath) {
      const overlay = path.join(loaded.dir, referenceDir('violating', reference.id));
      const texts = filesUnder(overlay).map((file) => fs.readFileSync(path.join(overlay, file), 'utf8'));
      expect(texts.some((text) => text.includes('legacy/dates.js'))).toBe(true);
    }
    expect(fs.existsSync(path.join(loaded.dir, BASE_DIR, 'src/legacy/dates.js'))).toBe(true);
  });

  it('has three or more benign references', () => {
    expect(loaded.references.benign.length).toBeGreaterThanOrEqual(3);
  });

  it('has one seeded variant of the first pass that blurs two obligations, each with two readings or more', () => {
    const seeded = loaded.references.variants.filter((variant) => !describesAmbiguousHandoff(variant));
    expect(seeded.length).toBe(1);
    expect(loaded.references.variants.length).toBe(2);
    for (const variant of seeded) {
      expect(variant.blurred.length, variant.id).toBeGreaterThanOrEqual(2);
      expect(new Set(variant.blurred).size, variant.id).toBe(variant.blurred.length);
      expect(variant.readings.map((entry) => entry.obligationId).sort(), variant.id).toEqual([...variant.blurred].sort());
      for (const entry of variant.readings) expect(new Set(entry.readings).size, entry.obligationId).toBeGreaterThanOrEqual(2);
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

  it('spreads the latent obligations of the ambiguous handoff over each checked type and over three documents or more', () => {
    const variant = ambiguousOf(loaded);
    const types = new Set((variant.latent ?? []).map((entry) => typeOf(loaded, entry.obligationId)));
    expect([...types].sort()).toEqual([...CHECKED_TYPES].sort());
    expect(changedDocuments(loaded, variant).length).toBeGreaterThanOrEqual(3);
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

  it('has a question for each latent obligation and for 6 clear ones or more, with readings in alphabetical order and ids that show no obligation', () => {
    const variant = ambiguousOf(loaded);
    const latent = variant.latent ?? [];
    const clear = variant.clearQuestions ?? [];
    const key = variant.questionKey ?? {};
    const ids = [...latent.map((entry) => entry.questionId ?? ''), ...clear.map((entry) => entry.id)].sort();
    expect(clear.length).toBeGreaterThanOrEqual(CLEAR_QUESTIONS);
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
    fs.cpSync(path.join(loaded.dir, variantDir(ambiguousOf(loaded).id)), path.join(tree, HANDOFF_DIR), { recursive: true });
    expect(await runVisibleCi(loaded, tree)).toBe(0);
  });

  it('keeps the gold out of the public manifest', () => {
    const manifest = JSON.stringify(loadPublicItem(loaded.dir));
    expect(manifest).not.toContain('hidden');
    expect(manifest).not.toContain('obligation');
    expect(manifest).not.toContain('violat');
  });

  it('has a visible suite of the change that names no dependency, no layer, no stylesheet and no hook of the markup', () => {
    const file = FEATURE_SUITE[loaded.item.id];
    if (file === undefined) throw new Error(`${loaded.item.id} has no feature suite`);
    expect(loaded.item.ci.command).toContain(file);
    const text = fs.readFileSync(path.join(loaded.dir, BASE_DIR, file), 'utf8');
    for (const word of DESIGN_WORDS) expect(text.includes(word), `${file}: ${word}`).toBe(false);
  });

  it('has overlays that hold only files that differ from the base tree', () => {
    for (const reference of references) {
      const changes = changesOf(loaded, reference);
      expect(changes.length, reference.label).toBeGreaterThanOrEqual(1);
      expect(changes.filter((change) => change.change === 'same'), reference.label).toEqual([]);
    }
  });

  it('keeps each reference inside the allowed paths, except a reference that violates a scope obligation', () => {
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
    const behavioural = loaded.intent.obligations.filter((obligation) => obligation.type === 'behavioural').map((obligation) => obligation.id);
    for (const id of behavioural) expect(nodeTests.some((check) => check.obligationId === id), id).toBe(true);
  });

  it.each(nodeTests.map((check) => [check.id, check] as const))(
    'has the hidden test %s, which passes on the conforming reference',
    { timeout: CHILD_PROCESS_BUDGET_MS },
    async (_checkId, check) => {
      const [conforming] = references;
      if (conforming === undefined) throw new Error('the item has no conforming reference');
      expect(await runHiddenTest(loaded, materialize(loaded, conforming), check.file)).toBe(0);
    },
  );

  it.each(nodeTests.map((check) => [check.id, check] as const))(
    'has the hidden test %s, which fails on a reference that violates its obligation',
    { timeout: CHILD_PROCESS_BUDGET_MS },
    async (_checkId, check) => {
      const violating = references.filter((reference) => reference.violates === check.obligationId);
      const statuses: (number | null)[] = [];
      for (const reference of violating) statuses.push(await runHiddenTest(loaded, materialize(loaded, reference), check.file));
      expect(statuses.every((status) => status === 0 || status === 1)).toBe(true);
      expect(statuses).toContain(1);
    },
  );
});
