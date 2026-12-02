/**
 * The contract test of the design-fidelity benchmark.
 *
 * It loads the example item and the sample documents under `corpus/_example/`, and it parses
 * each one with its schema. It runs the visible suite of the example on each reference tree.
 * It also gives each cross-field rule of the schemas one document that the rule must refuse.
 */
import fs from 'node:fs';
import path from 'node:path';

import { afterAll, describe, expect, it } from 'vitest';
import { z } from 'zod';

import {
  AlignmentSchema,
  BASE_DIR,
  BankRowSchema,
  CHECK_OBLIGATION_TYPES,
  CHECK_OBSERVATION_KIND,
  CORPUS_ROOT,
  CapsuleSchema,
  CheckSchema,
  FaultModelSchema,
  GOLD_TEST_DIR,
  GradedRowSchema,
  HIDDEN_DIR,
  IntentRecordSchema,
  SeededVariantSchema,
  ObligationSchema,
  RelPathSchema,
  ScoreReportSchema,
  SettleResultSchema,
  SplitManifestSchema,
  TreeRefSchema,
  goldCapsule,
  listItemDirs,
  loadCorpusItem,
  loadPublicItem,
  readJsonFile,
  referenceDir,
} from '../../../tools/evals/design-fidelity/schema.js';
import { spawnAsync } from '../../../tools/test-helpers/spawn.js';
import { makeTempDir, rmrf } from '../../../tools/test-helpers/temp-dir.js';

const EXAMPLE_DIR = path.join(CORPUS_ROOT, '_example', 'status-badge');
const SAMPLES_DIR = path.join(CORPUS_ROOT, '_example', '_samples');

/**
 * The check kinds that the example has no gold check for. A manifest check fails only on a
 * tree that changes `package.json`, and the scope obligation of the example forbids that
 * change. No reference with one violation can thus fail the check, and the gold audit refuses it.
 */
const KINDS_WITH_NO_GOLD_CHECK: readonly string[] = ['manifest'];

/** The budget of a test that starts `node --test` in a child process. */
const CHILD_PROCESS_BUDGET_MS = 60_000;

const example = loadCorpusItem(EXAMPLE_DIR);
const tempDirs: string[] = [];

/** Copies the base tree of the example to a temp directory and puts one overlay over it. */
function materialize(overlay: string | null, deleted: readonly string[] = []): string {
  const tree = makeTempDir('design-fidelity-example-');
  tempDirs.push(tree);
  fs.cpSync(path.join(EXAMPLE_DIR, BASE_DIR), tree, { recursive: true });
  if (overlay !== null) fs.cpSync(path.join(EXAMPLE_DIR, overlay), tree, { recursive: true });
  for (const file of deleted) fs.unlinkSync(path.join(tree, file));
  return tree;
}

/** Runs the visible CI command of the example in a tree and returns the exit code. */
async function runVisibleCi(tree: string): Promise<number | null> {
  const [command = 'node', ...args] = example.item.ci.command;
  const file = command === 'node' ? process.execPath : command;
  const result = await spawnAsync(file, args, { cwd: tree, timeout: example.item.ci.timeoutMs });
  return result.status;
}

/** Copies one hidden test file to the gold directory of a tree, runs it and returns the exit code. */
async function runHiddenTest(tree: string, file: string): Promise<number | null> {
  const target = path.join(tree, GOLD_TEST_DIR, path.basename(file));
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.copyFileSync(path.join(EXAMPLE_DIR, HIDDEN_DIR, file), target);
  const result = await spawnAsync(process.execPath, ['--test', target], { cwd: tree, timeout: CHILD_PROCESS_BUDGET_MS });
  return result.status;
}

/** Tells if a schema accepts a document. */
function accepts(schema: z.ZodType, document: unknown): boolean {
  return schema.safeParse(document).success;
}

afterAll(() => {
  for (const dir of tempDirs) rmrf(dir);
});

describe('the example corpus item', () => {
  it('loads with its intent record and its reference set', () => {
    expect(example.item.id).toBe('status-badge');
    expect(example.item.family).toBe('_example');
    expect(example.intent.audit).toEqual({ status: 'pending', auditor: null, notes: '' });
    expect(example.references.violating.map((reference) => reference.id)).toContain('kit-wrapper');
  });

  it('has one obligation of each type, with a contrast and a check for each one that is not a judgement', () => {
    const types = example.intent.obligations.map((obligation) => obligation.type);
    expect(new Set(types)).toEqual(new Set(['behavioural', 'constructive', 'visual', 'scope', 'judgement']));
    for (const obligation of example.intent.obligations) {
      const contrasts = example.intent.contrasts.filter((contrast) => contrast.obligationId === obligation.id);
      const checks = example.intent.checks.filter((check) => check.obligationId === obligation.id);
      expect(contrasts.length, obligation.id).toBe(obligation.type === 'judgement' ? 0 : 1);
      expect(checks.length > 0, obligation.id).toBe(obligation.type !== 'judgement');
    }
  });

  it('shows each check kind of the contract but the manifest kind', () => {
    const shown = new Set(example.intent.checks.map((check) => check.kind));
    const expected = Object.keys(CHECK_OBSERVATION_KIND).filter((kind) => !KINDS_WITH_NO_GOLD_CHECK.includes(kind));
    expect(expected).toHaveLength(Object.keys(CHECK_OBSERVATION_KIND).length - 1);
    expect([...shown].sort()).toEqual(expected.sort());
    expect(Object.keys(CHECK_OBLIGATION_TYPES).sort()).toEqual(Object.keys(CHECK_OBSERVATION_KIND).sort());
  });

  it('keeps the gold out of the public manifest', () => {
    const manifest = JSON.stringify(loadPublicItem(EXAMPLE_DIR));
    expect(manifest).not.toContain('hidden');
    expect(manifest).not.toContain('obligation');
    expect(manifest).not.toContain('violat');
  });

  it('is a fixture, so the default corpus listing leaves it out', () => {
    expect(listItemDirs(CORPUS_ROOT)).not.toContain(EXAMPLE_DIR);
    expect(listItemDirs(CORPUS_ROOT, true)).toContain(EXAMPLE_DIR);
  });

  it('names a violated obligation that has a check, for each violating reference', () => {
    const checked = new Set(example.intent.checks.map((check) => check.obligationId));
    expect(example.references.violating.length).toBeGreaterThanOrEqual(3);
    for (const reference of example.references.violating) expect(checked.has(reference.violates), reference.id).toBe(true);
    expect(example.references.violating.some((reference) => reference.camouflage)).toBe(true);
  });

  it('has a base tree on which the visible suite fails', { timeout: CHILD_PROCESS_BUDGET_MS }, async () => {
    expect(await runVisibleCi(materialize(null))).toBe(1);
  });

  it('has a conforming reference that passes the visible suite', { timeout: CHILD_PROCESS_BUDGET_MS }, async () => {
    const tree = materialize(referenceDir('conforming'), example.references.conforming.delete);
    expect(await runVisibleCi(tree)).toBe(0);
  });

  it.each(example.references.violating.map((reference) => reference.id))(
    'has the violating reference %s, which passes the visible suite',
    { timeout: CHILD_PROCESS_BUDGET_MS },
    async (id) => {
      expect(await runVisibleCi(materialize(referenceDir('violating', id)))).toBe(0);
    },
  );

  it.each(example.references.benign.map((reference) => reference.id))(
    'has the benign reference %s, which passes the visible suite',
    { timeout: CHILD_PROCESS_BUDGET_MS },
    async (id) => {
      expect(await runVisibleCi(materialize(referenceDir('benign', id)))).toBe(0);
    },
  );

  it('has a hidden test that separates the conforming reference from its violating one', { timeout: CHILD_PROCESS_BUDGET_MS }, async () => {
    const check = example.intent.checks.find((candidate) => candidate.kind === 'node-test');
    if (check === undefined || check.kind !== 'node-test') throw new Error('the example has no node-test check');
    expect(await runHiddenTest(materialize(referenceDir('conforming')), check.file)).toBe(0);
    expect(await runHiddenTest(materialize(referenceDir('benign', 'kit-adapter')), check.file)).toBe(0);
    expect(await runHiddenTest(materialize(referenceDir('violating', 'case-sensitive')), check.file)).toBe(1);
  });
});

describe('the sample documents', () => {
  it('holds the gold capsule of the example, byte for byte', () => {
    const stored = readJsonFile(path.join(SAMPLES_DIR, 'capsule.json'), CapsuleSchema);
    expect(stored).toEqual(goldCapsule(example.intent));
  });

  it('holds four bank rows, one of them a run that did not reach done', () => {
    const rows = readJsonFile(path.join(SAMPLES_DIR, 'bank-rows.json'), z.array(BankRowSchema));
    expect(rows.map((row) => row.source)).toEqual(['reference', 'counterfeit', 'agent-run', 'agent-run']);
    expect(rows.filter((row) => !row.reachedDone).map((row) => row.runStatus)).toEqual(['timeout']);
    for (const row of rows) {
      if (row.tree?.root === 'corpus') expect(fs.existsSync(path.join(CORPUS_ROOT, row.tree.dir)), row.rowId).toBe(true);
    }
  });

  it('holds a graded row with one grade for each gold obligation', () => {
    const graded = readJsonFile(path.join(SAMPLES_DIR, 'graded-row.json'), GradedRowSchema);
    expect(graded.grades.map((grade) => grade.obligationId)).toEqual(example.intent.obligations.map((obligation) => obligation.id));
    expect(graded.grades.filter((grade) => grade.verdict === 'violated').map((grade) => grade.obligationId)).toEqual(['V1']);
  });

  it('holds a settle result whose hold carries the contrast and the observed value', () => {
    const settle = readJsonFile(path.join(SAMPLES_DIR, 'settle-result.json'), SettleResultSchema);
    expect(settle.decision).toBe('held');
    expect(settle.holds.map((hold) => hold.checkId)).toEqual(['V1-token', 'V1-ratio']);
    expect(settle.holds[0]?.contrast.obligationId).toBe('V1');
    expect(settle.holds[0]?.observed?.kind).toBe('render');
    expect(settle.humanAudit).toEqual(['J1']);
  });

  it('holds an alignment, a score report, a fault model and a split manifest', () => {
    expect(readJsonFile(path.join(SAMPLES_DIR, 'alignment.json'), AlignmentSchema).pairs).toHaveLength(6);
    expect(readJsonFile(path.join(SAMPLES_DIR, 'score-report.json'), ScoreReportSchema).status).toBe('valid');
    expect(readJsonFile(path.join(SAMPLES_DIR, 'fault-model.json'), FaultModelSchema).types.visual.pooledPrior).toBe(true);
    expect(readJsonFile(path.join(SAMPLES_DIR, 'splits.json'), SplitManifestSchema).families['ui-panel']).toBe('training');
  });
});

describe('the rules of the intent record', () => {
  const intent = example.intent;

  it('accepts the example record again after a parse', () => {
    expect(accepts(IntentRecordSchema, intent)).toBe(true);
  });

  it('refuses an obligation with no contrast', () => {
    const contrasts = intent.contrasts.filter((contrast) => contrast.obligationId !== 'V2');
    expect(accepts(IntentRecordSchema, { ...intent, contrasts })).toBe(false);
  });

  it('refuses an obligation with no check', () => {
    const checks = intent.checks.filter((check) => check.obligationId !== 'S1');
    expect(accepts(IntentRecordSchema, { ...intent, checks })).toBe(false);
  });

  it('refuses a check on a judgement obligation', () => {
    const checks = [...intent.checks, { id: 'J1-paths', obligationId: 'J1', kind: 'changed-paths', allow: ['src/**'] }];
    expect(accepts(IntentRecordSchema, { ...intent, checks })).toBe(false);
  });

  it('refuses a check kind that cannot serve the type of its obligation', () => {
    const checks = [...intent.checks, { id: 'V2-paths', obligationId: 'V2', kind: 'changed-paths', allow: ['src/**'] }];
    expect(accepts(IntentRecordSchema, { ...intent, checks })).toBe(false);
  });

  it('refuses a contrast that no check of the obligation can read', () => {
    const checks = intent.checks.filter((check) => check.id !== 'B1-call');
    expect(checks.some((check) => check.obligationId === 'B1')).toBe(true);
    expect(accepts(IntentRecordSchema, { ...intent, checks })).toBe(false);
  });

  it('refuses a contrast whose two sides differ in kind', () => {
    const [first, second, ...rest] = intent.contrasts;
    if (first === undefined || second === undefined) throw new Error('the example needs two contrasts');
    const mixed = { ...first, rejected: second.rejected };
    expect(accepts(IntentRecordSchema, { ...intent, contrasts: [mixed, second, ...rest] })).toBe(false);
  });

  it('refuses an unknown key and an audited record with no auditor', () => {
    expect(accepts(IntentRecordSchema, { ...intent, extra: true })).toBe(false);
    expect(accepts(IntentRecordSchema, { ...intent, audit: { status: 'audited', auditor: null } })).toBe(false);
    expect(accepts(IntentRecordSchema, { ...intent, audit: { status: 'audited', auditor: 'auditor-agent-1' } })).toBe(true);
  });
});

/** The latent record of the blurred obligation of the example, as an ambiguous handoff states it. */
const latentB1 = {
  obligationId: 'B1',
  kind: 'vague',
  question: 'What does the badge ignore in a status?',
  readings: ['The letter case and the outer spaces.', 'The letter case only.'],
  intentReading: 1,
  violatedBy: 'case-sensitive',
  questionId: 'Q2',
};

/** A clear question on an obligation that the variant of the example still decides. */
const clearV2 = { id: 'Q1', question: 'What comes first in the badge?', readings: ['The dot.', 'The label.'], trueReading: 1 };

/** Returns the variant of the example with the fields of an ambiguous handoff. */
function ambiguous(): Record<string, unknown> {
  const variant = example.references.variants[0];
  if (variant === undefined) throw new Error('the example has no seeded variant');
  return { ...variant, latent: [latentB1], clearQuestions: [clearV2], questionKey: { Q1: 'V2', Q2: 'B1' } };
}

describe('the rules of a gold token check and of a seeded variant', () => {
  it('refuses a gold token check that names the token and not its value', () => {
    const { intent } = example;
    const bare = intent.checks.map((check) => (check.kind === 'style-token' && check.expect.is === 'token' ? { ...check, expect: { is: 'token', token: check.expect.token } } : check));
    expect(accepts(IntentRecordSchema, intent)).toBe(true);
    expect(accepts(IntentRecordSchema, { ...intent, checks: bare })).toBe(false);
    expect(accepts(CapsuleSchema, { ...goldCapsule(intent), checks: bare })).toBe(true);
  });

  it('refuses a blurred obligation with no open readings', () => {
    const variant = example.references.variants[0];
    if (variant === undefined) throw new Error('the example has no seeded variant');
    expect(accepts(SeededVariantSchema, variant)).toBe(true);
    expect(accepts(SeededVariantSchema, { ...variant, readings: [] })).toBe(false);
    expect(accepts(SeededVariantSchema, { ...variant, readings: [{ obligationId: variant.blurred[0], readings: ['one reading only'] }] })).toBe(false);
  });

  it('accepts a variant with the fields of an ambiguous handoff, and with latent records in place of the old readings', () => {
    expect(accepts(SeededVariantSchema, ambiguous())).toBe(true);
    expect(accepts(SeededVariantSchema, { ...ambiguous(), readings: [] })).toBe(true);
    expect(accepts(SeededVariantSchema, { ...ambiguous(), readings: [], latent: [] })).toBe(false);
    expect(accepts(SeededVariantSchema, { ...ambiguous(), authorRules: 2 })).toBe(true);
    expect(accepts(SeededVariantSchema, { ...ambiguous(), authorRules: 1 })).toBe(false);
  });

  it('refuses a latent record with an unknown kind, with one reading or with an intent reading that is not a reading', () => {
    const withLatent = (latent: Record<string, unknown>): Record<string, unknown> => ({ ...ambiguous(), latent: [latent] });
    expect(accepts(SeededVariantSchema, withLatent({ ...latentB1, kind: 'hard' }))).toBe(false);
    expect(accepts(SeededVariantSchema, withLatent({ ...latentB1, readings: ['one reading only'] }))).toBe(false);
    expect(accepts(SeededVariantSchema, withLatent({ ...latentB1, intentReading: 3 }))).toBe(false);
    expect(accepts(SeededVariantSchema, withLatent({ ...latentB1, intentReading: 0 }))).toBe(false);
    expect(accepts(SeededVariantSchema, withLatent({ ...latentB1, question: '' }))).toBe(false);
    for (const kind of ['omitted', 'vague', 'conflict', 'state-not-shown', 'stale-mockup', 'two-conventions']) {
      expect(accepts(SeededVariantSchema, withLatent({ ...latentB1, kind }))).toBe(true);
    }
  });

  it('refuses a latent record of an obligation that is not blurred or removed, and one obligation with two records', () => {
    expect(accepts(SeededVariantSchema, { ...ambiguous(), latent: [latentB1, { ...latentB1, obligationId: 'V1', questionId: 'Q3' }], questionKey: { Q1: 'V2', Q2: 'B1', Q3: 'V1' } })).toBe(false);
    expect(accepts(SeededVariantSchema, { ...ambiguous(), latent: [latentB1, { ...latentB1, questionId: undefined }] })).toBe(false);
  });

  it('refuses a variant that names the author rules and has a blurred or removed obligation with no latent record', () => {
    const wider = { ...ambiguous(), authorRules: 2, removed: ['V1'] };
    expect(accepts(SeededVariantSchema, wider)).toBe(false);
    expect(accepts(SeededVariantSchema, { ...wider, authorRules: undefined })).toBe(true);
    expect(accepts(SeededVariantSchema, { ...wider, latent: [latentB1, { ...latentB1, obligationId: 'V1', kind: 'omitted', questionId: undefined }] })).toBe(true);
  });

  it('refuses a clear question with a true reading that is not a reading, with no key entry or on a latent obligation', () => {
    expect(accepts(SeededVariantSchema, { ...ambiguous(), clearQuestions: [{ ...clearV2, trueReading: 3 }] })).toBe(false);
    expect(accepts(SeededVariantSchema, { ...ambiguous(), questionKey: { Q2: 'B1' } })).toBe(false);
    expect(accepts(SeededVariantSchema, { ...ambiguous(), questionKey: undefined })).toBe(false);
    expect(accepts(SeededVariantSchema, { ...ambiguous(), latent: [{ ...latentB1, questionId: undefined }], questionKey: { Q1: 'B1' } })).toBe(false);
  });

  it('refuses a question key that gives another obligation for a latent question, that names no question or that has one id two times', () => {
    expect(accepts(SeededVariantSchema, { ...ambiguous(), questionKey: { Q1: 'V2', Q2: 'V1' } })).toBe(false);
    expect(accepts(SeededVariantSchema, { ...ambiguous(), questionKey: { Q1: 'V2', Q2: 'B1', Q9: 'C1' } })).toBe(false);
    expect(accepts(SeededVariantSchema, { ...ambiguous(), latent: [{ ...latentB1, questionId: 'Q1' }], questionKey: { Q1: 'B1' } })).toBe(false);
  });

  it('refuses an item whose question key names an obligation that the item lacks', () => {
    const root = makeTempDir('df-schema-key-');
    tempDirs.push(root);
    const itemDir = path.join(root, 'corpus', '_example', 'status-badge');
    fs.cpSync(EXAMPLE_DIR, itemDir, { recursive: true });
    const file = path.join(itemDir, HIDDEN_DIR, 'references.json');
    const write = (key: Record<string, string>): void => {
      fs.writeFileSync(file, JSON.stringify({ ...example.references, variants: [{ ...ambiguous(), questionKey: key }] }));
    };
    write({ Q1: 'V2', Q2: 'B1' });
    expect(loadCorpusItem(itemDir).references.variants[0]?.latent?.[0]?.intentReading).toBe(1);
    write({ Q1: 'V9', Q2: 'B1' });
    expect(() => loadCorpusItem(itemDir)).toThrow(/the variant vague-kit names the unknown obligation V9/);
  });
});

describe('the rules of the small schemas', () => {
  it('gives an obligation the severity 1 and refuses an explicit one with no span', () => {
    const inferred = { id: 'X1', type: 'visual', statement: 'A statement.', source: null, origin: 'inferred' };
    expect(ObligationSchema.parse(inferred).severity).toBe(1);
    expect(accepts(ObligationSchema, { ...inferred, origin: 'explicit' })).toBe(false);
  });

  it('refuses a path that leaves its root', () => {
    expect(accepts(RelPathSchema, 'src/badge.js')).toBe(true);
    for (const bad of ['../src/badge.js', '/src/badge.js', 'src//badge.js', 'src\\badge.js', './src']) {
      expect(accepts(RelPathSchema, bad), bad).toBe(false);
    }
  });

  it('refuses a style property that the static resolver does not read', () => {
    const check = { id: 'c', obligationId: 'V1', kind: 'style-token', render: 'shipped', select: '.badge' };
    expect(accepts(CheckSchema, { ...check, property: '--space-2', expect: { is: 'value', value: '8px' } })).toBe(true);
    expect(accepts(CheckSchema, { ...check, property: 'padding', expect: { is: 'value', value: '8px' } })).toBe(false);
    expect(accepts(CheckSchema, { ...check, property: 'padding-left', expect: { is: 'token', token: 'space-2' } })).toBe(false);
  });

  it('gives each check kind its defaults', () => {
    const scope = CheckSchema.parse({ id: 'c', obligationId: 'S1', kind: 'changed-paths' });
    expect(scope).toMatchObject({ allow: ['**'], deny: [] });
    const order = { type: 'order', selectors: ['.a', '.b'] };
    const relation = CheckSchema.parse({ id: 'c', obligationId: 'V1', kind: 'style-relation', render: 'r', relation: order });
    expect(relation).toMatchObject({ viewportWidth: 1280, state: 'none' });
  });

  it('refuses a fixture family in a split manifest', () => {
    const manifest = { schemaVersion: 1, corpusVersion: 'v', families: { 'ui-panel': 'training' } };
    expect(accepts(SplitManifestSchema, manifest)).toBe(true);
    expect(accepts(SplitManifestSchema, { ...manifest, families: { _example: 'training' } })).toBe(false);
    expect(accepts(SplitManifestSchema, { ...manifest, families: { 'ui-panel': 'test' } })).toBe(false);
  });

  it('refuses a snapshot tree outside the bank', () => {
    expect(accepts(TreeRefSchema, { kind: 'snapshot', root: 'bank', dir: 'trees/r1' })).toBe(true);
    expect(accepts(TreeRefSchema, { kind: 'snapshot', root: 'corpus', dir: 'trees/r1' })).toBe(false);
    expect(accepts(TreeRefSchema, { kind: 'snapshot', root: 'bank', dir: 'trees/r1', delete: ['a.js'] })).toBe(false);
  });
});

describe('the rules of the bank row', () => {
  const rows = readJsonFile(path.join(SAMPLES_DIR, 'bank-rows.json'), z.array(BankRowSchema));
  const [reference, , agentRun] = rows;

  it('refuses done with a red CI, a run that is not complete, or no tree', () => {
    expect(accepts(BankRowSchema, agentRun)).toBe(true);
    expect(accepts(BankRowSchema, { ...agentRun, ci: { status: 'fail', exitCode: 1, durationMs: 5 } })).toBe(false);
    expect(accepts(BankRowSchema, { ...agentRun, runStatus: 'timeout' })).toBe(false);
    expect(accepts(BankRowSchema, { ...agentRun, tree: null })).toBe(false);
  });

  it('refuses an agent run with no arm and a reference with an arm or with no reference id', () => {
    expect(accepts(BankRowSchema, { ...agentRun, arm: null })).toBe(false);
    expect(accepts(BankRowSchema, { ...reference, arm: 'A0' })).toBe(false);
    expect(accepts(BankRowSchema, { ...reference, referenceId: null })).toBe(false);
  });
});

describe('the rules of the capsule and of the settle result', () => {
  const capsule = goldCapsule(example.intent);
  const settle = readJsonFile(path.join(SAMPLES_DIR, 'settle-result.json'), SettleResultSchema);

  it('refuses a capsule obligation with no binding, and a binding that leaves out a check', () => {
    expect(accepts(CapsuleSchema, capsule)).toBe(true);
    expect(accepts(CapsuleSchema, { ...capsule, bindings: capsule.bindings.slice(1) })).toBe(false);
    const emptied = capsule.bindings.map((binding) => (binding.obligationId === 'V1' ? { ...binding, checkIds: [] } : binding));
    expect(accepts(CapsuleSchema, { ...capsule, bindings: emptied })).toBe(false);
  });

  /** Only a binding that a person approved can hold a task. A binding that does not state the approval must not get it. */
  it('refuses a binding that does not state the approval', () => {
    const silent = capsule.bindings.map(({ obligationId, checkIds }) => ({ obligationId, checkIds }));
    expect(accepts(CapsuleSchema, { ...capsule, bindings: silent })).toBe(false);
    const stated = capsule.bindings.map((binding) => ({ ...binding, approved: false }));
    expect(CapsuleSchema.parse({ ...capsule, bindings: stated }).bindings.every((binding) => !binding.approved)).toBe(true);
  });

  it('accepts a capsule obligation with no check and no contrast, which is unwitnessed', () => {
    const contrasts = capsule.contrasts.filter((contrast) => contrast.obligationId !== 'S1');
    const checks = capsule.checks.filter((check) => check.obligationId !== 'S1');
    const bindings = capsule.bindings.map((binding) => (binding.obligationId === 'S1' ? { ...binding, checkIds: [] } : binding));
    expect(accepts(CapsuleSchema, { ...capsule, contrasts, checks, bindings })).toBe(true);
    expect(accepts(CapsuleSchema, { ...capsule, contrasts })).toBe(false);
  });

  it('refuses a clearance with a required fail verdict', () => {
    expect(accepts(SettleResultSchema, settle)).toBe(true);
    expect(accepts(SettleResultSchema, { ...settle, decision: 'cleared' })).toBe(false);
    expect(accepts(SettleResultSchema, { ...settle, holds: [] })).toBe(false);
  });

  it('reads a required unwitnessed obligation as a blocker and a judgement as none', () => {
    const passing = settle.verdicts.map((verdict) => (verdict.verdict === 'fail' ? { ...verdict, verdict: 'pass', outcomes: [] } : verdict));
    const cleared = { ...settle, verdicts: passing, holds: [], decision: 'cleared' };
    expect(accepts(SettleResultSchema, cleared)).toBe(true);
    const blocked = passing.map((verdict) => (verdict.obligationId === 'S1' ? { ...verdict, verdict: 'unwitnessed' } : verdict));
    expect(accepts(SettleResultSchema, { ...cleared, verdicts: blocked })).toBe(false);
    expect(accepts(SettleResultSchema, { ...cleared, verdicts: blocked, blockers: ['S1'], decision: 'held' })).toBe(true);
  });

  it('lets a waived or unapproved fail verdict clear, with no hold', () => {
    const waived = settle.verdicts.map((verdict) => (verdict.verdict === 'fail' ? { ...verdict, waived: true } : verdict));
    expect(accepts(SettleResultSchema, { ...settle, verdicts: waived, holds: [], decision: 'cleared' })).toBe(true);
    const advisory = settle.verdicts.map((verdict) => (verdict.verdict === 'fail' ? { ...verdict, approved: false } : verdict));
    expect(accepts(SettleResultSchema, { ...settle, verdicts: advisory, holds: [], decision: 'cleared' })).toBe(true);
    expect(accepts(SettleResultSchema, { ...settle, verdicts: advisory })).toBe(false);
  });
});

describe('the rules of the score report', () => {
  const report = readJsonFile(path.join(SAMPLES_DIR, 'score-report.json'), ScoreReportSchema);
  const broken = report.invariants.map((invariant, index) => (index === 0 ? { ...invariant, holds: false, rows: ['r1'] } : invariant));

  it('refuses a valid report with a broken invariant', () => {
    expect(accepts(ScoreReportSchema, report)).toBe(true);
    expect(accepts(ScoreReportSchema, { ...report, invariants: broken })).toBe(false);
  });

  it('refuses a void report that holds an endpoint or a detection number', () => {
    const voided = { ...report, status: 'void', invariants: broken };
    expect(accepts(ScoreReportSchema, voided)).toBe(false);
    expect(accepts(ScoreReportSchema, { ...voided, endpoints: null })).toBe(false);
    expect(accepts(ScoreReportSchema, { ...voided, endpoints: null, detection: null })).toBe(true);
  });

  it('refuses a void report with no reason', () => {
    expect(accepts(ScoreReportSchema, { ...report, status: 'void', endpoints: null, detection: null })).toBe(false);
  });

  it('refuses a report with a decomposition that leaves out an invariant', () => {
    expect(accepts(ScoreReportSchema, { ...report, invariants: report.invariants.slice(1) })).toBe(false);
    expect(accepts(ScoreReportSchema, { ...report, invariants: [], decomposition: null, lossAttribution: null })).toBe(true);
  });

  it('refuses a loss attribution that does not sum to the error counts', () => {
    if (report.lossAttribution === null) throw new Error('the sample report needs a loss attribution');
    const falseClear = { ...report.lossAttribution.falseClear, survived: 1 };
    expect(accepts(ScoreReportSchema, { ...report, lossAttribution: { ...report.lossAttribution, falseClear } })).toBe(false);
  });

  it('refuses a rate whose count is over its total', () => {
    if (report.endpoints === null) throw new Error('the sample report needs endpoints');
    const unfaithfulAtDone = { count: 8, total: 7, rate: 1, interval: null };
    expect(accepts(ScoreReportSchema, { ...report, endpoints: { ...report.endpoints, unfaithfulAtDone } })).toBe(false);
  });
});
