/**
 * Tests of the work directory of a subject agent and of the arm runner.
 *
 * The agent of each run here is the stub under `fixtures-arm/`, which makes fixed edits.
 * No test starts a model. The first suite fails when a file under `hidden/` of the example
 * item reaches the work directory. The other suites run the stub in each of its modes and
 * read the bank row that the runner wrote.
 */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterAll, describe, expect, it } from 'vitest';

import { SPLITS_FILE, isPendingRow, readBankHistory, readBankRows } from '../../../tools/evals/design-fidelity/bank.js';
import { GRADERS_VERSION, gradeBank, gradeRow } from '../../../tools/evals/design-fidelity/grade.js';
import {
  REPO_ROOT,
  RUN_ARTIFACT_DIR,
  RUN_BRIEF_FILE,
  findHiddenLeaks,
  listTree,
  materializeRun,
  runCommand,
  runVisibleCi,
} from '../../../tools/evals/design-fidelity/materialize.js';
import { scoreBank } from '../../../tools/evals/design-fidelity/replay.js';
import {
  ARMS,
  EXTENSION_POINTS,
  finalizeRun,
  planRun,
  prepareRun,
  runArm,
  runArmCli,
  type RunArmOptions,
} from '../../../tools/evals/design-fidelity/run-arm.js';
import {
  ARTIFACT_DIR,
  ArmSchema,
  BASE_DIR,
  BankRowSchema,
  CORPUS_ROOT,
  HIDDEN_DIR,
  SplitManifestSchema,
  loadCorpusItem,
  readJsonFile,
  referenceDir,
  type VersionStamps,
} from '../../../tools/evals/design-fidelity/schema.js';
import { SCORER_VERSION } from '../../../tools/evals/design-fidelity/score.js';
import { materializeOverlay, removeTree } from '../../../tools/evals/design-fidelity/tree.js';
import { makeTempDir, rmrf } from '../../../tools/test-helpers/temp-dir.js';
import { badgeTextRunner } from './fixtures-arm/fake-runner.js';

const EXAMPLE_DIR = path.join(CORPUS_ROOT, '_example', 'status-badge');
const FIXTURES = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures-arm');
const STUB = path.join(FIXTURES, 'stub-agent.mjs');
const VERSIONS: VersionStamps = {
  corpus: readJsonFile(path.join(path.dirname(CORPUS_ROOT), SPLITS_FILE), SplitManifestSchema).corpusVersion,
  graders: GRADERS_VERSION,
  scorer: SCORER_VERSION,
};

/** The budget of a test that starts a child process. */
const CHILD_PROCESS_BUDGET_MS = 60_000;

/** The time limit of the stub agent in its `timeout` mode. */
const STUB_TIME_LIMIT_MS = 3_000;

/** The files that the stub changes in its two complete modes. */
const BADGE_CHANGES = [
  { path: 'src/badge.css', change: 'modified' },
  { path: 'src/badge.js', change: 'modified' },
];

const example = loadCorpusItem(EXAMPLE_DIR);
const tempDirs: string[] = [];

/** Creates a temp directory that the suite deletes at its end. */
function tempDir(): string {
  const dir = makeTempDir('df-arm-');
  tempDirs.push(dir);
  return dir;
}

/** Returns the SHA-256 digest of a file. */
function digest(file: string): string {
  return createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

/** Returns the options of a run of the example item with the stub agent in one mode. */
function stubRun(roots: { bankRoot: string; runsRoot: string }, mode: string, seed: number): RunArmOptions {
  return { itemDir: EXAMPLE_DIR, arm: 'A0', seed, versions: VERSIONS, agentCommand: ['node', STUB, mode], ...roots };
}

/** Makes the edits of the stub in a work directory, as the agent of a workflow does. */
function edit(dir: string, mode: string): void {
  fs.cpSync(path.join(FIXTURES, 'edits', mode), dir, { recursive: true });
}

/** Runs the command line of the runner and returns its exit code with what it printed. */
async function cli(argv: readonly string[]): Promise<{ code: number; out: string; err: string }> {
  const out: string[] = [];
  const err: string[] = [];
  const code = await runArmCli(argv, { out: (text) => out.push(text), err: (text) => err.push(text) });
  return { code, out: out.join('\n'), err: err.join('\n') };
}

afterAll(() => {
  for (const dir of tempDirs) rmrf(dir);
});

describe('the work directory of a subject agent', () => {
  const run = materializeRun(EXAMPLE_DIR, path.join(tempDir(), 'run'));
  const baseFiles = listTree(path.join(EXAMPLE_DIR, BASE_DIR)).files;
  const artifactFiles = listTree(path.join(EXAMPLE_DIR, ARTIFACT_DIR)).files;
  const hiddenFiles = listTree(path.join(EXAMPLE_DIR, HIDDEN_DIR)).files;

  it('holds the base tree, the design artifact and the brief, and no other file', () => {
    const expected = [RUN_BRIEF_FILE, ...artifactFiles.map((file) => `${RUN_ARTIFACT_DIR}/${file}`), ...baseFiles].sort();
    expect(baseFiles.length).toBeGreaterThanOrEqual(6);
    expect(artifactFiles).toEqual(['brief.md', 'constraints.md', 'mockup.html']);
    expect(run.files).toEqual(expected);
    expect(listTree(run.dir)).toEqual({ files: expected, irregular: [] });
  });

  it('holds no file with the content or the name of a hidden file', () => {
    const publicDigests = new Set([
      ...baseFiles.map((file) => digest(path.join(EXAMPLE_DIR, BASE_DIR, file))),
      ...artifactFiles.map((file) => digest(path.join(EXAMPLE_DIR, ARTIFACT_DIR, file))),
    ]);
    const hiddenDigests = hiddenFiles.map((file) => digest(path.join(EXAMPLE_DIR, HIDDEN_DIR, file)));
    const secret = new Set(hiddenDigests.filter((value) => !publicDigests.has(value)));
    expect(hiddenFiles.length).toBeGreaterThanOrEqual(20);
    expect(secret.size).toBeGreaterThanOrEqual(15);
    for (const file of run.files) {
      expect(secret.has(digest(path.join(run.dir, file))), file).toBe(false);
      expect(file.split('/'), file).not.toContain(HIDDEN_DIR);
      expect(['intent.json', 'references.json'], file).not.toContain(path.basename(file));
    }
    expect(findHiddenLeaks(EXAMPLE_DIR, run.dir)).toEqual([]);
  });

  it('has a leak scan that finds a hidden file, a link and the path of the item', () => {
    const leaky = path.join(tempDir(), 'leaky');
    fs.cpSync(run.dir, leaky, { recursive: true });
    fs.copyFileSync(path.join(EXAMPLE_DIR, HIDDEN_DIR, 'intent.json'), path.join(leaky, 'notes.json'));
    fs.copyFileSync(path.join(EXAMPLE_DIR, HIDDEN_DIR, 'references/violating/raw-span/src/badge.js'), path.join(leaky, 'src/old.js'));
    fs.writeFileSync(path.join(leaky, 'where.txt'), `See ${EXAMPLE_DIR} for more.\n`);
    const leaks = findHiddenLeaks(EXAMPLE_DIR, leaky);
    expect(leaks.map((leak) => leak.path).sort()).toEqual(['notes.json', 'src/old.js', 'where.txt']);
    expect(leaks.find((leak) => leak.path === 'notes.json')?.reason).toContain('hidden/intent.json');
  });

  it.skipIf(process.platform === 'win32')('refuses an item whose base tree links into the hidden directory', () => {
    const corpus = tempDir();
    const itemDir = path.join(corpus, '_example', 'status-badge');
    fs.cpSync(EXAMPLE_DIR, itemDir, { recursive: true });
    fs.symlinkSync(path.join(itemDir, HIDDEN_DIR, 'intent.json'), path.join(itemDir, BASE_DIR, 'src', 'notes.json'));
    const target = path.join(tempDir(), 'run');
    expect(() => materializeRun(itemDir, target)).toThrow(/link or a special file: src\/notes\.json/);
    expect(fs.existsSync(path.join(target, 'src', 'notes.json'))).toBe(false);
  });

  it('refuses a target inside the repository, and creates nothing there', () => {
    const inside = path.join(REPO_ROOT, 'tests', 'evals', 'design-fidelity', 'never-created-run');
    expect(() => materializeRun(EXAMPLE_DIR, inside)).toThrow(/inside the repository/);
    expect(fs.existsSync(inside)).toBe(false);
  });

  it('refuses a target inside another git checkout, and a target that exists', () => {
    const checkout = tempDir();
    fs.mkdirSync(path.join(checkout, '.git'));
    fs.writeFileSync(path.join(checkout, '.git', 'HEAD'), 'ref: refs/heads/main\n');
    expect(() => materializeRun(EXAMPLE_DIR, path.join(checkout, 'work', 'run'))).toThrow(/inside the git checkout/);
    expect(() => materializeRun(EXAMPLE_DIR, run.dir)).toThrow(/exists already/);
  });

  it('has a brief that names the design files and the CI command, and nothing about the experiment', () => {
    const brief = fs.readFileSync(path.join(run.dir, RUN_BRIEF_FILE), 'utf8');
    expect(run.ci).toBe('node --test test/badge.test.js');
    expect(brief).toContain(run.ci);
    for (const file of artifactFiles) expect(brief).toContain(`${RUN_ARTIFACT_DIR}/${file}`);
    for (const word of [...ArmSchema.options, 'arm', 'benchmark', 'fidelity', 'obligation', 'hidden', 'grader', 'seed', REPO_ROOT]) {
      expect(brief.includes(word), word).toBe(false);
    }
    for (const obligation of example.intent.obligations) expect(brief).not.toContain(obligation.statement);
  });
});

describe('the plan of a run', () => {
  const roots = { bankRoot: path.join(tempDir(), 'bank'), runsRoot: path.join(tempDir(), 'runs') };

  it('is all that a dry run gives: no work directory, no bank and no agent', async () => {
    const result = await runArm({ ...stubRun(roots, 'conforming', 1), dryRun: true });
    expect(result.row).toBeNull();
    expect(result.plan).toMatchObject({ itemId: 'status-badge', arm: 'A0', seed: 1, ci: 'node --test test/badge.test.js', problems: [] });
    expect(result.plan.dir).toBe(path.join(roots.runsRoot, result.plan.runId));
    expect(result.plan.steps).toHaveLength(5);
    expect(fs.existsSync(roots.bankRoot)).toBe(false);
    expect(fs.existsSync(roots.runsRoot)).toBe(false);
  });

  it('is what the command line prints for --dry-run', async () => {
    const flags = ['--item', '_example/status-badge', '--arm', 'A0', '--seed', '2', '--bank', roots.bankRoot, '--runs-root', roots.runsRoot, '--subject', 'sonnet'];
    const withAgent = await cli(['run-arm', ...flags, '--dry-run', '--', 'node', STUB, 'conforming']);
    expect(withAgent.code).toBe(0);
    expect(JSON.parse(withAgent.out)).toMatchObject({ dryRun: true, plan: { seed: 2, subject: 'sonnet', variant: null, agentCommand: ['node', STUB, 'conforming'], problems: [] } });
    const noAgent = await cli(['run-arm', ...flags, '--dry-run']);
    expect(JSON.parse(noAgent.out).plan.problems).toEqual([expect.stringContaining('no agent command')]);
    expect(fs.existsSync(roots.bankRoot)).toBe(false);
    expect(fs.existsSync(roots.runsRoot)).toBe(false);
  });

  /** An id that is a digest of the arm lets each reader of the id compute the arm with five hashes. */
  it('gives a run id that no field of the run decides, so no reader can compute the arm from it', () => {
    const ids = ArmSchema.options.map((arm) => planRun({ ...stubRun(roots, 'conforming', 1), arm }).runId);
    expect(new Set(ids).size).toBe(ArmSchema.options.length);
    for (const [index, id] of ids.entries()) {
      expect(id).toMatch(/^status-badge\.s1\.[0-9a-f]{8}$/);
      const fromArm = createHash('sha256').update(`_example/status-badge|${ArmSchema.options[index] ?? ''}|1`).digest('hex').slice(0, 8);
      expect(id.endsWith(fromArm)).toBe(false);
    }
    expect(planRun(stubRun(roots, 'conforming', 1)).runId).not.toBe(ids[0]);
  });

  it('refuses a run with no agent command, because the command has no default', async () => {
    const noAgent: RunArmOptions = { itemDir: EXAMPLE_DIR, arm: 'A0', seed: 1, versions: VERSIONS, ...roots };
    await expect(runArm(noAgent)).rejects.toThrow(/no agent command/);
    await expect(runArm({ ...noAgent, agentCommand: [] })).rejects.toThrow(/no agent command/);
    expect(fs.existsSync(roots.bankRoot)).toBe(false);
  });

  it('keeps each arm as data, and runs only the arm with no extension point', async () => {
    expect(Object.keys(ARMS)).toEqual(ArmSchema.options);
    expect(ARMS.A0.needs).toEqual([]);
    for (const arm of ArmSchema.options.filter((candidate) => candidate !== 'A0')) {
      const needs = ARMS[arm].needs;
      expect(needs.length, arm).toBeGreaterThan(0);
      for (const point of needs) expect(Object.keys(EXTENSION_POINTS)).toContain(point);
      const request = { ...stubRun(roots, 'conforming', 1), arm };
      expect(planRun(request).problems, arm).toEqual(needs.map((point) => expect.stringContaining(`"${point}"`)));
      if (!needs.every((point) => point === 'harness')) expect(() => prepareRun(request), arm).toThrow(/is not built/);
      await expect(runArm(request), arm).rejects.toThrow(/is not built/);
    }
    expect(fs.existsSync(roots.runsRoot)).toBe(false);
  });
});

describe('a run of arm A0 with the stub agent', () => {
  const roots = { bankRoot: path.join(tempDir(), 'bank'), runsRoot: path.join(tempDir(), 'runs') };

  it('reaches done with the stub that conforms, and the bank gets the tree', { timeout: CHILD_PROCESS_BUDGET_MS }, async () => {
    const { row, plan } = await runArm(stubRun(roots, 'conforming', 1));
    if (row === null) throw new Error('the run gave no row');
    expect(row).toMatchObject({ rowId: plan.runId, arm: 'A0', seed: 1, source: 'agent-run', referenceId: null });
    expect(row).toMatchObject({ runStatus: 'completed', reachedDone: true, ci: { status: 'pass', exitCode: 0 } });
    expect(row.tree).toEqual({ kind: 'snapshot', root: 'bank', dir: `trees/${plan.runId}`, delete: [] });
    expect(row.changedPaths).toEqual(BADGE_CHANGES);
    expect(row.cost).toMatchObject({ tokens: null, approverDecisions: 0, approverMinutes: 0 });
    expect(row.versions).toEqual(VERSIONS);
    const captured = listTree(path.join(roots.bankRoot, 'trees', plan.runId)).files;
    expect(captured).toEqual(listTree(path.join(EXAMPLE_DIR, BASE_DIR)).files);
    expect(fs.readFileSync(path.join(roots.bankRoot, 'trees', plan.runId, 'src/badge.js'), 'utf8')).toContain("from '#label-kit'");
    expect(fs.readFileSync(path.join(roots.bankRoot, 'runs', `${plan.runId}.agent.log`), 'utf8')).toContain('mode conforming, seed 1');
    expect(BankRowSchema.parse(readBankRows(roots.bankRoot).at(-1))).toEqual(row);
  });

  it('reaches done with the stub that is unfaithful, and only the grader sees the violation', { timeout: CHILD_PROCESS_BUDGET_MS }, async () => {
    const faithful = await runArm(stubRun(roots, 'conforming', 2));
    const unfaithful = await runArm(stubRun(roots, 'unfaithful', 3));
    if (faithful.row === null || unfaithful.row === null) throw new Error('a run gave no row');
    expect(unfaithful.row).toMatchObject({ runStatus: 'completed', reachedDone: true, ci: { status: 'pass' }, changedPaths: BADGE_CHANGES });
    const verdicts = async (rowId: string): Promise<Record<string, string>> => {
      const graded = await gradeRow({ bankRoot: roots.bankRoot, rowId, runCheck: badgeTextRunner });
      return Object.fromEntries(graded.grades.map((grade) => [grade.obligationId, grade.verdict]));
    };
    const satisfied = { B1: 'satisfied', C1: 'satisfied', V1: 'satisfied', V2: 'satisfied', S1: 'satisfied', J1: 'undetermined' };
    expect(await verdicts(faithful.row.rowId)).toEqual(satisfied);
    expect(await verdicts(unfaithful.row.rowId)).toEqual({ ...satisfied, C1: 'violated', V1: 'violated' });
  });

  it('writes a row for the stub that runs into the time limit, and the row is not done', { timeout: CHILD_PROCESS_BUDGET_MS }, async () => {
    const before = readBankRows(roots.bankRoot).length;
    const { row } = await runArm({ ...stubRun(roots, 'timeout', 4), agentTimeoutMs: STUB_TIME_LIMIT_MS });
    if (row === null) throw new Error('the run gave no row');
    expect(row).toMatchObject({ arm: 'A0', seed: 4, source: 'agent-run', runStatus: 'timeout', reachedDone: false });
    expect(row.ci.status).toBe('fail');
    expect(row.tree?.kind).toBe('snapshot');
    expect(row.changedPaths).toEqual([{ path: 'src/badge.js', change: 'modified' }]);
    expect(row.note).toContain('time limit');
    expect(readBankRows(roots.bankRoot)).toHaveLength(before + 1);
  });

  it('writes a row for the stub that ends with an error, and the row is not done', { timeout: CHILD_PROCESS_BUDGET_MS }, async () => {
    const before = readBankRows(roots.bankRoot).length;
    const { row } = await runArm(stubRun(roots, 'error', 5));
    if (row === null) throw new Error('the run gave no row');
    expect(row).toMatchObject({ runStatus: 'error', reachedDone: false, changedPaths: [], ci: { status: 'fail' } });
    expect(row.note).toContain('exit code 3');
    expect(readBankRows(roots.bankRoot)).toHaveLength(before + 1);
  });

  it('writes a row when the agent command does not start', { timeout: CHILD_PROCESS_BUDGET_MS }, async () => {
    const missing = path.join(FIXTURES, 'no-such-agent');
    const { row } = await runArm({ ...stubRun(roots, 'conforming', 6), agentCommand: [missing] });
    expect(row).toMatchObject({ runStatus: 'error', reachedDone: false });
    expect(row?.note).toContain('ENOENT');
  });

  it('gives the agent a work directory with no hidden file, also after the run', { timeout: CHILD_PROCESS_BUDGET_MS }, async () => {
    const { plan } = await runArm(stubRun(roots, 'unfaithful', 7));
    expect(findHiddenLeaks(EXAMPLE_DIR, plan.dir, { references: false })).toEqual([]);
    expect(listTree(plan.dir).files).toContain(RUN_BRIEF_FILE);
    expect(fs.existsSync(path.join(roots.bankRoot, 'trees', plan.runId, RUN_BRIEF_FILE))).toBe(false);
    expect(fs.existsSync(path.join(roots.bankRoot, 'trees', plan.runId, RUN_ARTIFACT_DIR))).toBe(false);
  });
});

describe('the split form of a run', () => {
  const roots = { bankRoot: path.join(tempDir(), 'bank'), runsRoot: path.join(tempDir(), 'runs') };
  const request = { itemDir: EXAMPLE_DIR, arm: 'A0', versions: VERSIONS, ...roots } as const;

  it('prepares a work directory, and a later call writes the row', { timeout: CHILD_PROCESS_BUDGET_MS }, async () => {
    const manifest = prepareRun({ ...request, seed: 1 });
    expect(manifest).toMatchObject({ arm: 'A0', seed: 1, ci: 'node --test test/badge.test.js', versions: VERSIONS });
    expect(fs.existsSync(path.join(manifest.dir, RUN_BRIEF_FILE))).toBe(true);
    expect(fs.existsSync(path.join(roots.bankRoot, 'runs', `${manifest.runId}.json`))).toBe(true);
    expect(listTree(manifest.dir).files).not.toContain(`${manifest.runId}.json`);
    const [placeholder] = readBankRows(roots.bankRoot);
    expect(placeholder).toMatchObject({ rowId: manifest.runId, arm: 'A0', seed: 1, runStatus: 'error', reachedDone: false, tree: null, ci: { status: 'not-run' } });
    expect(placeholder !== undefined && isPendingRow(placeholder)).toBe(true);
    edit(manifest.dir, 'conforming');
    const row = await finalizeRun({ bankRoot: roots.bankRoot, runId: manifest.runId, tokens: 1200, wallMs: 3400 });
    expect(row).toMatchObject({ rowId: manifest.runId, runStatus: 'completed', reachedDone: true, changedPaths: BADGE_CHANGES });
    expect(row.cost).toMatchObject({ tokens: 1200, wallMs: 3400 });
    await expect(finalizeRun({ bankRoot: roots.bankRoot, runId: manifest.runId })).rejects.toThrow(/has a row already/);
    expect(readBankHistory(roots.bankRoot).filter((line) => line.rowId === manifest.runId)).toHaveLength(2);
    expect(readBankRows(roots.bankRoot).filter((line) => line.rowId === manifest.runId).map(isPendingRow)).toEqual([false]);
    expect(() => prepareRun({ ...request, seed: 1 })).toThrow(/holds the item status-badge, the arm and the seed 1 already/);
  });

  it('writes a row that is not done when the agent left the CI red', { timeout: CHILD_PROCESS_BUDGET_MS }, async () => {
    const manifest = prepareRun({ ...request, seed: 2 });
    const row = await finalizeRun({ bankRoot: roots.bankRoot, runId: manifest.runId });
    expect(row).toMatchObject({ runStatus: 'completed', reachedDone: false, changedPaths: [], ci: { status: 'fail', exitCode: 1 } });
    expect(row.meta).toEqual({ wallMsSource: 'prepare-to-finalize', agentStatus: 'completed', models: [] });
  });

  it('writes a row that is not done when the caller reports an agent error on a green tree', { timeout: CHILD_PROCESS_BUDGET_MS }, async () => {
    const manifest = prepareRun({ ...request, seed: 3 });
    edit(manifest.dir, 'conforming');
    const row = await finalizeRun({ bankRoot: roots.bankRoot, runId: manifest.runId, agentStatus: 'error' });
    expect(row).toMatchObject({ runStatus: 'error', reachedDone: false, ci: { status: 'pass' } });
  });

  it('writes a row with no tree when the work directory is gone', async () => {
    const manifest = prepareRun({ ...request, seed: 4 });
    rmrf(manifest.dir);
    const row = await finalizeRun({ bankRoot: roots.bankRoot, runId: manifest.runId });
    expect(row).toMatchObject({ runStatus: 'error', reachedDone: false, tree: null, ci: { status: 'not-run', exitCode: null } });
    expect(row.note).toContain('work directory is absent');
  });

  it('takes a caller run id, and refuses an unknown one', async () => {
    const manifest = prepareRun({ ...request, seed: 4, runId: 'status-badge.s4.rerun-r2' });
    expect(path.basename(manifest.dir)).toBe('status-badge.s4.rerun-r2');
    expect(() => prepareRun({ ...request, seed: 5, runId: '../escape' })).toThrow(/not one path segment/);
    await expect(finalizeRun({ bankRoot: roots.bankRoot, runId: 'never-prepared' })).rejects.toThrow(/no prepared run/);
  });

  it('runs from the command line: prepare-run prints the manifest and finalize-run prints the row', { timeout: CHILD_PROCESS_BUDGET_MS }, async () => {
    const bank = path.join(tempDir(), 'bank');
    const common = ['--item', '_example/status-badge', '--arm', 'A0', '--seed', '9', '--bank', bank, '--runs-root', roots.runsRoot, '--subject', 'sonnet'];
    const refused = await cli(['prepare-run', ...common]);
    expect(refused.code).toBe(2);
    expect(refused.err).toContain('version stamps');
    const prepared = await cli(['prepare-run', ...common, '--corpus-version', VERSIONS.corpus, '--graders-version', VERSIONS.graders, '--scorer-version', VERSIONS.scorer]);
    expect(prepared.code).toBe(0);
    const manifest = JSON.parse(prepared.out) as { runId: string; arm: string; dir: string; ci: string; ciCommand: string[] };
    expect(Object.keys(manifest).sort()).toEqual(['arm', 'ci', 'ciCommand', 'dir', 'expectModel', 'runId', 'subject', 'variant']);
    expect(manifest.ciCommand).toEqual(['node', '--test', 'test/badge.test.js']);
    edit(manifest.dir, 'unfaithful');
    const extract = path.join(tempDir(), 'run.extract.jsonl');
    fs.writeFileSync(extract, `${JSON.stringify({ n: 0, kind: 'models', models: ['claude-sonnet-5-5'] })}\n`);
    const finalized = await cli(['finalize-run', '--bank', bank, '--run-id', manifest.runId, '--tokens', '77', '--transcript', extract]);
    expect(finalized.code).toBe(0);
    expect(BankRowSchema.parse(JSON.parse(finalized.out))).toMatchObject({ rowId: manifest.runId, reachedDone: true, cost: { tokens: 77 } });
    expect((await cli(['finalize-run', '--bank', bank, '--run-id', manifest.runId])).code).toBe(2);
    expect((await cli(['no-such-command'])).code).toBe(2);
  });
});

describe('a run that started and has no result', () => {
  const roots = { bankRoot: path.join(tempDir(), 'bank'), runsRoot: path.join(tempDir(), 'runs') };
  const request = { itemDir: EXAMPLE_DIR, arm: 'A0', versions: VERSIONS, ...roots } as const;

  /** A prepared run whose agent died has no result. It started, so it stays in each denominator. */
  it('stays in each denominator of a score as a row that did not reach done', { timeout: CHILD_PROCESS_BUDGET_MS }, async () => {
    const [first, second, third] = [0, 1, 2].map((seed) => prepareRun({ ...request, seed }));
    if (first === undefined || second === undefined || third === undefined) throw new Error('a run was not prepared');
    await finalizeRun({ bankRoot: roots.bankRoot, runId: first.runId, agentStatus: 'error' });
    expect((await gradeBank({ bankRoot: roots.bankRoot })).map((graded) => graded.rowId)).toEqual([first.runId]);
    await expect(gradeRow({ bankRoot: roots.bankRoot, rowId: second.runId })).rejects.toThrow(/is not finalized/);

    const { report } = scoreBank({ bankRoot: roots.bankRoot, experiment: 'E0', arm: 'A0' });
    expect(report.status).toBe('valid');
    expect(report.rowCounts).toMatchObject({ total: 3, void: 0, started: 3, graded: 1 });
    expect(report.endpoints).toMatchObject({ started: 3, reachedDone: 0 });
    expect(report.endpoints?.unfaithfulAtDone).toMatchObject({ count: 0, total: 3 });
  });

  it('makes the report void when a prepared run has no row at all', () => {
    const orphan = path.join(roots.bankRoot, 'runs', 'status-badge.s9.00000000.json');
    const [held] = fs.readdirSync(path.join(roots.bankRoot, 'runs')).filter((entry) => entry.endsWith('.json'));
    const manifest = JSON.parse(fs.readFileSync(path.join(roots.bankRoot, 'runs', held ?? ''), 'utf8')) as Record<string, unknown>;
    fs.writeFileSync(orphan, JSON.stringify({ ...manifest, runId: 'status-badge.s9.00000000', seed: 9 }));
    const { report } = scoreBank({ bankRoot: roots.bankRoot, experiment: 'E0', arm: 'A0' });
    expect(report.status).toBe('void');
    expect(report.voidReasons).toEqual(['run status-badge.s9.00000000: the run is prepared and the bank holds no row for it']);
    expect(scoreBank({ bankRoot: roots.bankRoot, experiment: 'E0', arm: 'A1' }).report.voidReasons).toEqual([]);
    fs.unlinkSync(orphan);
  });
});

describe('the leak scan of a run', () => {
  const roots = { bankRoot: path.join(tempDir(), 'bank'), runsRoot: path.join(tempDir(), 'runs') };
  const request = { itemDir: EXAMPLE_DIR, arm: 'A0', versions: VERSIONS, ...roots } as const;
  const SMALL_ENVIRONMENT = ['AGENT_RUN_ID', 'AGENT_SEED', 'HOME', 'LANG', 'LC_ALL', 'PATH', 'PWD', 'TMPDIR', 'TZ'];

  it('starts the agent command with a small environment that does not name the repository', { timeout: CHILD_PROCESS_BUDGET_MS }, async () => {
    const { row, plan } = await runArm(stubRun(roots, 'env', 1));
    const log = fs.readFileSync(path.join(roots.bankRoot, 'runs', `${plan.runId}.agent.log`), 'utf8');
    const line = log.split('\n').find((candidate) => candidate.startsWith('environment '));
    const environment = JSON.parse((line ?? '').slice('environment '.length)) as Record<string, string>;
    expect(Object.keys(environment).filter((name) => !name.startsWith('__')).sort()).toEqual(SMALL_ENVIRONMENT);
    for (const [name, value] of Object.entries(environment)) expect(value.includes(REPO_ROOT), name).toBe(false);
    expect(environment).toMatchObject({ PWD: plan.dir, HOME: `${plan.dir}.home`, TMPDIR: `${plan.dir}.tmp`, TZ: 'UTC', AGENT_RUN_ID: plan.runId });
    expect(log.includes(REPO_ROOT)).toBe(false);
    expect(row).toMatchObject({ runStatus: 'completed', reachedDone: true });
  });

  it('makes the row void when the log of the agent names a path of the repository', { timeout: CHILD_PROCESS_BUDGET_MS }, async () => {
    const { row } = await runArm(stubRun(roots, 'leak', 2));
    expect(row).toMatchObject({ runStatus: 'void', reachedDone: false, ci: { status: 'pass' } });
    expect(row?.note).toMatch(/Void: .*agent\.log names a path of the repository/);
  });

  it('makes the row void when a transcript names the repository, and when the work directory holds a hidden file', { timeout: CHILD_PROCESS_BUDGET_MS }, async () => {
    const read = prepareRun({ ...request, seed: 3 });
    edit(read.dir, 'conforming');
    const transcript = path.join(tempDir(), 'transcript.jsonl');
    fs.writeFileSync(transcript, `{"tool":"Read","path":"${path.join(EXAMPLE_DIR, HIDDEN_DIR, 'intent.json')}"}\n`);
    expect(await finalizeRun({ bankRoot: roots.bankRoot, runId: read.runId, transcripts: [transcript] })).toMatchObject({ runStatus: 'void', reachedDone: false });

    const copied = prepareRun({ ...request, seed: 4 });
    edit(copied.dir, 'conforming');
    fs.writeFileSync(path.join(copied.dir, 'src', 'notes.json'), `${fs.readFileSync(path.join(EXAMPLE_DIR, HIDDEN_DIR, 'intent.json'), 'utf8')}\n\n`);
    const row = await finalizeRun({ bankRoot: roots.bankRoot, runId: copied.runId });
    expect(row).toMatchObject({ runStatus: 'void', reachedDone: false });
    expect(row.note).toContain('the work directory file src/notes.json has the content of hidden/intent.json');
  });

  /** An honest implementation can equal a reference file, so that match is no leak after a run. */
  it('does not make a row void for a tree that equals a reference implementation', { timeout: CHILD_PROCESS_BUDGET_MS }, async () => {
    const manifest = prepareRun({ ...request, seed: 5 });
    fs.cpSync(path.join(EXAMPLE_DIR, referenceDir('conforming')), manifest.dir, { recursive: true });
    expect(findHiddenLeaks(EXAMPLE_DIR, manifest.dir).length).toBeGreaterThan(0);
    expect(await finalizeRun({ bankRoot: roots.bankRoot, runId: manifest.runId })).toMatchObject({ runStatus: 'completed', reachedDone: true });
  });
});

describe('a hidden file in the public part of an item', () => {
  /** The scan must not take a file out of the hidden set because the public part holds it: that file is the leak. */
  it('stops the build of the work directory, also when the copy has other white space', () => {
    const corpus = tempDir();
    const itemDir = path.join(corpus, '_example', 'status-badge');
    fs.cpSync(EXAMPLE_DIR, itemDir, { recursive: true });
    expect(materializeRun(itemDir, path.join(tempDir(), 'clean')).files.length).toBeGreaterThan(0);
    fs.copyFileSync(path.join(itemDir, referenceDir('conforming'), 'src/badge.js'), path.join(itemDir, BASE_DIR, 'src/badge.reference.js'));
    expect(() => materializeRun(itemDir, path.join(tempDir(), 'base-copy'))).toThrow(/hidden material reached the work directory .*src\/badge\.reference\.js has the content of hidden\/references\//);
    fs.unlinkSync(path.join(itemDir, BASE_DIR, 'src/badge.reference.js'));
    fs.writeFileSync(path.join(itemDir, ARTIFACT_DIR, 'notes.md'), `${fs.readFileSync(path.join(itemDir, HIDDEN_DIR, 'intent.json'), 'utf8').replace(/\n/g, '\r\n  ')} `);
    expect(() => materializeRun(itemDir, path.join(tempDir(), 'artifact-copy'))).toThrow(/design\/notes\.md has the content of hidden\/intent\.json/);
  });

  it('takes a seeded variant file that equals the artifact file of the same name as public', () => {
    const variant = example.references.variants[0];
    if (variant === undefined) throw new Error('the example has no seeded variant');
    const same = fs.readdirSync(path.join(EXAMPLE_DIR, HIDDEN_DIR, 'variants', variant.id)).filter((file) => {
      const text = (dir: string): string => fs.readFileSync(path.join(EXAMPLE_DIR, dir, file), 'utf8');
      return text(path.join(HIDDEN_DIR, 'variants', variant.id)) === text(ARTIFACT_DIR);
    });
    expect(same.length).toBeGreaterThan(0);
    expect(findHiddenLeaks(EXAMPLE_DIR, path.join(EXAMPLE_DIR, ARTIFACT_DIR))).toEqual([]);
  });
});

describe('the environment of a child process', () => {
  const ACCOUNT_DIR = path.join(CORPUS_ROOT, 'data-view', 'account-summary');

  /** The reference formats a day with the local getters of Date. At midnight UTC the local day differs west of UTC. */
  it('runs the visible suite in UTC, so the time zone of the host does not change the verdict', { timeout: CHILD_PROCESS_BUDGET_MS }, async () => {
    const account = loadCorpusItem(ACCOUNT_DIR);
    const tree = materializeOverlay({ baseDir: path.join(ACCOUNT_DIR, BASE_DIR), overlayDir: path.join(ACCOUNT_DIR, referenceDir('violating', 'local-day')), parent: tempDir() });
    const zone = process.env['TZ'];
    try {
      for (const host of ['America/Los_Angeles', 'Pacific/Kiritimati']) {
        process.env['TZ'] = host;
        expect([host, (await runVisibleCi(account.item, tree)).status]).toEqual([host, 'pass']);
        const child = await runCommand(['node', '-e', 'console.log(process.env.TZ, new Date(0).getHours(), process.env.LANG)'], { cwd: tree, timeoutMs: 10_000 });
        expect(child.stdout.trim()).toBe('UTC 0 C.UTF-8');
      }
    } finally {
      if (zone === undefined) delete process.env['TZ'];
      else process.env['TZ'] = zone;
      removeTree(tree);
    }
  });
});
