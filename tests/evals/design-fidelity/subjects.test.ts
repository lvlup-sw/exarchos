/**
 * Tests of the subject of an agent run in the design-fidelity benchmark.
 *
 * A subject is the model family of the agent of a run. The first suites read the selection
 * rules and the run id. The next suites build small banks with rows of three subjects. They
 * fail when a command gives one rate over two subjects, or reads the rows of another subject.
 * The last suite fails when a run of a wrong model stays in a rate.
 *
 * A hand-made row of a subject has the model record that `finalize-run` writes on a row.
 *
 * The edits of the runs are the fixed edits under `fixtures-arm/`. No test starts a model.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';

import { SecondGradeInputSchema } from '../../../tools/evals/design-fidelity/agreement.js';
import { SPLITS_FILE, appendBankRow, appendGradedRow, openBank, readBankRows, readGradedRows } from '../../../tools/evals/design-fidelity/bank.js';
import { runCli } from '../../../tools/evals/design-fidelity/cli.js';
import { GRADERS_VERSION, gradeBank } from '../../../tools/evals/design-fidelity/grade.js';
import { goldCapsuleProvider, scoreBank, settleBank } from '../../../tools/evals/design-fidelity/replay.js';
import { RunManifestSchema, finalizeRun, modelProblems, newRunId, planRun, prepareRun, readRunManifest, type RunRequest } from '../../../tools/evals/design-fidelity/run-arm.js';
import {
  BankRowSchema,
  CORPUS_ROOT,
  DEFAULT_SUBJECT,
  GradedRowSchema,
  ScoreReportSchema,
  SplitManifestSchema,
  loadCorpusItem,
  readJsonFile,
  referenceDir,
  type BankRow,
  type GradedRow,
  type VersionStamps,
} from '../../../tools/evals/design-fidelity/schema.js';
import { SCORER_VERSION } from '../../../tools/evals/design-fidelity/score.js';
import { writeSecondGradePackets } from '../../../tools/evals/design-fidelity/second-grade.js';
import {
  DEFAULT_SELECTION,
  assertOneSubject,
  assertSelectionHasRows,
  handoffOf,
  selectRows,
  selectionOf,
  subjectOf,
  subjectsOf,
} from '../../../tools/evals/design-fidelity/selection.js';
import { MODELS_LINE_KIND, namedModels } from '../../../tools/evals/design-fidelity/transcripts.js';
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

/** The budget of a test that starts the visible CI as a child process. */
const CHILD_PROCESS_BUDGET_MS = 60_000;

/** The id of the reference row of a bank. It has no arm and no subject. */
const REFERENCE_ROW = 'status-badge.reference.conforming';

/** The model ids of the two subjects of the launch, and of the subject of the earlier banks. */
const MODELS: Readonly<Record<string, string>> & Readonly<Record<'sonnet' | 'opus' | 'fable', string>> = { sonnet: 'claude-sonnet-5-5', opus: 'claude-opus-5-5', fable: 'claude-fable-5-2' };

const example = loadCorpusItem(EXAMPLE_DIR);
const OBLIGATION_IDS = example.intent.obligations.map((obligation) => obligation.id);
const tempDirs: string[] = [];

/** Creates a temp directory that the suite deletes at its end. */
function tempDir(): string {
  const dir = makeTempDir('df-subjects-');
  tempDirs.push(dir);
  return dir;
}

/** Runs the command line and keeps what it prints. */
async function cli(...argv: string[]): Promise<{ code: number; out: string; err: string }> {
  const out: string[] = [];
  const err: string[] = [];
  const code = await runCli(argv, { out: (text) => out.push(text), err: (text) => err.push(text) });
  return { code, out: out.join('\n'), err: err.join('\n') };
}

/** Makes one agent row of the example item. With `done`, the row has a tree reference and reached done. A row with a subject names the model of that subject. */
function agentRow(rowId: string, seed: number, subject: string | null, done: boolean): BankRow {
  const model = subject === null ? undefined : MODELS[subject];
  return BankRowSchema.parse({
    ...(model === undefined ? {} : { meta: { models: [model], expectedModel: model, wrongModel: false } }),
    schemaVersion: 1,
    rowId,
    itemId: example.item.id,
    family: example.item.family,
    arm: 'A0',
    seed,
    ...(subject === null ? {} : { subject }),
    source: 'agent-run',
    tree: done ? { kind: 'snapshot', root: 'bank', dir: `trees/${rowId}` } : null,
    runStatus: done ? 'completed' : 'error',
    reachedDone: done,
    ci: done ? { status: 'pass', exitCode: 0, durationMs: 10 } : { status: 'not-run', exitCode: null, durationMs: 0 },
    cost: { tokens: 1000, wallMs: 100 },
    versions: VERSIONS,
  });
}

/** Makes the reference row of the example item. */
function referenceRow(): BankRow {
  return BankRowSchema.parse({
    schemaVersion: 1,
    rowId: REFERENCE_ROW,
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

/** Makes the automated grades of one row. Each obligation that `violated` does not name is satisfied, and the judgement is not decided. */
function automatedGrades(row: BankRow, violated: readonly string[] = []): GradedRow {
  return GradedRowSchema.parse({
    schemaVersion: 1,
    rowId: row.rowId,
    itemId: row.itemId,
    grader: { kind: 'automated', id: 'gold-checks' },
    blind: true,
    grades: OBLIGATION_IDS.map((obligationId) => ({ obligationId, verdict: violated.includes(obligationId) ? 'violated' : obligationId === 'J1' ? 'undetermined' : 'satisfied' })),
    versions: row.versions,
  });
}

/** Writes an extract of a transcript that names the given model ids, and returns the file. */
function extractWith(models: readonly string[]): string {
  const file = path.join(tempDir(), 'run.extract.jsonl');
  const lines = [{ n: 0, kind: MODELS_LINE_KIND, models }, { n: 1, kind: 'call', tool: 'Bash', input: { command: 'node --test' } }, { n: 1, kind: 'result', error: false, text: 'pass 1' }];
  fs.writeFileSync(file, lines.map((line) => `${JSON.stringify(line)}\n`).join(''));
  return file;
}

afterAll(() => {
  for (const dir of tempDirs) rmrf(dir);
});

describe('the selection of rows by subject and by handoff', () => {
  const legacy = agentRow('status-badge.s1.aaaaaaaa', 1, null, true);
  const sonnet = agentRow('status-badge.s1.bbbbbbbb', 1, 'sonnet', true);
  const opus = agentRow('status-badge.s1.cccccccc', 1, 'opus', true);
  const blurred = BankRowSchema.parse({ ...sonnet, rowId: 'status-badge.s1.dddddddd', variant: 'vague-kit' });
  const reference = referenceRow();
  const rows = [reference, legacy, sonnet, opus, blurred];

  it('reads an agent row with no subject as the subject of the earlier banks, and gives a reference row no subject', () => {
    expect(DEFAULT_SUBJECT).toBe('fable');
    expect(rows.map(subjectOf)).toEqual([null, 'fable', 'sonnet', 'opus', 'sonnet']);
    expect(Object.keys(legacy)).not.toContain('subject');
    expect(subjectsOf(rows)).toEqual(['fable', 'opus', 'sonnet']);
    expect(rows.map(handoffOf)).toEqual(['clear', 'clear', 'clear', 'clear', 'variant']);
  });

  it('keeps the reference rows and the agent rows of one subject, and never a row of the other handoff', () => {
    const ids = (subject: string | null, handoff: 'clear' | 'variant'): string[] => selectRows(rows, { subject, handoff }).map((row) => row.rowId);
    expect(ids(null, 'clear')).toEqual([reference.rowId, legacy.rowId, sonnet.rowId, opus.rowId]);
    expect(selectRows(rows, DEFAULT_SELECTION)).toEqual(selectRows(rows, { subject: null, handoff: 'clear' }));
    expect(ids('sonnet', 'clear')).toEqual([reference.rowId, sonnet.rowId]);
    expect(ids('fable', 'clear')).toEqual([reference.rowId, legacy.rowId]);
    expect(ids('sonnet', 'variant')).toEqual([blurred.rowId]);
    expect(ids('opus', 'variant')).toEqual([]);
    expect(ids(null, 'variant')).toEqual([blurred.rowId]);
  });

  it('refuses agent rows of two subjects with a message that names the flag', () => {
    expect(() => assertOneSubject(rows, 'score')).toThrow(/score reads agent rows of 3 subjects \(fable, opus, sonnet\).*--subject <id>/);
    expect(() => assertOneSubject([reference, sonnet, blurred], 'score')).not.toThrow();
    expect(() => assertOneSubject([reference], 'score')).not.toThrow();
  });

  it('refuses a subject that no agent row names, and the variant handoff of a bank with no variant row', () => {
    expect(() => assertSelectionHasRows(rows, { subject: 'haiku', handoff: 'clear' }, 'score')).toThrow(/no agent row of the subject haiku.*fable, opus, sonnet/);
    expect(() => assertSelectionHasRows(rows, { subject: 'opus', handoff: 'variant' }, 'score')).toThrow(/no agent row of the subject opus with the variant handoff/);
    expect(() => assertSelectionHasRows([reference, legacy], { subject: null, handoff: 'variant' }, 'grade')).toThrow(/no row of a seeded variant/);
    expect(() => assertSelectionHasRows(rows, { subject: 'sonnet', handoff: 'variant' }, 'score')).not.toThrow();
    expect(() => assertSelectionHasRows([], DEFAULT_SELECTION, 'score')).not.toThrow();
  });

  it('reads the two flags, and refuses a subject that is no lower-case identifier and an unknown handoff', () => {
    expect(selectionOf({})).toEqual({ subject: null, handoff: 'clear' });
    expect(selectionOf({ subject: 'sonnet', handoff: 'variant' })).toEqual({ subject: 'sonnet', handoff: 'variant' });
    for (const subject of ['Sonnet', 'claude sonnet', '', 'sonnet_5']) expect(() => selectionOf({ subject }), subject).toThrow(/--subject is a lower-case identifier/);
    for (const handoff of ['blurred', '', 'Clear']) expect(() => selectionOf({ handoff }), handoff).toThrow(/--handoff is clear or variant/);
  });

  it('refuses a subject and a variant on a row that is no agent run', () => {
    expect(BankRowSchema.safeParse({ ...reference, subject: 'sonnet' }).success).toBe(false);
    expect(BankRowSchema.safeParse({ ...reference, variant: 'vague-kit' }).success).toBe(false);
    expect(BankRowSchema.safeParse({ ...sonnet, subject: 'Sonnet 5' }).success).toBe(false);
  });
});

describe('the subject of a prepared run', () => {
  const roots = { bankRoot: path.join(tempDir(), 'bank'), runsRoot: path.join(tempDir(), 'runs') };
  const request: Omit<RunRequest, 'seed'> = { itemDir: EXAMPLE_DIR, arm: 'A0', versions: VERSIONS, ...roots };

  it('names the subject in the plan of a run, and never in a new run id', () => {
    expect(newRunId('status-badge', 2)).toMatch(/^status-badge\.s2\.[0-9a-f]{8}$/);
    const plan = planRun({ ...request, seed: 2, subject: 'opus' });
    expect(plan).toMatchObject({ subject: 'opus', variant: null, problems: [expect.stringContaining('no agent command')] });
    expect(plan.runId).toMatch(/^status-badge\.s2\.[0-9a-f]{8}$/);
    expect(planRun({ ...request, seed: 2 }).subject).toBe('fable');
  });

  it('gives the same item and seed of two subjects two ids and two directories, and stores the subject', { timeout: CHILD_PROCESS_BUDGET_MS }, async () => {
    const sonnet = prepareRun({ ...request, seed: 1, subject: 'sonnet' });
    const opus = prepareRun({ ...request, seed: 1, subject: 'opus' });
    expect(sonnet.runId).toMatch(/^status-badge\.s1\.[0-9a-f]{8}$/);
    expect(opus.runId).toMatch(/^status-badge\.s1\.[0-9a-f]{8}$/);
    expect(sonnet.runId).not.toBe(opus.runId);
    expect(path.basename(sonnet.dir)).toBe(sonnet.runId);
    expect(sonnet.dir).not.toBe(opus.dir);
    expect(readRunManifest(roots.bankRoot, sonnet.runId)).toMatchObject({ subject: 'sonnet', seed: 1 });
    expect(readRunManifest(roots.bankRoot, opus.runId).subject).toBe('opus');
    const pending = readBankRows(roots.bankRoot);
    expect(pending.map((row) => [row.rowId, row.subject])).toEqual([[sonnet.runId, 'sonnet'], [opus.runId, 'opus']]);

    fs.cpSync(path.join(EDITS, 'conforming'), sonnet.dir, { recursive: true });
    const row = await finalizeRun({ bankRoot: roots.bankRoot, runId: sonnet.runId, transcripts: [extractWith([MODELS.sonnet])] });
    expect(row).toMatchObject({ rowId: sonnet.runId, subject: 'sonnet', reachedDone: true });
    expect(Object.keys(row)).not.toContain('variant');
  });

  it('holds one run for one item, seed and subject, and lets a run with no subject stand beside them', () => {
    expect(() => prepareRun({ ...request, seed: 1, subject: 'sonnet' })).toThrow(/holds the item status-badge, the arm and the seed 1 already/);
    const legacy = prepareRun({ ...request, seed: 1 });
    expect(legacy.runId).toMatch(/^status-badge\.s1\./);
    expect(Object.keys(RunManifestSchema.parse(legacy))).not.toContain('subject');
    const row = readBankRows(roots.bankRoot).find((candidate) => candidate.rowId === legacy.runId);
    expect(row === undefined ? [] : Object.keys(row)).not.toContain('subject');
    expect(row === undefined ? null : subjectOf(row)).toBe('fable');
    expect(() => prepareRun({ ...request, seed: 1, subject: 'fable' })).toThrow(/holds the item status-badge, the arm and the seed 1 already/);
  });

  it('refuses a subject that is no identifier, and a caller run id that holds the subject', () => {
    expect(() => prepareRun({ ...request, seed: 2, subject: 'Claude Sonnet' })).toThrow(/the subject Claude Sonnet is not a lower-case identifier/);
    expect(() => prepareRun({ ...request, seed: 2, subject: 'sonnet', runId: 'status-badge.sonnet.s2.abcd-r2' })).toThrow(/holds the subject sonnet/);
    expect(() => prepareRun({ ...request, seed: 2, subject: 'sonnet', runId: 'status-badge.s2.sonnets-r2' })).toThrow(/holds the subject sonnet/);
    const rerun = prepareRun({ ...request, seed: 1, subject: 'sonnet', runId: 'status-badge.s1.abcd-r2' });
    expect(rerun).toMatchObject({ runId: 'status-badge.s1.abcd-r2', subject: 'sonnet' });
  });

  it('asks for --subject on the command line, and prints the subject of the run', async () => {
    const common = ['--item', EXAMPLE, '--arm', 'A0', '--seed', '7', '--bank', roots.bankRoot, '--runs-root', roots.runsRoot];
    const refused = await cli('prepare-run', ...common);
    expect(refused.code).toBe(2);
    expect(refused.err).toContain('--subject is missing');
    const prepared = await cli('prepare-run', ...common, '--subject', 'opus');
    expect(prepared.err).toBe('');
    const printed = z.looseObject({ runId: z.string(), subject: z.string(), variant: z.string().nullable(), dir: z.string() }).parse(JSON.parse(prepared.out));
    expect(printed).toMatchObject({ subject: 'opus', variant: null });
    expect(printed.runId).toMatch(/^status-badge\.s7\.[0-9a-f]{8}$/);
    expect((await cli('prepare-run', ...common, '--subject', 'Opus')).code).toBe(2);
  });
});

/**
 * The bank holds one reference row and rows of three subjects with a tree reference. Each row
 * has automated grades. The second grader of the suite marks the same violations.
 */
describe('a score and a headroom report of one subject', () => {
  const bankRoot = path.join(tempDir(), 'bank');
  const legacy = [1, 2].map((seed) => agentRow(`status-badge.s${String(seed)}.0000000${String(seed)}`, seed, null, true));
  const sonnet = [1, 2, 3].map((seed) => agentRow(`status-badge.s${String(seed)}.1000000${String(seed)}`, seed, 'sonnet', true));
  const opus = [1, 2].map((seed) => agentRow(`status-badge.s${String(seed)}.2000000${String(seed)}`, seed, 'opus', true));
  const violations: Readonly<Record<string, readonly string[]>> = { [legacy[0]?.rowId ?? '']: ['C1'], [sonnet[0]?.rowId ?? '']: ['V1'] };
  const PrintedSchema = z.looseObject({
    subject: z.string(),
    handoff: z.string(),
    status: z.string(),
    rows: z.looseObject({ started: z.number() }),
    confirmed: z.looseObject({ unfaithfulAtDone: z.looseObject({ count: z.number(), total: z.number() }) }),
  });

  async function score(...argv: string[]): Promise<{ code: number; err: string; report: z.infer<typeof ScoreReportSchema> | null }> {
    const run = await cli('score', '--bank', bankRoot, ...argv);
    return { code: run.code, err: run.err, report: run.out === '' ? null : ScoreReportSchema.parse(JSON.parse(run.out)) };
  }

  function secondFile(rows: readonly BankRow[]): string {
    const file = path.join(tempDir(), 'second.json');
    const input = rows.map((row) => ({ rowId: row.rowId, flags: OBLIGATION_IDS.map((id) => ({ id, verdict: (violations[row.rowId] ?? []).includes(id) ? 'violated' : 'satisfied', evidence: '' })) }));
    fs.writeFileSync(file, JSON.stringify(SecondGradeInputSchema.parse(input)));
    return file;
  }

  beforeAll(() => {
    openBank(bankRoot, VERSIONS);
    for (const row of [referenceRow(), ...legacy, ...sonnet, ...opus]) {
      appendBankRow(bankRoot, row);
      appendGradedRow(bankRoot, automatedGrades(row, violations[row.rowId] ?? []));
    }
  });

  it('refuses one rate over the agent rows of three subjects, and names the flag', async () => {
    for (const argv of [[], ['--arm', 'A0']]) {
      const refused = await score(...argv);
      expect(refused.code).toBe(2);
      expect(refused.err).toMatch(/score reads agent rows of 3 subjects \(fable, opus, sonnet\)\. One rate reads one subject: give --subject <id>\./);
      expect(refused.report).toBeNull();
    }
    expect(() => scoreBank({ bankRoot, experiment: 'E0', arm: 'A0' })).toThrow(/--subject/);
  });

  it('reads the agent rows of the named subject only, and names the subject on the report', async () => {
    const ofSonnet = await score('--arm', 'A0', '--subject', 'sonnet');
    expect(ofSonnet.code).toBe(0);
    expect(ofSonnet.report?.rowCounts).toMatchObject({ total: 3, started: 3, graded: 3 });
    expect(ofSonnet.report?.endpoints?.unfaithfulAtDone).toMatchObject({ count: 1, total: 3 });
    expect(ofSonnet.report?.meta).toMatchObject({ subject: 'sonnet', handoff: 'clear' });
    const ofOpus = await score('--arm', 'A0', '--subject', 'opus');
    expect(ofOpus.report?.endpoints?.unfaithfulAtDone).toMatchObject({ count: 0, total: 2 });
    const ofFable = await score('--arm', 'A0', '--subject', 'fable');
    expect(ofFable.report?.endpoints?.unfaithfulAtDone).toMatchObject({ count: 1, total: 2 });
  });

  it('keeps each reference row in a score with no arm, because a reference row has no subject', async () => {
    const ofOpus = await score('--subject', 'opus');
    expect(ofOpus.code).toBe(0);
    expect(ofOpus.report?.rowCounts).toMatchObject({ total: 3, started: 3 });
    expect(ofOpus.report?.meta).toMatchObject({ sources: { reference: 1, 'agent-run': 2 } });
  });

  it('refuses a subject that no agent row names, and a subject that is no identifier', async () => {
    const unknown = await score('--subject', 'haiku');
    expect(unknown.code).toBe(2);
    expect(unknown.err).toMatch(/no agent row of the subject haiku/);
    const wrong = await score('--subject', 'Sonnet');
    expect(wrong.code).toBe(2);
    expect(wrong.err).toMatch(/--subject is a lower-case identifier/);
  });

  it('gives the headroom report of one subject, and refuses a report over three subjects', async () => {
    const outDir = path.join(tempDir(), 'out');
    const base = ['headroom', '--bank', bankRoot, '--out', outDir];
    const pooled = await cli(...base, '--second', secondFile([...legacy, ...sonnet, ...opus]), '--model', MODELS.sonnet);
    expect(pooled.code).toBe(2);
    expect(pooled.err).toMatch(/headroom reads agent rows of 3 subjects \(fable, opus, sonnet\).*--subject <id>/);
    expect(fs.existsSync(outDir)).toBe(false);

    const result = await cli(...base, '--second', secondFile(sonnet), '--subject', 'sonnet', '--prefix', 'E0-sonnet', '--model', MODELS.sonnet);
    expect(result.err).toBe('');
    expect(result.code).toBe(0);
    const printed = PrintedSchema.parse(JSON.parse(result.out));
    expect(printed).toMatchObject({ subject: 'sonnet', handoff: 'clear', status: 'valid', rows: { started: 3 } });
    expect(printed.confirmed.unfaithfulAtDone).toMatchObject({ count: 1, total: 3 });
    expect(Object.keys(JSON.parse(result.out) as Record<string, unknown>)).not.toContain('handoffSplit');
    const confirmed = fs.readFileSync(path.join(outDir, 'E0-sonnet-grades.confirmed.jsonl'), 'utf8').trim().split('\n');
    expect(confirmed.map((line) => GradedRowSchema.parse(JSON.parse(line)).rowId).sort()).toEqual(sonnet.map((row) => row.rowId).sort());

    const ofFable = await cli(...base, '--second', secondFile(legacy), '--subject', 'fable', '--prefix', 'E0-fable', '--model', MODELS.fable);
    expect(PrintedSchema.parse(JSON.parse(ofFable.out))).toMatchObject({ subject: 'fable', rows: { started: 2 } });
    const strangers = await cli(...base, '--second', secondFile(opus), '--subject', 'sonnet', '--model', MODELS.sonnet);
    expect(strangers.code).toBe(2);
    expect(strangers.err).toMatch(/the grades of the second grader do not fit/);
    expect((await cli(...base, '--second', secondFile(sonnet), '--subject', 'haiku', '--model', MODELS.sonnet)).code).toBe(2);
  });
});

/** The rows of this bank have no tree. So a grade runs no check, and no row gets a packet or a settle result. */
describe('the subject filter of grade, settle and second-grade', () => {
  const bankRoot = path.join(tempDir(), 'bank');
  const legacy = agentRow('status-badge.s1.00000001', 1, null, false);
  const sonnet = [1, 2].map((seed) => agentRow(`status-badge.s${String(seed)}.1000000${String(seed)}`, seed, 'sonnet', false));
  const opus = agentRow('status-badge.s1.20000001', 1, 'opus', false);
  const SelectedSchema = z.looseObject({ subject: z.string().nullable(), handoff: z.string(), rows: z.looseObject({ selected: z.number(), noTree: z.number() }) });

  beforeAll(() => {
    openBank(bankRoot, VERSIONS);
    for (const row of [legacy, ...sonnet, opus]) appendBankRow(bankRoot, row);
  });

  it('writes packets for the rows of one subject only', async () => {
    const counts: Record<string, number> = {};
    for (const subject of ['sonnet', 'opus', 'fable']) {
      const run = await cli('second-grade', '--bank', bankRoot, '--arm', 'A0', '--fraction', '1', '--out', path.join(tempDir(), 'out'), '--subject', subject);
      expect(run.err).toBe('');
      const printed = SelectedSchema.parse(JSON.parse(run.out));
      expect(printed).toMatchObject({ subject, handoff: 'clear' });
      counts[subject] = printed.rows.selected;
    }
    expect(counts).toEqual({ sonnet: 2, opus: 1, fable: 1 });
    expect(writeSecondGradePackets({ bankRoot, outRoot: path.join(tempDir(), 'out'), arm: 'A0', fraction: 1 }).rows.selected).toBe(4);
    expect((await cli('second-grade', '--bank', bankRoot, '--subject', 'haiku', '--out', path.join(tempDir(), 'out'))).code).toBe(2);
  });

  it('settles the rows of one subject only', async () => {
    const result = await settleBank({ bankRoot, name: 'of-sonnet', provider: goldCapsuleProvider, selection: { subject: 'sonnet', handoff: 'clear' } });
    expect(result.unsettled).toEqual(sonnet.map((row) => row.rowId));
    const run = await cli('settle', '--bank', bankRoot, '--name', 'of-opus', '--gold', '--subject', 'opus');
    expect(z.looseObject({ subject: z.string(), unsettled: z.number() }).parse(JSON.parse(run.out))).toMatchObject({ subject: 'opus', unsettled: 1 });
    expect((await settleBank({ bankRoot, name: 'of-each', provider: goldCapsuleProvider })).unsettled).toHaveLength(4);
  });

  it('grades the rows of one subject only, and then the rows that are left', async () => {
    const ofSonnet = await gradeBank({ bankRoot, runCheck: scriptedRunner({}), selection: { subject: 'sonnet', handoff: 'clear' } });
    expect(ofSonnet.map((graded) => graded.rowId)).toEqual(sonnet.map((row) => row.rowId));
    const ofOpus = await cli('grade', '--bank', bankRoot, '--subject', 'opus');
    expect(z.looseObject({ subject: z.string(), graded: z.number() }).parse(JSON.parse(ofOpus.out))).toMatchObject({ subject: 'opus', graded: 1 });
    expect(readGradedRows(bankRoot).map((graded) => graded.rowId)).not.toContain(legacy.rowId);
    const rest = await cli('grade', '--bank', bankRoot);
    expect(z.looseObject({ subject: z.null(), graded: z.number() }).parse(JSON.parse(rest.out)).graded).toBe(1);
    expect((await cli('grade', '--bank', bankRoot, '--subject', 'haiku')).code).toBe(2);
  });
});

/** Each run of this suite is of the subject sonnet and has the conforming edits. */
describe('the model check of a finalized run', () => {
  const roots = { bankRoot: path.join(tempDir(), 'bank'), runsRoot: path.join(tempDir(), 'runs') };
  const request: Omit<RunRequest, 'seed'> = { itemDir: EXAMPLE_DIR, arm: 'A0', versions: VERSIONS, subject: 'sonnet', ...roots };

  function conformingRun(seed: number): string {
    const manifest = prepareRun({ ...request, seed });
    fs.cpSync(path.join(EDITS, 'conforming'), manifest.dir, { recursive: true });
    return manifest.runId;
  }

  it('reads the model ids of an extract and of a transcript, and no id from the text of a tool result', () => {
    const raw = path.join(tempDir(), 'agent-a.jsonl');
    const lines = [
      { type: 'user', message: { content: 'task' } },
      { type: 'assistant', message: { model: MODELS.opus, content: [] } },
      { type: 'assistant', message: { model: '<synthetic>', content: [] } },
      { n: 1, kind: 'result', error: false, text: `{"type":"assistant","message":{"model":"${MODELS.fable}"}}` },
    ];
    fs.writeFileSync(raw, `${lines.map((line) => JSON.stringify(line)).join('\n')}\nexit 0\n{not json\n`);
    expect(namedModels([raw])).toEqual([MODELS.opus]);
    expect(namedModels([extractWith([MODELS.sonnet]), raw, path.join(tempDir(), 'absent.jsonl')])).toEqual([MODELS.opus, MODELS.sonnet]);
    expect(namedModels([])).toEqual([]);
  });

  it('names each reason why a list of model ids is not the expected one', () => {
    expect(modelProblems([MODELS.sonnet], MODELS.sonnet)).toEqual([]);
    expect(modelProblems([MODELS.sonnet, MODELS.fable], MODELS.sonnet)).toEqual([expect.stringContaining(`names the model ${MODELS.fable}`)]);
    expect(modelProblems([MODELS.sonnet], 'claude-sonnet-5')).toEqual([]);
    expect(modelProblems([], MODELS.sonnet)).toEqual([expect.stringContaining('no transcript names a model id')]);
    expect(modelProblems([MODELS.fable], undefined)).toEqual([]);
    expect(() => modelProblems([MODELS.sonnet], '')).toThrow(/expected model is empty/);
  });

  it('records the model ids on the row, keeps a run of the expected model, and checks a run with no flag', { timeout: CHILD_PROCESS_BUDGET_MS }, async () => {
    const row = await finalizeRun({ bankRoot: roots.bankRoot, runId: conformingRun(1), transcripts: [extractWith([MODELS.sonnet])], expectModel: 'claude-sonnet' });
    expect(row).toMatchObject({ runStatus: 'completed', reachedDone: true, subject: 'sonnet' });
    expect(row.meta).toMatchObject({ models: [MODELS.sonnet], expectedModel: MODELS.sonnet, wrongModel: false });
    const unflagged = await finalizeRun({ bankRoot: roots.bankRoot, runId: conformingRun(2), transcripts: [extractWith([MODELS.fable])] });
    expect(unflagged).toMatchObject({ runStatus: 'void', reachedDone: false });
    expect(unflagged.meta).toMatchObject({ models: [MODELS.fable], expectedModel: MODELS.sonnet, wrongModel: true });
  });

  it('makes the row void when a transcript names another model, with the reason on the row', { timeout: CHILD_PROCESS_BUDGET_MS }, async () => {
    const wrong = await finalizeRun({ bankRoot: roots.bankRoot, runId: conformingRun(3), transcripts: [extractWith([MODELS.fable])], expectModel: 'claude-sonnet' });
    expect(wrong).toMatchObject({ runStatus: 'void', reachedDone: false, ci: { status: 'pass' } });
    expect(wrong.note).toBe(`Void: the transcript names the model ${MODELS.fable}, and the run expects the model ${MODELS.sonnet}.`);
    expect(wrong.meta).toMatchObject({ models: [MODELS.fable], expectedModel: MODELS.sonnet, wrongModel: true });
    const mixed = await finalizeRun({ bankRoot: roots.bankRoot, runId: conformingRun(4), transcripts: [extractWith([MODELS.sonnet, MODELS.opus])], expectModel: 'claude-sonnet' });
    expect(mixed).toMatchObject({ runStatus: 'void', reachedDone: false });
    expect(mixed.note).toContain(`names the model ${MODELS.opus}`);
  });

  it('makes a run void when no transcript names a model, also when its agent never started', { timeout: CHILD_PROCESS_BUDGET_MS }, async () => {
    const silent = await finalizeRun({ bankRoot: roots.bankRoot, runId: conformingRun(5), expectModel: 'claude-sonnet' });
    expect(silent).toMatchObject({ runStatus: 'void', reachedDone: false });
    expect(silent.note).toContain('no transcript names a model id');
    const neverStarted = await finalizeRun({ bankRoot: roots.bankRoot, runId: conformingRun(6), agentStatus: 'error', expectModel: 'claude-sonnet' });
    expect(neverStarted).toMatchObject({ runStatus: 'void', reachedDone: false });
    expect(neverStarted.meta).toMatchObject({ agentStatus: 'error', models: [], wrongModel: true });
  });

  it('leaves a run of a wrong model out of each rate of its subject', async () => {
    const { report } = scoreBank({ bankRoot: roots.bankRoot, experiment: 'E0', arm: 'A0', selection: { subject: 'sonnet', handoff: 'clear' } });
    expect(report.rowCounts).toMatchObject({ total: 6, void: 5, started: 1 });
    await expect(gradeBank({ bankRoot: roots.bankRoot, runCheck: scriptedRunner({}) })).resolves.toHaveLength(1);
  });

  it('takes --expect-model on the command line', { timeout: CHILD_PROCESS_BUDGET_MS }, async () => {
    const wrong = await cli('finalize-run', '--bank', roots.bankRoot, '--run-id', conformingRun(7), '--transcript', extractWith([MODELS.opus]), '--expect-model', 'claude-sonnet');
    expect(wrong.code).toBe(0);
    expect(BankRowSchema.parse(JSON.parse(wrong.out))).toMatchObject({ runStatus: 'void', reachedDone: false });
    const right = await cli('finalize-run', '--bank', roots.bankRoot, '--run-id', conformingRun(8), '--transcript', extractWith([MODELS.sonnet]), '--expect-model', 'claude-sonnet');
    expect(BankRowSchema.parse(JSON.parse(right.out))).toMatchObject({ runStatus: 'completed', reachedDone: true });
    expect((await cli('finalize-run', '--bank', roots.bankRoot, '--run-id', conformingRun(9), '--expect-model', '')).code).toBe(2);
  });
});
