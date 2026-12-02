/**
 * Tests of the packets of the second grader of the design-fidelity benchmark.
 *
 * The bank of this suite holds runs of the example item in each state. Three runs have a
 * tree, one run is void, one has no tree and one is only prepared. The bank also holds one
 * reference row. The edits of the runs are the fixed edits under `fixtures-arm/`. No test
 * starts a model.
 *
 * The suite fails when a packet shows the arm, the seed, a check or a grade. It also fails
 * when a tree copy is not complete, and when a hidden file reaches a packet.
 *
 * A second bank reads a corpus copy with three families. It shows that a family selects its
 * rows, and that an artifact with an entry at the place of the base tree is refused.
 *
 * The suite also fails when an obligation list is inside a packet, or holds more than the id
 * and the statement of each obligation.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';

import { BANK_GRADED, BANK_TREES_DIR, SPLITS_FILE, amendBankRow, appendBankRow, openBank, readBankRows, readGradedRows, sampleRowIds } from '../../../tools/evals/design-fidelity/bank.js';
import { runCli } from '../../../tools/evals/design-fidelity/cli.js';
import { GRADERS_VERSION } from '../../../tools/evals/design-fidelity/grade.js';
import { REPO_ROOT, RUN_ARTIFACT_DIR, RUN_BRIEF_FILE, listTree } from '../../../tools/evals/design-fidelity/materialize.js';
import { finalizeRun, prepareRun } from '../../../tools/evals/design-fidelity/run-arm.js';
import {
  ARTIFACT_DIR,
  BASE_DIR,
  CORPUS_ROOT,
  CorpusItemSchema,
  INTENT_FILE,
  ITEM_MANIFEST,
  SplitManifestSchema,
  loadCorpusItem,
  readJsonFile,
  referenceDir,
  type VersionStamps,
} from '../../../tools/evals/design-fidelity/schema.js';
import { SCORER_VERSION } from '../../../tools/evals/design-fidelity/score.js';
import {
  DEFAULT_SECOND_GRADE_FRACTION,
  OBLIGATION_LISTS_DIR,
  OBLIGATION_LIST_EXTENSION,
  PACKET_ARTIFACT_DIR,
  PACKET_BASE_DIR,
  PACKET_TREE_DIR,
  obligationListText,
  writeSecondGradePackets,
  type SecondGradePacket,
} from '../../../tools/evals/design-fidelity/second-grade.js';
import { makeTempDir, rmrf } from '../../../tools/test-helpers/temp-dir.js';

const EXAMPLE = '_example/status-badge';
const EXAMPLE_DIR = path.join(CORPUS_ROOT, ...EXAMPLE.split('/'));
const EDITS = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures-arm', 'edits');
const VERSIONS: VersionStamps = {
  corpus: readJsonFile(path.join(path.dirname(CORPUS_ROOT), SPLITS_FILE), SplitManifestSchema).corpusVersion,
  graders: GRADERS_VERSION,
  scorer: SCORER_VERSION,
};

/** The budget of the setup. Each finalized run starts the visible CI as a child process. */
const SETUP_BUDGET_MS = 120_000;

/** The id of the reference row of the bank. It has no arm. */
const REFERENCE_ROW = 'status-badge.reference.conforming';

/** The name of a packet directory: the prefix and sixteen hex digits. No arm and no seed fits it. */
const PACKET_NAME = /^packet-[0-9a-f]{16}$/;

/** The families of the corpus copy. The artifact of the last one holds an entry at the place of the base tree. */
const FAMILIES = ['first-family', 'second-family', 'third-family'] as const;

/** The keys that a packet document must never hold. Each one names a check or a grade. */
const FORBIDDEN_KEYS = /"(checks|checkId|grades|verdict|outcomes|contrasts|type|kind|expect)"/;

/** What `second-grade` prints. A packet with a key that is not listed here does not parse. */
const SummarySchema = z.looseObject({
  out: z.string(),
  families: z.array(z.string()),
  rows: z.record(z.string(), z.number()),
  packets: z.array(
    z.strictObject({
      rowId: z.string(),
      treeDir: z.string(),
      artifactDir: z.string(),
      baseDir: z.string(),
      obligations: z.array(z.strictObject({ id: z.string(), statement: z.string() })),
    }),
  ),
});

/** What `second-grade --obligation-files` prints for one packet: the keys of a packet and the file of its obligation list. */
const ListedPacketsSchema = z.looseObject({
  packets: z.array(
    z.strictObject({
      rowId: z.string(),
      treeDir: z.string(),
      artifactDir: z.string(),
      baseDir: z.string(),
      obligations: z.array(z.strictObject({ id: z.string(), statement: z.string() })),
      obligationsFile: z.string(),
    }),
  ),
});

/** The part of a gold record that a test edits: the statement of each obligation. */
const StatementsSchema = z.looseObject({ obligations: z.array(z.looseObject({ statement: z.string() })) });

const example = loadCorpusItem(EXAMPLE_DIR);
const tempDirs: string[] = [];

/** Creates a temp directory that the suite deletes at its end. */
function tempDir(): string {
  const dir = makeTempDir('df-second-');
  tempDirs.push(dir);
  return dir;
}

/** Returns the content of each file of a directory by its relative path. */
function contentsOf(dir: string): Record<string, string> {
  return Object.fromEntries(listTree(dir).files.map((file) => [file, fs.readFileSync(path.join(dir, file), 'utf8')]));
}

/** Returns the files of a directory that are not below `base/` of it, with their content. */
function outsideBase(dir: string): Record<string, string> {
  return Object.fromEntries(Object.entries(contentsOf(dir)).filter(([file]) => !file.startsWith(`${PACKET_BASE_DIR}/`)));
}

/** Returns the id of the reference row of one family of the corpus copy. */
function familyRow(family: string): string {
  return `${family}.reference.conforming`;
}

/**
 * Builds a corpus copy with one copy of the example item for each family, and a bank with one
 * reference row for each family. The artifact of the last family gets a file below `base/`.
 */
function familyScenario(): { readonly corpus: string; readonly bank: string } {
  const corpus = path.join(tempDir(), 'corpus');
  const bank = path.join(tempDir(), 'bank');
  for (const family of FAMILIES) {
    const itemDir = path.join(corpus, family, example.item.id);
    fs.cpSync(EXAMPLE_DIR, itemDir, { recursive: true });
    const manifest = readJsonFile(path.join(itemDir, ITEM_MANIFEST), CorpusItemSchema);
    fs.writeFileSync(path.join(itemDir, ITEM_MANIFEST), `${JSON.stringify({ ...manifest, family }, null, 2)}\n`);
  }
  const planted = path.join(corpus, FAMILIES[2], example.item.id, ARTIFACT_DIR, PACKET_BASE_DIR, 'notes.md');
  fs.mkdirSync(path.dirname(planted), { recursive: true });
  fs.writeFileSync(planted, 'A note of the designer.\n');
  openBank(bank, VERSIONS, corpus);
  for (const family of FAMILIES) {
    appendBankRow(bank, {
      schemaVersion: 1,
      rowId: familyRow(family),
      itemId: example.item.id,
      family,
      arm: null,
      seed: 0,
      source: 'reference',
      referenceId: 'conforming',
      tree: { kind: 'overlay', root: 'corpus', dir: `${family}/${example.item.id}/${referenceDir('conforming')}`, delete: [] },
      changedPaths: [],
      runStatus: 'completed',
      reachedDone: true,
      ci: { status: 'pass', exitCode: 0, durationMs: 1 },
      cost: { tokens: 0, wallMs: 1, approverDecisions: 0, approverMinutes: 0 },
      versions: VERSIONS,
      note: 'A reference row of the test.',
    });
  }
  return { corpus, bank };
}

/**
 * Builds a corpus copy with the example item in one family, and a bank with its reference row.
 * The first statement of the gold record of the copy holds a line break.
 */
function brokenStatementScenario(): { readonly corpus: string; readonly bank: string } {
  const corpus = path.join(tempDir(), 'corpus');
  const bank = path.join(tempDir(), 'bank');
  const family = FAMILIES[0];
  const itemDir = path.join(corpus, family, example.item.id);
  fs.cpSync(EXAMPLE_DIR, itemDir, { recursive: true });
  const manifest = readJsonFile(path.join(itemDir, ITEM_MANIFEST), CorpusItemSchema);
  fs.writeFileSync(path.join(itemDir, ITEM_MANIFEST), `${JSON.stringify({ ...manifest, family }, null, 2)}\n`);
  const intent = readJsonFile(path.join(itemDir, INTENT_FILE), StatementsSchema);
  const [first, ...rest] = intent.obligations;
  if (first === undefined) throw new Error('the gold record of the example has no obligation');
  const broken = { ...intent, obligations: [{ ...first, statement: `${first.statement}\nA second line.` }, ...rest] };
  fs.writeFileSync(path.join(itemDir, INTENT_FILE), `${JSON.stringify(broken, null, 2)}\n`);
  openBank(bank, VERSIONS, corpus);
  appendBankRow(bank, {
    schemaVersion: 1,
    rowId: familyRow(family),
    itemId: example.item.id,
    family,
    arm: null,
    seed: 0,
    source: 'reference',
    referenceId: 'conforming',
    tree: { kind: 'overlay', root: 'corpus', dir: `${family}/${example.item.id}/${referenceDir('conforming')}`, delete: [] },
    changedPaths: [],
    runStatus: 'completed',
    reachedDone: true,
    ci: { status: 'pass', exitCode: 0, durationMs: 1 },
    cost: { tokens: 0, wallMs: 1, approverDecisions: 0, approverMinutes: 0 },
    versions: VERSIONS,
    note: 'A reference row of the test.',
  });
  return { corpus, bank };
}

/** Runs the command line and keeps what it prints. */
async function cli(...argv: string[]): Promise<{ code: number; out: string; err: string }> {
  const out: string[] = [];
  const err: string[] = [];
  const code = await runCli(argv, { out: (text) => out.push(text), err: (text) => err.push(text) });
  return { code, out: out.join('\n'), err: err.join('\n') };
}

/** The bank of the suite. */
const bankRoot = path.join(tempDir(), 'bank');

/** What each run of the suite shares: the example item, arm A0 and the bank. */
const request = { itemDir: EXAMPLE_DIR, arm: 'A0', versions: VERSIONS, bankRoot, runsRoot: path.join(tempDir(), 'runs') } as const;

/** Prepares one run, makes the fixed edits of one mode and finalizes it. Returns the row id. */
async function finishedRun(seed: number, mode: string): Promise<string> {
  const manifest = prepareRun({ ...request, seed });
  fs.cpSync(path.join(EDITS, mode), manifest.dir, { recursive: true });
  await finalizeRun({ bankRoot, runId: manifest.runId });
  return manifest.runId;
}

/** Writes a packet for each row of arm A0 that can get one, in a new out root. */
function allPackets(): { outRoot: string; packets: readonly SecondGradePacket[] } {
  const result = writeSecondGradePackets({ bankRoot, outRoot: path.join(tempDir(), 'out'), arm: 'A0', fraction: 1 });
  return { outRoot: result.outRoot, packets: result.packets };
}

afterAll(() => {
  for (const dir of tempDirs) rmrf(dir);
});

describe('the packets of the second grader', () => {
  const withTree: string[] = [];
  let voidRow = '';
  let noTreeRow = '';
  let pendingRow = '';

  beforeAll(async () => {
    withTree.push(await finishedRun(1, 'conforming'), await finishedRun(2, 'unfaithful'), await finishedRun(3, 'partial'));
    voidRow = await finishedRun(4, 'conforming');
    amendBankRow(bankRoot, voidRow, { voidReason: 'a test made this run void' });
    const absent = prepareRun({ ...request, seed: 5 });
    rmrf(absent.dir);
    await finalizeRun({ bankRoot, runId: absent.runId });
    noTreeRow = absent.runId;
    pendingRow = prepareRun({ ...request, seed: 6 }).runId;
    appendBankRow(bankRoot, {
      schemaVersion: 1,
      rowId: REFERENCE_ROW,
      itemId: example.item.id,
      family: example.item.family,
      arm: null,
      seed: 0,
      source: 'reference',
      referenceId: 'conforming',
      tree: { kind: 'overlay', root: 'corpus', dir: `${EXAMPLE}/${referenceDir('conforming')}`, delete: [] },
      changedPaths: [],
      runStatus: 'completed',
      reachedDone: true,
      ci: { status: 'pass', exitCode: 0, durationMs: 1 },
      cost: { tokens: 0, wallMs: 1, approverDecisions: 0, approverMinutes: 0 },
      versions: VERSIONS,
      note: 'A reference row of the test.',
    });
  }, SETUP_BUDGET_MS);

  it('gives a packet to each row of the arm that is not void, not pending and has a tree', () => {
    const result = writeSecondGradePackets({ bankRoot, outRoot: path.join(tempDir(), 'out'), arm: 'A0', fraction: 1 });
    expect(withTree).toHaveLength(3);
    expect(result.rows).toEqual({ selected: 6, void: 1, pending: 1, noTree: 1, eligible: 3 });
    expect(result.packets.map((packet) => packet.rowId)).toEqual([...withTree].sort());
    for (const left of [voidRow, noTreeRow, pendingRow, REFERENCE_ROW]) {
      expect(result.packets.map((packet) => packet.rowId), left).not.toContain(left);
    }
  });

  it('copies the complete captured tree and the design artifact, and no other file', () => {
    const baseFiles = listTree(path.join(EXAMPLE_DIR, BASE_DIR)).files;
    const { packets } = allPackets();
    expect(packets).toHaveLength(3);
    expect(baseFiles.length).toBeGreaterThanOrEqual(6);
    for (const packet of packets) {
      const captured = contentsOf(path.join(bankRoot, BANK_TREES_DIR, packet.rowId));
      expect(contentsOf(packet.treeDir), packet.rowId).toEqual(captured);
      expect(Object.keys(captured), packet.rowId).toEqual(expect.arrayContaining(baseFiles));
      expect(Object.keys(captured), packet.rowId).not.toContain(RUN_BRIEF_FILE);
      expect(fs.existsSync(path.join(packet.treeDir, RUN_ARTIFACT_DIR)), packet.rowId).toBe(false);
      const artifact = contentsOf(path.join(EXAMPLE_DIR, ARTIFACT_DIR));
      expect(outsideBase(packet.artifactDir), packet.rowId).toEqual(artifact);
      expect(fs.readdirSync(packet.artifactDir).sort(), packet.rowId).toEqual([PACKET_BASE_DIR, ...fs.readdirSync(path.join(EXAMPLE_DIR, ARTIFACT_DIR))].sort());
      expect(fs.readdirSync(path.dirname(packet.treeDir)).sort(), packet.rowId).toEqual([PACKET_ARTIFACT_DIR, PACKET_TREE_DIR].sort());
    }
    const [first, second] = packets.map((packet) => contentsOf(packet.treeDir));
    expect(first).not.toEqual(second);
  });

  it('puts the base tree of the item in base/ of the artifact directory, so a reader sees each file that the change touched', () => {
    const base = contentsOf(path.join(EXAMPLE_DIR, BASE_DIR));
    const { packets } = allPackets();
    expect(packets).toHaveLength(3);
    for (const packet of packets) {
      expect(packet.baseDir, packet.rowId).toBe(path.join(packet.artifactDir, PACKET_BASE_DIR));
      expect(contentsOf(packet.baseDir), packet.rowId).toEqual(base);
      const tree = contentsOf(packet.treeDir);
      const touched = [...new Set([...Object.keys(base), ...Object.keys(tree)])].filter((file) => base[file] !== tree[file]).sort();
      const row = readBankRows(bankRoot).find((candidate) => candidate.rowId === packet.rowId);
      expect(touched.length, packet.rowId).toBeGreaterThan(0);
      expect(touched, packet.rowId).toEqual(row?.changedPaths.map((changed) => changed.path));
    }
  });

  it('names each packet with random hex digits, outside the repository', () => {
    const { outRoot, packets } = allPackets();
    const names = packets.map((packet) => path.basename(path.dirname(packet.treeDir)));
    expect(new Set(names).size).toBe(3);
    for (const packet of packets) {
      const name = path.basename(path.dirname(packet.treeDir));
      expect(name).toMatch(PACKET_NAME);
      expect(packet.treeDir).toBe(path.join(outRoot, name, PACKET_TREE_DIR));
      expect(packet.artifactDir).toBe(path.join(outRoot, name, PACKET_ARTIFACT_DIR));
      expect(packet.baseDir).toBe(path.join(outRoot, name, PACKET_ARTIFACT_DIR, PACKET_BASE_DIR));
      expect(path.relative(outRoot, packet.treeDir)).not.toContain(packet.rowId);
      expect(path.relative(REPO_ROOT, packet.treeDir).startsWith('..')).toBe(true);
    }
    expect(PACKET_NAME.test('packet-A0')).toBe(false);
    expect(PACKET_NAME.test(`packet-${withTree[0] ?? ''}`)).toBe(false);
  });

  it('returns each gold obligation as id and statement, the judgement obligation also, and no check and no grade', () => {
    const { packets } = allPackets();
    const gold = example.intent.obligations.map(({ id, statement }) => ({ id, statement }));
    expect(example.intent.obligations.map((obligation) => obligation.type)).toContain('judgement');
    expect(example.intent.checks.length).toBeGreaterThan(0);
    expect(FORBIDDEN_KEYS.test(JSON.stringify(example.intent))).toBe(true);
    for (const packet of packets) {
      expect(packet.obligations, packet.rowId).toEqual(gold);
      expect(Object.keys(packet).sort(), packet.rowId).toEqual(['artifactDir', 'baseDir', 'obligations', 'rowId', 'treeDir']);
      expect(FORBIDDEN_KEYS.test(JSON.stringify(packet)), packet.rowId).toBe(false);
    }
  });

  it('writes the obligations of each packet to a file outside the packet when the caller asks, and to no file when not', () => {
    const outRoot = path.join(tempDir(), 'out');
    const { packets } = writeSecondGradePackets({ bankRoot, outRoot, arm: 'A0', fraction: 1, obligationFiles: true });
    const gold = example.intent.obligations.map(({ id, statement }) => `${id}: ${statement}\n`).join('');
    expect(packets).toHaveLength(3);
    expect(example.intent.obligations.length).toBeGreaterThan(1);
    expect(example.intent.obligations.map((obligation) => obligation.type)).toContain('judgement');
    for (const packet of packets) {
      const packetDir = path.dirname(packet.treeDir);
      const file = packet.obligationsFile ?? '';
      expect(file, packet.rowId).toBe(path.join(outRoot, OBLIGATION_LISTS_DIR, `${path.basename(packetDir)}${OBLIGATION_LIST_EXTENSION}`));
      expect(path.basename(file, OBLIGATION_LIST_EXTENSION), packet.rowId).toMatch(PACKET_NAME);
      const text = fs.readFileSync(file, 'utf8');
      expect(text, packet.rowId).toBe(gold);
      expect(text, packet.rowId).not.toContain(packet.rowId);
      expect(text.split('\n').filter((line) => line !== ''), packet.rowId).toHaveLength(packet.obligations.length);
      expect(fs.readdirSync(packetDir).sort(), packet.rowId).toEqual([PACKET_ARTIFACT_DIR, PACKET_TREE_DIR].sort());
      expect(Object.keys(packet).sort(), packet.rowId).toEqual(['artifactDir', 'baseDir', 'obligations', 'obligationsFile', 'rowId', 'treeDir']);
    }
    expect(fs.readdirSync(outRoot).filter((name) => !PACKET_NAME.test(name))).toEqual([OBLIGATION_LISTS_DIR]);
    expect(fs.readdirSync(path.join(outRoot, OBLIGATION_LISTS_DIR)).sort()).toEqual(packets.map((packet) => `${path.basename(path.dirname(packet.treeDir))}${OBLIGATION_LIST_EXTENSION}`).sort());
    const plain = allPackets();
    expect(plain.packets).toHaveLength(3);
    expect(fs.readdirSync(plain.outRoot).filter((name) => !PACKET_NAME.test(name))).toEqual([]);
  });

  it('gives one line for each obligation in the order of the record, and refuses an obligation that does not fit one line', () => {
    expect(obligationListText([{ id: 'B1', statement: 'first' }, { id: 'J1', statement: 'second: with a colon' }])).toBe('B1: first\nJ1: second: with a colon\n');
    expect(obligationListText([])).toBe('');
    for (const wrong of [{ id: 'B1', statement: 'two\nlines' }, { id: 'B1', statement: 'two\rlines' }, { id: 'B 1', statement: 'text' }, { id: 'B:1', statement: 'text' }]) {
      expect(() => obligationListText([{ id: 'A1', statement: 'text' }, wrong]), JSON.stringify(wrong)).toThrow(/does not fit one line/);
    }
  });

  it('leaves no packet and no obligation list when a statement of the gold record holds a line break', () => {
    const { corpus, bank } = brokenStatementScenario();
    const outRoot = path.join(tempDir(), 'out');
    expect(() => writeSecondGradePackets({ bankRoot: bank, corpusRoot: corpus, outRoot, fraction: 1, obligationFiles: true })).toThrow(/does not fit one line/);
    expect(fs.readdirSync(outRoot)).toEqual([]);
    const plain = writeSecondGradePackets({ bankRoot: bank, corpusRoot: corpus, outRoot, fraction: 1 });
    expect(plain.packets).toHaveLength(1);
    expect(plain.packets[0]?.obligations[0]?.statement).toContain('\n');
  });

  it('prints the file of each obligation list through the command line, and no file with no flag', async () => {
    const out = path.join(tempDir(), 'out');
    const run = await cli('second-grade', '--bank', bankRoot, '--out', out, '--arm', 'A0', '--fraction', '1', '--obligation-files');
    expect([run.code, run.err]).toEqual([0, '']);
    const { packets } = ListedPacketsSchema.parse(JSON.parse(run.out));
    expect(packets.map((packet) => packet.rowId)).toEqual([...withTree].sort());
    expect(FORBIDDEN_KEYS.test(run.out)).toBe(false);
    for (const packet of packets) {
      expect(path.dirname(packet.obligationsFile), packet.rowId).toBe(path.join(out, OBLIGATION_LISTS_DIR));
      expect(fs.readFileSync(packet.obligationsFile, 'utf8'), packet.rowId).toBe(obligationListText(packet.obligations));
    }
    const plain = await cli('second-grade', '--bank', bankRoot, '--out', path.join(tempDir(), 'out'), '--arm', 'A0', '--fraction', '1');
    expect(plain.code).toBe(0);
    expect(plain.out).not.toContain('obligationsFile');
  });

  it('gives a packet to a reference row when the caller names no arm, with the base tree under the overlay', () => {
    const result = writeSecondGradePackets({ bankRoot, outRoot: path.join(tempDir(), 'out'), fraction: 1 });
    const packet = result.packets.find((candidate) => candidate.rowId === REFERENCE_ROW);
    if (packet === undefined) throw new Error('the reference row has no packet');
    expect(result.rows).toEqual({ selected: 7, void: 1, pending: 1, noTree: 1, eligible: 4 });
    const overlay = contentsOf(path.join(EXAMPLE_DIR, referenceDir('conforming')));
    expect(contentsOf(packet.treeDir)).toEqual({ ...contentsOf(path.join(EXAMPLE_DIR, BASE_DIR)), ...overlay });
    expect(Object.keys(overlay).length).toBeGreaterThan(0);
  });

  it('draws the sample of the bank helper, and the default share is the share of the design record', () => {
    const ids = [...withTree].sort();
    const small = writeSecondGradePackets({ bankRoot, outRoot: path.join(tempDir(), 'out'), arm: 'A0', seed: 7 });
    expect(DEFAULT_SECOND_GRADE_FRACTION).toBe(0.15);
    expect(small.packets.map((packet) => packet.rowId)).toEqual(sampleRowIds(ids, 0.15, 7));
    expect(small.packets).toHaveLength(1);
    const two = writeSecondGradePackets({ bankRoot, outRoot: path.join(tempDir(), 'out'), arm: 'A0', fraction: 0.5, seed: 3 });
    expect(two.packets.map((packet) => packet.rowId)).toEqual(sampleRowIds(ids, 0.5, 3));
    expect(two.packets).toHaveLength(2);
    expect(() => writeSecondGradePackets({ bankRoot, outRoot: path.join(tempDir(), 'out'), arm: 'A0', fraction: 0 })).toThrow(/fraction/);
  });

  it('refuses an out root inside the repository and writes nothing there', () => {
    const inside = path.join(REPO_ROOT, 'reports', 'design-fidelity', 'second-grade-test-out');
    expect(() => writeSecondGradePackets({ bankRoot, outRoot: inside, arm: 'A0', fraction: 1 })).toThrow(/inside the repository/);
    expect(fs.existsSync(inside)).toBe(false);
  });

  it('prints the packets through the command line, and refuses a wrong flag', async () => {
    const out = path.join(tempDir(), 'out');
    const run = await cli('second-grade', '--bank', bankRoot, '--out', out, '--arm', 'A0', '--fraction', '1');
    expect([run.code, run.err]).toEqual([0, '']);
    const summary = SummarySchema.parse(JSON.parse(run.out));
    expect(summary.out).toBe(out);
    expect(summary.rows).toEqual({ selected: 6, void: 1, pending: 1, noTree: 1, eligible: 3, sampled: 3 });
    expect(summary.packets.map((packet) => packet.rowId)).toEqual([...withTree].sort());
    expect(FORBIDDEN_KEYS.test(run.out)).toBe(false);
    const judgement = example.intent.obligations.find((obligation) => obligation.type === 'judgement');
    for (const packet of summary.packets) expect(packet.obligations, packet.rowId).toContainEqual({ id: judgement?.id, statement: judgement?.statement });
    for (const packet of summary.packets) expect(fs.existsSync(path.join(packet.treeDir, 'package.json')), packet.rowId).toBe(true);
    for (const wrong of [['--fraction', 'many'], ['--fraction', '0'], ['--seed', '-1'], ['--seed', '1.5'], ['--arm', 'A9']]) {
      const refused = await cli('second-grade', '--bank', bankRoot, '--out', path.join(tempDir(), 'out'), ...wrong);
      expect([refused.code, refused.out], wrong.join(' ')).toEqual([2, '']);
    }
    expect((await cli('second-grade', '--out', out)).code).toBe(2);
  });

  it('reads no graded row: a graded file that does not parse changes nothing', () => {
    fs.writeFileSync(path.join(bankRoot, BANK_GRADED), 'this line is no graded row\n');
    expect(() => readGradedRows(bankRoot)).toThrow();
    const { packets } = allPackets();
    expect(packets.map((packet) => packet.rowId)).toEqual([...withTree].sort());
    fs.rmSync(path.join(bankRoot, BANK_GRADED));
  });

  it('refuses a tree that holds the text of the gold record, and leaves no packet of it', () => {
    const [rowId] = [...withTree].sort();
    if (rowId === undefined) throw new Error('the bank has no row with a tree');
    const planted = path.join(bankRoot, BANK_TREES_DIR, rowId, 'src', 'notes.json');
    fs.copyFileSync(path.join(EXAMPLE_DIR, INTENT_FILE), planted);
    const outRoot = path.join(tempDir(), 'out');
    try {
      expect(() => writeSecondGradePackets({ bankRoot, outRoot, arm: 'A0', fraction: 1 })).toThrow(/hidden material reached the packet/);
      expect(fs.readdirSync(outRoot)).toEqual([]);
      expect(() => writeSecondGradePackets({ bankRoot, outRoot, arm: 'A0', fraction: 1, obligationFiles: true })).toThrow(/hidden material reached the packet/);
      expect(fs.readdirSync(outRoot)).toEqual([]);
    } finally {
      fs.rmSync(planted);
    }
    expect(writeSecondGradePackets({ bankRoot, outRoot, arm: 'A0', fraction: 1 }).packets).toHaveLength(3);
  });
});

describe('the families of the second grader', () => {
  let corpus = '';
  let bank = '';

  beforeAll(() => {
    ({ corpus, bank } = familyScenario());
  });

  it('gives a packet to the rows of the named families only, and refuses a family with no row', () => {
    const [first, second] = FAMILIES;
    const one = writeSecondGradePackets({ bankRoot: bank, corpusRoot: corpus, outRoot: path.join(tempDir(), 'out'), families: [first], fraction: 1 });
    expect(one.rows).toEqual({ selected: 1, void: 0, pending: 0, noTree: 0, eligible: 1 });
    expect(one.packets.map((packet) => packet.rowId)).toEqual([familyRow(first)]);
    const two = writeSecondGradePackets({ bankRoot: bank, corpusRoot: corpus, outRoot: path.join(tempDir(), 'out'), families: [second, first, second], fraction: 1 });
    expect(two.packets.map((packet) => packet.rowId)).toEqual([familyRow(first), familyRow(second)]);
    expect(readBankRows(bank)).toHaveLength(FAMILIES.length);
    const outRoot = path.join(tempDir(), 'out');
    expect(() => writeSecondGradePackets({ bankRoot: bank, corpusRoot: corpus, outRoot, families: [first, 'no-such-family'], fraction: 1 })).toThrow(/no row of the family no-such-family/);
    expect(fs.existsSync(outRoot)).toBe(false);
  });

  it('selects by the arm and the family at the same time', () => {
    const none = writeSecondGradePackets({ bankRoot: bank, corpusRoot: corpus, outRoot: path.join(tempDir(), 'out'), arm: 'A0', families: [FAMILIES[0]], fraction: 1 });
    expect(none.rows).toEqual({ selected: 0, void: 0, pending: 0, noTree: 0, eligible: 0 });
    expect(none.packets).toEqual([]);
  });

  it('refuses an artifact with an entry at the place of the base tree, and leaves no packet of it', () => {
    const outRoot = path.join(tempDir(), 'out');
    expect(() => writeSecondGradePackets({ bankRoot: bank, corpusRoot: corpus, outRoot, families: [FAMILIES[2]], fraction: 1 })).toThrow(/the place of the base tree/);
    expect(fs.readdirSync(outRoot)).toEqual([]);
    expect(() => writeSecondGradePackets({ bankRoot: bank, corpusRoot: corpus, outRoot, fraction: 1 })).toThrow(/the place of the base tree/);
  });

  it('takes each --family of the command line, prints the families and refuses a family with no row', async () => {
    const [first, second] = FAMILIES;
    const run = await cli('second-grade', '--bank', bank, '--corpus', corpus, '--out', path.join(tempDir(), 'out'), '--family', first, '--family', second, '--fraction', '1');
    expect([run.code, run.err]).toEqual([0, '']);
    const summary = SummarySchema.parse(JSON.parse(run.out));
    expect(summary.families).toEqual([first, second]);
    expect(summary.rows).toEqual({ selected: 2, void: 0, pending: 0, noTree: 0, eligible: 2, sampled: 2 });
    expect(summary.packets.map((packet) => packet.rowId)).toEqual([familyRow(first), familyRow(second)]);
    for (const packet of summary.packets) {
      expect(packet.baseDir, packet.rowId).toBe(path.join(packet.artifactDir, PACKET_BASE_DIR));
      expect(fs.existsSync(path.join(packet.baseDir, 'package.json')), packet.rowId).toBe(true);
    }
    expect(FORBIDDEN_KEYS.test(run.out)).toBe(false);
    for (const wrong of [['--family', 'no-such-family'], ['--family', '']]) {
      const refused = await cli('second-grade', '--bank', bank, '--corpus', corpus, '--out', path.join(tempDir(), 'out'), '--fraction', '1', ...wrong);
      expect([refused.code, refused.out], wrong.join(' ')).toEqual([2, '']);
    }
  });
});
