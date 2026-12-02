/**
 * The command line of the experiments of revision 2 of differential settlement.
 *
 * `cells-enumerate` derives the cells of a handoff. `cells-status` reads the two blind readers and
 * ranks the questions. `audit-packet` writes the blind audit packet and its key apart.
 *
 * `operator-answer` composes the answers of the scripted operator from two matchers. `leak-scan`
 * searches files for a secret of a key. `d3r` runs the replay D3r. `phased-finalize` ends a phased run.
 * No command starts a model.
 */
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';

import { readBankRows, readGradedRows } from '../bank.js';
import type { CliStreams } from '../run-arm.js';
import { CORPUS_ROOT } from '../schema.js';
import { subjectOf } from '../selection.js';
import { AddendumSchema, cellListText, cellStatuses, enumerateCells, FirstReaderSchema, rankQuestions, SecondReaderSchema, type CellList } from './cells.js';
import { confirmedViolations, replaySide } from './d3r.js';
import { answersText, auditPacket, composeAnswers, leaksOf, privateSecrets, type AuditKey } from './operator.js';
import { listTreeFiles } from '../tree.js';
import { finalizePhasedRun } from './phased-run.js';
import { readRunManifest } from '../run-arm.js';
import type { DesignSpec } from './spec.js';
import type { SpecItemFacts } from './spec-replay.js';

/** The commands of this file. */
export const R2_COMMANDS: ReadonlySet<string> = new Set(['cells-enumerate', 'cells-status', 'audit-packet', 'operator-answer', 'leak-scan', 'd3r', 'phased-finalize']);

/** The flags of the commands of this file. */
const FLAGS = {
  spec: { type: 'string' },
  addendum: { type: 'string' },
  root: { type: 'string' },
  out: { type: 'string' },
  cells: { type: 'string' },
  first: { type: 'string' },
  second: { type: 'string' },
  renders: { type: 'string' },
  item: { type: 'string' },
  variant: { type: 'string' },
  packet: { type: 'string' },
  key: { type: 'string' },
  questions: { type: 'string' },
  text: { type: 'string' },
  file: { type: 'string', multiple: true },
  facts: { type: 'string' },
  bank: { type: 'string' },
  public: { type: 'string', multiple: true },
  'run-id': { type: 'string' },
  transcripts: { type: 'string' },
  remove: { type: 'string', multiple: true },
  quiet: { type: 'string', multiple: true },
} as const;

/** The key file of a packet: the key of each question and the secrets of the item. */
interface KeyFile {
  readonly itemId: string;
  readonly key: readonly AuditKey[];
  readonly secrets: readonly string[];
}

/** Returns the text of each file below each public directory. */
function publicTexts(dirs: readonly string[]): string[] {
  return dirs.flatMap((dir) => listTreeFiles(dir).map((file) => fs.readFileSync(path.join(dir, file), 'utf8')));
}

/** Reads a JSON file. */
function readJson(file: string): unknown {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

/** Returns the value of a flag, or throws a wrong call. */
function need(value: string | undefined, name: string): string {
  if (value === undefined) throw new UsageError(`the command needs --${name}`);
  return value;
}

/** A wrong call of the command line. */
class UsageError extends Error {}

/** Reads the map of one matcher: an object with a `map` field, or the map alone. */
function matcherMap(file: string): Record<string, string[]> {
  const value = readJson(file) as { readonly map?: Record<string, string[]> };
  return value.map ?? (value as Record<string, string[]>);
}

/** Runs one command of this file. It returns the exit code: 0 for a clean run, 1 for a refusal or a leak, and 2 for a wrong call. */
export async function r2Cli(sub: string, argv: readonly string[], streams: CliStreams): Promise<number> {
  try {
    const flags = parseArgs({ args: [...argv], options: FLAGS }).values;
    if (sub === 'cells-enumerate') {
      const spec = readJson(need(flags.spec, 'spec')) as DesignSpec;
      const addendum = AddendumSchema.parse(readJson(need(flags.addendum, 'addendum')));
      const list = enumerateCells({ spec, addendum, root: path.resolve(need(flags.root, 'root')), specDigest: spec.digest });
      const out = need(flags.out, 'out');
      fs.writeFileSync(out, `${JSON.stringify(list, null, 1)}\n`);
      fs.writeFileSync(`${out.replace(/\.json$/, '')}.txt`, cellListText(list));
      const rows = list.cells.reduce<Record<string, number>>((counts, cell) => ({ ...counts, [cell.row]: (counts[cell.row] ?? 0) + 1 }), {});
      streams.out(JSON.stringify({ cells: list.cells.length, rows, digest: list.digest }));
      return 0;
    }
    if (sub === 'cells-status') {
      const list = readJson(need(flags.cells, 'cells')) as CellList;
      const addendum = AddendumSchema.parse(readJson(need(flags.addendum, 'addendum')));
      const renders = Object.keys(readJson(need(flags.renders, 'renders')) as Record<string, unknown>);
      const first = FirstReaderSchema.parse(readJson(need(flags.first, 'first')));
      const second = SecondReaderSchema.parse(readJson(need(flags.second, 'second')));
      const statuses = cellStatuses(list, first, second, { renders: new Set(renders), exports: new Set(addendum.exports.map((entry) => `${entry.module} ${entry.export}`)) });
      const ranked = rankQuestions(list.cells, statuses);
      const counts = statuses.reduce<Record<string, number>>((all, status) => ({ ...all, [status.status]: (all[status.status] ?? 0) + 1 }), {});
      fs.writeFileSync(need(flags.out, 'out'), `${JSON.stringify({ cellsDigest: list.digest, statuses, questions: ranked }, null, 1)}\n`);
      streams.out(JSON.stringify({ cells: list.cells.length, statuses: counts, questions: ranked.length, withReadings: ranked.filter((question) => question.readings.length >= 2).length }));
      return 0;
    }
    if (sub === 'audit-packet') {
      const packet = auditPacket(path.join(CORPUS_ROOT, need(flags.item, 'item')), need(flags.variant, 'variant'));
      fs.writeFileSync(need(flags.packet, 'packet'), `${JSON.stringify({ itemId: packet.itemId, questions: packet.questions }, null, 1)}\n`);
      const key: KeyFile = { itemId: packet.itemId, key: packet.key, secrets: packet.secrets };
      fs.writeFileSync(need(flags.key, 'key'), `${JSON.stringify(key, null, 1)}\n`);
      streams.out(JSON.stringify({ itemId: packet.itemId, questions: packet.questions.length, latent: packet.key.filter((entry) => entry.stratum === 'latent').length }));
      return 0;
    }
    if (sub === 'operator-answer') {
      const key = readJson(need(flags.key, 'key')) as KeyFile;
      const questions = readJson(need(flags.questions, 'questions')) as { id: string; text: string }[];
      const answers = composeAnswers(
        questions.map((question) => question.id),
        matcherMap(need(flags.first, 'first')),
        matcherMap(need(flags.second, 'second')),
        key.key,
      );
      const secrets = privateSecrets(key.secrets, publicTexts(flags.public ?? []));
      const leaks = answers.flatMap((answer) => (answer.answer === null ? [] : leaksOf(answer.answer, secrets).map((word) => `${answer.id}: ${word}`)));
      fs.writeFileSync(need(flags.out, 'out'), `${JSON.stringify({ answers, leaks }, null, 1)}\n`);
      if (leaks.length > 0) {
        streams.out(JSON.stringify({ status: 'refused', leaks }));
        return 1;
      }
      if (flags.text !== undefined) fs.writeFileSync(flags.text, answersText(questions, answers));
      streams.out(JSON.stringify({ status: 'answered', questions: questions.length, answered: answers.filter((answer) => answer.answer !== null).length }));
      return 0;
    }
    if (sub === 'leak-scan') {
      const key = readJson(need(flags.key, 'key')) as KeyFile;
      const secrets = privateSecrets(key.secrets, publicTexts(flags.public ?? []));
      const found = (flags.file ?? []).map((file) => ({ file, leaks: leaksOf(fs.readFileSync(file, 'utf8'), secrets) }));
      streams.out(JSON.stringify({ files: found.length, leaking: found.filter((entry) => entry.leaks.length > 0) }));
      return found.some((entry) => entry.leaks.length > 0) ? 1 : 0;
    }
    if (sub === 'd3r') {
      const factsDir = need(flags.facts, 'facts');
      const bank = need(flags.bank, 'bank');
      const items = fs
        .readdirSync(factsDir)
        .filter((name) => name.endsWith('.json'))
        .sort()
        .map((name) => readJson(path.join(factsDir, name)) as SpecItemFacts);
      const rowIds = new Set(items.flatMap((facts) => Object.keys(facts.rows)));
      const subjects = new Map(readBankRows(bank).filter((row) => rowIds.has(row.rowId)).map((row) => [row.rowId, subjectOf(row)]));
      const automated = readGradedRows(bank).filter((row) => rowIds.has(row.rowId) && row.grader.kind === 'automated');
      const second = readJson(need(flags.second, 'second')) as { rowId: string; flags: { id: string; verdict: string }[] }[];
      const confirmed = confirmedViolations(automated, second);
      const missing = [...rowIds].filter((id) => !confirmed.has(id));
      if (missing.length > 0) throw new Error(`no confirmed grades for the rows ${missing.join(', ')}`);
      const sides = [replaySide(items, 'sonnet', 'opus', confirmed), replaySide(items, 'opus', 'sonnet', confirmed)];
      const report = { rows: rowIds.size, subjects: Object.fromEntries([...subjects.entries()].sort()), sides };
      fs.writeFileSync(need(flags.out, 'out'), `${JSON.stringify(report, null, 1)}\n`);
      streams.out(
        JSON.stringify(
          sides.map((side) => ({
            ledger: side.ledgerSubject,
            trees: side.treeSubject,
            questions: side.questions,
            clauses: side.clauses,
            advisory: side.advisory,
            rows: side.rows,
            failedConfirmed: side.failed.filter((row) => row.confirmed).length,
            failed: side.failed.length,
            classesOneVerdict: `${String(side.classesOneVerdict)} of ${String(side.classes)}`,
            questionsFailed: side.questionsFailed,
          })),
        ),
      );
      return 0;
    }
    if (sub === 'phased-finalize') {
      const bank = need(flags.bank, 'bank');
      const runId = need(flags['run-id'], 'run-id');
      const key = readJson(need(flags.key, 'key')) as KeyFile;
      const manifest = readRunManifest(bank, runId);
      const secrets = privateSecrets(key.secrets, publicTexts([path.join(manifest.itemDir, 'base'), path.join(manifest.dir, 'design')]));
      const result = await finalizePhasedRun({
        bankRoot: bank,
        runId,
        transcriptRoot: need(flags.transcripts, 'transcripts'),
        outDir: need(flags.out, 'out'),
        remove: flags.remove ?? [],
        quietPhases: flags.quiet ?? [],
        secrets,
      });
      streams.out(JSON.stringify(result));
      return 0;
    }
    streams.err(`unknown command ${sub}`);
    return 2;
  } catch (error) {
    streams.err(error instanceof Error ? error.message : String(error));
    return error instanceof UsageError || (error instanceof TypeError && /parseArgs|Unknown option/i.test(error.message)) ? 2 : 1;
  }
}
