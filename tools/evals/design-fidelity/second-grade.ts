/**
 * The packets of the second grader of the design-fidelity benchmark.
 *
 * A second grader is independent of the automated grader. It reads one implementation tree,
 * the base tree and the design artifact of the item, and it gets the gold obligations as text.
 * The base tree shows which files the change touched, so the grader can decide a scope
 * obligation.
 *
 * This module writes one packet for each row of a sample. A packet is a new directory outside
 * each git checkout. Its name is random, so it shows no arm, no seed and no grade. The base
 * tree is in `base/` of the directory of the design artifact.
 *
 * The module reads the rows of a bank and the obligations of a gold record. It reads no
 * graded row, and it returns no gold check. A packet holds no hidden file.
 */
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { assertBankItem, isPendingRow, openBank, readBankRows, sameVersions, sampleRowIds } from './bank.js';
import { assertOutsideRepository, copyTree, findHiddenLeaks } from './materialize.js';
import { ARTIFACT_DIR, BASE_DIR, CORPUS_ROOT, loadCorpusItem, type Arm, type BankRow } from './schema.js';
import { materializeTree } from './tree.js';

/** The directory that receives the packets when the caller names none. */
export const SECOND_GRADE_DIR = path.join(os.tmpdir(), 'design-fidelity-second-grade');

/** The name prefix of each packet directory. Sixteen random hex digits follow it. */
export const PACKET_DIR_PREFIX = 'packet-';

/** The directory of the implementation tree, relative to a packet. */
export const PACKET_TREE_DIR = 'implementation';

/** The directory of the design artifact, relative to a packet. */
export const PACKET_ARTIFACT_DIR = 'design';

/** The directory of the base tree of the item, relative to the directory of the design artifact. */
export const PACKET_BASE_DIR = 'base';

/** The share of the rows that the design record gives to the second grader. */
export const DEFAULT_SECOND_GRADE_FRACTION = 0.15;

/** What `writeSecondGradePackets` needs. */
export interface SecondGradeOptions {
  /** The bank root. */
  readonly bankRoot: string;
  /** The directory that receives the packets. The default is `SECOND_GRADE_DIR`. */
  readonly outRoot?: string;
  /** The arm whose rows are read. With null, the rows of each arm and each reference row are read. */
  readonly arm?: Arm | null;
  /** The families whose rows are read. With no family, the rows of each family are read. */
  readonly families?: readonly string[];
  /** The share of the rows with a tree that get a packet. The default is `DEFAULT_SECOND_GRADE_FRACTION`. */
  readonly fraction?: number;
  /** The seed of the sample. The default is 0. */
  readonly seed?: number;
  /** The corpus root. The default is the corpus of this repository. */
  readonly corpusRoot?: string;
}

/** One gold obligation as the second grader gets it: no type, no check and no grade. */
export interface PacketObligation {
  readonly id: string;
  readonly statement: string;
}

/** The packet of one row. */
export interface SecondGradePacket {
  /** The id of the bank row. */
  readonly rowId: string;
  /** The absolute directory of a complete copy of the tree of the row. */
  readonly treeDir: string;
  /** The absolute directory that holds the design artifact of the item, and the base tree in `base/`. */
  readonly artifactDir: string;
  /** The absolute directory of a complete copy of the base tree of the item: the tree before the change. It is `base/` of `artifactDir`. */
  readonly baseDir: string;
  /** The gold obligations of the item in the order of the record, the judgement obligations also. */
  readonly obligations: readonly PacketObligation[];
}

/** What `writeSecondGradePackets` gives. */
export interface SecondGradeResult {
  /** The absolute directory that holds the packets. */
  readonly outRoot: string;
  /** The rows of the selected arm and families, by the reason that decides if a row can get a packet. */
  readonly rows: { readonly selected: number; readonly void: number; readonly pending: number; readonly noTree: number; readonly eligible: number };
  /** One packet for each row of the sample, in the order of the row ids. */
  readonly packets: readonly SecondGradePacket[];
}

/**
 * Writes the packet of one row below the out root and returns it. It removes the packet when a
 * hidden file reached it. It refuses an artifact with an entry at the place of the base tree.
 */
function writePacket(row: BankRow, options: { readonly bankRoot: string; readonly corpusRoot: string; readonly outRoot: string }): SecondGradePacket {
  if (row.tree === null) throw new Error(`the row ${row.rowId} has no tree`);
  const itemDir = path.join(options.corpusRoot, row.family, row.itemId);
  assertBankItem(options.bankRoot, itemDir);
  const loaded = loadCorpusItem(itemDir);
  if (fs.existsSync(path.join(loaded.dir, ARTIFACT_DIR, PACKET_BASE_DIR))) {
    throw new Error(`the artifact of ${row.family}/${row.itemId} holds an entry ${PACKET_BASE_DIR}, which is the place of the base tree`);
  }
  const packetDir = path.join(options.outRoot, `${PACKET_DIR_PREFIX}${randomBytes(8).toString('hex')}`);
  fs.mkdirSync(packetDir);
  const treeDir = path.join(packetDir, PACKET_TREE_DIR);
  const artifactDir = path.join(packetDir, PACKET_ARTIFACT_DIR);
  fs.renameSync(materializeTree(row.tree, { itemDir: loaded.dir, corpusRoot: options.corpusRoot, bankRoot: options.bankRoot, parent: packetDir }), treeDir);
  const baseDir = path.join(artifactDir, PACKET_BASE_DIR);
  copyTree(path.join(loaded.dir, ARTIFACT_DIR), artifactDir);
  copyTree(path.join(loaded.dir, BASE_DIR), baseDir);
  const leaks = findHiddenLeaks(loaded.dir, packetDir, { references: false });
  if (leaks.length > 0) {
    fs.rmSync(packetDir, { recursive: true, force: true });
    throw new Error(`hidden material reached the packet of ${row.rowId}: ${leaks.map((leak) => `${leak.path} ${leak.reason}`).join('; ')}`);
  }
  return { rowId: row.rowId, treeDir, artifactDir, baseDir, obligations: loaded.intent.obligations.map(({ id, statement }) => ({ id, statement })) };
}

/**
 * Writes one packet for each row of a sample of a bank. A row can get a packet when it is not
 * void, not pending and has a tree. The sample depends on the ids of those rows, the fraction
 * and the seed only. It throws when the out root is inside a git checkout, and when an item
 * changed after the bank was made. It throws also when no row of the bank is of a named family.
 */
export function writeSecondGradePackets(options: SecondGradeOptions): SecondGradeResult {
  const corpusRoot = path.resolve(options.corpusRoot ?? CORPUS_ROOT);
  const outRoot = path.resolve(options.outRoot ?? SECOND_GRADE_DIR);
  const arm = options.arm ?? null;
  const manifest = openBank(options.bankRoot);
  assertOutsideRepository(outRoot);
  const families = [...new Set(options.families ?? [])];
  const rows = readBankRows(options.bankRoot);
  const unknown = families.filter((family) => !rows.some((row) => row.family === family));
  if (unknown.length > 0) throw new Error(`the bank has no row of the family ${unknown.join(', ')}`);
  const selected = rows.filter((row) => (arm === null || row.arm === arm) && (families.length === 0 || families.includes(row.family)));
  const isVoid = selected.filter((row) => row.runStatus === 'void');
  const pending = selected.filter((row) => row.runStatus !== 'void' && isPendingRow(row));
  const live = selected.filter((row) => row.runStatus !== 'void' && !isPendingRow(row));
  const eligible = new Map(live.filter((row) => row.tree !== null).map((row) => [row.rowId, row]));
  for (const row of eligible.values()) {
    if (!sameVersions(row.versions, manifest.versions)) throw new Error(`the row ${row.rowId} has other version stamps than its bank`);
  }
  const sample = sampleRowIds([...eligible.keys()], options.fraction ?? DEFAULT_SECOND_GRADE_FRACTION, options.seed ?? 0);
  fs.mkdirSync(outRoot, { recursive: true, mode: 0o700 });
  const packets = sample.flatMap((rowId) => {
    const row = eligible.get(rowId);
    return row === undefined ? [] : [writePacket(row, { bankRoot: options.bankRoot, corpusRoot, outRoot })];
  });
  return {
    outRoot,
    rows: { selected: selected.length, void: isVoid.length, pending: pending.length, noTree: live.length - eligible.size, eligible: eligible.size },
    packets,
  };
}
