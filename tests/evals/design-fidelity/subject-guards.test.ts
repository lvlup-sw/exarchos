/**
 * Tests of the guards of the subject and of the variant handoff in the design-fidelity benchmark.
 *
 * Each suite reproduces one defect that a review found. The first suites fail when a row can
 * name one subject and come from the model of another. The next suites fail when one rate reads
 * runs of two seeded variants, and when a run of an unknown model stays in a rate.
 *
 * The later suites fail when a run id shows the subject, and when one tree stops the packets of
 * a batch. The last suites fail when the latent list or a data file of the report is wrong.
 *
 * The edits of the runs are the fixed edits under `fixtures-arm/`. No test starts a model.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';

import { SecondGradeInputSchema } from '../../../tools/evals/design-fidelity/agreement.js';
import { BANK_RUNS_DIR, BANK_TREES_DIR, SPLITS_FILE, appendBankRow, appendGradedRow, openBank, readBankRows } from '../../../tools/evals/design-fidelity/bank.js';
import { runCli } from '../../../tools/evals/design-fidelity/cli.js';
import { GRADERS_VERSION } from '../../../tools/evals/design-fidelity/grade.js';
import { buildHeadroom, headroomFiles, latentOfRows, type HeadroomInput } from '../../../tools/evals/design-fidelity/headroom.js';
import { RUN_ARTIFACT_DIR, listTree, materializeRun } from '../../../tools/evals/design-fidelity/materialize.js';
import { scoreBank } from '../../../tools/evals/design-fidelity/replay.js';
import { finalizeRun, modelProblems, newRunId, planRun, prepareRun, readRunManifest, type RunRequest } from '../../../tools/evals/design-fidelity/run-arm.js';
import {
  ARTIFACT_DIR,
  BankRowSchema,
  CORPUS_ROOT,
  FaultModelSchema,
  GradedRowSchema,
  HIDDEN_DIR,
  INTENT_FILE,
  ReferenceSetSchema,
  ScoreReportSchema,
  SplitManifestSchema,
  loadCorpusItem,
  readJsonFile,
  variantDir,
  type BankRow,
  type GradedRow,
  type VersionStamps,
} from '../../../tools/evals/design-fidelity/schema.js';
import { SCORER_VERSION, goldIndexFromIntents } from '../../../tools/evals/design-fidelity/score.js';
import { writeSecondGradePackets } from '../../../tools/evals/design-fidelity/second-grade.js';
import { SUBJECT_MODELS, assertOneVariant, assertSelectionHasRows, isModelOf, modelMisfits, selectRows, selectionLabel, selectionOf } from '../../../tools/evals/design-fidelity/selection.js';
import { HANDBACK_TOOL, MODELS_LINE_KIND, RUN_MARKER, SYNTHETIC_MODEL, namedModels, reportRun } from '../../../tools/evals/design-fidelity/transcripts.js';
import { makeTempDir, rmrf } from '../../../tools/test-helpers/temp-dir.js';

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

/** The model id of each subject, as the second revision of the corpus names it. */
const MODELS = { sonnet: 'claude-sonnet-5-5', opus: 'claude-opus-5-5', fable: 'claude-fable-5-2' } as const;

/** The seeded variant of the example item. It blurs the obligation B1. */
const VARIANT = 'vague-kit';

/** A second seeded variant that each scratch corpus gets. It blurs V1 and removes V2. */
const SECOND_VARIANT = 'loose-pad';

/** A seeded variant of each scratch corpus whose documents are the documents of the artifact. */
const SAME_DOCUMENTS = 'same-docs';

/** One line of a transcript fixture before it gets its envelope. */
type Draft = Record<string, unknown>;

const example = loadCorpusItem(EXAMPLE_DIR);
const OBLIGATION_IDS = example.intent.obligations.map((obligation) => obligation.id);
const tempDirs: string[] = [];

/** Creates a temp directory that the suite deletes at its end. */
function tempDir(): string {
  const dir = makeTempDir('df-guards-');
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

/** Writes an extract of a transcript that names the given model ids, and returns the file. */
function extractWith(models: readonly string[]): string {
  const file = path.join(tempDir(), 'run.extract.jsonl');
  const lines = [{ n: 0, kind: MODELS_LINE_KIND, models }, { n: 1, kind: 'call', tool: 'Bash', input: { command: 'node --test' } }, { n: 1, kind: 'result', error: false, text: 'pass 1' }];
  fs.writeFileSync(file, lines.map((line) => `${JSON.stringify(line)}\n`).join(''));
  return file;
}

/** The fields of a hand-made agent row that a test can set. */
interface RowOptions {
  readonly subject?: string;
  readonly variant?: string;
  readonly done?: boolean;
  /** The model ids of the row. The default is the model of the subject. */
  readonly models?: readonly string[];
  /** With false, the row has no record of its models. */
  readonly modelRecord?: boolean;
}

/** Makes one agent row of the example item. A row with a subject has the model record that `finalize-run` writes. */
function agentRow(rowId: string, seed: number, options: RowOptions = {}): BankRow {
  const done = options.done ?? true;
  const expected = options.subject === undefined ? undefined : SUBJECT_MODELS[options.subject];
  const record = expected === undefined || options.modelRecord === false ? {} : { meta: { models: options.models ?? [expected], expectedModel: expected, wrongModel: false } };
  return BankRowSchema.parse({
    schemaVersion: 1,
    rowId,
    itemId: example.item.id,
    family: example.item.family,
    arm: 'A0',
    seed,
    ...(options.subject === undefined ? {} : { subject: options.subject }),
    ...(options.variant === undefined ? {} : { variant: options.variant }),
    source: 'agent-run',
    tree: done ? { kind: 'snapshot', root: 'bank', dir: `trees/${rowId}` } : null,
    runStatus: done ? 'completed' : 'error',
    reachedDone: done,
    ci: done ? { status: 'pass', exitCode: 0, durationMs: 10 } : { status: 'not-run', exitCode: null, durationMs: 0 },
    cost: { tokens: 1000, wallMs: 100 },
    versions: VERSIONS,
    ...record,
  });
}

/** Makes the grades of one grader for a row. Each obligation that `violated` does not name is satisfied, and the judgement is not decided. */
function gradesOf(row: BankRow, violated: readonly string[] = [], grader: GradedRow['grader'] = { kind: 'automated', id: 'gold-checks' }): GradedRow {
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

/** Writes the grades of a second grader that marks no violation, and returns the file. */
function secondFile(rows: readonly BankRow[]): string {
  const file = path.join(tempDir(), 'second.json');
  const input = rows.map((row) => ({ rowId: row.rowId, flags: OBLIGATION_IDS.map((id) => ({ id, verdict: 'satisfied', evidence: '' })) }));
  fs.writeFileSync(file, JSON.stringify(SecondGradeInputSchema.parse(input)));
  return file;
}

/**
 * Copies the example item into a new corpus and gives it two more seeded variants. One has
 * its own documents, and the other has the documents of the artifact.
 */
function scratchCorpus(): { corpus: string; itemDir: string } {
  const root = tempDir();
  const corpus = path.join(root, 'corpus');
  const itemDir = path.join(corpus, ...EXAMPLE.split('/'));
  fs.cpSync(EXAMPLE_DIR, itemDir, { recursive: true });
  fs.copyFileSync(path.join(path.dirname(CORPUS_ROOT), SPLITS_FILE), path.join(root, SPLITS_FILE));
  for (const id of [SECOND_VARIANT, SAME_DOCUMENTS]) fs.cpSync(path.join(itemDir, ARTIFACT_DIR), path.join(itemDir, ...variantDir(id).split('/')), { recursive: true });
  fs.appendFileSync(path.join(itemDir, ...variantDir(SECOND_VARIANT).split('/'), 'constraints.md'), '\nKeep the padding of the badge small.\n');
  const file = path.join(itemDir, HIDDEN_DIR, 'references.json');
  const set = readJsonFile(file, ReferenceSetSchema);
  const readings = (obligationId: string): { obligationId: string; readings: string[] } => ({ obligationId, readings: ['The first reading.', 'The second reading.'] });
  const added = [
    { id: SECOND_VARIANT, blurred: ['V1'], removed: ['V2'], readings: [readings('V1')], note: '' },
    { id: SAME_DOCUMENTS, blurred: ['C1'], removed: [], readings: [readings('C1')], note: '' },
  ];
  fs.writeFileSync(file, `${JSON.stringify(ReferenceSetSchema.parse({ ...set, variants: [...set.variants, ...added] }), null, 2)}\n`);
  return { corpus, itemDir };
}

afterAll(() => {
  for (const dir of tempDirs) rmrf(dir);
});

describe('the model of a subject', () => {
  it('reads a model id as the expected one only when it is that id or continues it after a hyphen', () => {
    expect(isModelOf(MODELS.sonnet, MODELS.sonnet)).toBe(true);
    expect(isModelOf(`${MODELS.sonnet}-20261001`, MODELS.sonnet)).toBe(true);
    expect(isModelOf('claude-opus-4-1', MODELS.opus)).toBe(false);
    expect(isModelOf('claude-opus-5-50', MODELS.opus)).toBe(false);
    expect(isModelOf(`eu.${MODELS.sonnet}`, MODELS.sonnet)).toBe(false);
    expect(isModelOf(`${MODELS.sonnet}`, 'sonnet')).toBe(false);
    expect(SUBJECT_MODELS).toEqual(MODELS);
  });

  it('names a model whose id only holds the expected id as a wrong model', () => {
    expect(modelProblems([`eu.${MODELS.sonnet}`], MODELS.sonnet)).toEqual([expect.stringContaining(`names the model eu.${MODELS.sonnet}`)]);
    expect(modelProblems([MODELS.sonnet, `${MODELS.sonnet}-20261001`], MODELS.sonnet)).toEqual([]);
    expect(modelProblems([], MODELS.sonnet)).toEqual([expect.stringContaining('no transcript names a model id')]);
    expect(modelProblems([MODELS.fable], undefined)).toEqual([]);
  });
});

/** Each run of this suite has the conforming edits. */
describe('the model check of each finalized run of a subject', () => {
  const roots = { bankRoot: path.join(tempDir(), 'bank'), runsRoot: path.join(tempDir(), 'runs') };
  const request: Omit<RunRequest, 'seed'> = { itemDir: EXAMPLE_DIR, arm: 'A0', versions: VERSIONS, ...roots };

  function conformingRun(seed: number, subject: string, more: Partial<RunRequest> = {}): string {
    const manifest = prepareRun({ ...request, seed, subject, ...more });
    fs.cpSync(path.join(EDITS, 'conforming'), manifest.dir, { recursive: true });
    return manifest.runId;
  }

  it('stores the model of the subject in the run record at prepare', () => {
    const own = { ...request, bankRoot: path.join(tempDir(), 'bank') };
    const sonnet = prepareRun({ ...own, seed: 20, subject: 'sonnet' });
    expect(readRunManifest(own.bankRoot, sonnet.runId)).toMatchObject({ subject: 'sonnet', expectModel: MODELS.sonnet });
    const dated = prepareRun({ ...own, seed: 21, subject: 'opus', expectModel: `${MODELS.opus}-20261001` });
    expect(readRunManifest(own.bankRoot, dated.runId).expectModel).toBe(`${MODELS.opus}-20261001`);
    const other = prepareRun({ ...own, seed: 22, subject: 'haiku', expectModel: 'claude-haiku-5-5' });
    expect(readRunManifest(own.bankRoot, other.runId).expectModel).toBe('claude-haiku-5-5');
  });

  it('refuses a subject with no known model and no expected model, and a model that is not the model of the subject', () => {
    expect(() => prepareRun({ ...request, seed: 23, subject: 'haiku' })).toThrow(/the subject haiku has no known model: give --expect-model/);
    expect(() => prepareRun({ ...request, seed: 23, subject: 'opus', expectModel: MODELS.sonnet })).toThrow(/the subject opus has the model claude-opus-5-5/);
    expect(() => prepareRun({ ...request, seed: 23, subject: 'opus', expectModel: 'claude-opus' })).toThrow(/the subject opus has the model claude-opus-5-5/);
    expect(planRun({ ...request, seed: 23, subject: 'haiku' }).problems).toEqual(expect.arrayContaining([expect.stringContaining('no known model')]));
  });

  it('makes a run void when its transcript names the model of another subject, with no flag at finalize', { timeout: CHILD_PROCESS_BUDGET_MS }, async () => {
    const row = await finalizeRun({ bankRoot: roots.bankRoot, runId: conformingRun(1, 'opus'), transcripts: [extractWith([MODELS.sonnet])] });
    expect(row).toMatchObject({ subject: 'opus', runStatus: 'void', reachedDone: false });
    expect(row.meta).toMatchObject({ models: [MODELS.sonnet], expectedModel: MODELS.opus, wrongModel: true });
    expect(row.note).toContain(`the transcript names the model ${MODELS.sonnet}, and the run expects the model ${MODELS.opus}`);
    const { report } = scoreBank({ bankRoot: roots.bankRoot, experiment: 'E0', arm: 'A0', selection: { subject: 'opus', handoff: 'clear' } });
    expect(report.rowCounts).toMatchObject({ void: 1, started: 0 });
  });

  it('makes a run of an earlier model of the family void, also when the caller gives a wider prefix', { timeout: CHILD_PROCESS_BUDGET_MS }, async () => {
    const row = await finalizeRun({ bankRoot: roots.bankRoot, runId: conformingRun(2, 'opus'), transcripts: [extractWith(['claude-opus-4-1'])], expectModel: 'claude-opus' });
    expect(row).toMatchObject({ runStatus: 'void', reachedDone: false });
    expect(row.meta).toMatchObject({ expectedModel: MODELS.opus, wrongModel: true });
  });

  it('keeps a run of the model of its subject, and records the expected model on the row', { timeout: CHILD_PROCESS_BUDGET_MS }, async () => {
    const row = await finalizeRun({ bankRoot: roots.bankRoot, runId: conformingRun(3, 'opus'), transcripts: [extractWith([MODELS.opus])] });
    expect(row).toMatchObject({ runStatus: 'completed', reachedDone: true });
    expect(row.meta).toMatchObject({ models: [MODELS.opus], expectedModel: MODELS.opus, wrongModel: false });
    expect(modelMisfits(readBankRows(roots.bankRoot))).toEqual([]);
  });

  it('refuses an expected model at finalize that does not fit the run record, and writes no row', { timeout: CHILD_PROCESS_BUDGET_MS }, async () => {
    const runId = conformingRun(4, 'opus');
    await expect(finalizeRun({ bankRoot: roots.bankRoot, runId, transcripts: [extractWith([MODELS.sonnet])], expectModel: 'claude-sonnet' })).rejects.toThrow(/its run record expects the model claude-opus-5-5/);
    const refused = await cli('finalize-run', '--bank', roots.bankRoot, '--run-id', runId, '--transcript', extractWith([MODELS.sonnet]), '--expect-model', MODELS.sonnet);
    expect(refused.code).toBe(2);
    expect(readBankRows(roots.bankRoot).find((row) => row.rowId === runId)?.note).toBe('The run is prepared and not finalized.');
  });

  it('makes a run void when a wrong model worked and the agent did not complete', { timeout: CHILD_PROCESS_BUDGET_MS }, async () => {
    const row = await finalizeRun({ bankRoot: roots.bankRoot, runId: conformingRun(5, 'sonnet'), agentStatus: 'error', transcripts: [extractWith([MODELS.fable])] });
    expect(row).toMatchObject({ runStatus: 'void', reachedDone: false });
    expect(row.meta).toMatchObject({ agentStatus: 'error', wrongModel: true });
  });

  it('makes a run void when no transcript names a model, for each agent status', { timeout: CHILD_PROCESS_BUDGET_MS }, async () => {
    for (const [seed, agentStatus] of [[6, 'timeout'], [7, 'error'], [8, 'completed']] as const) {
      const row = await finalizeRun({ bankRoot: roots.bankRoot, runId: conformingRun(seed, 'sonnet'), agentStatus });
      expect(row, agentStatus).toMatchObject({ runStatus: 'void', reachedDone: false });
      expect(row.note, agentStatus).toContain('no transcript names a model id');
      expect(row.meta, agentStatus).toMatchObject({ models: [], expectedModel: MODELS.sonnet, wrongModel: true });
    }
    const { report } = scoreBank({ bankRoot: roots.bankRoot, experiment: 'E0', arm: 'A0', selection: { subject: 'sonnet', handoff: 'clear' } });
    expect(report.rowCounts).toMatchObject({ void: 4, started: 0 });
  });

  it('keeps a run that did not complete in the denominator when its transcript names the model of the subject', { timeout: CHILD_PROCESS_BUDGET_MS }, async () => {
    const row = await finalizeRun({ bankRoot: roots.bankRoot, runId: conformingRun(9, 'sonnet'), agentStatus: 'timeout', transcripts: [extractWith([MODELS.sonnet])] });
    expect(row).toMatchObject({ runStatus: 'timeout', reachedDone: false });
    const { report } = scoreBank({ bankRoot: roots.bankRoot, experiment: 'E0', arm: 'A0', selection: { subject: 'sonnet', handoff: 'clear' } });
    expect(report.rowCounts).toMatchObject({ void: 4, started: 1 });
  });

  it('checks no model for a run that names no subject and no expected model', { timeout: CHILD_PROCESS_BUDGET_MS }, async () => {
    const manifest = prepareRun({ ...request, seed: 10 });
    fs.cpSync(path.join(EDITS, 'conforming'), manifest.dir, { recursive: true });
    expect(Object.keys(readRunManifest(roots.bankRoot, manifest.runId))).not.toContain('expectModel');
    const row = await finalizeRun({ bankRoot: roots.bankRoot, runId: manifest.runId });
    expect(row).toMatchObject({ runStatus: 'completed', reachedDone: true });
    expect(Object.keys(row.meta ?? {})).not.toContain('expectedModel');
  });
});

/** The rows of these banks are hand-made, as a row is that reached the bank past `finalize-run`. */
describe('a row that names one subject and the model of another', () => {
  function bankWith(rows: readonly BankRow[]): string {
    const bankRoot = path.join(tempDir(), 'bank');
    openBank(bankRoot, VERSIONS);
    for (const row of rows) {
      appendBankRow(bankRoot, row);
      appendGradedRow(bankRoot, gradesOf(row));
    }
    return bankRoot;
  }

  it('names each row whose record does not tie it to the model of its subject', () => {
    const right = agentRow('status-badge.s1.00000001', 1, { subject: 'opus' });
    const dated = agentRow('status-badge.s2.00000002', 2, { subject: 'opus', models: [`${MODELS.opus}-20261001`] });
    const wrong = agentRow('status-badge.s3.00000003', 3, { subject: 'opus', models: [MODELS.opus, MODELS.sonnet] });
    const silent = agentRow('status-badge.s4.00000004', 4, { subject: 'opus', models: [] });
    const bare = agentRow('status-badge.s5.00000005', 5, { subject: 'opus', modelRecord: false });
    const loose = BankRowSchema.parse({ ...right, rowId: 'status-badge.s6.00000006', seed: 6, meta: { models: ['claude-opus-4-1'], expectedModel: 'claude-opus' } });
    const legacy = agentRow('status-badge.s7.00000007', 7);
    const voided = BankRowSchema.parse({ ...wrong, rowId: 'status-badge.s8.00000008', seed: 8, runStatus: 'void', reachedDone: false });
    expect(modelMisfits([right, dated, legacy, voided])).toEqual([]);
    expect(modelMisfits([right, wrong, silent, bare, loose])).toEqual([
      `row ${wrong.rowId}: the row names the subject opus and the model ${MODELS.sonnet}, and the subject has the model ${MODELS.opus}`,
      `row ${silent.rowId}: the row names the subject opus and no model id`,
      `row ${bare.rowId}: the row names the subject opus and no expected model, so nothing ties it to a model`,
      `row ${loose.rowId}: the row expects the model claude-opus, and the subject opus has the model ${MODELS.opus}`,
    ]);
  });

  it('makes the score of the subject void, and names the row', async () => {
    const wrong = agentRow('status-badge.s1.0000000a', 1, { subject: 'opus', models: [MODELS.sonnet] });
    const bankRoot = bankWith([wrong, agentRow('status-badge.s2.0000000b', 2, { subject: 'opus' })]);
    const run = await cli('score', '--bank', bankRoot, '--arm', 'A0', '--subject', 'opus');
    expect(run.code).toBe(1);
    const report = ScoreReportSchema.parse(JSON.parse(run.out));
    expect(report.status).toBe('void');
    expect(report.voidReasons).toEqual([`row ${wrong.rowId}: the row names the subject opus and the model ${MODELS.sonnet}, and the subject has the model ${MODELS.opus}`]);
    expect(report.endpoints).toBeNull();
    const clean = bankWith([agentRow('status-badge.s1.0000000c', 1, { subject: 'opus' })]);
    expect((await cli('score', '--bank', clean, '--arm', 'A0', '--subject', 'opus')).code).toBe(0);
  });

  it('makes the headroom report of the subject void, and refuses a model that is not the model of the subject', async () => {
    const rows = [agentRow('status-badge.s1.0000000d', 1, { subject: 'sonnet' }), agentRow('status-badge.s2.0000000e', 2, { subject: 'sonnet' })];
    const bankRoot = bankWith(rows);
    const base = ['headroom', '--bank', bankRoot, '--second', secondFile(rows), '--subject', 'sonnet'];
    const free = await cli(...base, '--out', path.join(tempDir(), 'out'), '--model', 'm');
    expect(free.code).toBe(2);
    expect(free.err).toMatch(/--model m is not the model claude-sonnet-5-5 of the subject sonnet/);
    const other = await cli(...base, '--out', path.join(tempDir(), 'out'), '--model', MODELS.opus);
    expect(other.code).toBe(2);
    const outDir = path.join(tempDir(), 'out');
    const named = await cli(...base, '--out', outDir);
    expect(named.err).toBe('');
    expect(z.looseObject({ status: z.string(), agent: z.looseObject({ model: z.string() }) }).parse(JSON.parse(named.out))).toMatchObject({ status: 'valid', agent: { model: MODELS.sonnet } });

    const stray = [agentRow('status-badge.s1.0000000f', 1, { subject: 'sonnet', models: [MODELS.opus] })];
    const mixed = await cli('headroom', '--bank', bankWith(stray), '--second', secondFile(stray), '--subject', 'sonnet', '--out', path.join(tempDir(), 'out'), '--model', MODELS.sonnet);
    expect(mixed.code).toBe(2);
    expect(mixed.err).toMatch(/--model claude-sonnet-5-5 is not the model of each run: the runs name claude-opus-5-5/);
    const input: HeadroomInput = {
      versions: VERSIONS,
      agent: { model: MODELS.sonnet, harness: 'workflow-subagent' },
      arm: 'A0',
      rows: stray,
      automated: stray.map((row) => gradesOf(row)),
      second: stray.map((row) => gradesOf(row, [], { kind: 'agent', id: 'second-grader' })),
      gold: goldIndexFromIntents([example.intent]),
      itemsBySplit: { training: 1, validation: 0, holdout: 0 },
    };
    const { report, faultModel } = buildHeadroom(input);
    expect(report.status).toBe('void');
    expect(report.voidReasons).toEqual(expect.arrayContaining([expect.stringContaining(`the row names the subject sonnet and the model ${MODELS.opus}`)]));
    expect(report.gate.pass).toBeNull();
    expect(faultModel).toBeNull();
  });
});

describe('the seeded variant of a selection', () => {
  const first = agentRow('status-badge.s1.10000001', 1, { subject: 'sonnet', variant: VARIANT });
  const second = agentRow('status-badge.s1.10000002', 1, { subject: 'sonnet', variant: SECOND_VARIANT });
  const clear = agentRow('status-badge.s1.10000003', 1, { subject: 'sonnet' });
  const rows = [clear, first, second];

  it('reads the rows of one seeded variant when the selection names it', () => {
    const ids = (variant: string | null): string[] => selectRows(rows, { subject: null, handoff: 'variant', variant }).map((row) => row.rowId);
    expect(ids(VARIANT)).toEqual([first.rowId]);
    expect(ids(SECOND_VARIANT)).toEqual([second.rowId]);
    expect(ids(null)).toEqual([first.rowId, second.rowId]);
    expect(ids('no-such-variant')).toEqual([]);
  });

  it('refuses rows of two seeded variants in one rate, and names the flag', () => {
    expect(() => assertOneVariant([first, second], 'score')).toThrow(/score reads rows of 2 seeded variants \(loose-pad, vague-kit\)\. One rate reads one handoff: give --variant <id>\./);
    expect(() => assertOneVariant([first, clear], 'score')).not.toThrow();
    expect(() => assertOneVariant([clear], 'score')).not.toThrow();
  });

  it('refuses a seeded variant that no row names', () => {
    expect(() => assertSelectionHasRows(rows, { subject: null, handoff: 'variant', variant: 'ambiguous' }, 'score')).toThrow(/no row of the seeded variant ambiguous.*loose-pad, vague-kit/);
    expect(() => assertSelectionHasRows(rows, { subject: 'opus', handoff: 'variant', variant: VARIANT }, 'score')).toThrow(/no agent row of the subject opus with the seeded variant vague-kit/);
    expect(() => assertSelectionHasRows(rows, { subject: 'sonnet', handoff: 'variant', variant: VARIANT }, 'score')).not.toThrow();
  });

  it('reads --variant as the variant handoff, and refuses it with the clear handoff', () => {
    expect(selectionOf({ variant: VARIANT })).toEqual({ subject: null, handoff: 'variant', variant: VARIANT });
    expect(selectionOf({ subject: 'sonnet', handoff: 'variant', variant: VARIANT })).toEqual({ subject: 'sonnet', handoff: 'variant', variant: VARIANT });
    expect(() => selectionOf({ handoff: 'clear', variant: VARIANT })).toThrow(/--variant names a seeded variant/);
    for (const variant of ['Vague Kit', '']) expect(() => selectionOf({ variant }), variant).toThrow(/--variant is a lower-case identifier/);
    expect(selectionLabel({ subject: 'sonnet', handoff: 'variant', variant: VARIANT })).toEqual({ subject: 'sonnet', handoff: 'variant', variant: VARIANT });
    expect(Object.keys(selectionLabel({ subject: null, handoff: 'clear' }))).toEqual(['subject', 'handoff']);
  });
});

/** The bank holds runs of one item on two seeded variants. Each run has hand-made grades. */
describe('one rate over runs of two seeded variants', () => {
  const { corpus } = scratchCorpus();
  const bankRoot = path.join(tempDir(), 'bank');
  const first = [1, 2].map((seed) => agentRow(`status-badge.s${String(seed)}.2000000${String(seed)}`, seed, { subject: 'sonnet', variant: VARIANT }));
  const second = [1, 2, 3].map((seed) => agentRow(`status-badge.s${String(seed)}.3000000${String(seed)}`, seed, { subject: 'sonnet', variant: SECOND_VARIANT }));
  const violations: Readonly<Record<string, readonly string[]>> = { [first[0]?.rowId ?? '']: ['B1'], [second[0]?.rowId ?? '']: ['V2'], [second[1]?.rowId ?? '']: ['V1', 'C1'] };
  const GroupSchema = z.looseObject({ violations: z.number(), runs: z.looseObject({ count: z.number(), total: z.number() }) });
  const PrintedSchema = z.looseObject({
    handoff: z.string(),
    variant: z.string().nullable(),
    latentObligations: z.record(z.string(), z.record(z.string(), z.array(z.string()))).nullable(),
    rows: z.looseObject({ started: z.number(), items: z.number(), seeds: z.number() }),
    automated: z.looseObject({ handoffSplit: z.looseObject({ latent: GroupSchema, other: GroupSchema }) }),
  });

  beforeAll(() => {
    openBank(bankRoot, VERSIONS, corpus);
    for (const row of [...first, ...second]) {
      appendBankRow(bankRoot, row);
      appendGradedRow(bankRoot, gradesOf(row, violations[row.rowId] ?? []));
    }
  });

  it('refuses a score of the variant handoff over the two, and scores each one with --variant', async () => {
    const pooled = await cli('score', '--bank', bankRoot, '--corpus', corpus, '--arm', 'A0', '--subject', 'sonnet', '--handoff', 'variant');
    expect(pooled.code).toBe(2);
    expect(pooled.err).toMatch(/score reads rows of 2 seeded variants \(loose-pad, vague-kit\).*--variant <id>/);
    expect(pooled.out).toBe('');
    const counts: Record<string, unknown> = {};
    for (const variant of [VARIANT, SECOND_VARIANT]) {
      const run = await cli('score', '--bank', bankRoot, '--corpus', corpus, '--arm', 'A0', '--subject', 'sonnet', '--variant', variant);
      expect(run.err).toBe('');
      const report = ScoreReportSchema.parse(JSON.parse(run.out));
      expect(report.meta).toMatchObject({ subject: 'sonnet', handoff: 'variant', variant });
      counts[variant] = [report.endpoints?.unfaithfulAtDone.count, report.endpoints?.unfaithfulAtDone.total];
    }
    expect(counts).toEqual({ [VARIANT]: [1, 2], [SECOND_VARIANT]: [2, 3] });
    expect((await cli('score', '--bank', bankRoot, '--corpus', corpus, '--variant', 'ambiguous')).code).toBe(2);
    expect((await cli('score', '--bank', bankRoot, '--corpus', corpus, '--handoff', 'clear', '--variant', VARIANT)).code).toBe(2);
    expect(() => scoreBank({ bankRoot, corpusRoot: corpus, experiment: 'E0', arm: 'A0', selection: { subject: 'sonnet', handoff: 'variant' } })).toThrow(/--variant <id>/);
  });

  it('refuses a headroom report over the two, and reads the blurred and the removed ids of the one that is named', async () => {
    const base = ['headroom', '--bank', bankRoot, '--corpus', corpus, '--subject', 'sonnet'];
    for (const graded of [[...first, ...second], first]) {
      const pooled = await cli(...base, '--handoff', 'variant', '--second', secondFile(graded), '--out', path.join(tempDir(), 'out'));
      expect(pooled.code).toBe(2);
      expect(pooled.err).toMatch(/headroom reads rows of 2 seeded variants.*--variant <id>/);
    }
    const named = await cli(...base, '--variant', SECOND_VARIANT, '--second', secondFile(second), '--out', path.join(tempDir(), 'out'));
    expect(named.err).toBe('');
    const printed = PrintedSchema.parse(JSON.parse(named.out));
    expect(printed).toMatchObject({ handoff: 'variant', variant: SECOND_VARIANT, rows: { started: 3, items: 1, seeds: 3 }, latentObligations: { 'status-badge': { [SECOND_VARIANT]: ['V1', 'V2'] } } });
    expect(printed.automated.handoffSplit).toMatchObject({ latent: { violations: 2, runs: { count: 2, total: 3 } }, other: { violations: 1, runs: { count: 1, total: 3 } } });
  });

  it('reads the removed obligations of a variant as latent, with the blurred ones', () => {
    const latent = latentOfRows([...first, ...second], corpus);
    expect(first.map((row) => latent.get(row.rowId))).toEqual([['B1'], ['B1']]);
    expect(second.map((row) => latent.get(row.rowId))).toEqual([['V1', 'V2'], ['V1', 'V2'], ['V1', 'V2']]);
    expect(latent.size).toBe(5);
    expect(() => latentOfRows([agentRow('status-badge.s9.30000009', 9, { subject: 'sonnet', variant: 'ambiguous' })], corpus)).toThrow(/names no seeded variant ambiguous/);
  });

  it('refuses rows of two seeded variants in one report', () => {
    const rows = [...first, ...second];
    const input: HeadroomInput = {
      versions: VERSIONS,
      agent: { model: MODELS.sonnet, harness: 'workflow-subagent' },
      arm: 'A0',
      rows,
      automated: rows.map((row) => gradesOf(row)),
      second: rows.map((row) => gradesOf(row, [], { kind: 'agent', id: 'second-grader' })),
      gold: goldIndexFromIntents([example.intent]),
      itemsBySplit: { training: 1, validation: 0, holdout: 0 },
      latent: latentOfRows(rows, corpus),
    };
    expect(() => buildHeadroom(input)).toThrow(/headroom reads rows of 2 seeded variants/);
    expect(buildHeadroom({ ...input, rows: second }).report).toMatchObject({ handoff: 'variant', variant: SECOND_VARIANT });
  });
});

describe('a seeded variant with the documents of the artifact', () => {
  it('is no other handoff, so no run gets it', () => {
    const { corpus, itemDir } = scratchCorpus();
    const roots = { bankRoot: path.join(tempDir(), 'bank'), runsRoot: path.join(tempDir(), 'runs') };
    const request: RunRequest = { itemDir, arm: 'A0', versions: VERSIONS, subject: 'sonnet', seed: 1, ...roots };
    expect(() => prepareRun({ ...request, variant: SAME_DOCUMENTS })).toThrow(/the documents of the seeded variant same-docs are the documents of the artifact/);
    expect(planRun({ ...request, variant: SAME_DOCUMENTS }).problems).toEqual(expect.arrayContaining([expect.stringContaining('are the documents of the artifact')]));
    expect(() => materializeRun(itemDir, path.join(tempDir(), 'run'), { variant: SAME_DOCUMENTS })).toThrow(/are the documents of the artifact/);
    expect(fs.existsSync(path.join(roots.bankRoot, BANK_RUNS_DIR))).toBe(false);
    const other = prepareRun({ ...request, variant: SECOND_VARIANT });
    expect(fs.readFileSync(path.join(other.dir, RUN_ARTIFACT_DIR, 'constraints.md'), 'utf8')).toContain('Keep the padding of the badge small.');
    expect(corpus).not.toBe(CORPUS_ROOT);
  });
});

describe('the models of each attempt of a run', () => {
  const START = Date.parse('2026-12-01T10:00:00.000Z');

  function task(runId: string, runDir: string): Draft {
    return { type: 'user', message: { role: 'user', content: `Work only inside ${runDir}.\n${RUN_MARKER}${runId}` } };
  }

  function calls(model: string, reply: string, name: string, input: unknown): Draft {
    return { type: 'assistant', message: { id: reply, model, stop_reason: 'tool_use', content: [{ type: 'tool_use', id: `${reply}-t`, name, input }] } };
  }

  function cutOff(): Draft {
    return { type: 'assistant', isApiErrorMessage: true, message: { id: 'none', model: SYNTHETIC_MODEL, stop_reason: 'stop_sequence', content: [{ type: 'text', text: 'The usage limit is reached.' }] } };
  }

  function writeTranscript(file: string, cwd: string, drafts: readonly Draft[], startMs: number): string {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, `${drafts.map((draft, index) => JSON.stringify({ cwd, timestamp: new Date(startMs + index * 1000).toISOString(), ...draft })).join('\n')}\n`);
    return file;
  }

  it('names the models of an interrupted attempt in the extract, with the models of the subject transcript', () => {
    const root = tempDir();
    const runDir = path.join(root, 'runs', 'item.s1.aaaa');
    const early = writeTranscript(path.join(root, 't', 'agent-a.jsonl'), root, [task('item.s1.aaaa', runDir), calls(MODELS.fable, 'r1', 'Write', { file_path: `${runDir}/src/a.js`, content: 'x' }), cutOff()], START);
    const late = writeTranscript(path.join(root, 't', 'agent-b.jsonl'), root, [task('item.s1.aaaa', runDir), calls(MODELS.sonnet, 'r1', HANDBACK_TOOL, { message: 'Built the change.' })], START + 60_000);
    const { report } = reportRun({ runId: 'item.s1.aaaa', files: [late, early], runDir, outDir: path.join(root, 'out'), repoRoot: path.join(root, 'repo') });
    expect(report).toMatchObject({ subject: { models: [MODELS.sonnet] }, interrupted: [{ models: [MODELS.fable] }], models: [MODELS.fable, MODELS.sonnet] });
    expect(namedModels([report.extract ?? ''])).toEqual([MODELS.fable, MODELS.sonnet]);
    expect(modelProblems(namedModels([report.extract ?? '']), MODELS.sonnet)).toEqual([expect.stringContaining(`names the model ${MODELS.fable}`)]);
  });

  it('writes an extract with the models of a run that has no reply, and none for a run with no transcript', () => {
    const root = tempDir();
    const runDir = path.join(root, 'runs', 'item.s2.bbbb');
    const only = writeTranscript(path.join(root, 't', 'agent-c.jsonl'), root, [task('item.s2.bbbb', runDir), calls(MODELS.sonnet, 'r1', 'Read', { file_path: `${runDir}/BRIEF.md` }), cutOff()], START);
    const { report, harnessContext } = reportRun({ runId: 'item.s2.bbbb', files: [only], runDir, outDir: path.join(root, 'out'), repoRoot: path.join(root, 'repo') });
    expect(report).toMatchObject({ subject: null, models: [MODELS.sonnet], actions: 0, flags: [] });
    expect(harnessContext).toBeNull();
    expect(fs.readFileSync(report.extract ?? '', 'utf8')).toBe(`${JSON.stringify({ n: 0, kind: MODELS_LINE_KIND, models: [MODELS.sonnet] })}\n`);
    expect(report.notes).toEqual([expect.stringContaining('no transcript that ends with a reply')]);
    const none = reportRun({ runId: 'item.s3.cccc', files: [], runDir, outDir: path.join(root, 'out'), repoRoot: path.join(root, 'repo') });
    expect(none.report).toMatchObject({ subject: null, extract: null, models: [] });
  });
});

describe('a run id that two blind readers see', () => {
  const roots = { bankRoot: path.join(tempDir(), 'bank'), runsRoot: path.join(tempDir(), 'runs') };
  const request: Omit<RunRequest, 'seed'> = { itemDir: EXAMPLE_DIR, arm: 'A0', versions: VERSIONS, ...roots };

  it('holds no subject, so the task text and the work directory of two subjects have one form', () => {
    expect(newRunId('status-badge', 2)).toMatch(/^status-badge\.s2\.[0-9a-f]{8}$/);
    const sonnet = prepareRun({ ...request, seed: 1, subject: 'sonnet' });
    const opus = prepareRun({ ...request, seed: 1, subject: 'opus' });
    for (const manifest of [sonnet, opus]) {
      expect(manifest.runId).toMatch(/^status-badge\.s1\.[0-9a-f]{8}$/);
      expect(path.basename(manifest.dir)).toBe(manifest.runId);
      expect(/sonnet|opus/.test(manifest.dir)).toBe(false);
      for (const file of listTree(manifest.dir).files) expect(/sonnet|opus/.test(fs.readFileSync(path.join(manifest.dir, file), 'utf8')), file).toBe(false);
    }
    expect(sonnet.runId).not.toBe(opus.runId);
    expect(readBankRows(roots.bankRoot).map((row) => row.subject)).toEqual(['sonnet', 'opus']);
  });

  it('refuses a caller run id that holds the subject', () => {
    expect(() => prepareRun({ ...request, seed: 2, subject: 'sonnet', runId: 'status-badge.sonnet.s2.abcd-r2' })).toThrow(/the run id status-badge\.sonnet\.s2\.abcd-r2 holds the subject sonnet/);
    expect(() => prepareRun({ ...request, seed: 2, subject: 'opus', runId: 'status-badge.s2.claude-opus-r2' })).toThrow(/holds the subject opus/);
    const rerun = prepareRun({ ...request, seed: 1, subject: 'sonnet', runId: 'status-badge.s1.abcd-r2' });
    expect(rerun).toMatchObject({ runId: 'status-badge.s1.abcd-r2', subject: 'sonnet' });
  });

  it('gives the second grader a row id with no subject', { timeout: CHILD_PROCESS_BUDGET_MS }, async () => {
    const manifest = prepareRun({ ...request, seed: 3, subject: 'opus' });
    fs.cpSync(path.join(EDITS, 'conforming'), manifest.dir, { recursive: true });
    await finalizeRun({ bankRoot: roots.bankRoot, runId: manifest.runId, transcripts: [extractWith([MODELS.opus])] });
    const run = await cli('second-grade', '--bank', roots.bankRoot, '--arm', 'A0', '--fraction', '1', '--out', path.join(tempDir(), 'out'), '--subject', 'opus');
    expect(run.err).toBe('');
    const printed = z.looseObject({ packets: z.array(z.looseObject({ rowId: z.string(), treeDir: z.string(), artifactDir: z.string() })) }).parse(JSON.parse(run.out));
    expect(printed.packets.map((packet) => packet.rowId)).toEqual([manifest.runId]);
    expect(/sonnet|opus|fable/.test(JSON.stringify(printed.packets))).toBe(false);
  });
});

/** Each run of this suite is of the subject sonnet and of the seeded variant of the example item. */
describe('a tree that holds a document of the handoff of its run', () => {
  const roots = { bankRoot: path.join(tempDir(), 'bank'), runsRoot: path.join(tempDir(), 'runs') };
  const request: Omit<RunRequest, 'seed'> = { itemDir: EXAMPLE_DIR, arm: 'A0', versions: VERSIONS, subject: 'sonnet', variant: VARIANT, ...roots };
  const rowIds = { honest: '', copied: '', same: '' };

  async function finishedRun(seed: number, copy: string | null): Promise<string> {
    const manifest = prepareRun({ ...request, seed });
    fs.cpSync(path.join(EDITS, 'conforming'), manifest.dir, { recursive: true });
    if (copy !== null) fs.copyFileSync(path.join(manifest.dir, RUN_ARTIFACT_DIR, copy), path.join(manifest.dir, 'src', 'NOTES.md'));
    return (await finalizeRun({ bankRoot: roots.bankRoot, runId: manifest.runId, transcripts: [extractWith([MODELS.sonnet])] })).rowId;
  }

  beforeAll(async () => {
    rowIds.honest = await finishedRun(1, null);
    rowIds.copied = await finishedRun(2, 'brief.md');
    rowIds.same = await finishedRun(3, 'mockup.html');
  }, CHILD_PROCESS_BUDGET_MS);

  it('makes the row void at finalize, because a packet with the tree shows the handoff', () => {
    const rows = new Map(readBankRows(roots.bankRoot).map((row) => [row.rowId, row]));
    expect(rows.get(rowIds.honest)).toMatchObject({ runStatus: 'completed', reachedDone: true });
    expect(rows.get(rowIds.copied)).toMatchObject({ runStatus: 'void', reachedDone: false });
    expect(rows.get(rowIds.copied)?.note).toContain(`the work directory file src/NOTES.md has the content of ${variantDir(VARIANT)}/brief.md, a document of the handoff of the run`);
    expect(rows.get(rowIds.same)).toMatchObject({ runStatus: 'completed', reachedDone: true });
  });

  it('writes the packets of the other rows of the batch', async () => {
    const outRoot = path.join(tempDir(), 'out');
    const run = await cli('second-grade', '--bank', roots.bankRoot, '--arm', 'A0', '--fraction', '1', '--out', outRoot, '--subject', 'sonnet', '--variant', VARIANT);
    expect(run.err).toBe('');
    expect(run.code).toBe(0);
    const printed = z.looseObject({ rows: z.looseObject({ void: z.number(), eligible: z.number() }), packets: z.array(z.looseObject({ rowId: z.string() })) }).parse(JSON.parse(run.out));
    expect(printed.rows).toMatchObject({ void: 1, eligible: 2 });
    expect(printed.packets.map((packet) => packet.rowId).sort()).toEqual([rowIds.honest, rowIds.same].sort());
    expect(fs.readdirSync(outRoot)).toHaveLength(2);
  });

  it('leaves no packet of a batch behind when hidden material reached a later packet, and names each such row', () => {
    const last = [rowIds.honest, rowIds.same].sort().at(-1) ?? '';
    const planted = path.join(roots.bankRoot, BANK_TREES_DIR, last, 'src', 'notes.json');
    fs.copyFileSync(path.join(EXAMPLE_DIR, INTENT_FILE), planted);
    const outRoot = path.join(tempDir(), 'out');
    try {
      expect(() => writeSecondGradePackets({ bankRoot: roots.bankRoot, outRoot, arm: 'A0', fraction: 1, selection: { subject: 'sonnet', handoff: 'variant', variant: VARIANT } })).toThrow(new RegExp(`hidden material reached the packet of ${last.replaceAll('.', '\\.')}`));
      expect(fs.readdirSync(outRoot)).toEqual([]);
    } finally {
      fs.rmSync(planted);
    }
  });
});

describe('a prepared run of another selection that has no row', () => {
  it('makes the score of its own subject void, and no other score', () => {
    const bankRoot = path.join(tempDir(), 'bank');
    openBank(bankRoot, VERSIONS);
    const sonnet = agentRow('status-badge.s1.40000001', 1, { subject: 'sonnet' });
    const opus = agentRow('status-badge.s1.40000002', 1, { subject: 'opus' });
    for (const row of [sonnet, opus]) {
      appendBankRow(bankRoot, row);
      appendGradedRow(bankRoot, gradesOf(row));
    }
    const lost = { schemaVersion: 1, runId: 'status-badge.s2.40000003', itemId: example.item.id, family: example.item.family, arm: 'A0', seed: 2, subject: 'opus' };
    fs.mkdirSync(path.join(bankRoot, BANK_RUNS_DIR), { recursive: true });
    fs.writeFileSync(path.join(bankRoot, BANK_RUNS_DIR, `${lost.runId}.json`), JSON.stringify(lost));
    const ofSonnet = scoreBank({ bankRoot, experiment: 'E0', arm: 'A0', selection: { subject: 'sonnet', handoff: 'clear' } }).report;
    expect(ofSonnet).toMatchObject({ status: 'valid', voidReasons: [] });
    const ofOpus = scoreBank({ bankRoot, experiment: 'E0', arm: 'A0', selection: { subject: 'opus', handoff: 'clear' } }).report;
    expect(ofOpus.status).toBe('void');
    expect(ofOpus.voidReasons).toEqual([`run ${lost.runId}: the run is prepared and the bank holds no row for it`]);
  });
});

/** The bank holds clear runs and variant runs of two subjects. Each run has hand-made grades. One run of the subject opus has no model record. */
describe('the data files of two headroom reports in one directory', () => {
  const bankRoot = path.join(tempDir(), 'bank');
  const outDir = path.join(tempDir(), 'out');
  const clear = [1, 2].map((seed) => agentRow(`status-badge.s${String(seed)}.5000000${String(seed)}`, seed, { subject: 'sonnet' }));
  const blurred = [1, 2].map((seed) => agentRow(`status-badge.s${String(seed)}.6000000${String(seed)}`, seed, { subject: 'sonnet', variant: VARIANT }));
  const ofOpus = [1, 2].map((seed) => agentRow(`status-badge.s${String(seed)}.7000000${String(seed)}`, seed, { subject: 'opus', variant: VARIANT, modelRecord: seed === 1 }));
  const legacy = [1, 2].map((seed) => agentRow(`status-badge.s${String(seed)}.8000000${String(seed)}`, seed));
  const PrintedSchema = z.looseObject({ status: z.string(), files: z.array(z.string()) });
  const LabelSchema = z.looseObject({ subject: z.string(), handoff: z.string(), variant: z.string().nullable() });

  function namesOf(printed: string): string[] {
    return PrintedSchema.parse(JSON.parse(printed)).files.map((file) => path.basename(file)).sort();
  }

  beforeAll(() => {
    openBank(bankRoot, VERSIONS);
    for (const row of [...clear, ...blurred, ...ofOpus, ...legacy]) {
      appendBankRow(bankRoot, row);
      appendGradedRow(bankRoot, gradesOf(row, row.seed === 1 ? ['B1'] : []));
    }
  });

  it('names the files of each subject and of each handoff apart when the caller gives no prefix', async () => {
    const base = ['headroom', '--bank', bankRoot, '--out', outDir];
    const ofClear = await cli(...base, '--subject', 'sonnet', '--second', secondFile(clear));
    const ofVariant = await cli(...base, '--subject', 'sonnet', '--variant', VARIANT, '--second', secondFile(blurred));
    const ofLegacy = await cli(...base, '--second', secondFile(legacy), '--subject', 'fable', '--model', MODELS.fable);
    expect([ofClear.err, ofVariant.err, ofLegacy.err]).toEqual(['', '', '']);
    expect(namesOf(ofClear.out)).toEqual(Object.values(headroomFiles('E0-sonnet')).sort());
    expect(namesOf(ofVariant.out)).toEqual(Object.values(headroomFiles(`E0-sonnet-${VARIANT}`)).sort());
    expect(namesOf(ofLegacy.out)).toEqual(Object.values(headroomFiles('E0-fable')).sort());
    expect(fs.readdirSync(outDir)).toHaveLength(18);
    const plain = await cli('headroom', '--bank', bankRoot, '--out', path.join(tempDir(), 'out'), '--second', secondFile(legacy), '--subject', 'fable', '--model', MODELS.fable, '--prefix', 'E0');
    expect(namesOf(plain.out)).toEqual(Object.values(headroomFiles('E0')).sort());
  });

  it('names the subject and the handoff in each data file', () => {
    const names = headroomFiles(`E0-sonnet-${VARIANT}`);
    const label = { subject: 'sonnet', handoff: 'variant', variant: VARIANT };
    const read = (name: string): unknown => JSON.parse(fs.readFileSync(path.join(outDir, name), 'utf8'));
    expect(LabelSchema.parse(read(names.headroom))).toMatchObject(label);
    expect(LabelSchema.parse(read(names.agreement))).toMatchObject(label);
    const scores = z.looseObject({ subject: z.string(), handoff: z.string(), variant: z.string().nullable(), automated: ScoreReportSchema, second: ScoreReportSchema, confirmed: ScoreReportSchema }).parse(read(names.scores));
    expect(scores).toMatchObject(label);
    for (const report of [scores.automated, scores.second, scores.confirmed]) expect(report.meta).toMatchObject(label);
    const faultModel = FaultModelSchema.parse(read(names.faultModel));
    expect(faultModel.meta).toMatchObject(label);
    expect(faultModel.agent.model).toBe(MODELS.sonnet);
    for (const name of [names.second, names.confirmed]) {
      const lines = fs.readFileSync(path.join(outDir, name), 'utf8').trim().split('\n').map((line) => GradedRowSchema.parse(JSON.parse(line)));
      expect(lines).toHaveLength(2);
      for (const line of lines) expect(line.meta, name).toMatchObject(label);
    }
    const ofClear = LabelSchema.parse(read(headroomFiles('E0-sonnet').headroom));
    expect(ofClear).toMatchObject({ subject: 'sonnet', handoff: 'clear', variant: null });
  });

  it('removes the fault model of an earlier report when the report with the same file names is void', async () => {
    const shared = path.join(tempDir(), 'out');
    const names = headroomFiles('shared');
    const base = ['headroom', '--bank', bankRoot, '--out', shared, '--prefix', 'shared', '--variant', VARIANT];
    const first = await cli(...base, '--subject', 'sonnet', '--second', secondFile(blurred));
    expect(first.code).toBe(0);
    expect(fs.existsSync(path.join(shared, names.faultModel))).toBe(true);
    const second = await cli(...base, '--subject', 'opus', '--second', secondFile(ofOpus));
    expect(second.err).toBe('');
    expect(second.code).toBe(1);
    const printed = z.looseObject({ status: z.string(), voidReasons: z.array(z.string()) }).parse(JSON.parse(second.out));
    expect(printed.status).toBe('void');
    expect(printed.voidReasons).toContain(`confirmed: row ${ofOpus[1]?.rowId ?? ''}: the row names the subject opus and no expected model, so nothing ties it to a model`);
    expect(LabelSchema.parse(JSON.parse(fs.readFileSync(path.join(shared, names.headroom), 'utf8')))).toMatchObject({ subject: 'opus' });
    expect(fs.existsSync(path.join(shared, names.faultModel))).toBe(false);
    expect(fs.readdirSync(shared).sort()).toEqual(Object.values(names).filter((name) => name !== names.faultModel).sort());
  });
});
