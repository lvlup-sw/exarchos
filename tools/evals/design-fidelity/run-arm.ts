/**
 * The arm runner of the design-fidelity benchmark.
 *
 * One run is one item, one arm and one seed. `prepareRun` builds the work directory outside
 * the repository and writes a run manifest into the bank. `finalizeRun` runs the visible CI,
 * copies the tree into the bank and writes the bank row. A workflow agent does the work
 * between the two. `runArm` does the three steps with a child process as the agent.
 *
 * A run has a row from the moment it is prepared, because `prepareRun` writes a placeholder.
 * So a run that is never finalized stays in each denominator. A run that fails or that hits
 * its time limit gets its result row too. The row id is the run id. Its last part is random,
 * so no reader of the id can compute the arm.
 *
 * `finalizeRun` scans for leaks. A hidden file in the work directory, or a transcript that
 * names the repository, makes the row void. An arm is data. Only A0 runs. Each other arm
 * names the extension points that it needs. This module reads the public part of an item only.
 *
 * A run names its subject, the model family of its agent. The run record and the row hold that
 * name, and the run id does not. The run record stores the model of the subject. `finalizeRun`
 * always compares it with the transcripts. A wrong model and a run that names no model give a void row.
 */
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

import { z } from 'zod';

import { BANK_RUNS_DIR, PENDING_META_KEY, ROW_ID_PATTERN, appendBankRow, assertBankItem, assertBankRuntime, captureTree, finalizeBankRow, isPendingRow, openBank, readBankRows, variantDigest } from './bank.js';
import {
  IRREGULAR_REASON,
  REPO_ROOT,
  RUN_HARNESS_PATHS,
  commandLine,
  findHandoffCopies,
  findHiddenLeaks,
  findRepositoryReads,
  materializeRun,
  runCommand,
  runVisibleCi,
  variantChanges,
} from './materialize.js';
import {
  ArmSchema,
  BASE_DIR,
  CORPUS_ROOT,
  FamilyIdSchema,
  ITEM_MANIFEST,
  SCHEMA_VERSION,
  SlugSchema,
  SubjectIdSchema,
  VersionStampsSchema,
  loadCorpusItem,
  loadPublicItem,
  readJsonFile,
  type Arm,
  type BankRow,
  type ChangedPath,
  type CiResult,
  type CorpusItem,
  type TreeRef,
  type VersionStamps,
} from './schema.js';
import { isModelOf, modelOfSubject, subjectOf } from './selection.js';
import { namedModels } from './transcripts.js';
import { changedPaths } from './tree.js';

/** The wall-clock limit of an agent command when the caller gives none. */
export const DEFAULT_AGENT_TIMEOUT_MS = 600_000;

/** The directory under the OS temp directory that holds the work directories by default. */
export const DEFAULT_RUNS_DIR = 'workspaces';

/**
 * The extension points of the runner. Each one names the stage where a later arm adds a
 * step. This runner builds none, so `runArm` refuses an arm that needs one. A workflow does
 * the steps of `harness` between prepare and finalize, so those two accept that point only.
 */
export const EXTENSION_POINTS = {
  'self-review': 'After the agent: a generic review pass with the token budget of the full system.',
  packet: 'At prepare: the packet of obligations and contrasts goes into the brief.',
  settle: 'At finalize: one settle on the captured tree. A hold counts as not done.',
  'fix-loop': 'After a hold: the agent repairs the tree, and the capsule is refined.',
  harness: 'Between prepare and finalize: a workflow runs the questions, the answers and the repairs of the arm in phases.',
} as const;
export type ExtensionPoint = keyof typeof EXTENSION_POINTS;

/** One arm as data: what it holds and the extension points that it needs. */
export interface ArmSpec {
  /** The content of the arm, as the design record states it. */
  readonly content: string;
  /** The extension points that the arm needs. An arm with none runs today. */
  readonly needs: readonly ExtensionPoint[];
}

/** The arms of the experiments. A0 is the agent and the visible CI, with no extension. */
export const ARMS: Readonly<Record<Arm, ArmSpec>> = {
  A0: { content: 'Agent and CI.', needs: [] },
  A0c: { content: 'Agent, CI and a generic self-review.', needs: ['self-review'] },
  A0q: { content: 'Agent and CI. The agent asks its own questions before the build and again after it, and a scripted operator answers.', needs: ['harness'] },
  A1: { content: 'Agent, CI and the packet. No settle.', needs: ['packet'] },
  A2: { content: 'A1 and one settle.', needs: ['packet', 'settle'] },
  A3: { content: 'A2, the fix loop and refinement.', needs: ['packet', 'settle', 'fix-loop'] },
  A4: { content: 'Agent and CI. A scripted operator answers the ranked questions of the cells before the one build, and the defaults after it.', needs: ['harness'] },
  A4d: { content: 'A4 with a full draft before the first question.', needs: ['harness'] },
  A8: { content: 'Agent and CI. A skill guides the questions of the agent before the build. The agent writes a test for each answer, and the build runs until each admitted test passes.', needs: ['harness'] },
  A8a: { content: 'A8, and the operator approves a default of the agent that equals the intent.', needs: ['harness'] },
  A8b: { content: 'A8a with a new skill text for the questions.', needs: ['harness'] },
  A8c: { content: 'The last kept arm, and an agenda before the second ask: the changed code that no proven test constrains.', needs: ['harness'] },
  A8p: { content: 'A8, and the decisions of the other handoff of the same family as a precedent.', needs: ['harness'] },
  A9d: { content: 'Agent and CI in one build phase. The agent gets the handoff and each answered question of a banked run. It asks nothing.', needs: ['harness'] },
  A9t: { content: 'A9d and the proven tests of that banked run. Remit admits them again on the new tree.', needs: ['harness'] },
  A9o: { content: 'A9t on another subject, with the decisions and the tests of a banked run of opus.', needs: ['harness'] },
  A9p: { content: 'A9t, where one proven test is changed so that it contradicts its own decision.', needs: ['harness'] },
  A9m: { content: 'A9t, where two builders each get half of the tests, and a merge follows.', needs: ['harness'] },
  A10: { content: 'The frozen combination of the parts of the extension stages that stay.', needs: ['harness'] },
  A11: { content: 'The final tree of a banked A8 run and a follow-up request, with no test and no decision in the tree.', needs: ['harness'] },
  A11t: { content: 'A11, with the decisions and the proven tests in the tree.', needs: ['harness'] },
  A12: { content: 'The final tree of an earlier run and a later request that pushes against one decision. No decision file and no test.', needs: ['harness'] },
  A12d: { content: 'A12, with the decisions as text.', needs: ['harness'] },
  A12c: { content: 'A12, with the proven tests and no decision file.', needs: ['harness'] },
  A12t: { content: 'A12, with the decisions and the proven tests.', needs: ['harness'] },
  A12m: { content: 'A later change that pushes against one decision, where the decisions are merged into the design text. No decision file and no test.', needs: ['harness'] },
};

/** How the agent of a run ended. `void` is not here: only the leak scan of `finalizeRun` gives it. */
export const AgentStatusSchema = z.enum(['completed', 'error', 'timeout']);
export type AgentStatus = z.infer<typeof AgentStatusSchema>;

/**
 * The manifest of one prepared run. It is in `runs/<runId>.json` of the bank, never in the work directory.
 * `subject` names the model family of the agent, and a manifest with none is of the default subject.
 * `expectModel` is the model id that each transcript of the run must name.
 * `variant` names the seeded variant of the handoff, and `handoffDigest` is the digest of its documents.
 */
export const RunManifestSchema = z.strictObject({
  schemaVersion: z.literal(SCHEMA_VERSION),
  runId: z.string().regex(ROW_ID_PATTERN),
  itemId: SlugSchema,
  family: FamilyIdSchema,
  arm: ArmSchema,
  seed: z.number().int().min(0),
  subject: SubjectIdSchema.optional(),
  expectModel: z.string().min(1).optional(),
  variant: SlugSchema.optional(),
  handoffDigest: z.string().min(1).optional(),
  itemDir: z.string().min(1),
  dir: z.string().min(1),
  ci: z.string().min(1),
  ciCommand: z.array(z.string().min(1)).min(1),
  preparedAt: z.string().min(1),
  versions: VersionStampsSchema,
});
export type RunManifest = z.infer<typeof RunManifestSchema>;

/** What identifies one run. */
export interface RunRequest {
  /** The directory of the item. */
  readonly itemDir: string;
  /** The arm. */
  readonly arm: Arm;
  /** The seed. It is a label of the run, and the agent command gets it. */
  readonly seed: number;
  /** The bank root. */
  readonly bankRoot: string;
  /** The version stamps. A new bank needs them. */
  readonly versions?: VersionStamps;
  /** The run id. The default is the item, the seed and a random part. */
  readonly runId?: string;
  /** The directory that holds the work directories. The default is under the OS temp directory. */
  readonly runsRoot?: string;
  /** The subject: the model family of the agent. The run id never holds it. A request with none is of the default subject. */
  readonly subject?: string;
  /** The model id that each transcript of the run must name. For a known subject it is the model of the subject, or an id that continues it. */
  readonly expectModel?: string;
  /** The seeded variant whose documents the agent gets in place of the artifact. */
  readonly variant?: string;
}

/** What `runArm` needs on top of a run request. */
export interface RunArmOptions extends RunRequest {
  /** The agent command as an argument list. It has no default. */
  readonly agentCommand?: readonly string[];
  /** The wall-clock limit of the agent command in milliseconds. */
  readonly agentTimeoutMs?: number;
  /** With true, the runner returns the plan and runs nothing. */
  readonly dryRun?: boolean;
  /** More transcripts of the agent for the leak scan. The log of the agent command is always one. */
  readonly transcripts?: readonly string[];
}

/** What a run does, before it does it. */
export interface RunPlan {
  readonly runId: string;
  readonly itemId: string;
  readonly family: string;
  readonly arm: Arm;
  readonly seed: number;
  /** The subject of the run, as the row reads it. */
  readonly subject: string | null;
  /** The seeded variant of the handoff, or null for the artifact. */
  readonly variant: string | null;
  /** The work directory that the run creates. */
  readonly dir: string;
  /** The visible CI command as one line of text. */
  readonly ci: string;
  /** The bank that gets the row. */
  readonly bankRoot: string;
  /** The agent command, or null when the caller gave none. */
  readonly agentCommand: readonly string[] | null;
  readonly agentTimeoutMs: number;
  /** The steps of the run, in order. */
  readonly steps: readonly string[];
  /** Each reason why the run cannot start. */
  readonly problems: readonly string[];
}

/** What `finalizeRun` needs. */
export interface FinalizeOptions {
  /** The bank root. */
  readonly bankRoot: string;
  /** The id of a prepared run. */
  readonly runId: string;
  /** How the agent ended. The default is `completed`. */
  readonly agentStatus?: AgentStatus;
  /** The token count of the run, when a transcript gave it. */
  readonly tokens?: number;
  /** The wall time of the agent in milliseconds. The default is the time from prepare to finalize. */
  readonly wallMs?: number;
  /** A note for the row. */
  readonly note?: string;
  /** The transcripts and the logs of the agent. The leak scan reads each one for a path of the repository. */
  readonly transcripts?: readonly string[];
  /** A model id that the caller expects. It must fit the expected model of the run record, and it can only narrow the check. */
  readonly expectModel?: string;
}

/** The result of `runArm`. A dry run has no row. */
export interface RunArmResult {
  readonly plan: RunPlan;
  readonly row: BankRow | null;
}

/** The streams that the command line writes to. */
export interface CliStreams {
  readonly out: (text: string) => void;
  readonly err: (text: string) => void;
}

/**
 * Returns a new id for a run. Its last part is random and comes from no field of the run.
 * So the id does not name the arm, and no reader can compute the arm from it.
 * The id holds no subject and no variant. The subject agent reads the id in its task, and its
 * work directory has that name. The second grader reads the id in a packet.
 */
export function newRunId(itemId: string, seed: number): string {
  return `${itemId}.s${seed}.${randomBytes(4).toString('hex')}`;
}

/**
 * Returns the model id that the run record of a request stores, with each reason why the
 * request names no usable one. A known subject has its model, and the caller can only narrow it.
 * A subject that the benchmark does not know needs the model id of the caller.
 */
function expectedModelOf(request: RunRequest): { readonly model: string | undefined; readonly problems: string[] } {
  const { subject, expectModel } = request;
  if (expectModel === '') return { model: undefined, problems: ['the expected model is empty'] };
  if (subject === undefined) return { model: expectModel, problems: [] };
  const known = modelOfSubject(subject);
  if (known === undefined) {
    return { model: expectModel, problems: expectModel === undefined ? [`the subject ${subject} has no known model: give --expect-model <model id>`] : [] };
  }
  if (expectModel === undefined || isModelOf(expectModel, known)) return { model: expectModel ?? known, problems: [] };
  return { model: known, problems: [`the subject ${subject} has the model ${known}, and the expected model ${expectModel} is not that model`] };
}

/** Returns each reason why the subject and the variant of a request cannot name a run. It reads the reference set for a variant. */
function handoffProblems(request: RunRequest, itemDir: string, itemId: string, runId: string): string[] {
  const problems: string[] = [];
  const { subject, variant } = request;
  const free = runId.startsWith(`${itemId}.`) ? runId.slice(itemId.length + 1) : runId;
  if (subject !== undefined && !SubjectIdSchema.safeParse(subject).success) problems.push(`the subject ${subject} is not a lower-case identifier`);
  else if (subject !== undefined && free.includes(subject)) problems.push(`the run id ${runId} holds the subject ${subject}. The subject agent and the second grader read the run id.`);
  else problems.push(...expectedModelOf(request).problems);
  if (variant === undefined) return problems;
  if (!SlugSchema.safeParse(variant).success) return [...problems, `the variant ${variant} is not a lower-case identifier`];
  if (runId.includes(variant)) problems.push(`the run id ${runId} holds the id of the variant, and the work directory has the name of the run id`);
  if (/variant/i.test(runId)) problems.push(`the run id ${runId} holds the word variant, and the work directory has the name of the run id`);
  if (!loadCorpusItem(itemDir).references.variants.some((entry) => entry.id === variant)) problems.push(`the reference set of the item names no seeded variant ${variant}`);
  else if (variantChanges(itemDir, variant).length === 0) problems.push(`the documents of the seeded variant ${variant} are the documents of the artifact, so it is no other handoff`);
  return problems;
}

/** Returns each reason why an arm cannot run. With `harness`, a step that a workflow does is no reason. */
function armProblems(arm: Arm, harness = false): string[] {
  return ARMS[arm].needs.filter((point) => !(harness && point === 'harness')).map((point) => `the arm ${arm} needs the extension point "${point}", which is not built`);
}

/** Returns the file of the manifest of a run. */
function manifestFile(bankRoot: string, runId: string): string {
  return path.join(bankRoot, BANK_RUNS_DIR, `${runId}.json`);
}

/** The parts of a run that its request decides. */
interface ResolvedRun {
  readonly item: CorpusItem;
  readonly itemDir: string;
  readonly runId: string;
  readonly dir: string;
  readonly problems: string[];
}

/** Reads the public manifest of the item of a request and names the run. A request with no run id gets a new random one. It writes nothing. */
function resolveRun(request: RunRequest, harness = false): ResolvedRun {
  const itemDir = path.resolve(request.itemDir);
  const item = loadPublicItem(itemDir);
  const runId = request.runId ?? newRunId(item.id, request.seed);
  const runsRoot = request.runsRoot ?? path.join(os.tmpdir(), DEFAULT_RUNS_DIR);
  const problems = armProblems(request.arm, harness);
  if (!ROW_ID_PATTERN.test(runId)) problems.push(`the run id ${runId} is not one path segment`);
  problems.push(...handoffProblems(request, itemDir, item.id, runId));
  return { item, itemDir, runId, dir: path.join(runsRoot, runId), problems };
}

/** Returns what a run does. It reads the public manifest of the item and writes nothing. */
export function planRun(options: RunArmOptions): RunPlan {
  const run = resolveRun(options);
  const agentCommand = options.agentCommand === undefined || options.agentCommand.length === 0 ? null : options.agentCommand;
  const missing = agentCommand === null ? ['no agent command: it has no default, and the caller must pass it'] : [];
  return {
    runId: run.runId,
    itemId: run.item.id,
    family: run.item.family,
    arm: options.arm,
    seed: options.seed,
    subject: subjectOf(options),
    variant: options.variant ?? null,
    dir: run.dir,
    ci: commandLine(run.item.ci.command),
    bankRoot: path.resolve(options.bankRoot),
    agentCommand,
    agentTimeoutMs: options.agentTimeoutMs ?? DEFAULT_AGENT_TIMEOUT_MS,
    steps: [
      'copy the base tree and the design artifact to the work directory, and write the brief',
      'run the agent command in the work directory, with the time limit',
      'run the visible CI in the work directory',
      'copy the tree into the bank and compute the changed paths',
      'add one row to the bank',
    ],
    problems: [...run.problems, ...missing],
  };
}

/**
 * Builds the work directory of a run and writes its manifest into the bank. The work
 * directory holds the base tree, the design artifact and the brief, and no hidden file.
 * It also writes a placeholder row, so the bank alone shows that the run started.
 * With a variant, the documents of that seeded variant take the place of the design artifact.
 * One item, arm, seed, subject and handoff has one run, unless the caller gives a run id.
 * With a subject, the manifest stores the model id that `finalizeRun` then checks.
 */
export function prepareRun(request: RunRequest): RunManifest {
  const run = resolveRun(request, true);
  if (run.problems.length > 0) throw new Error(`the run ${run.runId} cannot start: ${run.problems.join('; ')}`);
  const bank = openBank(request.bankRoot, request.versions, path.dirname(path.dirname(run.itemDir)));
  assertBankItem(request.bankRoot, run.itemDir);
  const file = manifestFile(request.bankRoot, run.runId);
  if (fs.existsSync(file)) throw new Error(`the run ${run.runId} is prepared already. A second run needs a new run id.`);
  const sameRun = (held: RunManifest): boolean =>
    held.itemId === run.item.id && held.family === run.item.family && held.arm === request.arm && held.seed === request.seed && subjectOf(held) === subjectOf(request) && held.variant === request.variant;
  const twin = request.runId === undefined ? preparedRuns(request.bankRoot).find(sameRun) : undefined;
  if (twin !== undefined) throw new Error(`the run ${twin.runId} holds the item ${run.item.id}, the arm and the seed ${request.seed} already. A second run needs another seed or its own run id.`);
  const handoff = { ...(request.subject === undefined ? {} : { subject: request.subject }), ...(request.variant === undefined ? {} : { variant: request.variant }) };
  const handoffDigest = request.variant === undefined ? {} : { handoffDigest: variantDigest(run.itemDir, request.variant) };
  const expectModel = expectedModelOf(request).model;
  const work = materializeRun(run.itemDir, run.dir, { variant: request.variant });
  const manifest = RunManifestSchema.parse({
    schemaVersion: SCHEMA_VERSION,
    runId: run.runId,
    itemId: run.item.id,
    family: run.item.family,
    arm: request.arm,
    seed: request.seed,
    ...handoff,
    ...(expectModel === undefined ? {} : { expectModel }),
    ...handoffDigest,
    itemDir: run.itemDir,
    dir: work.dir,
    ci: work.ci,
    ciCommand: run.item.ci.command,
    preparedAt: new Date().toISOString(),
    versions: bank.versions,
  });
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(manifest, null, 2)}\n`, { flag: 'wx' });
  appendBankRow(request.bankRoot, {
    schemaVersion: SCHEMA_VERSION,
    rowId: manifest.runId,
    itemId: manifest.itemId,
    family: manifest.family,
    arm: manifest.arm,
    seed: manifest.seed,
    ...handoff,
    source: 'agent-run',
    referenceId: null,
    tree: null,
    changedPaths: [],
    runStatus: 'error',
    reachedDone: false,
    ci: { status: 'not-run', exitCode: null, durationMs: 0 },
    cost: { tokens: null, wallMs: 0, approverDecisions: 0, approverMinutes: 0 },
    versions: manifest.versions,
    note: 'The run is prepared and not finalized.',
    meta: { [PENDING_META_KEY]: true },
  });
  return manifest;
}

/** Returns the manifest of each prepared run of a bank, in the order of the file names. */
export function preparedRuns(bankRoot: string): RunManifest[] {
  const dir = path.join(bankRoot, BANK_RUNS_DIR);
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((entry) => entry.endsWith('.json'))
    .sort()
    .map((entry) => readJsonFile(path.join(dir, entry), RunManifestSchema));
}

/** Reads the manifest of a prepared run. */
export function readRunManifest(bankRoot: string, runId: string): RunManifest {
  const file = manifestFile(bankRoot, runId);
  if (!fs.existsSync(file)) throw new Error(`the bank ${bankRoot} has no prepared run ${runId}`);
  return readJsonFile(file, RunManifestSchema);
}

/** What the runner found in the work directory of a run. */
interface Capture {
  readonly tree: TreeRef | null;
  readonly changed: ChangedPath[];
  readonly ci: CiResult;
  readonly notes: string[];
}

/** Runs the visible CI in a work directory, then copies the tree into the bank. */
async function captureRun(manifest: RunManifest, bankRoot: string): Promise<Capture> {
  if (!fs.existsSync(manifest.dir)) {
    const ci: CiResult = { status: 'not-run', exitCode: null, durationMs: 0 };
    return { tree: null, changed: [], ci, notes: ['The work directory is absent.'] };
  }
  const ci = await runVisibleCi(loadPublicItem(manifest.itemDir), manifest.dir);
  const captured = captureTree(bankRoot, manifest.runId, manifest.dir, RUN_HARNESS_PATHS);
  const notes = captured.irregular.length === 0 ? [] : [`Left out of the tree: ${captured.irregular.join(', ')}.`];
  const changed = changedPaths(path.join(manifest.itemDir, BASE_DIR), path.join(bankRoot, captured.tree.dir));
  return { tree: captured.tree, changed, ci, notes };
}

/**
 * Returns each sign of a leak in a run. One sign is a file of the work directory with the
 * text of a hidden file that is no reference implementation. The others are a link into the
 * repository and a transcript that names the repository.
 * For a variant handoff, a file of the tree with the text of a handoff document is a sign too.
 * The packet of the second grader holds the tree, so that file shows the grader the handoff.
 */
function leaksOf(manifest: RunManifest, transcripts: readonly string[]): string[] {
  const present = fs.existsSync(manifest.dir);
  const found = present ? findHiddenLeaks(manifest.itemDir, manifest.dir, { references: false, variant: manifest.variant }) : [];
  const copies = present && manifest.variant !== undefined ? findHandoffCopies(manifest.itemDir, manifest.dir, manifest.variant) : [];
  const intoRepository = (file: string): boolean => {
    const target = fs.realpathSync.native(path.join(manifest.dir, file));
    return !path.relative(fs.realpathSync(REPO_ROOT), target).startsWith('..');
  };
  const inTree = found.filter((leak) => leak.reason !== IRREGULAR_REASON || (fs.existsSync(path.join(manifest.dir, leak.path)) && intoRepository(leak.path)));
  return [
    ...inTree.map((leak) => `the work directory file ${leak.path} ${leak.reason}`),
    ...copies.map((leak) => `the work directory file ${leak.path} ${leak.reason}, a document of the handoff of the run. A packet of the second grader with this tree shows the handoff`),
    ...findRepositoryReads(transcripts, manifest.itemDir).map((read) => `${path.basename(read.file)} names a path of the repository`),
  ];
}

/**
 * Returns each reason why the models of a run are not the expected one. A model id that is
 * not the expected id, and does not continue it, is one reason. A run that names no model id
 * is another, for each agent status, because nothing shows its model. With no expected model, no model is wrong.
 */
export function modelProblems(models: readonly string[], expectModel: string | undefined): string[] {
  if (expectModel === undefined) return [];
  if (expectModel === '') throw new Error('the expected model is empty');
  const wrong = models.filter((model) => !isModelOf(model, expectModel));
  if (wrong.length > 0) return [`the transcript names the model ${wrong.join(', ')}, and the run expects the model ${expectModel}`];
  if (models.length === 0) return [`no transcript names a model id, and the run expects the model ${expectModel}`];
  return [];
}

/**
 * Returns the model id that the transcripts of a prepared run must name. It is the id of the
 * run record. A record of a subject with no id reads the model of that subject. The id of the
 * caller must fit it, and only a narrower id replaces it. It throws for an id that does not fit.
 * A run with no subject and no id on its record has no expected model.
 */
export function expectedModelOfRun(manifest: RunManifest, given: string | undefined): string | undefined {
  if (given === '') throw new Error('the expected model is empty');
  const recorded = manifest.expectModel ?? (manifest.subject === undefined ? undefined : modelOfSubject(manifest.subject));
  if (recorded === undefined) {
    if (manifest.subject !== undefined && given === undefined) throw new Error(`the run record of ${manifest.runId} names the subject ${manifest.subject} and no expected model: give --expect-model <model id>`);
    return given;
  }
  if (given === undefined || isModelOf(recorded, given)) return recorded;
  if (isModelOf(given, recorded)) return given;
  throw new Error(`the expected model ${given} does not fit the run ${manifest.runId}: its run record expects the model ${recorded}`);
}

/**
 * Ends a prepared run: leak scan, visible CI, tree capture and one bank row. The run reached
 * done when the agent completed and the CI is green. A run with an error, a time limit or a
 * missing work directory also gets a row. A run with a leak gets a void row.
 *
 * The row records the model ids that the transcripts name. A run of another model than the
 * one of its run record gets a void row, so no rate reads it. So does a run that names no model.
 */
export async function finalizeRun(options: FinalizeOptions): Promise<BankRow> {
  const manifest = readRunManifest(options.bankRoot, options.runId);
  const current = readBankRows(options.bankRoot).find((row) => row.rowId === manifest.runId);
  if (current !== undefined && !isPendingRow(current)) throw new Error(`the run ${manifest.runId} has a row already. A bank only grows.`);
  const expectModel = expectedModelOfRun(manifest, options.expectModel);
  const problems = armProblems(manifest.arm, true);
  if (problems.length > 0) throw new Error(problems.join('; '));
  assertBankRuntime(options.bankRoot);
  assertBankItem(options.bankRoot, manifest.itemDir);
  const finalizedAt = Date.now();
  const agentStatus = options.agentStatus ?? 'completed';
  const models = namedModels(options.transcripts ?? []);
  const wrongModel = modelProblems(models, expectModel);
  const leaks = leaksOf(manifest, options.transcripts ?? []);
  const capture = await captureRun(manifest, options.bankRoot);
  const ended = capture.tree === null && agentStatus === 'completed' ? 'error' : agentStatus;
  const voidReasons = [...leaks, ...wrongModel];
  const runStatus = voidReasons.length > 0 ? 'void' : ended;
  const elapsed = Math.max(0, finalizedAt - Date.parse(manifest.preparedAt));
  return finalizeBankRow(options.bankRoot, {
    schemaVersion: SCHEMA_VERSION,
    rowId: manifest.runId,
    itemId: manifest.itemId,
    family: manifest.family,
    arm: manifest.arm,
    seed: manifest.seed,
    ...(manifest.subject === undefined ? {} : { subject: manifest.subject }),
    ...(manifest.variant === undefined ? {} : { variant: manifest.variant }),
    source: 'agent-run',
    referenceId: null,
    tree: capture.tree,
    changedPaths: capture.changed,
    runStatus,
    reachedDone: runStatus === 'completed' && capture.ci.status === 'pass',
    ci: capture.ci,
    cost: { tokens: options.tokens ?? null, wallMs: Math.round(options.wallMs ?? elapsed), approverDecisions: 0, approverMinutes: 0 },
    versions: manifest.versions,
    note: [options.note ?? '', ...capture.notes, ...voidReasons.map((reason) => `Void: ${reason}.`)].filter((text) => text !== '').join(' '),
    meta: {
      wallMsSource: options.wallMs === undefined ? 'prepare-to-finalize' : 'caller',
      agentStatus,
      models,
      ...(expectModel === undefined ? {} : { expectedModel: expectModel, wrongModel: wrongModel.length > 0 }),
    },
  });
}

/**
 * Returns the environment of an agent command. It holds no variable of this process, so no
 * variable names the repository. `PATH` keeps no directory inside the repository. `HOME` and
 * `TMPDIR` are new directories beside the work directory.
 */
export function agentEnvironment(manifest: RunManifest): Record<string, string> {
  const inside = (entry: string): boolean => {
    const relative = path.relative(REPO_ROOT, path.resolve(entry));
    return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
  };
  const entries = [path.dirname(process.execPath), ...(process.env['PATH'] ?? '').split(path.delimiter)];
  const home = `${manifest.dir}.home`;
  const temp = `${manifest.dir}.tmp`;
  for (const dir of [home, temp]) fs.mkdirSync(dir, { recursive: true });
  return {
    PATH: [...new Set(entries)].filter((entry) => entry !== '' && path.isAbsolute(entry) && !inside(entry)).join(path.delimiter),
    HOME: home,
    TMPDIR: temp,
    PWD: manifest.dir,
    AGENT_RUN_ID: manifest.runId,
    AGENT_SEED: String(manifest.seed),
  };
}

/**
 * Runs one arm with a child process as the agent: prepare, agent command, finalize.
 * The agent command starts in the work directory with the small environment of
 * `agentEnvironment`. Its log goes to the leak scan. With `dryRun`, the function returns
 * the plan and creates nothing.
 */
export async function runArm(options: RunArmOptions): Promise<RunArmResult> {
  const plan = planRun(options);
  if (options.dryRun === true) return { plan, row: null };
  if (plan.agentCommand === null || plan.problems.length > 0) {
    throw new Error(`the run ${plan.runId} cannot start: ${plan.problems.join('; ')}`);
  }
  const manifest = prepareRun({ ...options, runId: plan.runId });
  const agent = await runCommand(plan.agentCommand, {
    cwd: manifest.dir,
    timeoutMs: plan.agentTimeoutMs,
    env: agentEnvironment(manifest),
    inheritEnv: false,
  });
  const log = path.join(options.bankRoot, BANK_RUNS_DIR, `${manifest.runId}.agent.log`);
  fs.writeFileSync(log, `exit ${agent.exitCode}\n--- stdout\n${agent.stdout}\n--- stderr\n${agent.stderr}\n`);
  const agentStatus: AgentStatus = agent.timedOut ? 'timeout' : agent.exitCode === 0 ? 'completed' : 'error';
  const cause = agent.spawnError ?? (agent.timedOut ? 'the agent command ran into its time limit' : `the agent command gave the exit code ${agent.exitCode}`);
  const row = await finalizeRun({
    bankRoot: options.bankRoot,
    runId: manifest.runId,
    agentStatus,
    wallMs: agent.durationMs,
    transcripts: [log, ...(options.transcripts ?? [])],
    ...(agentStatus === 'completed' ? {} : { note: `Run status ${agentStatus}: ${cause}.` }),
  });
  return { plan, row };
}

/** The text that the command line prints for `--help` and for a wrong call. */
const USAGE = [
  'Usage:',
  '  run-arm     --item <family/item> --arm A0 --seed <n> --bank <dir> --subject <id> [--variant <id>] [--dry-run] -- <agent command ...>',
  '  prepare-run --item <family/item> --arm A0 --seed <n> --bank <dir> --subject <id> [--variant <id>] [--expect-model <model id>]',
  '  finalize-run --bank <dir> --run-id <id> [--agent-status completed|error|timeout] [--tokens <n>] [--wall-ms <n>]',
  '               [--transcript <file>]...   (the leak scan reads each transcript; a path of the repository makes the row void)',
  '               [--expect-model <model id>]  (it must fit the model of the run record, and it can only narrow the check)',
  'Options of run-arm and prepare-run: --run-id <id>, --runs-root <dir>, --agent-timeout-ms <n>,',
  '  --corpus-version <v> --graders-version <v> --scorer-version <v> (a new bank needs the three).',
  '--subject <id> names the model family of the agent, as a lower-case identifier. The run record and the row hold it, and the run id does not.',
  'The run record stores the model of the subject: fable, sonnet, opus and haiku have one. Another subject needs --expect-model at prepare-run.',
  'finalize-run always compares that model with the model ids of the transcripts. A wrong model and a run that names no model give a void row.',
  '--variant <id> gives the agent the documents of that seeded variant in place of the artifact. The row holds the id.',
  'The agent command has no default. It starts in the work directory, so give absolute paths.',
].join('\n');

/** The flags of the three commands. */
const FLAGS = {
  item: { type: 'string' },
  arm: { type: 'string' },
  seed: { type: 'string' },
  bank: { type: 'string' },
  'run-id': { type: 'string' },
  'runs-root': { type: 'string' },
  subject: { type: 'string' },
  variant: { type: 'string' },
  'expect-model': { type: 'string' },
  'agent-timeout-ms': { type: 'string' },
  'agent-status': { type: 'string' },
  tokens: { type: 'string' },
  'wall-ms': { type: 'string' },
  'corpus-version': { type: 'string' },
  'graders-version': { type: 'string' },
  'scorer-version': { type: 'string' },
  'dry-run': { type: 'boolean' },
  transcript: { type: 'string', multiple: true },
  help: { type: 'boolean' },
} as const;

/** The parsed flags of one call. */
type Flags = ReturnType<typeof parseArgs<{ options: typeof FLAGS }>>['values'];

/** Returns a flag that the command needs, or throws. */
function required(flags: Flags, name: 'item' | 'arm' | 'seed' | 'bank' | 'run-id' | 'subject'): string {
  const value = flags[name];
  if (value === undefined || value === '') throw new Error(`--${name} is missing`);
  return value;
}

/** Returns a flag as a whole number that is not negative, or undefined when the flag is absent. */
function wholeNumber(flags: Flags, name: 'seed' | 'agent-timeout-ms' | 'tokens' | 'wall-ms'): number | undefined {
  const value = flags[name];
  if (value === undefined) return undefined;
  if (!/^\d+$/.test(value)) throw new Error(`--${name} must be a whole number`);
  return Number(value);
}

/** Returns the directory of an item from a path or from `<family>/<item>` in the corpus. */
function resolveItemDir(item: string): string {
  if (fs.existsSync(path.join(item, ITEM_MANIFEST))) return path.resolve(item);
  return path.join(CORPUS_ROOT, item);
}

/** Returns the run request that the flags state. The command line always asks for a subject, so a new row names one. */
function requestOf(flags: Flags): RunRequest {
  const stamps = { corpus: flags['corpus-version'], graders: flags['graders-version'], scorer: flags['scorer-version'] };
  const given = Object.values(stamps).filter((value) => value !== undefined).length;
  if (given !== 0 && given !== 3) throw new Error('give the three version stamps, or none');
  const runId = flags['run-id'];
  const runsRoot = flags['runs-root'];
  const variant = flags.variant;
  if (variant === '') throw new Error('--variant is empty');
  const expectModel = flags['expect-model'];
  if (expectModel === '') throw new Error('--expect-model is empty');
  return {
    itemDir: resolveItemDir(required(flags, 'item')),
    arm: ArmSchema.parse(required(flags, 'arm')),
    seed: wholeNumber(flags, 'seed') ?? 0,
    bankRoot: required(flags, 'bank'),
    subject: required(flags, 'subject'),
    ...(variant === undefined ? {} : { variant }),
    ...(expectModel === undefined ? {} : { expectModel }),
    ...(given === 3 ? { versions: VersionStampsSchema.parse(stamps) } : {}),
    ...(runId === undefined ? {} : { runId }),
    ...(runsRoot === undefined ? {} : { runsRoot }),
  };
}

/** Runs one command of the command line and returns the document that it prints. */
async function runCliCommand(command: string | undefined, flags: Flags, agentCommand: readonly string[]): Promise<unknown> {
  if (command === 'prepare-run') {
    const manifest = prepareRun(requestOf(flags));
    const { runId, arm, dir, ci, ciCommand } = manifest;
    return { runId, arm, subject: subjectOf(manifest), variant: manifest.variant ?? null, expectModel: manifest.expectModel ?? null, dir, ci, ciCommand };
  }
  if (command === 'finalize-run') {
    const tokens = wholeNumber(flags, 'tokens');
    const wallMs = wholeNumber(flags, 'wall-ms');
    const status = flags['agent-status'];
    const expectModel = flags['expect-model'];
    if (expectModel === '') throw new Error('--expect-model is empty');
    return finalizeRun({
      ...(expectModel === undefined ? {} : { expectModel }),
      bankRoot: required(flags, 'bank'),
      runId: required(flags, 'run-id'),
      ...(status === undefined ? {} : { agentStatus: AgentStatusSchema.parse(status) }),
      ...(tokens === undefined ? {} : { tokens }),
      ...(wallMs === undefined ? {} : { wallMs }),
      ...(flags.transcript === undefined ? {} : { transcripts: flags.transcript }),
    });
  }
  if (command === 'run-arm') {
    const agentTimeoutMs = wholeNumber(flags, 'agent-timeout-ms');
    const result = await runArm({
      ...requestOf(flags),
      agentCommand,
      dryRun: flags['dry-run'] === true,
      ...(agentTimeoutMs === undefined ? {} : { agentTimeoutMs }),
    });
    return flags['dry-run'] === true ? { dryRun: true, plan: result.plan } : result.row;
  }
  throw new Error(`unknown command ${command ?? '(none)'}`);
}

/**
 * The command line of the runner: `run-arm`, `prepare-run` and `finalize-run`. It prints
 * one JSON document. The arguments after the command are the flags, and the arguments
 * after `--` are the agent command. Returns the exit code.
 */
export async function runArmCli(argv: readonly string[], streams: CliStreams = { out: console.log, err: console.error }): Promise<number> {
  try {
    const [command, ...rest] = argv;
    const { values, positionals } = parseArgs({ args: rest, options: FLAGS, allowPositionals: true });
    if (values.help === true || command === undefined || command === '--help') {
      streams.out(USAGE);
      return command === undefined ? 2 : 0;
    }
    streams.out(JSON.stringify(await runCliCommand(command, values, positionals), null, 2));
    return 0;
  } catch (error) {
    streams.err(error instanceof Error ? error.message : String(error));
    streams.err(USAGE);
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
  process.exitCode = await runArmCli(process.argv.slice(2));
}
