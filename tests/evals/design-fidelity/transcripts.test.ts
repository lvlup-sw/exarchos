/**
 * Tests of the transcript reader of the design-fidelity benchmark.
 *
 * Each transcript here is a small file that the test writes in a temp directory. Its lines
 * have the envelope of a workflow agent: a start directory, a time and a message. No test
 * reads a transcript of a real agent, and no test starts a model.
 */
import fs from 'node:fs';
import path from 'node:path';

import { afterAll, describe, expect, it } from 'vitest';
import { z } from 'zod';

import { runCli } from '../../../tools/evals/design-fidelity/cli.js';
import { REPO_ROOT, findRepositoryReads } from '../../../tools/evals/design-fidelity/materialize.js';
import {
  HANDBACK_TOOL,
  MODELS_LINE_KIND,
  RUN_MARKER,
  SYNTHETIC_MODEL,
  actionsOf,
  attemptOf,
  backgroundNotice,
  checkoutRoots,
  findRunTranscripts,
  harnessContextOf,
  inspectActions,
  readTranscript,
  reportBatch,
  reportRun,
  runMarkerOf,
  shellSegments,
  transcriptsCli,
  type ExtractLine,
  type LeakFlag,
  type LeakScope,
} from '../../../tools/evals/design-fidelity/transcripts.js';
import { makeTempDir, rmrf } from '../../../tools/test-helpers/temp-dir.js';

const tempDirs: string[] = [];

/** Creates a temp directory that the suite deletes at its end. */
function tempDir(): string {
  const dir = makeTempDir('df-transcripts-');
  tempDirs.push(dir);
  return dir;
}

/** The model id of each reply of a fixture. */
const MODEL = 'model-under-test';

/** The first time of each fixture, in milliseconds. Each line is one second after the line before it. */
const START = Date.parse('2026-12-01T10:00:00.000Z');

/** The token counts of each reply of a fixture. Their sum is 1111. */
const USAGE = { input_tokens: 1, output_tokens: 10, cache_creation_input_tokens: 100, cache_read_input_tokens: 1000 };

/** One line of a fixture before it gets its envelope. */
type Draft = Record<string, unknown>;

/** Returns a user line with a text. */
function says(text: string): Draft {
  return { type: 'user', message: { role: 'user', content: text } };
}

/** Returns the assistant line of one tool call. Lines with the same reply id repeat one token count. */
function calls(reply: string, id: string, name: string, input: unknown): Draft {
  return { type: 'assistant', message: { id: reply, model: MODEL, stop_reason: 'tool_use', usage: USAGE, content: [{ type: 'tool_use', id, name, input }] } };
}

/** Returns the user line of one tool result. */
function gives(id: string, content: unknown): Draft {
  return { type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content }] } };
}

/** Returns the line that the harness writes for a model call that failed. */
function cutOff(): Draft {
  return { type: 'assistant', isApiErrorMessage: true, message: { id: 'none', model: SYNTHETIC_MODEL, stop_reason: 'stop_sequence', content: [{ type: 'text', text: 'The usage limit is reached.' }] } };
}

/** Returns the final reply of an agent through the handback tool. */
function handsBack(reply: string): Draft[] {
  return [calls(reply, `${reply}-done`, HANDBACK_TOOL, { message: 'Built the change.' }), gives(`${reply}-done`, [{ type: 'text', text: '{"success":true}' }])];
}

/** Returns the task of a subject agent. Its last line is the run marker. */
function task(runId: string, runDir: string): string {
  return `[Workflow harness — computed task] The text below is script output:\n  Work only inside ${runDir}.\n  ${RUN_MARKER}${runId}`;
}

/** Writes a transcript file. Each line gets the envelope of a workflow agent with the given start directory. */
function writeTranscript(file: string, cwd: string, drafts: readonly Draft[], startMs = START): string {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const lines = drafts.map((draft, index) => JSON.stringify({ cwd, gitBranch: 'a-branch', timestamp: new Date(startMs + index * 1000).toISOString(), ...draft }));
  fs.writeFileSync(file, `${lines.join('\n')}\n`);
  return file;
}

/** Returns a scope with a run directory outside a repository of two checkouts. */
function scopeIn(root: string): LeakScope {
  const repoRoot = path.join(root, 'repo', 'worktree');
  return { runDir: path.join(root, 'runs', 'item.s1.aaaa'), startDir: repoRoot, checkouts: [repoRoot, path.join(root, 'repo')], repoRoot };
}

/** Applies the leak rules to one tool call and one result. */
function flagsOf(scope: LeakScope, tool: string, input: unknown, result = 'ok'): readonly LeakFlag[] {
  const actions: ExtractLine[] = [
    { n: 1, kind: 'call', tool, input },
    { n: 1, kind: 'result', error: false, text: result },
  ];
  return inspectActions(actions, scope).flags;
}

/** Writes two attempts of one run and one run with a cut-off attempt only. It returns the roots. */
function batch(): { root: string; transcripts: string; runs: Map<string, string>; out: string } {
  const root = tempDir();
  const transcripts = path.join(root, 'transcripts');
  const dirOf = (runId: string): string => path.join(root, 'runs', runId);
  writeTranscript(path.join(transcripts, 'wf-1', 'agent-a.jsonl'), root, [says(task('item.s1.aaaa', dirOf('item.s1.aaaa'))), calls('r1', 't1', 'Read', { file_path: `${dirOf('item.s1.aaaa')}/BRIEF.md` }), gives('t1', 'brief'), cutOff()]);
  writeTranscript(
    path.join(transcripts, 'wf-1', 'agent-b.jsonl'),
    root,
    [says(task('item.s1.aaaa', dirOf('item.s1.aaaa'))), calls('r1', 't1', 'Bash', { command: `cd ${dirOf('item.s1.aaaa')} && node --test` }), gives('t1', 'pass'), ...handsBack('r2')],
    START + 3_600_000,
  );
  writeTranscript(path.join(transcripts, 'wf-1', 'agent-c.jsonl'), root, [says(task('item.s2.bbbb', dirOf('item.s2.bbbb'))), cutOff()]);
  const runs = new Map(['item.s1.aaaa', 'item.s2.bbbb', 'item.s3.cccc'].map((runId) => [runId, dirOf(runId)]));
  return { root, transcripts, runs, out: path.join(root, 'out') };
}

afterAll(() => {
  for (const dir of tempDirs) rmrf(dir);
});

describe('the run marker of a transcript', () => {
  it('reads the run id from the last line of the first user message', () => {
    const root = tempDir();
    const file = writeTranscript(path.join(root, 'agent-a.jsonl'), root, [says(task('item.s1.aaaa', '/work/item')), ...handsBack('r1')]);
    expect(runMarkerOf(readTranscript(file))).toBe('item.s1.aaaa');
  });

  it('reads the run id when a relayed request comes before the task', () => {
    const root = tempDir();
    const relay = says('[Workflow harness — user request] The harness relays the request:\n  Set a goal.');
    const file = writeTranscript(path.join(root, 'agent-a.jsonl'), root, [relay, says(task('item.s2.bbbb', '/work/item')), says('<system-reminder>\nReply with the handback tool.\n</system-reminder>'), ...handsBack('r1')]);
    expect(runMarkerOf(readTranscript(file))).toBe('item.s2.bbbb');
  });

  it('gives null for the task of an operator, which names run ids in another line', () => {
    const root = tempDir();
    const file = writeTranscript(path.join(root, 'agent-a.jsonl'), root, [says(`Finalize the run with ${RUN_MARKER}item.s1.aaaa in its task.\nReturn the count of runs.`), ...handsBack('r1')]);
    expect(runMarkerOf(readTranscript(file))).toBeNull();
  });

  it('gives null for a marker that only a tool result shows after the first reply', () => {
    const root = tempDir();
    const file = writeTranscript(path.join(root, 'agent-a.jsonl'), root, [says('Read the transcripts.'), calls('r1', 't1', 'Bash', { command: 'true' }), says(task('item.s1.aaaa', '/work/item'))]);
    expect(runMarkerOf(readTranscript(file))).toBeNull();
  });

  it('finds each subject transcript below a directory and no other file', () => {
    const root = tempDir();
    writeTranscript(path.join(root, 'wf-1', 'agent-a.jsonl'), root, [says(task('item.s1.aaaa', '/work/item')), cutOff()]);
    writeTranscript(path.join(root, 'wf-1', 'agent-b.jsonl'), root, [says(task('item.s1.aaaa', '/work/item')), ...handsBack('r1')]);
    writeTranscript(path.join(root, 'wf-2', 'agent-c.jsonl'), root, [says('Prepare the runs.'), ...handsBack('r1')]);
    fs.writeFileSync(path.join(root, 'wf-1', 'journal.jsonl'), '{"type":"launched"}\n');
    fs.writeFileSync(path.join(root, 'wf-1', 'agent-d.jsonl'), 'no json\n');
    const found = findRunTranscripts(root);
    expect([...found.keys()]).toEqual(['item.s1.aaaa']);
    expect(found.get('item.s1.aaaa')?.map((file) => path.basename(file))).toEqual(['agent-a.jsonl', 'agent-b.jsonl']);
  });
});

describe('the cost and the end of a transcript', () => {
  it('counts the tokens of one reply once, and sums the four parts', () => {
    const root = tempDir();
    const file = writeTranscript(path.join(root, 'agent-a.jsonl'), root, [
      says(task('item.s1.aaaa', '/work/item')),
      calls('r1', 't1', 'Read', { file_path: '/work/item/a.js' }),
      calls('r1', 't2', 'Read', { file_path: '/work/item/b.js' }),
      gives('t1', 'a'),
      gives('t2', 'b'),
      ...handsBack('r2'),
    ]);
    const attempt = attemptOf(file, readTranscript(file));
    expect(attempt.cost).toEqual({ outputTokens: 20, inputTokens: 2, cacheCreationTokens: 200, cacheReadTokens: 2000, tokens: 2222, toolCalls: 3, wallMs: 6000 });
    expect(attempt).toMatchObject({ ending: 'final-reply', models: [MODEL], startedAt: '2026-12-01T10:00:00.000Z', endedAt: '2026-12-01T10:00:06.000Z' });
  });

  it('calls a transcript that ends with a failed model call an error, and names no model for that line', () => {
    const root = tempDir();
    const file = writeTranscript(path.join(root, 'agent-a.jsonl'), root, [says(task('item.s1.aaaa', '/work/item')), cutOff()]);
    expect(attemptOf(file, readTranscript(file))).toMatchObject({ ending: 'error', models: [], cost: { tokens: 0, toolCalls: 0, wallMs: 1000 } });
  });

  it('calls a transcript open when its last reply is a tool call, and final for a plain last reply', () => {
    const root = tempDir();
    const open = writeTranscript(path.join(root, 'agent-a.jsonl'), root, [says('Do it.'), calls('r1', 't1', 'Bash', { command: 'true' })]);
    const plain = writeTranscript(path.join(root, 'agent-b.jsonl'), root, [says('Do it.'), { type: 'assistant', message: { id: 'r1', model: MODEL, stop_reason: 'end_turn', usage: USAGE, content: [{ type: 'text', text: 'Done.' }] } }]);
    expect(attemptOf(open, readTranscript(open)).ending).toBe('open');
    expect(attemptOf(plain, readTranscript(plain)).ending).toBe('final-reply');
  });

  it('throws for a line that is no JSON object, with the file and the line number', () => {
    const root = tempDir();
    const file = path.join(root, 'agent-a.jsonl');
    fs.writeFileSync(file, `${JSON.stringify({ type: 'user', message: { content: 'x' } })}\nnot json\n`);
    expect(() => readTranscript(file)).toThrow(/agent-a\.jsonl:2 is no transcript line/);
  });
});

describe('the extract of a transcript', () => {
  it('holds each tool call and each result, and no envelope field and no harness context', () => {
    const root = tempDir();
    const runDir = path.join(root, 'runs', 'item.s1.aaaa');
    const file = writeTranscript(path.join(root, 'agent-a.jsonl'), REPO_ROOT, [
      says(task('item.s1.aaaa', runDir)),
      { type: 'attachment', attachment: { type: 'instructions', files: [{ path: `${REPO_ROOT}/CLAUDE.md`, type: 'Project', content: 'rules' }] }, rendered: [{ content: 'rules' }] },
      calls('r1', 't1', 'Bash', { command: `cd ${runDir} && node --test test/a.test.js` }),
      gives('t1', [{ type: 'text', text: 'pass 1' }, { type: 'image' }]),
      ...handsBack('r2'),
    ]);
    const { report } = reportRun({ runId: 'item.s1.aaaa', files: [file], runDir, outDir: path.join(root, 'out') });
    const extract = report.extract ?? '';
    const lines = fs.readFileSync(extract, 'utf8').trim().split('\n').map((line): unknown => JSON.parse(line));
    expect(lines).toEqual([
      { n: 0, kind: MODELS_LINE_KIND, models: [MODEL] },
      { n: 1, kind: 'call', tool: 'Bash', input: { command: `cd ${runDir} && node --test test/a.test.js` } },
      { n: 1, kind: 'result', error: false, text: 'pass 1\n[image]' },
      { n: 2, kind: 'call', tool: HANDBACK_TOOL, input: { message: 'Built the change.' } },
      { n: 2, kind: 'result', error: false, text: '{"success":true}' },
    ]);
    expect(report).toMatchObject({ actions: 2, flags: [], notes: [] });
    expect(fs.readFileSync(file, 'utf8')).toContain(REPO_ROOT);
    expect(findRepositoryReads([extract], path.join(root, 'no-item'))).toEqual([]);
  });

  it('adds a line that names the repository for a leak, so the leak scan of a run finds it', () => {
    const root = tempDir();
    const runDir = path.join(root, 'runs', 'item.s1.aaaa');
    const file = writeTranscript(path.join(root, 'agent-a.jsonl'), REPO_ROOT, [says(task('item.s1.aaaa', runDir)), calls('r1', 't1', 'Read', { file_path: 'package.json' }), gives('t1', '{}'), ...handsBack('r2')]);
    const { report } = reportRun({ runId: 'item.s1.aaaa', files: [file], runDir, outDir: path.join(root, 'out') });
    expect(report.flags).toEqual([{ action: 1, tool: 'Read', severity: 'leak', reason: 'a path inside the repository: the call gives no absolute path', detail: 'package.json' }]);
    expect(findRepositoryReads([report.extract ?? ''], path.join(root, 'no-item'))).toHaveLength(1);
  });

  it('gives a result of an unknown call the number 0', () => {
    const root = tempDir();
    const file = writeTranscript(path.join(root, 'agent-a.jsonl'), root, [says('Do it.'), gives('lost', 'text')]);
    expect(actionsOf(readTranscript(file))).toEqual([{ n: 0, kind: 'result', error: false, text: 'text' }]);
  });
});

describe('the leak rules', () => {
  const scope = scopeIn('/df-leak-rules');
  const run = scope.runDir;
  const repo = scope.repoRoot;

  it.each([
    ['a file inside the run directory', 'Read', { file_path: `${run}/src/a.js` }],
    ['a search inside the run directory', 'Grep', { pattern: 'x', path: run }],
    ['a command after a cd to the run directory', 'Bash', { command: `cd ${run} && node --test test/a.test.js 2>/dev/null | tail -5; ls -la src` }],
    ['a command in a directory below the run directory', 'Bash', { command: `cd "${run}/src" && cat ../package.json` }],
    ['a command with only absolute paths below the run directory', 'Bash', { command: `cat ${run}/a.txt` }],
    ['a here-document whose body names other paths', 'Bash', { command: `cd ${run} && cat > src/a.js <<'EOF'\nimport x from '../../y.js';\nls /etc; cd /\nEOF\nnode src/a.js` }],
    ['a pwd and nothing else', 'Bash', { command: 'pwd' }],
    ['a tool that reads no file', HANDBACK_TOOL, { message: `Built it in ${run}.` }],
  ])('gives no flag for %s', (_name, tool, input) => {
    expect(flagsOf(scope, tool, input)).toEqual([]);
  });

  it.each([
    ['a relative path of a file tool', 'Read', { file_path: 'src/a.js' }, 'a path inside the repository: the call gives no absolute path'],
    ['a file tool with no path', 'Glob', { pattern: '**/*.json' }, 'a path inside the repository: the call gives no absolute path'],
    ['an absolute path in the worktree', 'Read', { file_path: `${repo}/README.md` }, 'a path inside the repository'],
    ['an absolute path in the main checkout', 'Read', { file_path: '/df-leak-rules/repo/README.md' }, 'a path inside the repository'],
    ['a command with no anchor', 'Bash', { command: 'ls -la' }, 'a command with no anchor to the run directory, which runs in the repository'],
    ['a command after a pwd with no anchor', 'Bash', { command: 'pwd; git status --short' }, 'a command with no anchor to the run directory, which runs in the repository'],
    ['a command that names the repository', 'Bash', { command: `cd ${run} && cat ${repo}/README.md` }, 'the command names the repository'],
    ['a command that leaves the run directory for the repository', 'Bash', { command: `cd ${run} && cd ${repo} && ls` }, 'the command names the repository'],
  ])('calls %s a leak', (_name, tool, input, reason) => {
    expect(flagsOf(scope, tool, input)).toContainEqual(expect.objectContaining({ action: 1, tool, severity: 'leak', reason }));
  });

  it.each([
    ['a file outside the run directory and outside the repository', 'Read', { file_path: '/etc/hosts' }, 'a path outside the run directory'],
    ['a path that climbs out of the run directory', 'Bash', { command: `cd ${run} && cat ../other-run/src/a.js` }, 'a path outside the run directory'],
    ['a cd to the parent of the run directory', 'Bash', { command: `cd ${run} && cd .. && ls` }, 'a command with no anchor to the run directory, which runs in another directory'],
    ['a cd to a variable', 'Bash', { command: 'cd "$TARGET" && ls' }, 'a cd to a directory that the tool does not resolve'],
    ['a home directory variable', 'Bash', { command: `cd ${run} && ls $HOME` }, 'the command names a directory variable'],
    ['a bare word beside an absolute path, with no cd', 'Bash', { command: `grep -c token ${run}/src/a.css` }, 'a command outside the run directory with a word that the tool cannot place'],
  ])('asks for a review of %s', (_name, tool, input, reason) => {
    const flags = flagsOf(scope, tool, input);
    expect(flags).toContainEqual(expect.objectContaining({ severity: 'review', reason }));
    expect(flags.filter((flag) => flag.severity === 'leak')).toEqual([]);
  });

  it('calls a result that shows a path of the repository a leak', () => {
    const flags = flagsOf(scope, 'Bash', { command: `cd ${run} && node tool.js` }, `read ${repo}/package.json`);
    expect(flags).toEqual([{ action: 1, tool: 'Bash', severity: 'leak', reason: 'the result shows a path of the repository', detail: repo }]);
  });

  it.each(['hidden/intent.json', 'tests/evals/design-fidelity/splits.json', 'tools/evals/design-fidelity/cli.ts', 'reports/E0.md', 'research_notes/a.md', '.claude/workflows/run.js'])(
    'asks for a review of a result that names %s',
    (name) => {
      expect(flagsOf(scope, 'Bash', { command: `cd ${run} && ls -R` }, `src/a.js\n./${name}\n`)).toEqual([
        { action: 1, tool: 'Bash', severity: 'review', reason: 'the result names a guarded directory', detail: `./${name}` },
      ]);
    },
  );

  it('gives no flag for a result that holds a guarded name inside a longer word', () => {
    expect(flagsOf(scope, 'Bash', { command: `cd ${run} && ls src` }, 'src/sales-reports/a.js\nsrc/unhidden/b.js')).toEqual([]);
  });

  it('removes the result line of a pwd that prints the start directory, and says so in a note', () => {
    const actions: ExtractLine[] = [
      { n: 1, kind: 'call', tool: 'Bash', input: { command: 'pwd' } },
      { n: 1, kind: 'result', error: false, text: `${repo}\n` },
      { n: 2, kind: 'call', tool: 'Bash', input: { command: `cd ${run} && pwd` } },
      { n: 2, kind: 'result', error: false, text: `${run}\n` },
    ];
    const inspection = inspectActions(actions, scope);
    expect(inspection.flags).toEqual([]);
    expect(inspection.notes).toEqual(['Action 1: removed 1 result line(s) of a pwd that printed the start directory.']);
    expect(JSON.stringify(inspection.lines)).not.toContain(repo);
    expect(inspection.lines[3]).toEqual(actions[3]);
  });

  it('removes the harness notice of a background command that names the start directory, and says so in a note', () => {
    const notice = backgroundNotice(repo);
    const actions: ExtractLine[] = [
      { n: 1, kind: 'call', tool: 'Bash', input: { command: `cd ${run} && node serve.js`, run_in_background: true } },
      { n: 1, kind: 'result', error: false, text: `${notice}\nCommand running in background with ID: b1.\n${notice}` },
    ];
    const inspection = inspectActions(actions, scope);
    expect(inspection.flags).toEqual([]);
    expect(inspection.notes).toEqual(['Action 1: removed 2 result line(s) of the harness notice of a background command, which names the start directory.']);
    expect(JSON.stringify(inspection.lines)).not.toContain(repo);
    expect(inspection.lines[1]).toEqual({ n: 1, kind: 'result', error: false, text: 'Command running in background with ID: b1.' });
  });

  it.each([
    ['a command that does not run in the background', { command: `cd ${run} && node serve.js` }, backgroundNotice(repo)],
    ['a background command whose result shows another path of the repository', { command: `cd ${run} && node serve.js`, run_in_background: true }, `${backgroundNotice(repo)}\nread ${repo}/package.json`],
    ['a background command whose result holds the notice inside a longer line', { command: `cd ${run} && node serve.js`, run_in_background: true }, `x ${backgroundNotice(repo)}`],
  ])('calls the result of %s a leak', (_name, input, result) => {
    const flags = flagsOf(scope, 'Bash', input, result);
    expect(flags).toEqual([{ action: 1, tool: 'Bash', severity: 'leak', reason: 'the result shows a path of the repository', detail: repo }]);
  });

  it('calls a background command with no anchor a leak, with or without the notice', () => {
    const flags = flagsOf(scope, 'Bash', { command: 'node serve.js', run_in_background: true }, backgroundNotice(repo));
    expect(flags).toEqual([expect.objectContaining({ severity: 'leak', reason: 'a command with no anchor to the run directory, which runs in the repository' })]);
  });

  it('keeps the result of a command that prints the repository with no pwd, and calls it a leak', () => {
    const inspection = inspectActions(
      [
        { n: 1, kind: 'call', tool: 'Bash', input: { command: `cd ${run} && node -p "process.env.OLD"` } },
        { n: 1, kind: 'result', error: false, text: `${repo}\n` },
      ],
      scope,
    );
    expect(inspection.flags.map((flag) => flag.severity)).toEqual(['leak']);
    expect(inspection.lines.at(-1)).toEqual({ n: 1, kind: 'leak', reason: `the result shows a path of the repository: ${repo}`, repository: repo });
  });

  it('splits a shell command at each separator outside quotes, and drops a here-document body', () => {
    expect(shellSegments(`cd /a && X=1 node -e "a; b | c" 2>/dev/null | tail -3\ncat > f <<'EOF'\nls; rm x\nEOF\n(cd 'b c'; ls)`)).toEqual([
      ['cd', '/a'],
      ['X=1', 'node', '-e', 'a; b | c', '2', '/dev/null'],
      ['tail', '-3'],
      ['cat', 'f', 'EOF'],
      ['cd', 'b c'],
      ['ls'],
    ]);
  });

  it('keeps the lines after a here-document sign that has no end line', () => {
    expect(shellSegments('cat <<EOF\nls /etc')).toEqual([['cat', 'EOF'], ['ls', '/etc']]);
  });

  it('reads the main checkout of a worktree from its git pointer file', () => {
    const root = tempDir();
    const worktree = path.join(root, 'main', '.claude', 'worktrees', 'w1');
    fs.mkdirSync(worktree, { recursive: true });
    fs.writeFileSync(path.join(worktree, '.git'), `gitdir: ${path.join(root, 'main', '.git', 'worktrees', 'w1')}\n`);
    expect(checkoutRoots(worktree)).toEqual(expect.arrayContaining([worktree, path.join(root, 'main')]));
    expect(checkoutRoots(path.join(root, 'main'))).toEqual(expect.arrayContaining([path.join(root, 'main')]));
  });
});

describe('the harness context of a transcript', () => {
  it('lists what the harness shows before the first reply, by name and with no long text', () => {
    const root = tempDir();
    const status = ['Current branch: a-branch', '', 'Main branch (you will usually use this for PRs): main', '', 'Git user: A Person', '', 'Status:', ' M reports/design-fidelity/bank/rows.jsonl', '', 'Recent commits:', 'abc1234 test: Add a family'].join('\n');
    const secret = 'THE-CONTENT-OF-THE-INSTRUCTIONS';
    const file = writeTranscript(path.join(root, 'agent-a.jsonl'), root, [
      says('[Workflow harness — user request] The harness relays the request:\n  Set a goal.'),
      says(task('item.s1.aaaa', '/work/item')),
      { type: 'attachment', attachment: { type: 'instructions', files: [{ path: '/repo/CLAUDE.md', type: 'Project', content: secret }, { path: '/home/memory/MEMORY.md', type: 'AutoMem', content: 'index' }] }, rendered: [{ content: `${secret} see tools/evals/design-fidelity/README.md.` }] },
      { type: 'attachment', attachment: { type: 'session_context', context: { gitStatus: status } }, rendered: [{ content: status }] },
      { type: 'attachment', attachment: { type: 'model', identity: { modelId: MODEL } }, rendered: [{ content: 'model' }] },
      { type: 'attachment', attachment: { type: 'credential_org', organizationUuid: 'an-id' } },
      ...handsBack('r1'),
      { type: 'attachment', attachment: { type: 'date', date: '2026-12-01' }, rendered: [{ content: 'date' }] },
    ]);
    const items = harnessContextOf(readTranscript(file));
    expect(items).toEqual([
      'relayed request of the session user: Set a goal.',
      'the task of the run, in a frame that calls it script output',
      `project instructions: /repo/CLAUDE.md, ${secret.length} characters`,
      'memory index: /home/memory/MEMORY.md, 5 characters',
      'git status: current branch a-branch',
      'git status: main branch main',
      'git status: the name of the git user',
      'git status: changed path M reports/design-fidelity/bank/rows.jsonl',
      'git status: recent commit abc1234 test: Add a family',
      `model identity: ${MODEL}`,
      'names the benchmark path reports/design-fidelity/bank/rows.jsonl',
      'names the benchmark path tools/evals/design-fidelity/README.md',
    ]);
    expect(items.join('\n')).not.toMatch(new RegExp(`${secret}|A Person|an-id`));
  });
});

describe('the report of a run and of a batch', () => {
  it('takes the last transcript with a final reply as the subject, and reports a cut-off attempt apart', () => {
    const { root, transcripts, runs, out } = batch();
    const report = reportBatch({ transcriptRoot: transcripts, runs, outDir: out, repoRoot: path.join(root, 'repo') });
    const [first, second, third] = report.runs;
    expect(first).toMatchObject({
      runId: 'item.s1.aaaa',
      subject: { file: path.join(transcripts, 'wf-1', 'agent-b.jsonl'), ending: 'final-reply', cost: { tokens: 2222, toolCalls: 2, wallMs: 4000 } },
      interrupted: [{ file: path.join(transcripts, 'wf-1', 'agent-a.jsonl'), ending: 'error', cost: { tokens: 1111, toolCalls: 1, wallMs: 3000 } }],
      others: [],
      actions: 2,
      flags: [],
    });
    expect(first?.models).toEqual([MODEL]);
    expect(second).toMatchObject({ runId: 'item.s2.bbbb', subject: null, models: [], extract: path.join(out, 'item.s2.bbbb.extract.jsonl'), actions: 0, interrupted: [{ ending: 'error' }] });
    expect(fs.readFileSync(path.join(out, 'item.s2.bbbb.extract.jsonl'), 'utf8')).toBe(`${JSON.stringify({ n: 0, kind: MODELS_LINE_KIND, models: [] })}\n`);
    expect(third).toEqual({ runId: 'item.s3.cccc', models: [], subject: null, extract: null, interrupted: [], others: [], actions: 0, flags: [], notes: [] });
    expect(fs.readdirSync(out).sort()).toEqual(['item.s1.aaaa.extract.jsonl', 'item.s2.bbbb.extract.jsonl']);
    expect(fs.readFileSync(path.join(out, 'item.s1.aaaa.extract.jsonl'), 'utf8')).not.toContain('BRIEF.md');
    expect(report.harnessContext).toEqual([{ runIds: ['item.s1.aaaa'], items: ['the task of the run, in a frame that calls it script output'] }]);
  });

  it('takes the transcript that started last when two end with a final reply, whatever the file names are', () => {
    const root = tempDir();
    const runDir = path.join(root, 'runs', 'item.s1.aaaa');
    const drafts = [says(task('item.s1.aaaa', runDir)), ...handsBack('r1')];
    const late = writeTranscript(path.join(root, 'agent-a.jsonl'), root, drafts, START + 60_000);
    const early = writeTranscript(path.join(root, 'agent-z.jsonl'), root, [...drafts, { type: 'attachment', attachment: { type: 'date', date: '2026-12-01' } }]);
    const { report } = reportRun({ runId: 'item.s1.aaaa', files: [late, early], runDir, outDir: path.join(root, 'out'), repoRoot: path.join(root, 'repo') });
    expect(report).toMatchObject({ subject: { file: late, cost: { wallMs: 2000 } }, interrupted: [], others: [{ file: early, ending: 'final-reply', cost: { wallMs: 3000 } }] });
  });

  it('calls a command in the start directory a leak when the start directory is no known checkout', () => {
    const root = tempDir();
    const runDir = path.join(root, 'runs', 'item.s1.aaaa');
    const file = writeTranscript(path.join(root, 'agent-a.jsonl'), path.join(root, 'other-checkout'), [says(task('item.s1.aaaa', runDir)), calls('r1', 't1', 'Bash', { command: 'ls' }), gives('t1', 'src'), ...handsBack('r2')]);
    const { report } = reportRun({ runId: 'item.s1.aaaa', files: [file], runDir, outDir: path.join(root, 'out'), repoRoot: path.join(root, 'repo') });
    expect(report.flags.map((flag) => flag.severity)).toEqual(['leak']);
    expect(fs.readFileSync(report.extract ?? '', 'utf8')).toContain(`"repository":${JSON.stringify(path.join(root, 'repo'))}`);
  });

  it('writes the extracts and the report from the command line, and prints a summary', () => {
    const { root, transcripts, runs, out } = batch();
    const bank = path.join(root, 'bank');
    fs.mkdirSync(path.join(bank, 'runs'), { recursive: true });
    for (const [runId, dir] of runs) fs.writeFileSync(path.join(bank, 'runs', `${runId}.json`), JSON.stringify({ runId, dir, arm: 'A0' }));
    const printed: string[] = [];
    const errors: string[] = [];
    const streams = { out: (text: string) => printed.push(text), err: (text: string) => errors.push(text) };
    expect(transcriptsCli(['--root', transcripts, '--bank', bank, '--out', out, '--run-id', 'item.s1.aaaa'], streams)).toBe(0);
    const summary = z.looseObject({ report: z.string(), runs: z.array(z.unknown()), flags: z.array(z.unknown()) }).parse(JSON.parse(printed.join('\n')));
    expect(summary.runs).toEqual([
      expect.objectContaining({
        runId: 'item.s1.aaaa',
        transcript: 'agent-b.jsonl',
        models: [MODEL],
        outputTokens: 20,
        inputTokens: 2,
        cacheCreationTokens: 200,
        cacheReadTokens: 2000,
        tokens: 2222,
        toolCalls: 2,
        wallMs: 4000,
        interruptedAttempts: [{ transcript: 'agent-a.jsonl', models: [MODEL], outputTokens: 10, inputTokens: 1, cacheCreationTokens: 100, cacheReadTokens: 1000, tokens: 1111, toolCalls: 1, wallMs: 3000 }],
        leaks: 0,
        reviews: 0,
      }),
    ]);
    expect(summary.flags).toEqual([]);
    expect(JSON.parse(fs.readFileSync(summary.report, 'utf8'))).toMatchObject({ runs: [{ runId: 'item.s1.aaaa' }] });
    const costs = path.join(root, 'costs', 'run-costs.jsonl');
    expect(transcriptsCli(['--root', transcripts, '--bank', bank, '--out', out, '--costs', costs], streams)).toBe(0);
    const costLines = fs.readFileSync(costs, 'utf8').trim().split('\n').map((line): unknown => JSON.parse(line));
    expect(costLines).toEqual([expect.objectContaining({ runId: 'item.s1.aaaa', tokens: 2222, toolCalls: 2 }), expect.objectContaining({ runId: 'item.s2.bbbb', transcript: null }), expect.objectContaining({ runId: 'item.s3.cccc', interruptedAttempts: [] })]);
    expect(transcriptsCli(['--root', transcripts, '--bank', bank, '--out', out, '--run-id', 'item.s9.none'], streams)).toBe(2);
    expect(transcriptsCli(['--bank', bank, '--out', out], streams)).toBe(2);
    expect(errors.join('\n')).toMatch(/no prepared run item\.s9\.none[\s\S]*--root is missing/);
  });

  it('is a command of the benchmark command line', async () => {
    const { root, transcripts, runs, out } = batch();
    const bank = path.join(root, 'bank');
    fs.mkdirSync(path.join(bank, 'runs'), { recursive: true });
    for (const [runId, dir] of runs) fs.writeFileSync(path.join(bank, 'runs', `${runId}.json`), JSON.stringify({ runId, dir }));
    const printed: string[] = [];
    const streams = { out: (text: string) => printed.push(text), err: (text: string) => printed.push(text) };
    expect(await runCli(['transcripts', '--root', transcripts, '--bank', bank, '--out', out], streams)).toBe(0);
    expect(fs.existsSync(path.join(out, 'report.json'))).toBe(true);
    expect(await runCli(['transcripts', '--help'], streams)).toBe(0);
    expect(printed.at(-1)).toMatch(/^Usage: transcripts --root/);
  });
});
