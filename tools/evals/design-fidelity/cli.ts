/**
 * The command line of the design-fidelity benchmark. `npm run eval:design-fidelity` starts it.
 *
 * `audit` runs the gold audit and prints its table. `ingest`, `grade`, `settle` and `score`
 * are the steps of a replay on a candidate bank. `prepare-run`, `finalize-run` and
 * `run-arm --dry-run` go to the arm runner. `transcripts` goes to the transcript reader.
 * `second-grade` writes the packets of the second grader. `headroom` writes the report of the
 * baseline arm from the grades of the two graders.
 *
 * `migrate-bank` moves the agent runs of an earlier bank into the bank of the current corpus version.
 *
 * `grade`, `settle`, `score`, `second-grade` and `headroom` take `--subject`, `--handoff` and `--variant`.
 * The flags select the agent rows of one subject and the rows of one handoff or of one seeded variant.
 *
 * No command starts a model. A workflow agent does the work between `prepare-run` and
 * `finalize-run`, so this entry refuses `run-arm` with no `--dry-run`.
 *
 * The exit code is 0 for a clean result. It is 1 when the audit has a finding or the score
 * report is void, and 2 for a wrong call.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

import { auditCorpus, formatAudit } from './audit-gold.js';
import { divergeCli } from './differential/cli.js';
import { BANK_MANIFEST, SPLITS_FILE, ingestReferences, openBank, readBankRows } from './bank.js';
import { GRADERS_VERSION, conforms, gradeBank } from './grade.js';
import { capsuleDirProvider, goldCapsuleProvider, scoreBank, settleBank } from './replay.js';
import { runArmCli, type CliStreams } from './run-arm.js';
import {
  ArmSchema,
  CORPUS_ROOT,
  ExperimentSchema,
  SplitManifestSchema,
  SplitSchema,
  VersionStampsSchema,
  listItemDirs,
  readJsonFile,
  type VersionStamps,
} from './schema.js';
import { headroomCommand } from './headroom.js';
import { migrateBank } from './migrate.js';
import { SCORER_VERSION } from './score.js';
import { selectionLabel, selectionOf } from './selection.js';
import { DEFAULT_SECOND_GRADE_FRACTION, writeSecondGradePackets } from './second-grade.js';
import { transcriptsCli } from './transcripts.js';

/** The commands that go to the arm runner with their arguments as they are. */
const RUNNER_COMMANDS: readonly string[] = ['prepare-run', 'finalize-run', 'run-arm'];

/** The text that the command line prints for `--help` and for a wrong call. */
const USAGE = [
  'Usage: npm run eval:design-fidelity -- <command> [flags]',
  '  audit    [--item <family/item>]... [--fixtures] [--gaps] [--json]',
  '  ingest   --bank <dir> [--item <family/item>]... [--fixtures]',
  '           [--corpus-version <v> --graders-version <v> --scorer-version <v>]',
  '  grade    --bank <dir> [--subject <id>] [--handoff clear|variant] [--variant <variant id>]',
  '  settle   --bank <dir> --name <settlement> (--gold | --capsules <dir>) [--subject <id>] [--handoff clear|variant] [--variant <variant id>]',
  '  score    --bank <dir> [--settlement <name>] [--experiment E0..E5] [--split <split>] [--arm <arm>] [--out <file>]',
  '           [--subject <id>] [--handoff clear|variant] [--variant <variant id>]',
  '  second-grade --bank <dir> [--out <dir>] [--arm <arm>] [--family <family>]... [--fraction <0..1>] [--seed <n>]',
  '           [--subject <id>] [--handoff clear|variant] [--variant <variant id>] [--obligation-files]',
  '  headroom --bank <dir> --second <grades.json> --out <dir> [--arm <arm>] [--settlement <name>] [--costs <file>] [--model <id>] [--harness <name>]',
  '           [--family <family>]... [--prefix <name>] [--pilot-runs <n>] [--subject <id>] [--handoff clear|variant] [--variant <variant id>]',
  '  migrate-bank --from <earlier bank> --bank <dir> [--commit <rev>] [--grades <file>]... [--costs <file>] [--transcripts <dir>]',
  '  prepare-run  --item <family/item> --arm A0 --seed <n> --bank <dir> --subject <id> [--variant <variant id>] [--expect-model <model id>]',
  '  finalize-run --bank <dir> --run-id <id> [--agent-status completed|error|timeout] [--tokens <n>] [--wall-ms <n>] [--transcript <file>]...',
  '           [--expect-model <model id>]',
  '  run-arm --dry-run --item <family/item> --arm A0 --seed <n> --bank <dir> --subject <id> [--variant <variant id>]',
  '  diverge      observe --bank <dir> --facts <dir> | analyse --facts <dir> [--out <file>]',
  '  transcripts  --root <transcript dir> --bank <dir> --out <dir> [--run-id <id>]... [--costs <file>] [--checkout <dir>]...',
  'Each command but the last four takes --corpus <dir>. The default is the corpus of this repository.',
  '--gold builds each capsule from the hidden gold record. It is for the pipeline smoke test only.',
  '--capsules <dir> reads <dir>/<itemId>/capsule.json and alignment.json.',
  'second-grade writes one packet for each sampled row outside the repository. It prints no check and no grade.',
  'second-grade --obligation-files also writes the obligations of each packet to <out>/obligations/<packet name>.md and prints the file.',
  'headroom scores the baseline rows with the automated grades, the second grades and the confirmed grades.',
  'headroom --family reads the rows of the named families only. --prefix names the data files.',
  'With no --prefix the files start with E0, then the subject that --subject names, then the seeded variant.',
  'headroom --model must be the model that the runs name. With --subject it must be the model of that subject.',
  'headroom --pilot-runs <n> adds the decision of a pilot: continue when n runs or more are unfaithful with the confirmed grades.',
  'migrate-bank moves each agent row whose item has the same public part as in the earlier bank. Run grade after it.',
  '--subject <id> reads the agent rows of one subject only. An agent row that names no subject is of the subject fable.',
  'score and headroom refuse agent rows of two subjects or more: give --subject. A reference row has no subject.',
  'score and headroom make the report void for a row that names a subject and another model than the model of that subject.',
  '--handoff clear reads the rows with no variant, and it is the default. --handoff variant reads only the rows of a seeded variant.',
  '--variant <id> reads the rows of that one seeded variant, and it selects the variant handoff.',
  'score and headroom refuse rows of two seeded variants or more: give --variant. Two variants of one item are two handoffs.',
  'prepare-run --variant <id> hands out hidden/variants/<id>/ of the item in place of artifact/. It refuses a variant that changes no document.',
  'prepare-run stores the model of the subject in the run record, and finalize-run always checks it against the transcripts.',
  'A run of another model, and a run whose transcripts name no model, get a void row. The run id names no subject.',
].join('\n');

/** The flags of the commands that this file runs. */
const FLAGS = {
  bank: { type: 'string' },
  corpus: { type: 'string' },
  item: { type: 'string', multiple: true },
  fixtures: { type: 'boolean' },
  gaps: { type: 'boolean' },
  json: { type: 'boolean' },
  name: { type: 'string' },
  gold: { type: 'boolean' },
  capsules: { type: 'string' },
  settlement: { type: 'string' },
  experiment: { type: 'string' },
  split: { type: 'string' },
  arm: { type: 'string' },
  family: { type: 'string', multiple: true },
  out: { type: 'string' },
  fraction: { type: 'string' },
  seed: { type: 'string' },
  second: { type: 'string' },
  from: { type: 'string' },
  commit: { type: 'string' },
  grades: { type: 'string', multiple: true },
  transcripts: { type: 'string' },
  costs: { type: 'string' },
  model: { type: 'string' },
  harness: { type: 'string' },
  prefix: { type: 'string' },
  'pilot-runs': { type: 'string' },
  subject: { type: 'string' },
  handoff: { type: 'string' },
  variant: { type: 'string' },
  'obligation-files': { type: 'boolean' },
  'corpus-version': { type: 'string' },
  'graders-version': { type: 'string' },
  'scorer-version': { type: 'string' },
  help: { type: 'boolean' },
} as const;

/** The parsed flags of one call. */
type Flags = ReturnType<typeof parseArgs<{ options: typeof FLAGS }>>['values'];

/** What one command gives: the text to print and the exit code. */
interface CommandResult {
  readonly text: string;
  readonly exitCode: number;
}

/** Returns a flag that the command needs, or throws. */
function required(flags: Flags, name: 'bank' | 'name' | 'from'): string {
  const value = flags[name];
  if (value === undefined || value === '') throw new Error(`--${name} is missing`);
  return value;
}

/** Returns a result that prints one JSON document. */
function json(document: unknown, exitCode = 0): CommandResult {
  return { text: JSON.stringify(document, null, 2), exitCode };
}

/** Counts the values of a list. */
function countBy(values: readonly string[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const value of values) counts[value] = (counts[value] ?? 0) + 1;
  return counts;
}

/** Returns the corpus root that the flags state. */
function corpusRootOf(flags: Flags): string {
  return path.resolve(flags.corpus ?? CORPUS_ROOT);
}

/** Returns the directories of the items that the flags select. An item that the corpus lacks is an error. */
function itemDirsOf(flags: Flags): string[] {
  const corpusRoot = corpusRootOf(flags);
  const wanted = flags.item;
  if (wanted === undefined || wanted.length === 0) return listItemDirs(corpusRoot, flags.fixtures === true);
  const all = listItemDirs(corpusRoot, true);
  return wanted.map((name) => {
    const dir = all.find((candidate) => path.relative(corpusRoot, candidate).split(path.sep).join('/') === name);
    if (dir === undefined) throw new Error(`the corpus has no item ${name}`);
    return dir;
  });
}

/**
 * Returns the stamps for a new bank. The flags give the three, or none. With none, the
 * corpus stamp comes from the split manifest and the two others from the code.
 */
function newBankStamps(flags: Flags): VersionStamps {
  const stamps = { corpus: flags['corpus-version'], graders: flags['graders-version'], scorer: flags['scorer-version'] };
  const given = Object.values(stamps).filter((value) => value !== undefined).length;
  if (given === 3) return VersionStampsSchema.parse(stamps);
  if (given !== 0) throw new Error('give the three version stamps, or none');
  const splits = readJsonFile(path.join(path.dirname(corpusRootOf(flags)), SPLITS_FILE), SplitManifestSchema);
  return { corpus: splits.corpusVersion, graders: GRADERS_VERSION, scorer: SCORER_VERSION };
}

/** Runs the gold audit and returns its table, or the audit as JSON. */
async function auditCommand(flags: Flags): Promise<CommandResult> {
  const audit = await auditCorpus({
    corpusRoot: corpusRootOf(flags),
    includeFixtures: flags.fixtures === true,
    ...(flags.item === undefined || flags.item.length === 0 ? {} : { items: flags.item }),
  });
  const exitCode = audit.ok ? 0 : 1;
  return flags.json === true ? json(audit, exitCode) : { text: formatAudit(audit, { warnings: flags.gaps === true }), exitCode };
}

/** Writes one bank row for each reference overlay of each selected item. */
async function ingestCommand(flags: Flags): Promise<CommandResult> {
  const bankRoot = required(flags, 'bank');
  const dirs = itemDirsOf(flags);
  const versions = fs.existsSync(path.join(bankRoot, BANK_MANIFEST)) ? openBank(bankRoot).versions : openBank(bankRoot, newBankStamps(flags), corpusRootOf(flags)).versions;
  const added: string[] = [];
  const skipped: string[] = [];
  for (const itemDir of dirs) {
    const result = await ingestReferences({ bankRoot, itemDir, corpusRoot: corpusRootOf(flags) });
    added.push(...result.added.map((row) => row.rowId));
    skipped.push(...result.skipped);
  }
  const rows = readBankRows(bankRoot);
  return json({
    bank: path.resolve(bankRoot),
    versions,
    items: dirs.length,
    added: added.length,
    skipped: skipped.length,
    rows: rows.length,
    bySource: countBy(rows.map((row) => row.source)),
    byCi: countBy(rows.map((row) => row.ci.status)),
    reachedDone: rows.filter((row) => row.reachedDone).length,
  });
}

/** Grades each row of a bank that the automated grader did not grade yet. */
async function gradeCommand(flags: Flags): Promise<CommandResult> {
  const bankRoot = required(flags, 'bank');
  const selection = selectionOf(flags);
  const graded = await gradeBank({ bankRoot, corpusRoot: corpusRootOf(flags), selection });
  const verdicts = graded.flatMap((row) => row.grades.map((grade) => grade.verdict));
  return json({
    bank: path.resolve(bankRoot),
    ...selectionLabel(selection),
    graded: graded.length,
    conforming: graded.filter(conforms).length,
    notConforming: graded.filter((row) => !conforms(row)).length,
    grades: countBy(verdicts),
    checkErrors: graded.flatMap((row) => row.grades.flatMap((grade) => grade.outcomes)).filter((outcome) => outcome.status === 'error').length,
  });
}

/** Settles each row of a bank with the capsules of one source. */
async function settleCommand(flags: Flags): Promise<CommandResult> {
  const bankRoot = required(flags, 'bank');
  const name = required(flags, 'name');
  if ((flags.gold === true) === (flags.capsules !== undefined)) throw new Error('give --gold or --capsules <dir>, and not the two');
  const provider = flags.capsules === undefined ? goldCapsuleProvider : capsuleDirProvider(flags.capsules);
  const selection = selectionOf(flags);
  const result = await settleBank({ bankRoot, name, provider, corpusRoot: corpusRootOf(flags), selection });
  return json({
    bank: path.resolve(bankRoot),
    settlement: name,
    ...selectionLabel(selection),
    capsules: flags.gold === true ? 'gold (smoke test only)' : path.resolve(flags.capsules ?? ''),
    added: result.added.length,
    skipped: result.skipped.length,
    unsettled: result.unsettled.length,
    decisions: countBy(result.added.map((settled) => settled.decision)),
    holds: result.added.reduce((sum, settled) => sum + settled.holds.length, 0),
    blockers: result.added.reduce((sum, settled) => sum + settled.blockers.length, 0),
    refusedChecks: result.refusals.map((refusal) => refusal.message),
  });
}

/** Scores the rows of a bank and prints the report. A void report gives the exit code 1. */
function scoreCommand(flags: Flags): CommandResult {
  const bankRoot = required(flags, 'bank');
  const settlement = flags.settlement ?? null;
  const { report } = scoreBank({
    bankRoot,
    settlement,
    experiment: ExperimentSchema.parse(flags.experiment ?? (settlement === null ? 'E0' : 'E2')),
    split: flags.split === undefined ? null : SplitSchema.parse(flags.split),
    arm: flags.arm === undefined ? null : ArmSchema.parse(flags.arm),
    corpusRoot: corpusRootOf(flags),
    selection: selectionOf(flags),
  });
  if (flags.out !== undefined) {
    fs.mkdirSync(path.dirname(path.resolve(flags.out)), { recursive: true });
    fs.writeFileSync(flags.out, `${JSON.stringify(report, null, 2)}\n`);
  }
  return json(report, report.status === 'valid' ? 0 : 1);
}

/** Returns a number that a flag states, or the default when the flag is absent. It throws on text that is no number. */
function numberOf(flags: Flags, name: 'fraction' | 'seed', fallback: number): number {
  const text = flags[name];
  if (text === undefined) return fallback;
  const value = Number(text);
  if (text.trim() === '' || !Number.isFinite(value)) throw new Error(`--${name} is not a number`);
  return value;
}

/**
 * Writes the packets of the second grader for a sample of the rows of a bank. It prints the
 * directories and the obligations of each packet, and no check and no automated grade.
 * `--family` limits the rows to the named families. `--obligation-files` adds one file with the
 * obligations of each packet.
 */
function secondGradeCommand(flags: Flags): CommandResult {
  const bankRoot = required(flags, 'bank');
  const arm = flags.arm === undefined ? null : ArmSchema.parse(flags.arm);
  const fraction = numberOf(flags, 'fraction', DEFAULT_SECOND_GRADE_FRACTION);
  const seed = numberOf(flags, 'seed', 0);
  if (!Number.isInteger(seed) || seed < 0) throw new Error('--seed is a whole number that is not negative');
  const families = flags.family ?? [];
  if (families.some((family) => family === '')) throw new Error('--family is empty');
  const selection = selectionOf(flags);
  const result = writeSecondGradePackets({
    bankRoot,
    arm,
    families,
    fraction,
    seed,
    selection,
    corpusRoot: corpusRootOf(flags),
    obligationFiles: flags['obligation-files'] === true,
    ...(flags.out === undefined ? {} : { outRoot: flags.out }),
  });
  return json({ bank: path.resolve(bankRoot), out: result.outRoot, arm, ...selectionLabel(selection), families, fraction, seed, rows: { ...result.rows, sampled: result.packets.length }, packets: result.packets });
}

/**
 * Moves the agent rows of an earlier bank into the bank of the current corpus version. A bank
 * directory with no manifest becomes a new bank with the stamps of this code. The command
 * prints each row that moved and each row that it refused, with the reason.
 */
async function migrateCommand(flags: Flags): Promise<CommandResult> {
  const bankRoot = required(flags, 'bank');
  const fromBank = required(flags, 'from');
  openBank(fromBank);
  if (!fs.existsSync(path.join(bankRoot, BANK_MANIFEST))) openBank(bankRoot, newBankStamps(flags), corpusRootOf(flags));
  const result = await migrateBank({
    fromBank,
    bankRoot,
    corpusRoot: corpusRootOf(flags),
    ...(flags.commit === undefined ? {} : { commit: flags.commit }),
    ...(flags.grades === undefined ? {} : { gradesFiles: flags.grades }),
    ...(flags.costs === undefined ? {} : { costsFile: flags.costs }),
    ...(flags.transcripts === undefined ? {} : { transcriptsDir: flags.transcripts }),
  });
  return json({ bank: path.resolve(bankRoot), versions: openBank(bankRoot).versions, ...result, rows: readBankRows(bankRoot).length });
}

/** Runs one command of this file. */
async function runCommand(command: string, flags: Flags): Promise<CommandResult> {
  if (command === 'audit') return auditCommand(flags);
  if (command === 'ingest') return ingestCommand(flags);
  if (command === 'grade') return gradeCommand(flags);
  if (command === 'settle') return settleCommand(flags);
  if (command === 'score') return scoreCommand(flags);
  if (command === 'second-grade') return secondGradeCommand(flags);
  if (command === 'migrate-bank') return migrateCommand(flags);
  if (command === 'headroom') {
    return headroomCommand({
      bank: required(flags, 'bank'),
      corpusRoot: corpusRootOf(flags),
      arm: flags.arm === undefined ? null : ArmSchema.parse(flags.arm),
      second: flags.second,
      out: flags.out,
      settlement: flags.settlement,
      costs: flags.costs,
      model: flags.model,
      harness: flags.harness,
      families: flags.family ?? [],
      prefix: flags.prefix,
      pilotRuns: flags['pilot-runs'],
      subject: flags.subject,
      handoff: flags.handoff,
      variant: flags.variant,
    });
  }
  throw new Error(`unknown command ${command}`);
}

/** Tells if the arguments of `run-arm` ask for a dry run. The agent command after `--` is not read. */
function isDryRun(args: readonly string[]): boolean {
  const end = args.indexOf('--');
  return (end === -1 ? args : args.slice(0, end)).includes('--dry-run');
}

/**
 * The command line of the benchmark. It prints one document on the output stream and
 * returns the exit code. The first argument is the command.
 */
export async function runCli(argv: readonly string[], streams: CliStreams = { out: console.log, err: console.error }): Promise<number> {
  const [command, ...rest] = argv;
  if (command === undefined || command === '--help' || command === 'help') {
    streams.out(USAGE);
    return command === undefined ? 2 : 0;
  }
  if (RUNNER_COMMANDS.includes(command)) {
    if (command === 'run-arm' && !isDryRun(rest)) {
      streams.err('run-arm starts an agent command. This entry runs it with --dry-run only. Use prepare-run and finalize-run around a workflow agent.');
      return 2;
    }
    return runArmCli(argv, streams);
  }
  if (command === 'transcripts') return transcriptsCli(rest, streams);
  if (command === 'diverge') return divergeCli(rest, streams);
  let flags: Flags;
  try {
    flags = parseArgs({ args: rest, options: FLAGS }).values;
  } catch (error) {
    streams.err(error instanceof Error ? error.message : String(error));
    streams.err(USAGE);
    return 2;
  }
  if (flags.help === true) {
    streams.out(USAGE);
    return 0;
  }
  try {
    const result = await runCommand(command, flags);
    streams.out(result.text);
    return result.exitCode;
  } catch (error) {
    streams.err(error instanceof Error ? error.message : String(error));
    return 2;
  }
}

/** Tells if Node runs this file directly. It compares real paths, so a link does not change the result. */
function isMain(): boolean {
  const entry = process.argv[1];
  if (entry === undefined) return false;
  try {
    return fs.realpathSync(entry) === fs.realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (isMain()) {
  process.exitCode = await runCli(process.argv.slice(2));
}
