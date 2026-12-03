/**
 * The command line of the experiments of revision 2 of differential settlement.
 *
 * `cells-enumerate` derives the cells of a handoff. `cells-status` reads the two blind readers and
 * ranks the questions. `audit-packet` writes the blind audit packet and its key apart.
 *
 * `operator-answer` composes the answers of the scripted operator from two matchers. With `--approve`
 * it approves a question when both matchers give the intent reading.
 *
 * `leak-scan` searches files for a secret of a key. `scan-text` applies the leak scan of
 * `operator-answer` to the whole text of one file. `d3r` runs the replay D3r. `phased-finalize` ends
 * a phased run.
 *
 * `criteria-check` runs criterion test files on the trees of one item. `criteria-attribute` reverts
 * each unit of the change of a tree and classifies it by the criterion tests and the CI. No command
 * starts a model.
 */
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';

import { readBankRows, readGradedRows } from '../bank.js';
import type { CliStreams } from '../run-arm.js';
import { CORPUS_ROOT } from '../schema.js';
import { subjectOf } from '../selection.js';
import { AddendumSchema, cellListText, cellStatuses, enumerateCells, FirstReaderSchema, flagCells, flagStatuses, rankQuestions, SecondReaderSchema, type CellList } from './cells.js';
import { confirmedViolations, replaySide } from './d3r.js';
import { answeredAbout, answersText, approveAnswers, auditPacket, composeAnswers, leaksOf, privateSecrets, type AuditKey, type OperatorAnswer, type ReadingMap } from './operator.js';
import { listTreeFiles } from '../tree.js';
import { finalizePhasedRun } from './phased-run.js';
import { parseOnly, parseTreeFlag, runCriteria } from './criteria.js';
import { attributeChange, attributeSummary, freeUnitsText, splitCommand } from './attribute.js';
import { decideAfterBuild, decideBeforeBuild, ledgerOf, rowsOf, type DesignDecision, type QuestionMatch } from './design-operator.js';
import { observeExamples } from './cell-probes.js';
import { checkContext } from '../checks.js';
import { loadPublicItem } from '../schema.js';
import type { RankedQuestion, Example } from './cells.js';
import { readRunManifest } from '../run-arm.js';
import type { DesignSpec } from './spec.js';
import type { SpecItemFacts } from './spec-replay.js';

/** The commands of this file. */
export const R2_COMMANDS: ReadonlySet<string> = new Set(['cells-enumerate', 'cells-status', 'audit-packet', 'operator-answer', 'leak-scan', 'scan-text', 'd3r', 'phased-finalize', 'design-answers', 'design-settle', 'criteria-check', 'criteria-attribute']);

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
  revision: { type: 'string' },
  k: { type: 'string' },
  asked: { type: 'string' },
  decisions: { type: 'string' },
  dir: { type: 'string' },
  criteria: { type: 'string' },
  tree: { type: 'string', multiple: true },
  only: { type: 'string' },
  approve: { type: 'boolean' },
  base: { type: 'string' },
  ci: { type: 'string' },
  timeout: { type: 'string' },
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

/** Reads the matches of one matcher of the sensor: for each rank, the audit questions and the reading map. */
function questionMatches(file: string): Record<string, QuestionMatch> {
  const value = readJson(file) as { readonly matches: readonly { readonly rank: string; readonly audit: readonly string[]; readonly readings: readonly { readonly cell: number; readonly audit: string; readonly reading: number }[] }[] };
  const out: Record<string, QuestionMatch> = {};
  for (const match of value.matches) {
    const rank = String(Number(match.rank.replace(/^R/, '')));
    const audit = [...match.audit];
    const readings: Record<string, number> = {};
    for (const entry of match.readings) if (audit.length > 0 && entry.audit === audit[0]) readings[String(entry.cell)] = entry.reading;
    out[rank] = { audit, readings };
  }
  return out;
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

/** Reads the `equal` field of the map file of one matcher: for each question, the reading of each audit question. A file with no field gives no readings. */
function matcherReadings(file: string): ReadingMap {
  const value = readJson(file) as { readonly equal?: unknown };
  if (value.equal === undefined) return {};
  const out: Record<string, Record<string, number>> = {};
  if (typeof value.equal !== 'object' || value.equal === null) throw new UsageError(`the field equal of ${file} is not an object`);
  for (const [question, readings] of Object.entries(value.equal)) {
    if (typeof readings !== 'object' || readings === null) throw new UsageError(`the readings of ${question} in ${file} are not an object`);
    out[question] = {};
    for (const [audit, reading] of Object.entries(readings)) {
      if (typeof reading !== 'number' || !Number.isInteger(reading) || reading < 0) throw new UsageError(`the reading of ${question} ${audit} in ${file} is not a count from 0`);
      out[question][audit] = reading;
    }
  }
  return out;
}

/** Runs one command of this file. It returns the exit code: 0 for a clean run, 1 for a refusal or a leak, and 2 for a wrong call. */
export async function r2Cli(sub: string, argv: readonly string[], streams: CliStreams): Promise<number> {
  try {
    const flags = parseArgs({ args: [...argv], options: FLAGS }).values;
    if (sub === 'cells-enumerate') {
      const spec = readJson(need(flags.spec, 'spec')) as DesignSpec;
      const addendum = AddendumSchema.parse(readJson(need(flags.addendum, 'addendum')));
      const revision = flags.revision === '2' ? 2 : 1;
      const list = enumerateCells({ spec, addendum, root: path.resolve(need(flags.root, 'root')), specDigest: spec.digest, revision });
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
      const scope = { renders: new Set(renders), exports: new Set(addendum.exports.map((entry) => `${entry.module} ${entry.export}`)) };
      const revision = flags.revision === '2' ? 2 : 1;
      const statuses = [...cellStatuses(list, first, second, scope), ...(revision === 2 ? flagStatuses(first, list.anchors, scope) : [])];
      const ranked = rankQuestions([...list.cells, ...(revision === 2 ? flagCells(first) : [])], statuses, revision === 2 ? 2 : 0);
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
      const firstFile = need(flags.first, 'first');
      const secondFile = need(flags.second, 'second');
      const composed: OperatorAnswer[] = composeAnswers(
        questions.map((question) => question.id),
        matcherMap(firstFile),
        matcherMap(secondFile),
        key.key,
      );
      const answers = flags.approve === true ? approveAnswers(composed, matcherReadings(firstFile), matcherReadings(secondFile), key.key) : composed;
      const secrets = privateSecrets(key.secrets, publicTexts(flags.public ?? []));
      const packet = flags.packet === undefined ? undefined : (readJson(flags.packet) as { questions: { id: string; question: string }[] });
      const packetQuestions = new Map((packet?.questions ?? []).map((question) => [question.id, question.question]));
      const about = new Map(answers.flatMap((answer) => {
        const text = answeredAbout(answer, packetQuestions);
        return text === null ? [] : [[answer.id, text] as const];
      }));
      const leaks = answers.flatMap((answer) => (answer.answer === null ? [] : [answer.answer, about.get(answer.id) ?? ''].flatMap((text) => leaksOf(text, secrets)).map((word) => `${answer.id}: ${word}`)));
      const written = packet === undefined ? answers : answers.map((answer) => ({ ...answer, about: about.get(answer.id) ?? null }));
      fs.writeFileSync(need(flags.out, 'out'), `${JSON.stringify({ answers: written, leaks }, null, 1)}\n`);
      if (leaks.length > 0) {
        streams.out(JSON.stringify({ status: 'refused', leaks }));
        return 1;
      }
      if (flags.text !== undefined) fs.writeFileSync(flags.text, answersText(questions, answers, packet === undefined ? undefined : about));
      const answered = answers.filter((answer) => answer.answer !== null).length;
      const approved = answers.filter((answer) => 'status' in answer && answer.status === 'approved').length;
      streams.out(JSON.stringify(flags.approve === true ? { status: 'answered', questions: questions.length, answered, approved } : { status: 'answered', questions: questions.length, answered }));
      return 0;
    }
    if (sub === 'leak-scan') {
      const key = readJson(need(flags.key, 'key')) as KeyFile;
      const secrets = privateSecrets(key.secrets, publicTexts(flags.public ?? []));
      const found = (flags.file ?? []).map((file) => ({ file, leaks: leaksOf(fs.readFileSync(file, 'utf8'), secrets) }));
      streams.out(JSON.stringify({ files: found.length, leaking: found.filter((entry) => entry.leaks.length > 0) }));
      return found.some((entry) => entry.leaks.length > 0) ? 1 : 0;
    }
    if (sub === 'scan-text') {
      const key = readJson(need(flags.key, 'key')) as KeyFile;
      const files = flags.file ?? [];
      if (files.length !== 1) throw new UsageError('the command needs one --file <file>');
      const file = files[0] ?? '';
      const secrets = privateSecrets(key.secrets, publicTexts(flags.public ?? []));
      const hits = leaksOf(fs.readFileSync(file, 'utf8'), secrets);
      streams.out(JSON.stringify({ file, hits }));
      return hits.length > 0 ? 1 : 0;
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
    if (sub === 'criteria-check') {
      const report = await runCriteria({
        itemDir: path.join(CORPUS_ROOT, need(flags.item, 'item')),
        variant: need(flags.variant, 'variant'),
        criteriaDir: path.resolve(need(flags.criteria, 'criteria')),
        trees: (flags.tree ?? []).map(parseTreeFlag),
        only: parseOnly(flags.only),
      });
      fs.writeFileSync(need(flags.out, 'out'), `${JSON.stringify(report, null, 1)}\n`);
      const targets = report.files.reduce<string[]>((most, entry) => (Object.keys(entry.results).length > most.length ? Object.keys(entry.results) : most), []);
      streams.out(JSON.stringify({ files: report.files.length, targets }));
      return 0;
    }
    if (sub === 'criteria-attribute') {
      const trees = flags.tree ?? [];
      if (trees.length !== 1) throw new UsageError('the command needs one --tree <dir>');
      const outFile = need(flags.out, 'out');
      const textFile = need(flags.text, 'text');
      const timeoutMs = Number(flags.timeout ?? '60000');
      if (!Number.isInteger(timeoutMs) || timeoutMs <= 0) throw new UsageError('the value of --timeout is not a count of milliseconds');
      const report = await attributeChange({
        baseDir: path.resolve(need(flags.base, 'base')),
        treeDir: path.resolve(trees[0] ?? ''),
        criteriaDir: path.resolve(need(flags.criteria, 'criteria')),
        ci: splitCommand(need(flags.ci, 'ci')),
        timeoutMs,
      });
      fs.writeFileSync(outFile, `${JSON.stringify(report, null, 1)}\n`);
      fs.writeFileSync(textFile, freeUnitsText(report));
      streams.out(JSON.stringify(attributeSummary(report)));
      return 0;
    }
    if (sub === 'design-answers' || sub === 'design-settle') {
      const key = readJson(need(flags.key, 'key')) as KeyFile;
      const k = Number(flags.k ?? '12');
      const ranked = (readJson(need(flags.questions, 'questions')) as { questions: RankedQuestion[] }).questions;
      const first = questionMatches(need(flags.first, 'first'));
      const second = questionMatches(need(flags.second, 'second'));
      const itemDir = path.join(CORPUS_ROOT, need(flags.item, 'item'));
      const secrets = privateSecrets(key.secrets, publicTexts([path.join(itemDir, 'base'), ...(flags.public ?? [])]));
      if (sub === 'design-answers') {
        const shown = ranked.slice(0, k);
        const decisions = decideBeforeBuild(shown, first, second, key.key);
        const texts = decisions.flatMap((decision) => (decision.text === null ? [] : [decision.text]));
        const leaks = texts.flatMap((text) => leaksOf(text, secrets));
        fs.writeFileSync(need(flags.out, 'out'), `${JSON.stringify({ shown: shown.map((question) => question.rank), decisions, leaks }, null, 1)}\n`);
        if (leaks.length > 0) {
          streams.out(JSON.stringify({ status: 'refused', leaks }));
          return 1;
        }
        if (flags.text !== undefined) fs.writeFileSync(flags.text, `# Decisions of the designer\n\nThe designer decided these points before the work started. Follow each one.\n\n${texts.map((text) => `- ${text}`).join('\n')}\n`);
        streams.out(JSON.stringify({ status: 'answered', shown: shown.length, accepted: decisions.filter((d) => d.kind === 'accept').length, values: decisions.filter((d) => d.kind === 'value').length }));
        return 0;
      }
      const decisions: DesignDecision[] = flags.decisions === undefined ? [] : (readJson(flags.decisions) as { decisions: DesignDecision[] }).decisions;
      const askedValue = flags.asked === undefined ? [] : (readJson(flags.asked) as number[] | { readonly shown?: number[]; readonly asked?: number[] });
      const asked = new Set<number>(Array.isArray(askedValue) ? askedValue : (askedValue.asked ?? askedValue.shown ?? []));
      const runDir = path.resolve(need(flags.dir, 'dir'));
      const item = loadPublicItem(itemDir);
      const context = checkContext({ tree: runDir, baseDir: path.join(itemDir, 'base'), renders: item.renders, checkRoot: itemDir });
      const examples = ranked.flatMap((question) => (question.example === null ? [] : [question.example]));
      const values = await observeExamples(examples as Example[], context);
      const observed = new Map(values.map((entry) => [entry.fact, entry.value]));
      const ledger = ledgerOf(ranked, decisions);
      const rows = rowsOf(ledger, observed);
      const corrections = decideAfterBuild(ranked, decisions, rows, observed, first, second, key.key, k, asked);
      const texts = corrections.flatMap((entry) => (entry.text === null ? [] : [entry.text]));
      const leaks = texts.flatMap((text) => leaksOf(text, secrets));
      fs.writeFileSync(need(flags.out, 'out'), `${JSON.stringify({ ledgerDigest: ledger.digest, clauses: ledger.clauses.length, rows, corrections, asked: [...asked, ...corrections.map((entry) => entry.rank)].sort((a, b) => a - b), leaks }, null, 1)}\n`);
      if (leaks.length > 0) {
        streams.out(JSON.stringify({ status: 'refused', leaks }));
        return 1;
      }
      if (flags.text !== undefined) fs.writeFileSync(flags.text, `# Answers of the designer after the build\n\nThe designer read the built product. Change the work for each point below. Keep each other point as it is.\n\n${texts.map((text) => `- ${text}`).join('\n')}\n`);
      const count = (outcome: string): number => rows.filter((row) => row.outcome === outcome).length;
      streams.out(JSON.stringify({ status: 'answered', rows: { passed: count('passed'), failed: count('failed'), unresolved: count('unresolved') }, shown: corrections.length, corrections: texts.length }));
      return 0;
    }
    streams.err(`unknown command ${sub}`);
    return 2;
  } catch (error) {
    streams.err(error instanceof Error ? error.message : String(error));
    return error instanceof UsageError || (error instanceof TypeError && /parseArgs|Unknown option/i.test(error.message)) ? 2 : 1;
  }
}
