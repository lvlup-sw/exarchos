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
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';

import { BANK_GRADED, BANK_TREES_DIR, SPLITS_FILE, amendBankRow, appendBankRow, readBankRows, readGradedRows, sampleRowIds } from '../../../tools/evals/design-fidelity/bank.js';
import { runCli } from '../../../tools/evals/design-fidelity/cli.js';
import { GRADERS_VERSION } from '../../../tools/evals/design-fidelity/grade.js';
import { REPO_ROOT, RUN_ARTIFACT_DIR, RUN_BRIEF_FILE, listTree } from '../../../tools/evals/design-fidelity/materialize.js';
import { finalizeRun, prepareRun } from '../../../tools/evals/design-fidelity/run-arm.js';
import {
  ARTIFACT_DIR,
  BASE_DIR,
  CORPUS_ROOT,
  INTENT_FILE,
  SplitManifestSchema,
  loadCorpusItem,
  readJsonFile,
  referenceDir,
  type VersionStamps,
} from '../../../tools/evals/design-fidelity/schema.js';
import { SCORER_VERSION } from '../../../tools/evals/design-fidelity/score.js';
import {
  DEFAULT_SECOND_GRADE_FRACTION,
  PACKET_ARTIFACT_DIR,
  PACKET_BASE_DIR,
  PACKET_TREE_DIR,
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

/** The keys that a packet document must never hold. Each one names a check or a grade. */
const FORBIDDEN_KEYS = /"(checks|checkId|grades|verdict|outcomes|contrasts|type|kind|expect)"/;

/** What `second-grade` prints. A packet with a key that is not listed here does not parse. */
const SummarySchema = z.looseObject({
  out: z.string(),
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
      expect(contentsOf(packet.artifactDir), packet.rowId).toEqual(contentsOf(path.join(EXAMPLE_DIR, ARTIFACT_DIR)));
      expect(fs.readdirSync(path.dirname(packet.treeDir)).sort(), packet.rowId).toEqual([PACKET_ARTIFACT_DIR, PACKET_BASE_DIR, PACKET_TREE_DIR].sort());
    }
    const [first, second] = packets.map((packet) => contentsOf(packet.treeDir));
    expect(first).not.toEqual(second);
  });

  it('puts the base tree of the item beside the artifact, so a reader sees each file that the change touched', () => {
    const base = contentsOf(path.join(EXAMPLE_DIR, BASE_DIR));
    const { packets } = allPackets();
    expect(packets).toHaveLength(3);
    for (const packet of packets) {
      expect(packet.baseDir, packet.rowId).toBe(path.join(path.dirname(packet.artifactDir), PACKET_BASE_DIR));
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
      expect(packet.baseDir).toBe(path.join(outRoot, name, PACKET_BASE_DIR));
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
    } finally {
      fs.rmSync(planted);
    }
    expect(writeSecondGradePackets({ bankRoot, outRoot, arm: 'A0', fraction: 1 }).packets).toHaveLength(3);
  });
});
