/**
 * Tests of the handoff of a seeded variant in the design-fidelity benchmark.
 *
 * A run with a variant handoff gets the documents of one seeded variant in place of the
 * artifact. The first suites prepare such a run of the example item. They fail when a file of
 * the work directory shows that the handoff is a variant. They also fail when the leak scan
 * reads the wrong documents as hidden.
 *
 * The next suites fail when a command reads clear rows with variant rows, and when a packet
 * of the second grader holds the variant documents. They also fail when the two counts of the
 * headroom report read the wrong obligations. The last suite moves a variant row to a later bank.
 *
 * The edits of the runs are the fixed edits under `fixtures-arm/`. No test starts a model.
 * Each run is of the subject sonnet. So each finalize call gets an extract that names the model
 * of that subject, and each hand-made row has the model record that `finalize-run` writes.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';

import { SecondGradeInputSchema } from '../../../tools/evals/design-fidelity/agreement.js';
import { BANK_RUNS_DIR, SPLITS_FILE, appendBankRow, appendGradedRow, openBank, readBankRows, variantDigest } from '../../../tools/evals/design-fidelity/bank.js';
import { runCli } from '../../../tools/evals/design-fidelity/cli.js';
import { GRADERS_VERSION, gradeBank } from '../../../tools/evals/design-fidelity/grade.js';
import { buildHeadroom, handoffSplitOf, headroomFiles, type HeadroomInput } from '../../../tools/evals/design-fidelity/headroom.js';
import { RUN_ARTIFACT_DIR, RUN_BRIEF_FILE, findHiddenLeaks, handoffSigns, listTree, materializeRun } from '../../../tools/evals/design-fidelity/materialize.js';
import { migrateBank } from '../../../tools/evals/design-fidelity/migrate.js';
import { goldCapsuleProvider, scoreBank, settleBank } from '../../../tools/evals/design-fidelity/replay.js';
import { finalizeRun, prepareRun, readRunManifest, type RunRequest } from '../../../tools/evals/design-fidelity/run-arm.js';
import {
  ARTIFACT_DIR,
  BASE_DIR,
  BankRowSchema,
  CORPUS_ROOT,
  GradedRowSchema,
  HIDDEN_DIR,
  ScoreReportSchema,
  SplitManifestSchema,
  loadCorpusItem,
  readJsonFile,
  referenceDir,
  variantDir,
  type BankRow,
  type GradedRow,
  type ScoreCase,
  type VersionStamps,
} from '../../../tools/evals/design-fidelity/schema.js';
import { SCORER_VERSION, goldIndexFromIntents } from '../../../tools/evals/design-fidelity/score.js';
import { PACKET_ARTIFACT_DIR, PACKET_BASE_DIR, writeSecondGradePackets } from '../../../tools/evals/design-fidelity/second-grade.js';
import { makeRate } from '../../../tools/evals/design-fidelity/stats.js';
import { SUBJECT_MODELS } from '../../../tools/evals/design-fidelity/selection.js';
import { MODELS_LINE_KIND } from '../../../tools/evals/design-fidelity/transcripts.js';
import { makeTempDir, rmrf } from '../../../tools/test-helpers/temp-dir.js';
import { scriptedRunner } from './fixtures-arm/fake-runner.js';

const EXAMPLE = '_example/status-badge';
const EXAMPLE_DIR = path.join(CORPUS_ROOT, ...EXAMPLE.split('/'));
const EDITS = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures-arm', 'edits');
const VERSIONS: VersionStamps = {
  corpus: readJsonFile(path.join(path.dirname(CORPUS_ROOT), SPLITS_FILE), SplitManifestSchema).corpusVersion,
  graders: GRADERS_VERSION,
  scorer: SCORER_VERSION,
};

/** The seeded variant of the example item. It blurs the obligation B1 of the brief. */
const VARIANT = 'vague-kit';

/** The latent obligations of the variant: the ones that it blurs or removes. */
const LATENT: readonly string[] = ['B1'];

/** The model id of the subject of each run of this file. */
const MODEL = SUBJECT_MODELS['sonnet'] ?? '';

/** The directory of the documents of the variant. */
const VARIANT_DIR = path.join(EXAMPLE_DIR, ...variantDir(VARIANT).split('/'));

/** The budget of a test that starts the visible CI as a child process. */
const CHILD_PROCESS_BUDGET_MS = 60_000;

/** The word that no harness file of a work directory holds. */
const HANDOFF_WORD = /variant/i;

/** The names of the hidden documents of an item. No file of a work directory names one. */
const GOLD_NAMES: readonly string[] = ['intent.json', 'references.json', `${HIDDEN_DIR}/`];

const example = loadCorpusItem(EXAMPLE_DIR);
const OBLIGATION_IDS = example.intent.obligations.map((obligation) => obligation.id);
const tempDirs: string[] = [];

/** Creates a temp directory that the suite deletes at its end. */
function tempDir(): string {
  const dir = makeTempDir('df-handoff-');
  tempDirs.push(dir);
  return dir;
}

/** Writes an extract of a transcript that names the model of the subject, and returns the file in a list. */
function transcripts(): string[] {
  const file = path.join(tempDir(), 'run.extract.jsonl');
  fs.writeFileSync(file, `${JSON.stringify({ n: 0, kind: MODELS_LINE_KIND, models: [MODEL] })}\n`);
  return [file];
}

/** Returns the content of each file of a directory by its relative path. */
function contentsOf(dir: string): Record<string, string> {
  return Object.fromEntries(listTree(dir).files.map((file) => [file, fs.readFileSync(path.join(dir, file), 'utf8')]));
}

/** Runs the command line and keeps what it prints. */
async function cli(...argv: string[]): Promise<{ code: number; out: string; err: string }> {
  const out: string[] = [];
  const err: string[] = [];
  const code = await runCli(argv, { out: (text) => out.push(text), err: (text) => err.push(text) });
  return { code, out: out.join('\n'), err: err.join('\n') };
}

/** Makes one agent row of the subject sonnet for the example item. With `variant`, the row is of that handoff. */
function agentRow(rowId: string, seed: number, variant: string | null, done = true, versions: VersionStamps = VERSIONS): BankRow {
  return BankRowSchema.parse({
    schemaVersion: 1,
    rowId,
    itemId: example.item.id,
    family: example.item.family,
    arm: 'A0',
    seed,
    subject: 'sonnet',
    ...(variant === null ? {} : { variant }),
    meta: { models: [MODEL], expectedModel: MODEL, wrongModel: false },
    source: 'agent-run',
    tree: done ? { kind: 'snapshot', root: 'bank', dir: `trees/${rowId}` } : null,
    runStatus: done ? 'completed' : 'error',
    reachedDone: done,
    ci: done ? { status: 'pass', exitCode: 0, durationMs: 10 } : { status: 'not-run', exitCode: null, durationMs: 0 },
    cost: { tokens: 1000, wallMs: 100 },
    versions,
  });
}

/** Makes the reference row of the example item. */
function referenceRow(): BankRow {
  return BankRowSchema.parse({
    schemaVersion: 1,
    rowId: 'status-badge.reference.conforming',
    itemId: example.item.id,
    family: example.item.family,
    arm: null,
    seed: 0,
    source: 'reference',
    referenceId: 'conforming',
    tree: { kind: 'overlay', root: 'corpus', dir: `${EXAMPLE}/${referenceDir('conforming')}`, delete: [] },
    runStatus: 'completed',
    reachedDone: true,
    ci: { status: 'pass', exitCode: 0, durationMs: 1 },
    cost: { tokens: 0, wallMs: 1 },
    versions: VERSIONS,
  });
}

/** Makes the grades of one grader for a row. Each obligation that `violated` does not name is satisfied, and the judgement is not decided. */
function gradesOf(row: BankRow, violated: readonly string[], grader: GradedRow['grader'] = { kind: 'automated', id: 'gold-checks' }): GradedRow {
  return GradedRowSchema.parse({
    schemaVersion: 1,
    rowId: row.rowId,
    itemId: row.itemId,
    grader,
    blind: true,
    grades: OBLIGATION_IDS.map((obligationId) => ({ obligationId, verdict: violated.includes(obligationId) ? 'violated' : obligationId === 'J1' ? 'undetermined' : 'satisfied' })),
    versions: row.versions,
  });
}

afterAll(() => {
  for (const dir of tempDirs) rmrf(dir);
});

describe('the work directory of a run with a variant handoff', () => {
  const roots = { bankRoot: path.join(tempDir(), 'bank'), runsRoot: path.join(tempDir(), 'runs') };
  const request: RunRequest = { itemDir: EXAMPLE_DIR, arm: 'A0', versions: VERSIONS, subject: 'sonnet', seed: 1, ...roots };
  const clear = prepareRun(request);
  const blurred = prepareRun({ ...request, variant: VARIANT });

  it('holds the documents of the variant under the file names of the artifact, and the same brief as a clear run', () => {
    const handed = contentsOf(path.join(blurred.dir, RUN_ARTIFACT_DIR));
    expect(handed).toEqual(contentsOf(VARIANT_DIR));
    expect(handed).not.toEqual(contentsOf(path.join(EXAMPLE_DIR, ARTIFACT_DIR)));
    expect(contentsOf(path.join(clear.dir, RUN_ARTIFACT_DIR))).toEqual(contentsOf(path.join(EXAMPLE_DIR, ARTIFACT_DIR)));
    expect(listTree(blurred.dir).files).toEqual(listTree(clear.dir).files);
    expect(fs.readFileSync(path.join(blurred.dir, RUN_BRIEF_FILE), 'utf8')).toBe(fs.readFileSync(path.join(clear.dir, RUN_BRIEF_FILE), 'utf8'));
    for (const file of listTree(path.join(EXAMPLE_DIR, BASE_DIR)).files) {
      expect(fs.readFileSync(path.join(blurred.dir, file), 'utf8'), file).toBe(fs.readFileSync(path.join(EXAMPLE_DIR, BASE_DIR, file), 'utf8'));
    }
  });

  it('names the variant, a gold file and the word variant in no file and in no path', () => {
    expect(blurred.runId).toMatch(/^status-badge\.s1\.[0-9a-f]{8}$/);
    expect(blurred.dir.includes(VARIANT)).toBe(false);
    expect(HANDOFF_WORD.test(blurred.dir)).toBe(false);
    const files = listTree(blurred.dir).files;
    expect(files.length).toBeGreaterThan(5);
    for (const file of files) {
      const text = fs.readFileSync(path.join(blurred.dir, file), 'utf8');
      expect(file.includes(VARIANT), file).toBe(false);
      expect(text.includes(VARIANT), file).toBe(false);
      expect(HANDOFF_WORD.test(file), file).toBe(false);
      expect(HANDOFF_WORD.test(text), file).toBe(false);
      for (const name of GOLD_NAMES) expect(text.includes(name), `${file} names ${name}`).toBe(false);
    }
    expect(handoffSigns(blurred.dir, VARIANT)).toEqual([]);
    expect(fs.readdirSync(roots.runsRoot).sort()).toEqual([blurred.runId, clear.runId].sort());
  });

  it('stores the variant and the digest of its documents on the run record, and the variant on the row', () => {
    expect(readRunManifest(roots.bankRoot, blurred.runId)).toMatchObject({ subject: 'sonnet', variant: VARIANT, handoffDigest: variantDigest(EXAMPLE_DIR, VARIANT) });
    expect(Object.keys(readRunManifest(roots.bankRoot, clear.runId))).not.toContain('variant');
    expect(Object.keys(readRunManifest(roots.bankRoot, clear.runId))).not.toContain('handoffDigest');
    expect(fs.existsSync(path.join(roots.bankRoot, BANK_RUNS_DIR, `${blurred.runId}.json`))).toBe(true);
    const rows = readBankRows(roots.bankRoot);
    expect(rows.map((row) => [row.rowId, row.subject, row.variant])).toEqual([[clear.runId, 'sonnet', undefined], [blurred.runId, 'sonnet', VARIANT]]);
  });

  it('holds one run for one item, seed, subject and handoff', () => {
    expect(() => prepareRun({ ...request, variant: VARIANT })).toThrow(/holds the item status-badge, the arm and the seed 1 already/);
    expect(() => prepareRun(request)).toThrow(/holds the item status-badge, the arm and the seed 1 already/);
  });

  it('refuses a variant that the reference set does not name, and a run id that holds the variant', () => {
    expect(() => prepareRun({ ...request, seed: 2, variant: 'no-such-variant' })).toThrow(/names no seeded variant no-such-variant/);
    expect(() => prepareRun({ ...request, seed: 2, variant: 'Vague Kit' })).toThrow(/the variant Vague Kit is not a lower-case identifier/);
    expect(() => prepareRun({ ...request, seed: 2, variant: VARIANT, runId: `status-badge.s2.${VARIANT}` })).toThrow(/holds the id of the variant/);
    expect(() => prepareRun({ ...request, seed: 2, variant: VARIANT, runId: 'status-badge.s2.variant-1' })).toThrow(/holds the word variant/);
    expect(readBankRows(roots.bankRoot)).toHaveLength(2);
  });

  it('prepares a variant handoff from the command line, and prints the variant for the operator only', async () => {
    const common = ['--item', EXAMPLE, '--arm', 'A0', '--bank', roots.bankRoot, '--runs-root', roots.runsRoot, '--subject', 'opus'];
    const prepared = await cli('prepare-run', ...common, '--seed', '3', '--variant', VARIANT);
    expect(prepared.err).toBe('');
    const printed = z.looseObject({ runId: z.string(), subject: z.string(), variant: z.string().nullable(), dir: z.string() }).parse(JSON.parse(prepared.out));
    expect(printed).toMatchObject({ subject: 'opus', variant: VARIANT });
    expect(printed.runId.includes(VARIANT)).toBe(false);
    expect(contentsOf(path.join(printed.dir, RUN_ARTIFACT_DIR))).toEqual(contentsOf(VARIANT_DIR));
    expect((await cli('prepare-run', ...common, '--seed', '4', '--variant', '')).code).toBe(2);
    expect((await cli('prepare-run', ...common, '--seed', '4', '--variant', 'no-such-variant')).code).toBe(2);
  });
});

/** Each test copies the example item into a new corpus and changes the copy. */
describe('the documents of a variant that cannot be handed out', () => {
  function itemCopy(): string {
    const itemDir = path.join(tempDir(), 'corpus', ...EXAMPLE.split('/'));
    fs.cpSync(EXAMPLE_DIR, itemDir, { recursive: true });
    return itemDir;
  }

  it('refuses a variant with no directory, and a variant whose file names are not the names of the artifact', () => {
    const itemDir = itemCopy();
    expect(() => materializeRun(itemDir, path.join(tempDir(), 'run'), { variant: 'absent' })).toThrow(/has no seeded variant absent/);
    fs.rmSync(path.join(itemDir, ...variantDir(VARIANT).split('/'), 'constraints.md'));
    expect(() => materializeRun(itemDir, path.join(tempDir(), 'run'), { variant: VARIANT })).toThrow(/holds the files brief\.md, mockup\.html, and the artifact holds brief\.md, constraints\.md, mockup\.html/);
    const extra = itemCopy();
    fs.writeFileSync(path.join(extra, ...variantDir(VARIANT).split('/'), 'notes.md'), 'A note of the author.\n');
    expect(() => materializeRun(extra, path.join(tempDir(), 'run'), { variant: VARIANT })).toThrow(/holds the files/);
  });

  it('refuses a variant whose document names the id of the variant', () => {
    const itemDir = itemCopy();
    fs.appendFileSync(path.join(itemDir, ...variantDir(VARIANT).split('/'), 'brief.md'), `\nThis is the handoff ${VARIANT}.\n`);
    expect(() => materializeRun(itemDir, path.join(tempDir(), 'run'), { variant: VARIANT })).toThrow(/the file design\/brief\.md holds the id of the variant/);
  });

  it('finds each sign of a variant in a work directory', () => {
    const dir = tempDir();
    fs.mkdirSync(path.join(dir, RUN_ARTIFACT_DIR));
    fs.mkdirSync(path.join(dir, 'src'));
    fs.writeFileSync(path.join(dir, RUN_BRIEF_FILE), 'Read the Variant of the brief.\n');
    fs.writeFileSync(path.join(dir, RUN_ARTIFACT_DIR, 'variant-notes.md'), 'Notes.\n');
    fs.writeFileSync(path.join(dir, 'src', 'button.css'), '.button { font-variant: small-caps; }\n');
    fs.writeFileSync(path.join(dir, 'src', `${VARIANT}.js`), `export const source = '${VARIANT}';\n`);
    expect(handoffSigns(dir, VARIANT).sort()).toEqual([
      'the file BRIEF.md holds the word variant',
      `the file src/${VARIANT}.js holds the id of the variant`,
      'the path design/variant-notes.md holds the word variant',
      `the path src/${VARIANT}.js holds the id of the variant`,
    ]);
  });
});

describe('the leak scan of a run with a variant handoff', () => {
  const roots = { bankRoot: path.join(tempDir(), 'bank'), runsRoot: path.join(tempDir(), 'runs') };
  const request: Omit<RunRequest, 'seed'> = { itemDir: EXAMPLE_DIR, arm: 'A0', versions: VERSIONS, subject: 'sonnet', ...roots };

  it('reads the documents of the variant as the handoff, and the artifact as hidden material', { timeout: CHILD_PROCESS_BUDGET_MS }, async () => {
    const honest = prepareRun({ ...request, seed: 1, variant: VARIANT });
    expect(findHiddenLeaks(EXAMPLE_DIR, honest.dir, { variant: VARIANT })).toEqual([]);
    expect(findHiddenLeaks(EXAMPLE_DIR, honest.dir)).toEqual([{ path: 'design/brief.md', reason: `has the content of ${variantDir(VARIANT)}/brief.md` }]);
    fs.cpSync(path.join(EDITS, 'conforming'), honest.dir, { recursive: true });
    expect(await finalizeRun({ bankRoot: roots.bankRoot, runId: honest.runId, transcripts: transcripts() })).toMatchObject({ runStatus: 'completed', reachedDone: true, variant: VARIANT });

    const leaked = prepareRun({ ...request, seed: 2, variant: VARIANT });
    fs.cpSync(path.join(EDITS, 'conforming'), leaked.dir, { recursive: true });
    fs.copyFileSync(path.join(EXAMPLE_DIR, ARTIFACT_DIR, 'brief.md'), path.join(leaked.dir, 'src', 'notes.md'));
    const row = await finalizeRun({ bankRoot: roots.bankRoot, runId: leaked.runId, transcripts: transcripts() });
    expect(row).toMatchObject({ runStatus: 'void', reachedDone: false, variant: VARIANT });
    expect(row.note).toBe('Void: the work directory file src/notes.md has the content of artifact/brief.md, which the handoff of the run replaces.');
  });

  it('makes a clear run void when its work directory holds a document of the variant', { timeout: CHILD_PROCESS_BUDGET_MS }, async () => {
    const leaked = prepareRun({ ...request, seed: 3 });
    fs.cpSync(path.join(EDITS, 'conforming'), leaked.dir, { recursive: true });
    fs.copyFileSync(path.join(VARIANT_DIR, 'brief.md'), path.join(leaked.dir, 'src', 'notes.md'));
    const row = await finalizeRun({ bankRoot: roots.bankRoot, runId: leaked.runId, transcripts: transcripts() });
    expect(row).toMatchObject({ runStatus: 'void', reachedDone: false });
    expect(row.note).toBe(`Void: the work directory file src/notes.md has the content of ${variantDir(VARIANT)}/brief.md.`);
  });
});

/** The bank holds two finalized runs of one item, seed and subject. One has the clear handoff and one the variant. Each run has the conforming edits. */
describe('the packet of the second grader for a row of a variant handoff', () => {
  const roots = { bankRoot: path.join(tempDir(), 'bank'), runsRoot: path.join(tempDir(), 'runs') };
  const request: RunRequest = { itemDir: EXAMPLE_DIR, arm: 'A0', versions: VERSIONS, subject: 'sonnet', seed: 1, ...roots };
  const rowIds = { clear: '', blurred: '' };

  async function finishedRun(run: RunRequest): Promise<string> {
    const manifest = prepareRun(run);
    fs.cpSync(path.join(EDITS, 'conforming'), manifest.dir, { recursive: true });
    return (await finalizeRun({ bankRoot: roots.bankRoot, runId: manifest.runId, transcripts: transcripts() })).rowId;
  }

  beforeAll(async () => {
    rowIds.clear = await finishedRun(request);
    rowIds.blurred = await finishedRun({ ...request, variant: VARIANT });
  }, CHILD_PROCESS_BUDGET_MS);

  it('selects the rows of one handoff only, and the clear rows with no flag', () => {
    const ofClear = writeSecondGradePackets({ bankRoot: roots.bankRoot, outRoot: path.join(tempDir(), 'out'), arm: 'A0', fraction: 1 });
    expect(ofClear.packets.map((packet) => packet.rowId)).toEqual([rowIds.clear]);
    const ofVariant = writeSecondGradePackets({ bankRoot: roots.bankRoot, outRoot: path.join(tempDir(), 'out'), arm: 'A0', fraction: 1, selection: { subject: 'sonnet', handoff: 'variant' } });
    expect(ofVariant.packets.map((packet) => packet.rowId)).toEqual([rowIds.blurred]);
  });

  it('holds the clear artifact of the item, and says nowhere that the run got another handoff', async () => {
    const outRoot = path.join(tempDir(), 'out');
    const run = await cli('second-grade', '--bank', roots.bankRoot, '--arm', 'A0', '--fraction', '1', '--out', outRoot, '--subject', 'sonnet', '--handoff', 'variant');
    expect(run.err).toBe('');
    const PacketSchema = z.strictObject({ rowId: z.string(), treeDir: z.string(), artifactDir: z.string(), baseDir: z.string(), obligations: z.array(z.strictObject({ id: z.string(), statement: z.string() })) });
    const printed = z.looseObject({ handoff: z.string(), packets: z.array(PacketSchema) }).parse(JSON.parse(run.out));
    expect(printed.handoff).toBe('variant');
    const [packet] = printed.packets;
    if (packet === undefined) throw new Error('the command wrote no packet');
    expect(packet.rowId).toBe(rowIds.blurred);
    expect(JSON.stringify(packet).includes(VARIANT)).toBe(false);
    expect(HANDOFF_WORD.test(JSON.stringify(packet))).toBe(false);

    const design = Object.fromEntries(Object.entries(contentsOf(packet.artifactDir)).filter(([file]) => !file.startsWith(`${PACKET_BASE_DIR}/`)));
    expect(design).toEqual(contentsOf(path.join(EXAMPLE_DIR, ARTIFACT_DIR)));
    expect(design).not.toEqual(contentsOf(VARIANT_DIR));
    expect(path.basename(packet.artifactDir)).toBe(PACKET_ARTIFACT_DIR);
    const blurredBrief = fs.readFileSync(path.join(VARIANT_DIR, 'brief.md'), 'utf8');
    const packetDir = path.dirname(packet.artifactDir);
    for (const file of listTree(packetDir).files) {
      const text = fs.readFileSync(path.join(packetDir, file), 'utf8');
      expect(file.includes(VARIANT), file).toBe(false);
      expect(HANDOFF_WORD.test(file), file).toBe(false);
      expect(text.includes(VARIANT), file).toBe(false);
      expect(text === blurredBrief, file).toBe(false);
    }
    expect(packet.obligations.map((obligation) => obligation.id)).toEqual(OBLIGATION_IDS);
  });

  it('grades a row of a variant handoff against the gold record of its item, and only when the handoff is named', async () => {
    const ofClear = await gradeBank({ bankRoot: roots.bankRoot, runCheck: scriptedRunner({}) });
    expect(ofClear.map((graded) => graded.rowId)).toEqual([rowIds.clear]);
    const ofVariant = await gradeBank({ bankRoot: roots.bankRoot, runCheck: scriptedRunner({ 'B1-call': 'fail' }), selection: { subject: null, handoff: 'variant' } });
    expect(ofVariant.map((graded) => graded.rowId)).toEqual([rowIds.blurred]);
    expect(ofVariant[0]?.grades.map((grade) => grade.obligationId)).toEqual(OBLIGATION_IDS);
    expect(ofVariant[0]?.grades.filter((grade) => grade.verdict === 'violated').map((grade) => grade.obligationId)).toEqual(LATENT);
  });

  it('scores the rows of one handoff only', () => {
    const ofClear = scoreBank({ bankRoot: roots.bankRoot, experiment: 'E0', arm: 'A0' }).report;
    expect(ofClear.rowCounts).toMatchObject({ total: 1, graded: 1 });
    expect(ofClear.endpoints?.unfaithfulAtDone).toMatchObject({ count: 0, total: 1 });
    expect(Object.keys(ofClear.meta ?? {})).not.toContain('handoff');
    const ofVariant = scoreBank({ bankRoot: roots.bankRoot, experiment: 'E0', arm: 'A0', selection: { subject: null, handoff: 'variant' } }).report;
    expect(ofVariant.rowCounts).toMatchObject({ total: 1, graded: 1 });
    expect(ofVariant.endpoints?.unfaithfulAtDone).toMatchObject({ count: 1, total: 1 });
    expect(ofVariant.meta).toMatchObject({ subject: null, handoff: 'variant' });
  });
});

/**
 * The rows of this bank have a tree reference and hand-made grades. Three rows are of the variant
 * handoff and two are clear. The second grader of the suite marks each listed violation but V2.
 */
describe('the handoff filter of score and headroom', () => {
  const bankRoot = path.join(tempDir(), 'bank');
  const clear = [1, 2].map((seed) => agentRow(`status-badge.s${String(seed)}.0000000${String(seed)}`, seed, null));
  const blurred = [1, 2, 3].map((seed) => agentRow(`status-badge.s${String(seed)}.1000000${String(seed)}`, seed, VARIANT));
  const violations: Readonly<Record<string, readonly string[]>> = {
    [clear[0]?.rowId ?? '']: ['V1'],
    [blurred[0]?.rowId ?? '']: ['B1'],
    [blurred[1]?.rowId ?? '']: ['B1', 'C1', 'V2'],
  };
  const GroupSchema = z.looseObject({ violations: z.number(), runs: z.looseObject({ count: z.number(), total: z.number() }) });
  const SplitSchema = z.looseObject({ latent: GroupSchema, other: GroupSchema, either: z.looseObject({ count: z.number(), total: z.number() }) });
  const SetSchema = z.looseObject({ unfaithfulAtDone: z.looseObject({ count: z.number(), total: z.number() }), handoffSplit: SplitSchema.optional() });
  const PrintedSchema = z.looseObject({
    subject: z.string(),
    handoff: z.string(),
    latentObligations: z.record(z.string(), z.record(z.string(), z.array(z.string()))).nullable(),
    rows: z.looseObject({ started: z.number() }),
    automated: SetSchema,
    second: SetSchema,
    confirmed: SetSchema,
  });

  async function score(...argv: string[]): Promise<{ code: number; err: string; report: z.infer<typeof ScoreReportSchema> | null }> {
    const run = await cli('score', '--bank', bankRoot, ...argv);
    return { code: run.code, err: run.err, report: run.out === '' ? null : ScoreReportSchema.parse(JSON.parse(run.out)) };
  }

  function secondFile(rows: readonly BankRow[]): string {
    const file = path.join(tempDir(), 'second.json');
    const marks = (row: BankRow): readonly string[] => (violations[row.rowId] ?? []).filter((id) => id !== 'V2');
    const input = rows.map((row) => ({ rowId: row.rowId, flags: OBLIGATION_IDS.map((id) => ({ id, verdict: marks(row).includes(id) ? 'violated' : 'satisfied', evidence: '' })) }));
    fs.writeFileSync(file, JSON.stringify(SecondGradeInputSchema.parse(input)));
    return file;
  }

  beforeAll(() => {
    openBank(bankRoot, VERSIONS);
    for (const row of [referenceRow(), ...clear, ...blurred]) {
      appendBankRow(bankRoot, row);
      appendGradedRow(bankRoot, gradesOf(row, violations[row.rowId] ?? []));
    }
  });

  it('reads the clear rows with no flag, and never a variant row with them', async () => {
    const ofClear = await score('--arm', 'A0');
    expect(ofClear.code).toBe(0);
    expect(ofClear.report?.rowCounts).toMatchObject({ total: 2, started: 2 });
    expect(ofClear.report?.endpoints?.unfaithfulAtDone).toMatchObject({ count: 1, total: 2 });
    const named = await score('--arm', 'A0', '--handoff', 'clear');
    expect(named.report?.endpoints).toEqual(ofClear.report?.endpoints);
    const withReferences = await score();
    expect(withReferences.report?.rowCounts).toMatchObject({ total: 3 });
  });

  it('reads only the rows with a variant for --handoff variant, and no reference row', async () => {
    for (const argv of [['--arm', 'A0'], []]) {
      const ofVariant = await score('--handoff', 'variant', ...argv);
      expect(ofVariant.code).toBe(0);
      expect(ofVariant.report?.rowCounts).toMatchObject({ total: 3, started: 3 });
      expect(ofVariant.report?.endpoints?.unfaithfulAtDone).toMatchObject({ count: 2, total: 3 });
      expect(ofVariant.report?.meta).toMatchObject({ handoff: 'variant', sources: { 'agent-run': 3 } });
    }
    const wrong = await score('--handoff', 'blurred');
    expect(wrong.code).toBe(2);
    expect(wrong.err).toMatch(/--handoff is clear or variant/);
    expect((await score('--handoff', 'variant', '--subject', 'opus')).code).toBe(2);
  });

  it('gives the violations of the latent obligations apart from the violations of the other obligations', async () => {
    const outDir = path.join(tempDir(), 'out');
    const result = await cli('headroom', '--bank', bankRoot, '--second', secondFile(blurred), '--out', outDir, '--model', 'claude-sonnet-5-5', '--subject', 'sonnet', '--handoff', 'variant', '--prefix', 'E0-sonnet-variant');
    expect(result.err).toBe('');
    expect(result.code).toBe(0);
    const printed = PrintedSchema.parse(JSON.parse(result.out));
    expect(printed).toMatchObject({ subject: 'sonnet', handoff: 'variant', rows: { started: 3 }, latentObligations: { 'status-badge': { [VARIANT]: LATENT } } });
    expect(printed.automated.handoffSplit).toMatchObject({ latent: { violations: 2, runs: { count: 2, total: 3 } }, other: { violations: 2, runs: { count: 1, total: 3 } }, either: { count: 2, total: 3 } });
    expect(printed.confirmed.handoffSplit).toMatchObject({ latent: { violations: 2, runs: { count: 2, total: 3 } }, other: { violations: 1, runs: { count: 1, total: 3 } }, either: { count: 2, total: 3 } });
    expect(printed.second.handoffSplit).toEqual(printed.confirmed.handoffSplit);
    for (const set of [printed.automated, printed.second, printed.confirmed]) expect(set.handoffSplit?.either).toMatchObject({ count: set.unfaithfulAtDone.count, total: set.unfaithfulAtDone.total });

    const written = z.looseObject({ handoff: z.string(), gradeSets: z.looseObject({ confirmed: SetSchema }) }).parse(JSON.parse(fs.readFileSync(path.join(outDir, headroomFiles('E0-sonnet-variant').headroom), 'utf8')));
    expect(written.handoff).toBe('variant');
    expect(written.gradeSets.confirmed.handoffSplit).toEqual(printed.confirmed.handoffSplit);
  });

  it('gives a report of the clear rows no such counts, and refuses the grades of rows of the other handoff', async () => {
    const outDir = path.join(tempDir(), 'out');
    const base = ['headroom', '--bank', bankRoot, '--out', outDir, '--model', 'claude-sonnet-5-5', '--subject', 'sonnet'];
    const ofClear = await cli(...base, '--second', secondFile(clear));
    expect(ofClear.err).toBe('');
    const printed = PrintedSchema.parse(JSON.parse(ofClear.out));
    expect(printed).toMatchObject({ handoff: 'clear', latentObligations: null, rows: { started: 2 } });
    expect(printed.confirmed.unfaithfulAtDone).toMatchObject({ count: 1, total: 2 });
    expect(Object.keys(printed.confirmed)).not.toContain('handoffSplit');
    expect((await cli(...base, '--second', secondFile(blurred))).code).toBe(2);
    expect((await cli(...base, '--second', secondFile(clear), '--handoff', 'variant')).code).toBe(2);
    expect((await cli(...base, '--second', secondFile(clear), '--handoff', 'both')).code).toBe(2);
  });
});

describe('the two counts of a variant handoff', () => {
  const gold = goldIndexFromIntents([example.intent]);
  const rows = [1, 2, 3, 4].map((seed) => agentRow(`status-badge.s${String(seed)}.2000000${String(seed)}`, seed, VARIANT, seed !== 4));
  const [first, second, third, fourth] = rows;
  if (first === undefined || second === undefined || third === undefined || fourth === undefined) throw new Error('a row is absent');
  const latent = new Map(rows.map((row) => [row.rowId, LATENT]));
  const graded = [gradesOf(first, ['B1']), gradesOf(second, ['C1', 'V1']), gradesOf(third, []), gradesOf(fourth, ['B1', 'C1'])];
  const cases: ScoreCase[] = rows.map((row, index) => ({ row, graded: graded[index] ?? gradesOf(row, []), capsule: null, alignment: null, settle: null }));

  it('counts a violation of a run that reached done only, with the started runs as the denominator', () => {
    expect(handoffSplitOf(cases, 4, latent, 0.95)).toEqual({
      latent: { violations: 1, runs: makeRate(1, 4, 0.95) },
      other: { violations: 2, runs: makeRate(1, 4, 0.95) },
      either: makeRate(2, 4, 0.95),
    });
    expect(() => handoffSplitOf(cases, 4, new Map(), 0.95)).toThrow(/has no list of latent obligations/);
  });

  it('reads the latent list of each row, so a longer list moves a violation to the latent count', () => {
    const wider = new Map(rows.map((row) => [row.rowId, row.rowId === second.rowId ? ['B1', 'C1'] : LATENT]));
    expect(handoffSplitOf(cases, 4, wider, 0.95)).toMatchObject({ latent: { violations: 2, runs: { count: 2 } }, other: { violations: 1, runs: { count: 1 } }, either: { count: 2 } });
  });

  it('puts the counts on each set of grades of a report, and refuses clear rows in a report of variant rows', () => {
    const input: HeadroomInput = {
      versions: VERSIONS,
      agent: { model: 'claude-sonnet-5-5', harness: 'workflow-subagent' },
      arm: 'A0',
      rows,
      automated: graded,
      second: graded.map((entry) => GradedRowSchema.parse({ ...entry, grader: { kind: 'agent', id: 'second-grader' } })),
      gold,
      itemsBySplit: { training: 1, validation: 0, holdout: 0 },
    };
    const { report } = buildHeadroom({ ...input, latent });
    expect(report).toMatchObject({ status: 'valid', subject: 'sonnet', handoff: 'variant', latentObligations: { 'status-badge': { [VARIANT]: LATENT } } });
    expect(report.gradeSets.confirmed.unfaithfulAtDone).toEqual(makeRate(2, 4));
    expect(report.gradeSets.confirmed.handoffSplit).toEqual(handoffSplitOf(cases, 4, latent, 0.95));
    expect(() => buildHeadroom(input)).toThrow(/headroom reads the clear handoff, and 4 rows are of the other handoff.*--handoff/);
    const clearRow = agentRow('status-badge.s9.20000009', 9, null);
    expect(() => buildHeadroom({ ...input, rows: [...rows, clearRow], latent })).toThrow(/headroom reads the variant handoff, and 1 rows are of the other handoff/);
  });
});

/** The rows of this bank have no tree. So a grade runs no check and no row gets a settle result. */
describe('the handoff filter of grade and settle', () => {
  const bankRoot = path.join(tempDir(), 'bank');
  const clear = agentRow('status-badge.s1.30000001', 1, null, false);
  const blurred = [1, 2].map((seed) => agentRow(`status-badge.s${String(seed)}.4000000${String(seed)}`, seed, VARIANT, false));

  beforeAll(() => {
    openBank(bankRoot, VERSIONS);
    for (const row of [clear, ...blurred]) appendBankRow(bankRoot, row);
  });

  it('settles the rows of one handoff only', async () => {
    expect((await settleBank({ bankRoot, name: 'of-clear', provider: goldCapsuleProvider })).unsettled).toEqual([clear.rowId]);
    const run = await cli('settle', '--bank', bankRoot, '--name', 'of-variant', '--gold', '--handoff', 'variant');
    expect(z.looseObject({ handoff: z.string(), unsettled: z.number() }).parse(JSON.parse(run.out))).toMatchObject({ handoff: 'variant', unsettled: 2 });
  });

  it('grades the rows of one handoff only', async () => {
    const ofVariant = await cli('grade', '--bank', bankRoot, '--handoff', 'variant');
    expect(z.looseObject({ handoff: z.string(), graded: z.number() }).parse(JSON.parse(ofVariant.out))).toMatchObject({ handoff: 'variant', graded: 2 });
    const ofClear = await cli('grade', '--bank', bankRoot);
    expect(z.looseObject({ handoff: z.string(), graded: z.number() }).parse(JSON.parse(ofClear.out))).toMatchObject({ handoff: 'clear', graded: 1 });
    expect((await cli('grade', '--bank', bankRoot, '--handoff', 'each')).code).toBe(2);
  });
});

/** Each scenario is a corpus copy and an earlier bank with one finalized clear run and one finalized variant run. */
describe('the move of a row with a variant handoff to a later bank', () => {
  const EARLIER: VersionStamps = { corpus: 'corpus-earlier', graders: 'graders-earlier', scorer: SCORER_VERSION };
  const CURRENT: VersionStamps = { corpus: 'corpus-current', graders: GRADERS_VERSION, scorer: SCORER_VERSION };

  async function scenario(): Promise<{ corpus: string; itemDir: string; earlier: string; clear: string; blurred: string }> {
    const corpus = path.join(tempDir(), 'corpus');
    const itemDir = path.join(corpus, ...EXAMPLE.split('/'));
    fs.cpSync(EXAMPLE_DIR, itemDir, { recursive: true });
    const earlier = path.join(tempDir(), 'earlier-bank');
    const request: RunRequest = { itemDir, arm: 'A0', versions: EARLIER, bankRoot: earlier, runsRoot: path.join(tempDir(), 'runs'), subject: 'sonnet', seed: 1 };
    const ids: string[] = [];
    for (const variant of [undefined, VARIANT]) {
      const manifest = prepareRun(variant === undefined ? request : { ...request, variant });
      fs.cpSync(path.join(EDITS, 'conforming'), manifest.dir, { recursive: true });
      ids.push((await finalizeRun({ bankRoot: earlier, runId: manifest.runId, transcripts: transcripts() })).rowId);
    }
    const [clear = '', blurred = ''] = ids;
    return { corpus, itemDir, earlier, clear, blurred };
  }

  it('moves the row with its subject and its variant when the documents of the variant did not change', { timeout: CHILD_PROCESS_BUDGET_MS }, async () => {
    const { corpus, itemDir, earlier, clear, blurred } = await scenario();
    fs.appendFileSync(path.join(itemDir, HIDDEN_DIR, 'checks', 'b1-normalise.test.js'), '\n/** A line of a later corpus round. */\n');
    const bankRoot = path.join(tempDir(), 'current-bank');
    openBank(bankRoot, CURRENT, corpus);
    const result = await migrateBank({ fromBank: earlier, bankRoot, corpusRoot: corpus });
    expect(result.moved).toEqual([clear, blurred]);
    expect(result.refused).toEqual([]);
    expect(readBankRows(bankRoot).map((row) => [row.rowId, row.subject, row.variant])).toEqual([[clear, 'sonnet', undefined], [blurred, 'sonnet', VARIANT]]);
    expect(readRunManifest(bankRoot, blurred)).toMatchObject({ variant: VARIANT, handoffDigest: variantDigest(itemDir, VARIANT) });
  });

  it('refuses the row when a document of the variant changed, and moves the clear row of the same item', { timeout: CHILD_PROCESS_BUDGET_MS }, async () => {
    const { corpus, itemDir, earlier, clear, blurred } = await scenario();
    fs.appendFileSync(path.join(itemDir, ...variantDir(VARIANT).split('/'), 'brief.md'), '\nA line of a later blur round.\n');
    const bankRoot = path.join(tempDir(), 'current-bank');
    openBank(bankRoot, CURRENT, corpus);
    const result = await migrateBank({ fromBank: earlier, bankRoot, corpusRoot: corpus });
    expect(result.moved).toEqual([clear]);
    expect(result.refused).toEqual([{ rowId: blurred, item: EXAMPLE, reason: `the documents of the seeded variant ${VARIANT} changed after the run. The run read them, so it does not fit the item.` }]);
    expect(readBankRows(bankRoot).map((row) => row.rowId)).toEqual([clear]);
  });

  it('refuses the row when its run record pins no digest of the documents', { timeout: CHILD_PROCESS_BUDGET_MS }, async () => {
    const { corpus, earlier, blurred } = await scenario();
    const record = path.join(earlier, BANK_RUNS_DIR, `${blurred}.json`);
    const { handoffDigest, ...rest } = z.looseObject({ handoffDigest: z.string() }).parse(JSON.parse(fs.readFileSync(record, 'utf8')));
    expect(handoffDigest).toMatch(/^sha256:/);
    fs.writeFileSync(record, JSON.stringify(rest));
    const bankRoot = path.join(tempDir(), 'current-bank');
    openBank(bankRoot, CURRENT, corpus);
    const result = await migrateBank({ fromBank: earlier, bankRoot, corpusRoot: corpus });
    expect(result.refused.map((entry) => [entry.rowId, entry.reason])).toEqual([[blurred, `the run got the seeded variant ${VARIANT}, and its run record pins no digest of the documents of the variant`]]);
  });
});
