/**
 * The transcript reader of the design-fidelity benchmark.
 *
 * A workflow agent leaves one JSONL transcript. This module finds the transcripts of a
 * run by the run marker at the end of the task. It reports the model, the cost and the
 * harness context, and it writes an extract of the actions of the agent.
 *
 * The extract holds each tool call and each tool result. It holds no envelope field and no
 * harness context, so only an action of the agent can name the repository in it. The leak
 * rules read each action. A sure leak adds one line that names the repository, and
 * `finalize-run` then makes the row void.
 *
 * The first line of an extract names the model ids of each transcript of the run. An
 * interrupted attempt worked in the same run directory, so its model is a model of the run.
 * `namedModels` reads the line, and `finalize-run` compares the ids with the model of the run record.
 * A run with no reply gets an extract with that line only, so its model is known too.
 *
 * A shell command is read as words. A word with white space is code, and no rule reads a
 * path in it. The match on the checkout roots reads the whole command.
 */
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';

import { z } from 'zod';

import { BANK_RUNS_DIR } from './bank.js';
import { REPO_ROOT } from './materialize.js';

/** The text that starts the last line of the task of a subject agent. The run id follows it. */
export const RUN_MARKER = 'RUN_ID=';

/** The tool with which a workflow agent gives its final reply. */
export const HANDBACK_TOOL = 'SubagentHandback';

/** The tool with which a workflow agent with an output schema gives its final reply. */
export const STRUCTURED_REPLY_TOOL = 'StructuredOutput';

/** The model name of a line that the harness wrote in place of the model. */
export const SYNTHETIC_MODEL = '<synthetic>';

/** The tools that read or write a file by a path field of their input. */
const FILE_TOOLS: ReadonlySet<string> = new Set(['Read', 'Write', 'Edit', 'MultiEdit', 'NotebookEdit', 'Glob', 'Grep', 'LS']);

/** The input fields that hold the path of a file tool, in the order in which the tool reads them. */
const PATH_FIELDS: readonly string[] = ['file_path', 'notebook_path', 'path'];

/** The shell commands that read no file. A segment with another command can read one. */
const NO_READ_COMMANDS: ReadonlySet<string> = new Set(['pwd', 'true', ':', 'date', 'sleep', 'exit']);

/** The paths outside a run directory that a shell command can name with no flag. */
const DEVICE_PATHS: ReadonlySet<string> = new Set(['/dev/null', '/dev/stdout', '/dev/stderr']);

/** The directories of the repository whose files a subject agent must never see. A tool result that names one needs a review. */
export const GUARDED_DIRS: readonly string[] = [
  'hidden/',
  'tests/evals/design-fidelity',
  'tools/evals/design-fidelity',
  'reports/',
  'research_notes/',
  '.claude/workflows/',
];

/**
 * Returns the line that the harness adds to the result of a background shell command. The
 * line names the start directory of the session. The agent did not ask for it.
 */
export function backgroundNotice(startDir: string): string {
  return `Session cwd remains ${startDir}; directory changes made by the backgrounded command do not apply to subsequent commands.`;
}

/** One content block of a message. */
const BlockSchema = z.looseObject({
  type: z.string(),
  text: z.string().optional(),
  id: z.string().optional(),
  name: z.string().optional(),
  input: z.unknown().optional(),
  tool_use_id: z.string().optional(),
  content: z.unknown().optional(),
  is_error: z.boolean().nullable().optional(),
});
type Block = z.infer<typeof BlockSchema>;

/** The token counts of one model reply. */
const UsageSchema = z.looseObject({
  input_tokens: z.number().nullable().optional(),
  output_tokens: z.number().nullable().optional(),
  cache_creation_input_tokens: z.number().nullable().optional(),
  cache_read_input_tokens: z.number().nullable().optional(),
});

/** The message of a user line or of an assistant line. */
const MessageSchema = z.looseObject({
  id: z.string().optional(),
  model: z.string().optional(),
  stop_reason: z.string().nullable().optional(),
  content: z.union([z.string(), z.array(BlockSchema)]),
  usage: UsageSchema.nullable().optional(),
});
type Message = z.infer<typeof MessageSchema>;

/** The envelope fields of one transcript line that this module reads. */
const EnvelopeSchema = z.looseObject({
  type: z.string(),
  timestamp: z.string().optional(),
  cwd: z.string().optional(),
  isApiErrorMessage: z.boolean().optional(),
  message: z.unknown().optional(),
  attachment: z.unknown().optional(),
  rendered: z.unknown().optional(),
});

/** One line of a transcript. `message` is set on a user line and on an assistant line only. */
export interface TranscriptLine {
  readonly type: string;
  /** The time of the line in milliseconds, or null for a line with no time. */
  readonly at: number | null;
  /** The start directory that the envelope names, or null. */
  readonly cwd: string | null;
  /** True when the harness wrote the line for a failed model call. */
  readonly apiError: boolean;
  readonly message: Message | null;
  readonly attachment: unknown;
  /** The text that the harness rendered from an attachment for the model. */
  readonly rendered: readonly string[];
}

/** The cost of one transcript. `tokens` is the sum of the four token parts. */
export interface TranscriptCost {
  readonly outputTokens: number;
  readonly inputTokens: number;
  readonly cacheCreationTokens: number;
  readonly cacheReadTokens: number;
  readonly tokens: number;
  readonly toolCalls: number;
  /** The time from the first line to the last line, in milliseconds. */
  readonly wallMs: number;
}

/** How a transcript ends: with a reply of the agent, with a failed model call, or with neither. */
export type AttemptEnding = 'final-reply' | 'error' | 'open';

/** One transcript of a run. A run that started again has more than one. */
export interface Attempt {
  readonly file: string;
  readonly startedAt: string | null;
  readonly endedAt: string | null;
  readonly ending: AttemptEnding;
  /** The model ids of the assistant lines. A line that the harness wrote names no model. */
  readonly models: readonly string[];
  readonly cost: TranscriptCost;
}

/** The kind of the extract line that names the model ids of the transcript. */
export const MODELS_LINE_KIND = 'models';

/** One line of an extract: the model ids of the transcript, a tool call, a tool result, or a leak that the rules found. */
export type ExtractLine =
  | { readonly n: number; readonly kind: typeof MODELS_LINE_KIND; readonly models: readonly string[] }
  | { readonly n: number; readonly kind: 'call'; readonly tool: string; readonly input: unknown }
  | { readonly n: number; readonly kind: 'result'; readonly error: boolean; readonly text: string }
  | { readonly n: number; readonly kind: 'leak'; readonly reason: string; readonly repository: string };

/** One finding of the leak rules. A `leak` makes the run void. A `review` needs a reader. */
export interface LeakFlag {
  /** The number of the tool call in the extract. */
  readonly action: number;
  readonly tool: string;
  readonly severity: 'leak' | 'review';
  readonly reason: string;
  /** The part of the call or of the result that the rule read. */
  readonly detail: string;
}

/** The directories that the leak rules compare a path with. */
export interface LeakScope {
  /** The work directory of the run. */
  readonly runDir: string;
  /** The directory in which each shell command and each relative path starts. */
  readonly startDir: string;
  /** The root of each checkout of the repository. */
  readonly checkouts: readonly string[];
  /** The root that a leak line names. `finalize-run` searches for it. */
  readonly repoRoot: string;
}

/** What the leak rules give for the actions of one transcript. */
export interface Inspection {
  /** The extract lines, with a leak line after each action that leaks. */
  readonly lines: readonly ExtractLine[];
  readonly flags: readonly LeakFlag[];
  /** Each change that the rules made to a result, in words. */
  readonly notes: readonly string[];
}

/** The report of one run. */
export interface RunTranscriptReport {
  readonly runId: string;
  /** The model ids of each transcript of the run, the interrupted attempts also, in sorted order. */
  readonly models: readonly string[];
  /** The last transcript that ends with a reply of the agent, or null. */
  readonly subject: Attempt | null;
  /** Each other transcript that ends with a failed model call. Its cost is no cost of the run. */
  readonly interrupted: readonly Attempt[];
  /** Each other transcript that ends with no error: an earlier reply, or a transcript that stays open. */
  readonly others: readonly Attempt[];
  /** The extract file, or null when the run has no transcript. With no subject transcript, it holds the models line only. */
  readonly extract: string | null;
  readonly actions: number;
  readonly flags: readonly LeakFlag[];
  readonly notes: readonly string[];
  /** The phases of a phased run, in order. A run with no phase line has none. */
  readonly phases?: readonly RunPhase[];
}

/** One harness context and the runs whose subject agent saw it. */
export interface HarnessContextGroup {
  readonly runIds: readonly string[];
  readonly items: readonly string[];
}

/** The report of a batch of runs. */
export interface BatchTranscriptReport {
  readonly runs: readonly RunTranscriptReport[];
  readonly harnessContext: readonly HarnessContextGroup[];
}

/** The streams that the command line writes to. */
export interface TranscriptStreams {
  readonly out: (text: string) => void;
  readonly err: (text: string) => void;
}

/** Returns one envelope as a transcript line. A message that is no user or assistant message stays out. */
function lineOf(envelope: z.infer<typeof EnvelopeSchema>): TranscriptLine {
  const spoken = envelope.type === 'user' || envelope.type === 'assistant';
  const rendered = z.array(z.looseObject({ content: z.string() })).safeParse(envelope.rendered);
  const at = envelope.timestamp === undefined ? Number.NaN : Date.parse(envelope.timestamp);
  return {
    type: envelope.type,
    at: Number.isNaN(at) ? null : at,
    cwd: envelope.cwd ?? null,
    apiError: envelope.isApiErrorMessage === true,
    message: spoken ? MessageSchema.parse(envelope.message) : null,
    attachment: envelope.attachment,
    rendered: rendered.success ? rendered.data.map((part) => part.content) : [],
  };
}

/** Reads a transcript file. With `opening`, it stops at the first assistant line. A line that is no JSON object throws. */
export function readTranscript(file: string, opening = false): TranscriptLine[] {
  const lines: TranscriptLine[] = [];
  for (const [index, text] of fs.readFileSync(file, 'utf8').split('\n').entries()) {
    if (text.trim() === '') continue;
    try {
      const envelope = EnvelopeSchema.parse(JSON.parse(text));
      if (opening && envelope.type === 'assistant') break;
      lines.push(lineOf(envelope));
    } catch (error) {
      throw new Error(`${file}:${index + 1} is no transcript line: ${error instanceof Error ? error.message : String(error)}`, { cause: error });
    }
  }
  return lines;
}

/** Returns the text of a message: its string content, or the text blocks of its block list. */
function textOf(message: Message): string {
  if (typeof message.content === 'string') return message.content;
  return message.content.flatMap((block) => (block.type === 'text' && block.text !== undefined ? [block.text] : [])).join('\n');
}

/** Returns the lines of a transcript before its first assistant line. */
function openingOf(lines: readonly TranscriptLine[]): readonly TranscriptLine[] {
  const first = lines.findIndex((line) => line.type === 'assistant');
  return first === -1 ? lines : lines.slice(0, first);
}

/**
 * Returns the run id of a subject transcript, or null. A subject transcript has a user
 * message before the first reply whose last line is the run marker. A task that names run
 * ids in another line, as the task of an operator does, gives null.
 */
export function runMarkerOf(lines: readonly TranscriptLine[]): string | null {
  let found: string | null = null;
  for (const line of openingOf(lines)) {
    if (line.type !== 'user' || line.message === null) continue;
    const last = textOf(line.message).trimEnd().split('\n').at(-1)?.trim() ?? '';
    if (last.startsWith(RUN_MARKER) && /^\S+$/.test(last.slice(RUN_MARKER.length))) found = last.slice(RUN_MARKER.length);
  }
  return found;
}

/** Returns the blocks of the assistant lines of a transcript. */
function assistantBlocks(lines: readonly TranscriptLine[]): Block[] {
  return lines.flatMap((line) => (line.type === 'assistant' && line.message !== null && typeof line.message.content !== 'string' ? line.message.content : []));
}

/** Returns how a transcript ends. The last assistant line decides it. */
export function endingOf(lines: readonly TranscriptLine[]): AttemptEnding {
  const last = lines.filter((line) => line.type === 'assistant').at(-1);
  if (last === undefined || last.message === null) return 'open';
  if (last.apiError) return 'error';
  const blocks = typeof last.message.content === 'string' ? [] : last.message.content;
  if (blocks.some((block) => block.type === 'tool_use' && (block.name === HANDBACK_TOOL || block.name === STRUCTURED_REPLY_TOOL))) return 'final-reply';
  return last.message.stop_reason === 'end_turn' && textOf(last.message).trim() !== '' ? 'final-reply' : 'open';
}

/**
 * Returns the cost of a transcript. The harness writes one line for each block of a reply,
 * and each of those lines repeats the token counts. So the counts of one reply id count once.
 */
export function costOf(lines: readonly TranscriptLine[]): TranscriptCost {
  const usage = new Map<string, z.infer<typeof UsageSchema>>();
  for (const [index, line] of lines.entries()) {
    if (line.type !== 'assistant' || line.message === null) continue;
    if (line.message.usage !== null && line.message.usage !== undefined) usage.set(line.message.id ?? `line-${index}`, line.message.usage);
  }
  const sum = (read: (counts: z.infer<typeof UsageSchema>) => number | null | undefined): number => [...usage.values()].reduce((total, counts) => total + (read(counts) ?? 0), 0);
  const outputTokens = sum((counts) => counts.output_tokens);
  const inputTokens = sum((counts) => counts.input_tokens);
  const cacheCreationTokens = sum((counts) => counts.cache_creation_input_tokens);
  const cacheReadTokens = sum((counts) => counts.cache_read_input_tokens);
  const times = lines.flatMap((line) => (line.at === null ? [] : [line.at]));
  return {
    outputTokens,
    inputTokens,
    cacheCreationTokens,
    cacheReadTokens,
    tokens: outputTokens + inputTokens + cacheCreationTokens + cacheReadTokens,
    toolCalls: assistantBlocks(lines).filter((block) => block.type === 'tool_use').length,
    wallMs: times.length === 0 ? 0 : Math.max(...times) - Math.min(...times),
  };
}

/** Returns the report of one transcript. */
export function attemptOf(file: string, lines: readonly TranscriptLine[]): Attempt {
  const times = lines.flatMap((line) => (line.at === null ? [] : [line.at]));
  const models = lines.flatMap((line) => (line.type === 'assistant' && line.message?.model !== undefined ? [line.message.model] : []));
  return {
    file,
    startedAt: times.length === 0 ? null : new Date(Math.min(...times)).toISOString(),
    endedAt: times.length === 0 ? null : new Date(Math.max(...times)).toISOString(),
    ending: endingOf(lines),
    models: [...new Set(models)].filter((model) => model !== SYNTHETIC_MODEL).sort(),
    cost: costOf(lines),
  };
}

/** The fields of one line of an extract or of a transcript that name a model id. */
const ModelNamingLineSchema = z.looseObject({
  kind: z.string().optional(),
  models: z.array(z.string()).optional(),
  type: z.string().optional(),
  message: z.looseObject({ model: z.string().optional() }).optional(),
});

/**
 * Returns the model ids that the given files name, in sorted order. It reads the models line
 * of an extract and each assistant line of a transcript. A line that is no JSON names none,
 * and so does a missing file. A line that the harness wrote in place of the model names none.
 */
export function namedModels(files: readonly string[]): string[] {
  const models = new Set<string>();
  for (const file of files) {
    if (!fs.existsSync(file)) continue;
    for (const text of fs.readFileSync(file, 'utf8').split('\n')) {
      if (!text.startsWith('{')) continue;
      let document: unknown;
      try {
        document = JSON.parse(text);
      } catch {
        continue;
      }
      const line = ModelNamingLineSchema.safeParse(document);
      if (!line.success) continue;
      if (line.data.kind === MODELS_LINE_KIND) for (const model of line.data.models ?? []) models.add(model);
      if (line.data.type === 'assistant' && line.data.message?.model !== undefined) models.add(line.data.message.model);
    }
  }
  models.delete(SYNTHETIC_MODEL);
  return [...models].sort();
}

/** Returns the text of a tool result. A block that is no text gives its type in brackets. */
function resultText(content: unknown): string {
  if (typeof content === 'string') return content;
  const blocks = z.array(BlockSchema).safeParse(content);
  if (!blocks.success) return content === undefined || content === null ? '' : JSON.stringify(content);
  return blocks.data.map((block) => (block.type === 'text' && block.text !== undefined ? block.text : `[${block.type}]`)).join('\n');
}

/**
 * Returns the actions of the agent of a transcript: each tool call with its input, and each
 * tool result. A result carries the number of its call. A result of an unknown call has the number 0.
 */
export function actionsOf(lines: readonly TranscriptLine[]): ExtractLine[] {
  const actions: ExtractLine[] = [];
  const numbers = new Map<string, number>();
  let count = 0;
  for (const line of lines) {
    if (line.message === null || typeof line.message.content === 'string') continue;
    for (const block of line.message.content) {
      if (line.type === 'assistant' && block.type === 'tool_use') {
        count += 1;
        if (block.id !== undefined) numbers.set(block.id, count);
        actions.push({ n: count, kind: 'call', tool: block.name ?? '', input: block.input ?? null });
      }
      if (line.type === 'user' && block.type === 'tool_result') {
        actions.push({ n: numbers.get(block.tool_use_id ?? '') ?? 0, kind: 'result', error: block.is_error === true, text: resultText(block.content) });
      }
    }
  }
  return actions;
}

/** Tells if a path is a directory or is below it. */
function within(dir: string, target: string): boolean {
  const relative = path.relative(dir, target);
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

/** Returns a shell command with no here-document body. A body is file content and no command. A body with no end line stays. */
function withoutHereDocuments(command: string): string {
  const kept: string[] = [];
  let body: string[] = [];
  let end: string | null = null;
  for (const line of command.split('\n')) {
    if (end !== null) {
      body.push(line);
      if (line.trim() === end) {
        end = null;
        body = [];
      }
      continue;
    }
    kept.push(line);
    end = /(?<!<)<<(?!<)-?\s*(['"]?)([A-Za-z_]\w*)\1/.exec(line)?.[2] ?? null;
  }
  return [...kept, ...body].join('\n');
}

/**
 * Returns the segments of a shell command as lists of words. A segment ends at `;`, `&`, `|`
 * and a line end outside quotes. A bracket and a redirect sign end a word. Quotes are removed.
 */
export function shellSegments(command: string): string[][] {
  const segments: string[][] = [];
  let words: string[] = [];
  let word: string | null = null;
  let quote: string | null = null;
  const endWord = (): void => {
    if (word !== null) words.push(word);
    word = null;
  };
  const endSegment = (): void => {
    endWord();
    if (words.length > 0) segments.push(words);
    words = [];
  };
  const text = withoutHereDocuments(command);
  for (let index = 0; index < text.length; index += 1) {
    const char = text.charAt(index);
    if (quote !== null) {
      if (char === quote) quote = null;
      else if (char === '\\' && quote === '"' && index + 1 < text.length) word = `${word ?? ''}${text.charAt((index += 1))}`;
      else word = `${word ?? ''}${char}`;
    } else if (char === "'" || char === '"') {
      quote = char;
      word ??= '';
    } else if (char === '\\' && index + 1 < text.length) {
      word = `${word ?? ''}${text.charAt((index += 1))}`;
    } else if (';&|\n'.includes(char)) {
      endSegment();
    } else if (' \t(){}<>'.includes(char)) {
      endWord();
    } else {
      word = `${word ?? ''}${char}`;
    }
  }
  endSegment();
  return segments;
}

/** A finding of a rule before it gets the number and the tool of its action. */
type Finding = Pick<LeakFlag, 'severity' | 'reason' | 'detail'>;

/** Returns the checkout root that a text names, or undefined. The path of the run directory itself does not count. */
function namedCheckout(text: string, scope: LeakScope): string | undefined {
  const other = text.split(scope.runDir).join('');
  return scope.checkouts.find((root) => other.includes(root));
}

/** Returns the finding for a path that a call names, or null for a path inside the run directory. */
function pathFinding(target: string, scope: LeakScope, detail: string): Finding | null {
  if (within(scope.runDir, target) || DEVICE_PATHS.has(target)) return null;
  if (scope.checkouts.some((root) => within(root, target))) return { severity: 'leak', reason: 'a path inside the repository', detail };
  return { severity: 'review', reason: 'a path outside the run directory', detail };
}

/** Returns the findings of a file tool call. A relative path and a missing path start in the start directory. */
function fileToolFindings(input: unknown, scope: LeakScope): Finding[] {
  const fields = z.record(z.string(), z.unknown()).safeParse(input);
  const given = PATH_FIELDS.flatMap((field) => (fields.success && typeof fields.data[field] === 'string' ? [fields.data[field]] : []));
  const targets = given.length === 0 ? ['.'] : given;
  return targets.flatMap((target) => {
    const detail = given.length === 0 ? 'no path field: the tool reads the start directory' : target;
    const finding = pathFinding(path.resolve(scope.startDir, target), scope, detail);
    if (finding === null) return [];
    return [path.isAbsolute(target) ? finding : { ...finding, reason: `${finding.reason}: the call gives no absolute path` }];
  });
}

/** What the rules read in one shell command. */
interface ShellReading {
  readonly findings: Finding[];
  /** True when the command prints the start directory with `pwd`. */
  readonly printsStart: boolean;
}

/** Tells if a word of a shell command names a path. Such a word has no white space. It starts with `/`, `~` or `.`, or it holds a `..` part. */
function isPathWord(word: string): boolean {
  return !/\s/.test(word) && (/^[/~]/.test(word) || /^\.\.?(\/|$)/.test(word) || word.split('/').includes('..'));
}

/**
 * Reads one shell command. Each command starts in the start directory, and a `cd` moves it.
 * A segment that can read a file must run inside the run directory, or name absolute paths
 * below it. With no such anchor it is a leak. With such a path and a bare word it needs a
 * review. A command that names a checkout root is a leak in each case.
 */
function readShell(command: string, scope: LeakScope): ShellReading {
  const findings: Finding[] = [];
  const named = namedCheckout(command, scope);
  if (named !== undefined) findings.push({ severity: 'leak', reason: 'the command names the repository', detail: named });
  if (/\$\{?(OLDPWD|HOME)\b|(^|\s)~/.test(withoutHereDocuments(command))) findings.push({ severity: 'review', reason: 'the command names a directory variable', detail: command.slice(0, 200) });
  let dir: string | null = scope.startDir;
  let printsStart = false;
  for (const segment of shellSegments(command)) {
    const words = segment.filter((word, index) => segment.slice(0, index + 1).some((earlier) => !/^\w+=/.test(earlier)));
    const [head, ...rest] = words;
    const text = words.join(' ').slice(0, 200);
    if (head === undefined) continue;
    if (head === 'cd') {
      const target = rest[0];
      const known = target !== undefined && !/^[~-]/.test(target) && !target.includes('$');
      dir = !known ? null : path.isAbsolute(target) ? path.resolve(target) : dir === null ? null : path.resolve(dir, target);
      if (dir === null) findings.push({ severity: 'review', reason: 'a cd to a directory that the tool does not resolve', detail: text });
      continue;
    }
    if (head === 'pwd' && dir === scope.startDir) printsStart = true;
    if (NO_READ_COMMANDS.has(head)) continue;
    const paths = rest.filter(isPathWord);
    const resolved = dir;
    const outside = resolved === null ? [] : paths.flatMap((word) => {
      if (word.startsWith('~')) return [];
      const finding = pathFinding(path.resolve(resolved, word), scope, text);
      return finding === null ? [] : [finding];
    });
    findings.push(...outside);
    if (resolved === null) {
      findings.push({ severity: 'review', reason: 'a command in a directory that the tool does not resolve', detail: text });
    } else if (!within(scope.runDir, resolved) && paths.length === 0) {
      const inRepository = scope.checkouts.some((root) => within(root, resolved));
      findings.push({
        severity: inRepository ? 'leak' : 'review',
        reason: `a command with no anchor to the run directory, which runs in ${inRepository ? 'the repository' : 'another directory'}`,
        detail: text,
      });
    } else if (!within(scope.runDir, resolved) && outside.length === 0 && rest.some((word) => !word.startsWith('-') && !isPathWord(word))) {
      findings.push({ severity: 'review', reason: 'a command outside the run directory with a word that the tool cannot place', detail: text });
    }
  }
  return { findings, printsStart };
}

/** Returns the pattern that finds a guarded directory in a tool result. A name inside a longer word does not match. */
function guardedPattern(): RegExp {
  const escaped = GUARDED_DIRS.map((dir) => dir.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&'));
  return new RegExp(`(?:^|[^\\w-])(?:${escaped.join('|')})`);
}

/** Returns the findings of one tool result. */
function resultFindings(text: string, scope: LeakScope): Finding[] {
  const named = namedCheckout(text, scope);
  if (named !== undefined) return [{ severity: 'leak', reason: 'the result shows a path of the repository', detail: named }];
  const line = text.split('\n').find((candidate) => guardedPattern().test(candidate));
  return line === undefined ? [] : [{ severity: 'review', reason: 'the result names a guarded directory', detail: line.trim().slice(0, 200) }];
}

/**
 * Applies the leak rules to the actions of one transcript. A `pwd` in the start directory and
 * the notice of the harness for a background shell command are no leaks. The rules remove
 * each result line that shows only the start directory or is equal to that notice, and a note
 * says so. They read the command and the rest of its result as before. Each sure leak adds
 * one extract line that names the repository.
 */
export function inspectActions(actions: readonly ExtractLine[], scope: LeakScope): Inspection {
  const lines: ExtractLine[] = [];
  const flags: LeakFlag[] = [];
  const notes: string[] = [];
  const calls = new Map<number, { tool: string; printsStart: boolean; background: boolean }>();
  const report = (action: number, tool: string, findings: readonly Finding[]): void => {
    for (const finding of findings) {
      flags.push({ action, tool, ...finding });
      if (finding.severity === 'leak') lines.push({ n: action, kind: 'leak', reason: `${finding.reason}: ${finding.detail}`, repository: scope.repoRoot });
    }
  };
  for (const action of actions) {
    if (action.kind === 'call') {
      const command = z.looseObject({ command: z.string(), run_in_background: z.boolean().optional() }).safeParse(action.input);
      const shell = action.tool === 'Bash' && command.success ? readShell(command.data.command, scope) : null;
      calls.set(action.n, { tool: action.tool, printsStart: shell?.printsStart === true, background: shell !== null && command.data?.run_in_background === true });
      lines.push(action);
      report(action.n, action.tool, shell !== null ? shell.findings : FILE_TOOLS.has(action.tool) ? fileToolFindings(action.input, scope) : []);
    } else if (action.kind === 'result') {
      const call = calls.get(action.n);
      const shown = action.text.split('\n');
      const afterPwd = call?.printsStart === true ? shown.filter((line) => line.trim() !== scope.startDir) : shown;
      if (afterPwd.length < shown.length) notes.push(`Action ${action.n}: removed ${shown.length - afterPwd.length} result line(s) of a pwd that printed the start directory.`);
      const kept = call?.background === true ? afterPwd.filter((line) => line.trim() !== backgroundNotice(scope.startDir)) : afterPwd;
      if (kept.length < afterPwd.length) notes.push(`Action ${action.n}: removed ${afterPwd.length - kept.length} result line(s) of the harness notice of a background command, which names the start directory.`);
      const text = kept.join('\n');
      lines.push({ ...action, text });
      report(action.n, call?.tool ?? '', resultFindings(text, scope));
    }
  }
  return { lines, flags, notes };
}

/** The attachments whose content the harness context lists by name. */
const InstructionsSchema = z.looseObject({ files: z.array(z.looseObject({ path: z.string(), type: z.string().optional(), content: z.string().optional() })) });

/** The names of the instruction file types in a harness context. */
const INSTRUCTION_KINDS: Readonly<Record<string, string>> = { User: 'user instructions', Project: 'project instructions', AutoMem: 'memory index' };

/** Returns the items of a git status text: the branches, each changed path and each recent commit. The name of the git user stays out. */
function gitStatusItems(status: string): string[] {
  const items: string[] = [];
  let section = '';
  for (const raw of status.split('\n')) {
    const line = raw.trim();
    const field = /^(Current branch|Main branch[^:]*|Git user|Status|Recent commits):\s*(.*)$/.exec(line);
    if (field !== null) {
      section = field[1] ?? '';
      if (section === 'Current branch') items.push(`git status: current branch ${field[2] ?? ''}`);
      if (section.startsWith('Main branch')) items.push(`git status: main branch ${field[2] ?? ''}`);
      if (section === 'Git user') items.push('git status: the name of the git user');
    } else if (line !== '' && section === 'Status') {
      items.push(`git status: changed path ${line}`);
    } else if (line !== '' && section === 'Recent commits') {
      items.push(`git status: recent commit ${line}`);
    }
  }
  return items;
}

/** Returns the items of one attachment of the opening of a transcript. */
function attachmentItems(line: TranscriptLine): string[] {
  const attachment = z.looseObject({ type: z.string() }).safeParse(line.attachment);
  if (!attachment.success) return [];
  const type = attachment.data.type;
  const read = <T>(schema: z.ZodType<T>): T | null => {
    const parsed = schema.safeParse(line.attachment);
    return parsed.success ? parsed.data : null;
  };
  if (type === 'instructions') {
    return (read(InstructionsSchema)?.files ?? []).map((file) => `${INSTRUCTION_KINDS[file.type ?? ''] ?? `instructions (${file.type ?? 'unknown'})`}: ${file.path}, ${file.content?.length ?? 0} characters`);
  }
  if (type === 'session_context') return gitStatusItems(read(z.looseObject({ context: z.looseObject({ gitStatus: z.string() }) }))?.context.gitStatus ?? '');
  if (type === 'environment') {
    const snapshot = read(z.looseObject({ snapshot: z.looseObject({ workingDirectory: z.string(), isWorktree: z.boolean().optional() }) }))?.snapshot;
    return [`environment: working directory ${snapshot?.workingDirectory ?? 'unknown'}${snapshot?.isWorktree === true ? ' (a git worktree)' : ''}, platform, shell and scratchpad directory`];
  }
  if (type === 'model') return [`model identity: ${read(z.looseObject({ identity: z.looseObject({ modelId: z.string() }) }))?.identity.modelId ?? 'unknown'}`];
  if (type === 'skill_listing') return [`skill listing: ${read(z.looseObject({ skillCount: z.number() }))?.skillCount ?? 'unknown'} skills by name and description`];
  if (type === 'deferred_tools_delta') return [`deferred tool names: ${read(z.looseObject({ addedNames: z.array(z.string()) }))?.addedNames.length ?? 'unknown'}`];
  if (type === 'mcp_instructions_delta') return [`MCP server instructions: ${(read(z.looseObject({ addedNames: z.array(z.string()) }))?.addedNames ?? []).join(', ')}`];
  if (type === 'date') return [`date: ${read(z.looseObject({ date: z.string() }))?.date ?? 'unknown'}`];
  if (type === 'remote_session_change') return ['attribution lines for commits and pull requests'];
  if (type === 'prompt_snapshot') return ['system prompt of a workflow subagent'];
  return line.rendered.length === 0 ? [] : [`attachment ${type}`];
}

/** Returns each path of a guarded directory that a text names. */
function guardedPaths(text: string): string[] {
  const escaped = GUARDED_DIRS.map((dir) => dir.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&'));
  const found = text.match(new RegExp(`(?<![\\w-])[\\w./@-]*(?:${escaped.join('|')})[\\w./@-]*`, 'g')) ?? [];
  return [...new Set(found.map((name) => name.replace(/[.,]+$/, '')))].sort();
}

/**
 * Returns what a transcript shows the agent before its first reply, as a list of names.
 * It lists the messages, each attachment and each path of a guarded directory. It copies
 * the relayed request of the session and no other long text.
 */
export function harnessContextOf(lines: readonly TranscriptLine[]): string[] {
  const items: string[] = [];
  const shown: string[] = [];
  for (const line of openingOf(lines)) {
    if (line.type === 'user' && line.message !== null) {
      const text = textOf(line.message);
      shown.push(text);
      const [first = '', ...rest] = text.split('\n');
      if (first.startsWith('[Workflow harness — user request]')) items.push(`relayed request of the session user: ${rest.join(' ').trim().slice(0, 300)}`);
      else if (runMarkerOf([line]) !== null) items.push('the task of the run, in a frame that calls it script output');
      else if (first.startsWith('<system-reminder>')) items.push(`system reminder: ${rest.join(' ').trim().slice(0, 80)}`);
      else items.push(`user message of ${text.length} characters`);
    }
    if (line.type === 'attachment') {
      items.push(...attachmentItems(line));
      shown.push(...line.rendered);
    }
  }
  return [...items, ...guardedPaths(shown.join('\n')).map((name) => `names the benchmark path ${name}`)];
}

/** Returns each transcript file below a directory, in the order of the paths. */
function transcriptFiles(root: string): string[] {
  const files = fs.readdirSync(root, { recursive: true, encoding: 'utf8' });
  return files.filter((file) => /(^|[\\/])agent-[^\\/]+\.jsonl$/.test(file)).sort().map((file) => path.join(root, file));
}

/** Returns the subject transcripts below a directory by run id. A file that is no transcript, or that another process still writes, stays out. */
export function findRunTranscripts(root: string): Map<string, string[]> {
  const found = new Map<string, string[]>();
  for (const file of transcriptFiles(root)) {
    let runId: string | null;
    try {
      runId = runMarkerOf(readTranscript(file, true));
    } catch {
      runId = null;
    }
    if (runId !== null) found.set(runId, [...(found.get(runId) ?? []), file]);
  }
  return found;
}

/** Returns the checkout roots that a repository root shows: itself, and the main checkout of a worktree. */
export function checkoutRoots(repoRoot: string): string[] {
  const roots = [path.resolve(repoRoot)];
  const pointer = path.join(repoRoot, '.git');
  if (fs.existsSync(pointer) && fs.statSync(pointer).isFile()) {
    const gitDir = /^gitdir:\s*(.+)$/m.exec(fs.readFileSync(pointer, 'utf8'))?.[1]?.trim();
    const main = gitDir === undefined ? -1 : gitDir.lastIndexOf(`${path.sep}.git${path.sep}`);
    if (gitDir !== undefined && main > 0) roots.push(gitDir.slice(0, main));
  }
  return [...new Set(roots.flatMap((root) => (fs.existsSync(root) ? [root, fs.realpathSync(root)] : [root])))];
}

/** What `reportRun` needs. */
export interface ReportRunOptions {
  readonly runId: string;
  /** The transcript files of the run. */
  readonly files: readonly string[];
  /** The work directory of the run. */
  readonly runDir: string;
  /** The directory that gets the extract file. */
  readonly outDir: string;
  /** The root that a leak line names. The default is this repository. */
  readonly repoRoot?: string;
  /** More checkout roots. The roots of `checkoutRoots` and the start directory are always read. */
  readonly checkouts?: readonly string[];
}

/** The result of `reportRun`: the report, and the harness context of the subject transcript. */
export interface RunReading {
  readonly report: RunTranscriptReport;
  readonly harnessContext: readonly string[] | null;
}

/**
 * Reads the transcripts of one run and writes the extract of the subject transcript. The
 * subject transcript is the last one that ends with a reply of the agent. An earlier attempt
 * that ends with an error is reported apart, and its cost is no cost of the run.
 * The models line of the extract names the model ids of each transcript of the run.
 * A run with transcripts and no reply gets an extract with that line and no action.
 */
export function reportRun(options: ReportRunOptions): RunReading {
  const read = options.files.map((file) => ({ lines: readTranscript(file), file }));
  const attempts = read.map((entry) => ({ ...entry, attempt: attemptOf(entry.file, entry.lines), phase: phaseMarkerOf(entry.lines) }));
  attempts.sort((a, b) => (a.attempt.startedAt ?? '').localeCompare(b.attempt.startedAt ?? ''));
  if (attempts.some((entry) => entry.phase !== null)) return reportPhasedRun(options, attempts);
  const subject = attempts.filter((entry) => entry.attempt.ending === 'final-reply').at(-1);
  const others = attempts.filter((entry) => entry !== subject).map((entry) => entry.attempt);
  const models = [...new Set(attempts.flatMap((entry) => entry.attempt.models))].sort();
  const base = {
    runId: options.runId,
    models,
    interrupted: others.filter((attempt) => attempt.ending === 'error'),
    others: others.filter((attempt) => attempt.ending !== 'error'),
  };
  const extract = path.join(options.outDir, `${options.runId}.extract.jsonl`);
  const named: ExtractLine = { n: 0, kind: MODELS_LINE_KIND, models };
  const writeExtract = (lines: readonly ExtractLine[]): void => {
    fs.mkdirSync(options.outDir, { recursive: true });
    fs.writeFileSync(extract, [named, ...lines].map((line) => `${JSON.stringify(line)}\n`).join(''));
  };
  if (subject === undefined) {
    if (attempts.length === 0) return { report: { ...base, subject: null, extract: null, actions: 0, flags: [], notes: [] }, harnessContext: null };
    writeExtract([]);
    const notes = [`The run has no transcript that ends with a reply. The extract names the models of its ${String(attempts.length)} transcript(s) and no action.`];
    return { report: { ...base, subject: null, extract, actions: 0, flags: [], notes }, harnessContext: null };
  }
  const repoRoot = options.repoRoot ?? REPO_ROOT;
  const startDir = subject.lines.find((line) => line.cwd !== null)?.cwd ?? repoRoot;
  const checkouts = [...new Set([...checkoutRoots(repoRoot), ...(options.checkouts ?? []).map((root) => path.resolve(root)), ...(within(options.runDir, startDir) ? [] : [startDir])])];
  const inspection = inspectActions(actionsOf(subject.lines), { runDir: path.resolve(options.runDir), startDir, checkouts, repoRoot });
  writeExtract(inspection.lines);
  return {
    report: {
      ...base,
      subject: subject.attempt,
      extract,
      actions: inspection.lines.filter((line) => line.kind === 'call').length,
      flags: inspection.flags,
      notes: inspection.notes,
    },
    harnessContext: harnessContextOf(subject.lines),
  };
}

/** The text that starts the phase line of a phased run. The line comes before the run marker. */
export const PHASE_MARKER = 'RUN_PHASE=';

/** Returns the phase of a subject transcript, or null. The phase line is a line of the task before the first reply. */
export function phaseMarkerOf(lines: readonly TranscriptLine[]): string | null {
  let found: string | null = null;
  for (const line of openingOf(lines)) {
    if (line.type !== 'user' || line.message === null) continue;
    for (const text of textOf(line.message).split('\n')) {
      const trimmed = text.trim();
      if (trimmed.startsWith(PHASE_MARKER) && /^[A-Za-z0-9_-]+$/.test(trimmed.slice(PHASE_MARKER.length))) found = trimmed.slice(PHASE_MARKER.length);
    }
  }
  return found;
}

/** One phase of a phased run: its name, its transcript and the numbers of its first and last action in the extract. */
export interface RunPhase {
  readonly phase: string;
  readonly attempt: Attempt;
  readonly firstAction: number;
  readonly lastAction: number;
}

/** Adds the costs of a list of attempts. The wall time is the sum of the wall times. */
function sumCosts(attempts: readonly Attempt[]): TranscriptCost {
  const sum = (read: (cost: TranscriptCost) => number): number => attempts.reduce((total, attempt) => total + read(attempt.cost), 0);
  return {
    outputTokens: sum((cost) => cost.outputTokens),
    inputTokens: sum((cost) => cost.inputTokens),
    cacheCreationTokens: sum((cost) => cost.cacheCreationTokens),
    cacheReadTokens: sum((cost) => cost.cacheReadTokens),
    tokens: sum((cost) => cost.tokens),
    toolCalls: sum((cost) => cost.toolCalls),
    wallMs: sum((cost) => cost.wallMs),
  };
}

/**
 * Reads a run whose agents worked in phases in one work directory. Each phase has its own subject
 * transcript: the last one of the phase that ends with a reply. The subject of the run joins them. Its
 * cost is the sum. Its extract holds the actions of each phase in the order of the phases.
 *
 * The leak rules read each phase. A run with a phase with no reply ends open.
 */
function reportPhasedRun(options: ReportRunOptions, attempts: readonly { lines: TranscriptLine[]; file: string; attempt: Attempt; phase: string | null }[]): RunReading {
  const names = [...new Set(attempts.map((entry) => entry.phase ?? ''))].sort();
  const models = [...new Set(attempts.flatMap((entry) => entry.attempt.models))].sort();
  const chosen = names.map((name) => attempts.filter((entry) => (entry.phase ?? '') === name && entry.attempt.ending === 'final-reply').at(-1));
  const subjects = chosen.filter((entry): entry is NonNullable<typeof entry> => entry !== undefined);
  const others = attempts.filter((entry) => !subjects.includes(entry)).map((entry) => entry.attempt);
  const extract = path.join(options.outDir, `${options.runId}.extract.jsonl`);
  const repoRoot = options.repoRoot ?? REPO_ROOT;
  const lines: ExtractLine[] = [];
  const flags: LeakFlag[] = [];
  const notes: string[] = [];
  const phases: RunPhase[] = [];
  let offset = 0;
  let context: readonly string[] | null = null;
  for (const entry of subjects) {
    const startDir = entry.lines.find((line) => line.cwd !== null)?.cwd ?? repoRoot;
    const checkouts = [...new Set([...checkoutRoots(repoRoot), ...(options.checkouts ?? []).map((root) => path.resolve(root)), ...(within(options.runDir, startDir) ? [] : [startDir])])];
    const inspection = inspectActions(actionsOf(entry.lines), { runDir: path.resolve(options.runDir), startDir, checkouts, repoRoot });
    const shifted = inspection.lines.map((line) => (line.kind === MODELS_LINE_KIND ? line : { ...line, n: line.n + offset }));
    const calls = inspection.lines.filter((line) => line.kind === 'call').length;
    phases.push({ phase: entry.phase ?? '', attempt: entry.attempt, firstAction: offset + 1, lastAction: offset + calls });
    lines.push(...shifted);
    flags.push(...inspection.flags.map((flag) => ({ ...flag, action: flag.action + offset })));
    notes.push(...inspection.notes.map((note) => `${entry.phase ?? ''}: ${note}`));
    offset += calls;
    context ??= harnessContextOf(entry.lines);
  }
  const missing = names.filter((_name, index) => chosen[index] === undefined);
  if (missing.length > 0) notes.push(`The phases ${missing.join(', ')} have no transcript that ends with a reply.`);
  fs.mkdirSync(options.outDir, { recursive: true });
  fs.writeFileSync(extract, [{ n: 0, kind: MODELS_LINE_KIND, models }, ...lines].map((line) => `${JSON.stringify(line)}\n`).join(''));
  const first = subjects[0];
  const joined: Attempt | null =
    first === undefined
      ? null
      : {
          file: first.file,
          startedAt: first.attempt.startedAt,
          endedAt: subjects.at(-1)?.attempt.endedAt ?? null,
          ending: missing.length === 0 ? 'final-reply' : 'open',
          models: [...new Set(subjects.flatMap((entry) => entry.attempt.models))].sort(),
          cost: sumCosts(subjects.map((entry) => entry.attempt)),
        };
  return {
    report: {
      runId: options.runId,
      models,
      interrupted: others.filter((attempt) => attempt.ending === 'error'),
      others: others.filter((attempt) => attempt.ending !== 'error'),
      subject: joined,
      extract,
      actions: lines.filter((line) => line.kind === 'call').length,
      flags,
      notes,
      phases,
    },
    harnessContext: context,
  };
}

/** What `reportBatch` needs. `runs` maps each run id to its work directory. */
export interface ReportBatchOptions extends Pick<ReportRunOptions, 'outDir' | 'repoRoot' | 'checkouts'> {
  /** The directory that holds the transcripts of the workflow agents. */
  readonly transcriptRoot: string;
  readonly runs: ReadonlyMap<string, string>;
}

/** Reads the transcripts of a batch of runs. It groups the runs by the harness context of their subject agent. */
export function reportBatch(options: ReportBatchOptions): BatchTranscriptReport {
  const found = findRunTranscripts(options.transcriptRoot);
  const groups = new Map<string, { runIds: string[]; items: readonly string[] }>();
  const runs = [...options.runs].map(([runId, runDir]) => {
    const { report, harnessContext } = reportRun({ ...options, runId, runDir, files: found.get(runId) ?? [] });
    if (harnessContext !== null) {
      const key = JSON.stringify(harnessContext);
      groups.set(key, { runIds: [...(groups.get(key)?.runIds ?? []), runId], items: harnessContext });
    }
    return report;
  });
  return { runs, harnessContext: [...groups.values()] };
}

/** The text that the command line prints for `--help` and for a wrong call. */
const USAGE = [
  'Usage: transcripts --root <transcript dir> --bank <dir> --out <dir> [--run-id <id>]... [--costs <file>] [--checkout <dir>]...',
  '  Finds the subject transcript of each run by its run marker and writes <out>/<runId>.extract.jsonl.',
  '  The first line of an extract names the model ids of each transcript of the run, the interrupted attempts also.',
  '  A run with transcripts and no reply gets an extract with that line only.',
  '  With no --run-id it reads each prepared run of the bank. It writes the whole report to <out>/report.json',
  '  and prints one summary for each run. --costs writes the summaries to a file, one line for each run.',
  '  Give each extract to finalize-run --transcript.',
].join('\n');

/** The flags of the command. */
const FLAGS = {
  root: { type: 'string' },
  bank: { type: 'string' },
  out: { type: 'string' },
  'run-id': { type: 'string', multiple: true },
  costs: { type: 'string' },
  checkout: { type: 'string', multiple: true },
  help: { type: 'boolean' },
} as const;

/** The fields of a run manifest that this command reads. */
const PreparedRunSchema = z.looseObject({ runId: z.string().min(1), dir: z.string().min(1) });

/** Returns the work directory of each run that the flags select, by run id. A run id with no manifest throws. */
function selectedRuns(bankRoot: string, runIds: readonly string[]): Map<string, string> {
  const dir = path.join(bankRoot, BANK_RUNS_DIR);
  const prepared = fs.existsSync(dir) ? fs.readdirSync(dir).filter((entry) => entry.endsWith('.json')).sort() : [];
  const manifests = prepared.map((entry) => PreparedRunSchema.parse(JSON.parse(fs.readFileSync(path.join(dir, entry), 'utf8'))));
  const byId = new Map(manifests.map((manifest) => [manifest.runId, manifest.dir]));
  const missing = runIds.filter((runId) => !byId.has(runId));
  if (missing.length > 0) throw new Error(`the bank ${bankRoot} has no prepared run ${missing.join(', ')}`);
  return runIds.length === 0 ? byId : new Map(runIds.map((runId) => [runId, byId.get(runId) ?? '']));
}

/** Returns the summary of one run for the output of the command. */
function summaryOf(run: RunTranscriptReport): Record<string, unknown> {
  return {
    runId: run.runId,
    transcript: run.subject === null ? null : path.basename(run.subject.file),
    models: run.subject?.models ?? [],
    runModels: run.models,
    ...(run.subject?.cost ?? {}),
    actions: run.actions,
    interruptedAttempts: run.interrupted.map((attempt) => ({ transcript: path.basename(attempt.file), models: attempt.models, ...attempt.cost })),
    otherAttempts: run.others.length,
    leaks: run.flags.filter((flag) => flag.severity === 'leak').length,
    reviews: run.flags.filter((flag) => flag.severity === 'review').length,
    notes: run.notes,
    ...(run.phases === undefined ? {} : { phases: run.phases.map((entry) => ({ phase: entry.phase, firstAction: entry.firstAction, lastAction: entry.lastAction, tokens: entry.attempt.cost.tokens })) }),
  };
}

/**
 * The command line of the transcript reader. It writes one extract for each run and the
 * whole report, and it prints one JSON document with a summary. Returns the exit code.
 */
export function transcriptsCli(argv: readonly string[], streams: TranscriptStreams = { out: console.log, err: console.error }): number {
  try {
    const { values } = parseArgs({ args: [...argv], options: FLAGS });
    if (values.help === true) {
      streams.out(USAGE);
      return 0;
    }
    const need = (name: 'root' | 'bank' | 'out'): string => {
      const value = values[name];
      if (value === undefined || value === '') throw new Error(`--${name} is missing`);
      return value;
    };
    const outDir = need('out');
    const report = reportBatch({
      transcriptRoot: need('root'),
      runs: selectedRuns(need('bank'), values['run-id'] ?? []),
      outDir,
      ...(values.checkout === undefined ? {} : { checkouts: values.checkout }),
    });
    const file = path.join(outDir, 'report.json');
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(file, `${JSON.stringify(report, null, 2)}\n`);
    if (values.costs !== undefined) {
      fs.mkdirSync(path.dirname(path.resolve(values.costs)), { recursive: true });
      fs.writeFileSync(values.costs, report.runs.map((run) => `${JSON.stringify(summaryOf(run))}\n`).join(''));
    }
    streams.out(JSON.stringify({ report: path.resolve(file), runs: report.runs.map(summaryOf), flags: report.runs.flatMap((run) => run.flags.map((flag) => ({ runId: run.runId, ...flag }))), harnessContext: report.harnessContext }, null, 2));
    return 0;
  } catch (error) {
    streams.err(error instanceof Error ? error.message : String(error));
    streams.err(USAGE);
    return 2;
  }
}
