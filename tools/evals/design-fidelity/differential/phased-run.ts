/**
 * The end of a phased run: the steps between the last phase agent and `finalizeRun`, with no model.
 *
 * It removes the answer files and directories of the operator from the work directory. It reads the transcripts of each
 * phase into one extract. A file write in a phase that must write nothing adds a leak line to the
 * extract, so `finalizeRun` makes the row void. A scan for the secrets of the key gives review flags.
 */
import fs from 'node:fs';
import path from 'node:path';

import { REPO_ROOT } from '../materialize.js';
import { finalizeRun, readRunManifest } from '../run-arm.js';
import { findRunTranscripts, reportRun, type ExtractLine, type RunTranscriptReport } from '../transcripts.js';
import { leaksOf } from './operator.js';

/** The tools that write a file by a path field. */
const WRITE_TOOLS: ReadonlySet<string> = new Set(['Write', 'Edit', 'MultiEdit', 'NotebookEdit']);

/** The shell words that change a file. A command with one of them in a quiet phase is a write. */
const WRITE_COMMAND = /(^|[\s;&|(])(>|>>|tee|sed\s+-i|mv|cp|rm|mkdir|touch|npm\s+(install|i)|git\s+(apply|checkout))(\s|$)/;

/** What `finalizePhasedRun` needs. */
export interface PhasedRunOptions {
  readonly bankRoot: string;
  readonly runId: string;
  readonly transcriptRoot: string;
  readonly outDir: string;
  /** The files and directories of the work directory that the harness wrote and removes before the capture. */
  readonly remove: readonly string[];
  /** The phases in which the agent writes no file. */
  readonly quietPhases: readonly string[];
  /** The secrets to scan for. A hit is a review flag. */
  readonly secrets: readonly string[];
}

/** The result of `finalizePhasedRun`. */
export interface PhasedRunResult {
  readonly runId: string;
  readonly runStatus: string;
  readonly phases: readonly { readonly phase: string; readonly tokens: number; readonly firstAction: number; readonly lastAction: number }[];
  readonly tokens: number;
  readonly wallMs: number;
  readonly quietWrites: readonly string[];
  readonly secretHits: readonly string[];
  readonly flags: number;
  readonly note: string | null;
}

/** Returns the text of a call input for the write rule: the command of a shell call, or nothing. */
function commandOf(input: unknown): string {
  if (typeof input !== 'object' || input === null) return '';
  const command = (input as { readonly command?: unknown }).command;
  return typeof command === 'string' ? command : '';
}

/** Returns each write of a quiet phase as text. */
export function quietWrites(lines: readonly ExtractLine[], phases: readonly { readonly phase: string; readonly firstAction: number; readonly lastAction: number }[], quiet: readonly string[]): string[] {
  const found: string[] = [];
  for (const phase of phases.filter((entry) => quiet.includes(entry.phase))) {
    for (const line of lines) {
      if (line.kind !== 'call' || line.n < phase.firstAction || line.n > phase.lastAction) continue;
      if (WRITE_TOOLS.has(line.tool)) found.push(`${phase.phase}: action ${String(line.n)} uses ${line.tool}`);
      else if (line.tool === 'Bash' && WRITE_COMMAND.test(commandOf(line.input))) found.push(`${phase.phase}: action ${String(line.n)} runs ${commandOf(line.input).slice(0, 120)}`);
    }
  }
  return found;
}

/** Returns the cost line of a phased run, with the fields of a line of the transcript command. */
export function costLineOf(report: RunTranscriptReport, phases: PhasedRunResult['phases']): Record<string, unknown> {
  return {
    runId: report.runId,
    transcript: report.subject === null ? null : path.basename(report.subject.file),
    models: report.subject?.models ?? [],
    runModels: report.models,
    ...(report.subject?.cost ?? {}),
    actions: report.actions,
    interruptedAttempts: report.interrupted.map((attempt) => ({ transcript: path.basename(attempt.file), models: attempt.models, ...attempt.cost })),
    otherAttempts: report.others.length,
    leaks: report.flags.filter((flag) => flag.severity === 'leak').length,
    reviews: report.flags.filter((flag) => flag.severity === 'review').length,
    notes: report.notes,
    phases,
  };
}

/** Ends one phased run and writes its row. */
export async function finalizePhasedRun(options: PhasedRunOptions): Promise<PhasedRunResult> {
  const manifest = readRunManifest(options.bankRoot, options.runId);
  for (const name of options.remove) {
    const file = path.join(manifest.dir, name);
    if (path.dirname(file) !== manifest.dir) throw new Error(`the file ${name} is not at the top of the work directory`);
    if (fs.existsSync(file)) fs.rmSync(file, { recursive: true, force: true });
  }
  const files = findRunTranscripts(options.transcriptRoot).get(options.runId) ?? [];
  const { report } = reportRun({ runId: options.runId, files, runDir: manifest.dir, outDir: options.outDir });
  const phases = (report.phases ?? []).map((entry) => ({ phase: entry.phase, tokens: entry.attempt.cost.tokens, firstAction: entry.firstAction, lastAction: entry.lastAction }));
  let writes: string[] = [];
  let hits: string[] = [];
  if (report.extract !== null) {
    const lines = fs
      .readFileSync(report.extract, 'utf8')
      .split('\n')
      .filter((line) => line.trim() !== '')
      .map((line) => JSON.parse(line) as ExtractLine);
    writes = quietWrites(lines, phases, options.quietPhases);
    hits = lines.flatMap((line) => (line.kind === 'call' || line.kind === 'result' ? leaksOf(JSON.stringify(line), options.secrets).map((word) => `action ${String(line.n)}: ${word}`) : []));
    if (writes.length > 0) {
      const leakLines = writes.map((reason) => JSON.stringify({ n: 0, kind: 'leak', reason: `a file write in a phase that writes nothing: ${reason}`, repository: REPO_ROOT }));
      fs.appendFileSync(report.extract, `${leakLines.join('\n')}\n`);
    }
  }
  const ended = report.subject !== null && report.subject.ending === 'final-reply';
  const note = writes.length > 0 ? `void: ${writes.join('; ')}` : ended ? null : report.notes.join(' ');
  const row = await finalizeRun({
    bankRoot: options.bankRoot,
    runId: options.runId,
    agentStatus: ended ? 'completed' : 'error',
    ...(report.subject === null ? {} : { tokens: report.subject.cost.tokens, wallMs: report.subject.cost.wallMs }),
    ...(note === null ? {} : { note }),
    transcripts: report.extract === null ? [] : [report.extract],
  });
  const cost = report.subject?.cost;
  fs.appendFileSync(
    path.join(options.bankRoot, 'run-costs.jsonl'),
    `${JSON.stringify(costLineOf(report, phases))}\n`,
  );
  return {
    runId: options.runId,
    runStatus: row.runStatus,
    phases,
    tokens: cost?.tokens ?? 0,
    wallMs: cost?.wallMs ?? 0,
    quietWrites: writes,
    secretHits: hits,
    flags: report.flags.length,
    note,
  };
}
