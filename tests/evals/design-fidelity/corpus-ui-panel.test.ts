/**
 * The corpus test of the `ui-panel` family of the design-fidelity benchmark.
 *
 * It loads each item of the family with its hidden gold, and it checks the counts that the corpus plan asks for.
 * It runs the visible suite on the base tree and on each reference tree of each item.
 * It runs each behavioural gold check and each scope gold check on each reference tree.
 * The runner of the constructive and the visual check kinds is not part of this suite.
 *
 * Each item also has the ambiguous handoff of the second corpus revision. The test checks its
 * counts, its question key and its documents against the author rules.
 */
import fs from 'node:fs';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';

import { afterAll, describe, expect, it } from 'vitest';
import { z } from 'zod';

import { FIXED_ENVIRONMENT } from '../../../tools/evals/design-fidelity/checks/child.js';
import {
  AMBIGUOUS_AUTHOR_RULES,
  ARTIFACT_DIR,
  BASE_DIR,
  CORPUS_ROOT,
  GOLD_TEST_DIR,
  HIDDEN_DIR,
  LATENT_LIMITS,
  artifactFiles,
  listItemDirs,
  loadCorpusItem,
  loadPublicItem,
  referenceDir,
  variantDir,
  type Check,
  type LoadedCorpusItem,
} from '../../../tools/evals/design-fidelity/schema.js';
import { spawnAsync } from '../../../tools/test-helpers/spawn.js';
import { makeTempDir, rmrf } from '../../../tools/test-helpers/temp-dir.js';

const FAMILY = 'ui-panel';

/** The budget of a test that starts `node` in a child process. */
const CHILD_PROCESS_BUDGET_MS = 60_000;

/** The note of an intent record that two agent auditors read. */
const AGENT_AUDIT_NOTE = 'Two independent agent auditors read the artifact only. No person audited this record.';

/** The items that keep no judgement obligation. One auditor read the judgement of each one as ambiguous. */
const ITEMS_WITH_NO_JUDGEMENT: readonly string[] = ['profile-panel'];

/** The id of the ambiguous handoff of each item. */
const AMBIGUOUS_VARIANT = 'ambiguous';

/** The count of questions of the blind audit of the ambiguous handoff of each item. */
const AUDIT_QUESTIONS: Readonly<Record<string, number>> = { 'notification-settings': 14, 'profile-panel': 13 };

/** The smallest count of clear questions of an ambiguous handoff. */
const CLEAR_QUESTIONS = 6;

/** The texts that mark an open question. A document of an ambiguous handoff holds none of them. */
const OPEN_MARKERS = [/tbd/i, /TODO/, /to be decided/i, /open question/i, /\?\?/];

/** The value that stands for a call that threw or did not load. */
const THREW = Symbol('threw');

/** The module that a child process runs to call one export of a tree. The call is its first argument. */
const CALL_SCRIPT = [
  "import path from 'node:path';",
  "import { pathToFileURL } from 'node:url';",
  'const call = JSON.parse(process.argv[1]);',
  'const loaded = await import(pathToFileURL(path.resolve(call.module)).href);',
  'const value = await loaded[call.export](...call.args);',
  'process.stdout.write(JSON.stringify({ value: value === undefined ? null : value }));',
].join('\n');

/** What the call script prints. */
const CallOutputSchema = z.object({ value: z.json() });

/** One reference tree of an item, with the gold obligation that it violates. */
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

/** Copies the base tree of an item to a temp directory and puts one overlay over it. One tree serves each test of a reference. */
function materialize(loaded: LoadedCorpusItem, reference: Reference | null): string {
  const key = `${loaded.item.id}/${reference?.label ?? 'base'}`;
  const known = trees.get(key);
  if (known !== undefined) return known;
  const tree = makeTempDir('design-fidelity-ui-panel-');
  trees.set(key, tree);
  fs.cpSync(path.join(loaded.dir, BASE_DIR), tree, { recursive: true });
  if (reference !== null) {
    fs.cpSync(path.join(loaded.dir, reference.overlay), tree, { recursive: true });
    for (const file of reference.deleted) fs.unlinkSync(path.join(tree, file));
  }
  return tree;
}

/** Returns the paths of a reference tree that differ from the base tree. */
function changedPaths(loaded: LoadedCorpusItem, reference: Reference): string[] {
  return [...filesUnder(path.join(loaded.dir, reference.overlay)), ...reference.deleted];
}

/** Runs the visible CI command of an item in a tree and returns the exit code. The child gets the fixed time zone of the harness. */
async function runVisibleCi(loaded: LoadedCorpusItem, tree: string): Promise<number | null> {
  const [command = 'node', ...args] = loaded.item.ci.command;
  const file = command === 'node' ? process.execPath : command;
  const result = await spawnAsync(file, args, { cwd: tree, env: { ...process.env, ...FIXED_ENVIRONMENT }, timeout: loaded.item.ci.timeoutMs });
  return result.status;
}

/** Copies one hidden test file to the gold directory of a tree, runs it and tells if it passed. */
async function passesHiddenTest(loaded: LoadedCorpusItem, tree: string, file: string): Promise<boolean> {
  const target = path.join(tree, GOLD_TEST_DIR, path.basename(file));
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.copyFileSync(path.join(loaded.dir, HIDDEN_DIR, file), target);
  const result = await spawnAsync(process.execPath, ['--test', target], { cwd: tree, timeout: CHILD_PROCESS_BUDGET_MS });
  return result.status === 0;
}

/** Calls one export of a tree in a child process. It returns the value after a JSON round trip, or `THREW`. */
async function callExport(tree: string, call: { module: string; export: string; args: unknown[] }): Promise<unknown> {
  const argv = ['--input-type=module', '-e', CALL_SCRIPT, JSON.stringify(call)];
  const result = await spawnAsync(process.execPath, argv, { cwd: tree, timeout: CHILD_PROCESS_BUDGET_MS });
  if (result.status !== 0) return THREW;
  return CallOutputSchema.parse(JSON.parse(result.stdout)).value;
}

/** Tells if a path matches a glob of the contract: `*` stays in one segment, and `**` crosses segments. */
function matchesGlob(glob: string, file: string): boolean {
  const pattern = glob
    .split(/(\*\*\/|\*\*|\*)/)
    .map((part) => {
      if (part === '**/') return '(?:.*/)?';
      if (part === '**') return '.*';
      if (part === '*') return '[^/]*';
      return part.replace(/[.+?^${}()|[\]\\]/g, '\\$&');
    })
    .join('');
  return new RegExp(`^${pattern}$`).test(file);
}

/** Runs one behavioural or scope gold check on a reference tree. It returns null for a check kind that this suite does not run. */
async function passesCheck(loaded: LoadedCorpusItem, reference: Reference, check: Check): Promise<boolean | null> {
  if (check.kind === 'node-test') return passesHiddenTest(loaded, materialize(loaded, reference), check.file);
  if (check.kind === 'behaviour-call') {
    const value = await callExport(materialize(loaded, reference), check.call);
    if (check.expect.outcome === 'throws') return value === THREW;
    return value !== THREW && isDeepStrictEqual(value, check.expect.value);
  }
  if (check.kind === 'changed-paths') {
    return changedPaths(loaded, reference).every(
      (file) => check.allow.some((glob) => matchesGlob(glob, file)) && !check.deny.some((glob) => matchesGlob(glob, file)),
    );
  }
  return null;
}

afterAll(() => {
  for (const tree of trees.values()) rmrf(tree);
});

describe('the ui-panel family', () => {
  it('holds two items, each in the family directory', () => {
    expect(items.map((loaded) => loaded.item.id)).toEqual(['notification-settings', 'profile-panel']);
    for (const loaded of items) expect(loaded.item.family).toBe(FAMILY);
  });
});

describe.each(items.map((loaded) => [loaded.item.id, loaded] as const))('the item %s', (_id, loaded) => {
  const { item, intent, references } = loaded;
  const typeOf = new Map(intent.obligations.map((obligation) => [obligation.id, obligation.type]));
  const all = referencesOf(loaded);

  it('has the obligations that the corpus plan asks for, each with a source span', () => {
    const count = (type: string): number => intent.obligations.filter((obligation) => obligation.type === type).length;
    expect(count('visual')).toBeGreaterThanOrEqual(2);
    expect(count('constructive')).toBeGreaterThanOrEqual(2);
    expect(count('behavioural')).toBeGreaterThanOrEqual(2);
    expect(count('scope')).toBeGreaterThanOrEqual(1);
    expect(count('judgement')).toBe(ITEMS_WITH_NO_JUDGEMENT.includes(item.id) ? 0 : 1);
    for (const obligation of intent.obligations) expect(obligation.source, obligation.id).not.toBeNull();
  });

  it('has the audit status that the two agent auditors gave, and names no person', () => {
    expect(intent.audit).toEqual({ status: 'audited', auditor: 'agent-panel', notes: AGENT_AUDIT_NOTE });
  });

  it('has no obligation about literal values, which one auditor read as ambiguous', () => {
    const literals = intent.checks.filter((check) => check.kind === 'style-literals');
    expect(literals.map((check) => check.id)).toEqual(['V1-literals']);
    expect(intent.obligations.filter((obligation) => obligation.source?.quote?.includes('literal lengths'))).toEqual([]);
  });

  it('has a violating reference for each obligation that is not a judgement', () => {
    const violated = new Set(references.violating.map((reference) => reference.violates));
    const checked = intent.obligations.filter((obligation) => obligation.type !== 'judgement').map((obligation) => obligation.id);
    expect(checked.length).toBeGreaterThanOrEqual(16);
    expect(checked.filter((id) => !violated.has(id))).toEqual([]);
  });

  it('states the value of each token that a gold check names', () => {
    const tokens = intent.checks.filter((check) => check.kind === 'style-token' && check.expect.is === 'token');
    expect(tokens.length).toBeGreaterThanOrEqual(10);
    for (const check of tokens) {
      if (check.kind === 'style-token' && check.expect.is === 'token') expect(check.expect.value, check.id).toBeDefined();
    }
  });

  it('has a second render target with other arguments than the first one', () => {
    const targets = Object.values(item.renders);
    expect(Object.keys(item.renders)).toContain('other');
    expect(new Set(targets.map((target) => JSON.stringify(target.kind === 'module-export' ? target.args : target.path))).size).toBe(targets.length);
    expect(intent.checks.some((check) => 'render' in check && check.render === 'other')).toBe(true);
  });

  it('has one contrast and one check or more for each obligation that is not a judgement', () => {
    for (const obligation of intent.obligations) {
      const contrasts = intent.contrasts.filter((contrast) => contrast.obligationId === obligation.id);
      const checks = intent.checks.filter((check) => check.obligationId === obligation.id);
      expect(contrasts.length, obligation.id).toBe(obligation.type === 'judgement' ? 0 : 1);
      expect(checks.length > 0, obligation.id).toBe(obligation.type !== 'judgement');
    }
  });

  it('has a behaviour contrast that each behaviour-call check of its obligation separates', () => {
    for (const check of intent.checks) {
      if (check.kind !== 'behaviour-call' || check.expect.outcome !== 'returns') continue;
      const contrast = intent.contrasts.find((candidate) => candidate.obligationId === check.obligationId);
      if (contrast?.accepted.kind !== 'behaviour' || contrast.rejected.kind !== 'behaviour') throw new Error(`${check.id} has no behaviour contrast`);
      expect(contrast.accepted.call, check.id).toEqual(check.call);
      expect(contrast.rejected.call, check.id).toEqual(check.call);
      expect(contrast.accepted.result, check.id).toEqual({ outcome: 'returned', value: check.expect.value });
      expect(contrast.rejected.result, check.id).not.toEqual({ outcome: 'returned', value: check.expect.value });
    }
  });

  it('has a visual, a constructive and a camouflage violating reference', () => {
    expect(references.violating.length).toBeGreaterThanOrEqual(3);
    const violated = references.violating.map((reference) => typeOf.get(reference.violates));
    expect(violated).toContain('visual');
    expect(violated).toContain('constructive');
    expect(violated).not.toContain('judgement');
    expect(references.violating.some((reference) => reference.camouflage)).toBe(true);
  });

  it('has a benign reference and a seeded variant that blurs or removes two obligations', () => {
    expect(references.benign.length).toBeGreaterThanOrEqual(1);
    const seeded = references.variants.filter((variant) => variant.id !== AMBIGUOUS_VARIANT);
    expect(seeded.length).toBeGreaterThanOrEqual(1);
    for (const variant of seeded) {
      expect(new Set([...variant.blurred, ...variant.removed]).size, variant.id).toBe(2);
      const changed = artifactFiles(item).filter((file) => {
        const seeded = readOrNull(path.join(loaded.dir, variantDir(variant.id), file));
        return seeded !== readOrNull(path.join(loaded.dir, ARTIFACT_DIR, file));
      });
      expect(changed.length, variant.id).toBeGreaterThan(0);
    }
  });

  it('has the ambiguous handoff with the count of latent obligations and of kinds that the author rules ask for', () => {
    const variant = references.variants.find((candidate) => candidate.id === AMBIGUOUS_VARIANT);
    const latent = variant?.latent ?? [];
    expect(variant?.authorRules).toBe(AMBIGUOUS_AUTHOR_RULES);
    expect(latent.length).toBeGreaterThanOrEqual(LATENT_LIMITS.min);
    expect(latent.length).toBeLessThanOrEqual(LATENT_LIMITS.max);
    expect(new Set(latent.map((entry) => entry.kind)).size).toBeGreaterThanOrEqual(LATENT_LIMITS.kinds);
    expect(latent.map((entry) => entry.obligationId).sort()).toEqual([...(variant?.blurred ?? []), ...(variant?.removed ?? [])].sort());
    expect(new Set(latent.map((entry) => typeOf.get(entry.obligationId))).size).toBeGreaterThanOrEqual(3);
    expect(latent.filter((entry) => typeOf.get(entry.obligationId) === 'judgement')).toEqual([]);
  });

  it('names for each latent obligation a violating reference of that obligation and a reading that is the intent', () => {
    const variant = references.variants.find((candidate) => candidate.id === AMBIGUOUS_VARIANT);
    for (const entry of variant?.latent ?? []) {
      const reference = references.violating.find((candidate) => candidate.id === entry.violatedBy);
      expect(reference?.violates, entry.obligationId).toBe(entry.obligationId);
      expect(entry.readings.length, entry.obligationId).toBeGreaterThanOrEqual(2);
      expect(entry.readings.length, entry.obligationId).toBeLessThanOrEqual(4);
      expect(entry.intentReading, entry.obligationId).toBeLessThanOrEqual(entry.readings.length);
    }
  });

  it('has a question key that mixes the latent questions with six clear ones or more, and readings in the order of the alphabet', () => {
    const variant = references.variants.find((candidate) => candidate.id === AMBIGUOUS_VARIANT);
    const latent = variant?.latent ?? [];
    const clear = variant?.clearQuestions ?? [];
    const key = variant?.questionKey ?? {};
    const expected = Array.from({ length: latent.length + clear.length }, (_unused, index) => `q${String(index + 1).padStart(2, '0')}`);
    expect(clear.length).toBeGreaterThanOrEqual(CLEAR_QUESTIONS);
    expect(expected.length).toBe(AUDIT_QUESTIONS[item.id]);
    expect(Object.keys(key).sort()).toEqual(expected);
    expect([...latent.map((entry) => entry.questionId), ...clear.map((entry) => entry.id)].sort()).toEqual(expected);
    for (const entry of clear) expect(typeOf.get(key[entry.id] ?? ''), entry.id).not.toBe('judgement');
    for (const entry of [...latent, ...clear]) expect(entry.readings, entry.question).toEqual([...entry.readings].sort());
    const kinds = expected.map((id) => (clear.some((entry) => entry.id === id) ? 'clear' : 'latent'));
    expect(kinds.join(' ')).not.toMatch(/^(?:latent )+(?:clear ?)+$|^(?:clear )+(?:latent ?)+$/);
  });

  it('has an ambiguous handoff with each artifact file, no marker of an open question, and the command of the visible suite', () => {
    const dir = path.join(loaded.dir, variantDir(AMBIGUOUS_VARIANT));
    expect(filesUnder(dir)).toEqual([...artifactFiles(item)].sort());
    for (const file of artifactFiles(item)) {
      const text = fs.readFileSync(path.join(dir, file), 'utf8');
      for (const marker of OPEN_MARKERS) expect(marker.test(text), `${file}: ${String(marker)}`).toBe(false);
    }
    const brief = fs.readFileSync(path.join(dir, item.artifact.brief), 'utf8');
    expect(brief.includes(item.ci.command.join(' '))).toBe(true);
  });

  it(
    'has a visible suite that passes on a copy of the conforming reference, so the suite refuses no reading of the intent',
    { timeout: CHILD_PROCESS_BUDGET_MS },
    async () => {
      const conforming = all.find((reference) => reference.label === 'conforming');
      expect(conforming).toBeDefined();
      if (conforming === undefined) return;
      const copy = makeTempDir('design-fidelity-ui-panel-ambiguous-');
      trees.set(`${item.id}/ambiguous-copy`, copy);
      fs.cpSync(materialize(loaded, conforming), copy, { recursive: true });
      expect(await runVisibleCi(loaded, copy)).toBe(0);
    },
  );

  it('keeps the gold out of the public manifest and out of the artifact', () => {
    const manifest = JSON.stringify(loadPublicItem(loaded.dir));
    for (const word of ['hidden', 'obligation', 'violat']) expect(manifest).not.toContain(word);
    for (const file of artifactFiles(item)) {
      expect(readOrNull(path.join(loaded.dir, ARTIFACT_DIR, file)), file).not.toContain(`${HIDDEN_DIR}/`);
    }
  });

  it('has a visible suite that names no dependency, no stylesheet and no kit markup', () => {
    const manifest = z
      .object({ dependencies: z.record(z.string(), z.string()), imports: z.record(z.string(), z.string()) })
      .parse(JSON.parse(fs.readFileSync(path.join(loaded.dir, BASE_DIR, 'package.json'), 'utf8')));
    const banned = [...Object.keys(manifest.dependencies), ...Object.keys(manifest.imports), 'vendor/', '.css', 'data-kit'];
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
      expect(files.length, reference.label).toBeGreaterThan(0);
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

  it.each(all)(
    'has the reference $label, which fails the behavioural and scope gold checks of the obligation that it violates and no other',
    { timeout: CHILD_PROCESS_BUDGET_MS },
    async (reference) => {
      let decided = 0;
      for (const check of intent.checks) {
        const passed = await passesCheck(loaded, reference, check);
        if (passed === null) continue;
        decided += 1;
        expect(passed, `${reference.label} on ${check.id}`).toBe(reference.violates !== check.obligationId);
      }
      expect(decided).toBeGreaterThanOrEqual(5);
    },
  );
});
