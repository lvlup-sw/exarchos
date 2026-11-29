/**
 * A comment-policy pattern must finish on a short comment.
 * The loader can refuse the pattern instead.
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const GATE = path.join(REPO, 'tools/audit/gates/lint-comments.mjs');
const BUDGET_MS = 2500;
const PROBE = `${'a'.repeat(30)}X`;

const PLACEMENT = ['banner', 'trailing', 'in-body', 'non-jsdoc', 'detached', 'floating'] as const;
const PROSE_PATTERNS = ['semicolon', 'modal', 'contraction', 'perfect-tense', 'progressive-passive', 'latin-abbreviation'] as const;

type Slot = 'forbidden' | 'changelog' | 'allowed' | 'prose' | 'filler';

interface RunResult {
  out: string;
  code: number | null;
  signal: NodeJS.Signals | null;
}

function policyDocument(active: Partial<Record<Slot, string>>): unknown {
  const pick = (slot: Slot, fallback: string): string => active[slot] ?? fallback;
  return {
    version: 1,
    rule: 'State the constraint.',
    forbiddenOrdinals: [{ id: 'ordinal', pattern: pick('forbidden', 'DR-\\d+'), enabled: true, remedy: 'State the constraint.' }],
    allowedReferences: [{ id: 'ref', pattern: pick('allowed', 'https?://\\S+'), reason: 'A reader can open it.' }],
    changelogPatterns: [{ id: 'changelog', pattern: pick('changelog', '\\bformerly\\b'), enabled: true, remedy: 'Describe present behavior.' }],
    rules: ['comment-content', 'comment-placement', 'comment-prose'],
    exemptPaths: [],
    placement: {
      testCallees: ['it'],
      checks: PLACEMENT.map((id) => ({ id, enabled: true, message: 'Move the comment.' })),
    },
    prose: {
      skill: { canonical: 'skill.md', mirror: 'skill.md', version: '1.0.0' },
      steChecks: [
        { id: 'sentence-length', steRule: '6.3', limit: 25, enabled: true, remedy: 'Split the sentence.' },
        { id: 'paragraph-length', steRule: '6.6', limit: 6, enabled: true, remedy: 'Split the paragraph.' },
        ...PROSE_PATTERNS.map((id) => ({
          id,
          steRule: '8.1',
          pattern: id === 'semicolon' ? pick('prose', ';') : ';',
          enabled: true,
          remedy: 'Rewrite the sentence.',
        })),
        {
          id: 'filler',
          source: 'table',
          terms: [{ term: 'just', pattern: pick('filler', '\\bjust\\b'), use: 'Delete it.' }],
          enabled: true,
          remedy: 'Delete the filler.',
        },
      ],
      budgets: [
        { id: 'header-lines', lines: 15, enabled: true, remedy: 'Shorten the header.' },
        { id: 'doc-lines', lines: 10, enabled: true, remedy: 'Shorten the description.' },
      ],
    },
  };
}

function writePolicy(dir: string, name: string, active: Partial<Record<Slot, string>>): string {
  const file = path.join(dir, name);
  fs.writeFileSync(file, JSON.stringify(policyDocument(active)));
  return file;
}

function sourceFor(kind: 'ts' | 'sh', probe: string): string {
  if (kind === 'sh') return `# ${probe}\necho ok\n`;
  return `/**\n * ${probe}\n */\nexport const value = 1;\n`;
}

function runBounded(args: readonly string[], env: NodeJS.ProcessEnv, budgetMs: number): Promise<RunResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [...args], {
      cwd: REPO,
      env,
      detached: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    if (child.pid === undefined) {
      reject(new Error('the child process did not start'));
      return;
    }
    const pid = child.pid;
    let out = '';
    child.stdout?.setEncoding('utf8');
    child.stderr?.setEncoding('utf8');
    child.stdout?.on('data', (chunk: string) => {
      out += chunk;
    });
    child.stderr?.on('data', (chunk: string) => {
      out += chunk;
    });
    const killGroup = (): void => {
      try {
        process.kill(-pid, 'SIGKILL');
      } catch {
        return;
      }
    };
    const timer = setTimeout(killGroup, budgetMs);
    child.on('error', (error) => {
      clearTimeout(timer);
      killGroup();
      reject(error);
    });
    child.on('close', (code, signal) => {
      clearTimeout(timer);
      killGroup();
      resolve({ out, code, signal });
    });
  });
}

function libraryScript(): string {
  const href = (rel: string): string => JSON.stringify(pathToFileURL(path.join(REPO, rel)).href);
  return `
import { loadPolicy, PolicyError } from ${href('tools/audit/lib/comment-policy.mjs')};
import { classifyText } from ${href('tools/audit/lib/comment-classifier.mjs')};
import { steFindings } from ${href('tools/audit/lib/comment-ste.mjs')};
import { analyzeFile } from ${href('tools/audit/lib/comment-analysis.mjs')};
import { parseCommentFile } from ${href('tools/audit/lib/comment-parse.mjs')};

const mode = process.env.REDOS_MODE;
const policyPath = process.env.REDOS_POLICY;
const probe = process.env.REDOS_PROBE ?? '';
const repo = process.env.REDOS_REPO ?? '';
const rel = process.env.REDOS_REL ?? 'src/probe.ts';
const source = process.env.REDOS_SOURCE ?? '';

function boundedFailure(error) {
  if (error instanceof PolicyError) return true;
  const message = error instanceof Error ? error.message : String(error);
  return /timed out|time limit|deadline|exceeded|unsafe pattern|nested quantifier|invalid pattern|catastrophic|backtrack/i.test(message);
}

let policy;
try {
  policy = loadPolicy(policyPath);
} catch (error) {
  if (boundedFailure(error)) {
    console.log('DONE');
    process.exit(0);
  }
  console.log('THREW ' + (error instanceof Error ? error.message : String(error)));
  process.exit(1);
}

try {
  if (mode === 'classify') {
    const findings = classifyText(probe, policy);
    console.log('FINDINGS ' + findings.length);
  } else if (mode === 'ste') {
    const raw = '/**\\n * ' + probe + '\\n */\\n';
    const findings = steFindings(raw, policy.prose.steChecks);
    console.log('FINDINGS ' + findings.length);
  } else if (mode === 'analyze') {
    const parsed = parseCommentFile(rel, source, repo);
    const hit = parsed.blocks.some((block) => block.text.includes(probe));
    if (!hit) {
      console.log('MISSING_PROBE');
      process.exit(4);
    }
    const result = analyzeFile({
      relPath: rel,
      blocks: parsed.blocks,
      policy,
      entries: undefined,
      ...(parsed.syntax === undefined ? {} : { syntax: parsed.syntax }),
    });
    const findings = result.analyzed.reduce((sum, item) => sum + item.findings.length, 0);
    console.log('FINDINGS ' + findings);
  } else {
    console.log('THREW unknown mode');
    process.exit(1);
  }
} catch (error) {
  if (boundedFailure(error)) {
    console.log('DONE');
    process.exit(0);
  }
  console.log('THREW ' + (error instanceof Error ? error.message : String(error)));
  process.exit(1);
}
console.log('DONE');
`;
}

function libraryEnv(mode: 'classify' | 'ste' | 'analyze', policyPath: string, source = ''): NodeJS.ProcessEnv {
  return {
    ...process.env,
    REDOS_MODE: mode,
    REDOS_POLICY: policyPath,
    REDOS_PROBE: PROBE,
    REDOS_REPO: REPO,
    REDOS_REL: 'src/probe.ts',
    REDOS_SOURCE: source,
  };
}

function libraryFinished(result: RunResult): boolean {
  return result.signal === null && result.code === 0 && result.out.includes('DONE') && !result.out.includes('MISSING_PROBE');
}

function gateFinished(result: RunResult): boolean {
  if (result.signal !== null || result.code === null) return false;
  if (/eslint is not installed|could not spawn eslint|comment baseline not found|comment policy not found|is not valid JSON|did not parse/.test(result.out)) {
    return false;
  }
  return /lint-comments: (clean|findings)\b/.test(result.out) || /fail-closed/.test(result.out);
}

describe('comment policy patterns', () => {
  it('LinearPattern_OnTheProbeComment_ReachesTheMatcher', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'comment-redos-control-'));
    const scratch = fs.mkdtempSync(path.join(REPO, 'tests/support', '.comment-redos-'));
    try {
      const policyPath = writePolicy(dir, 'linear.json', { forbidden: 'X$' });
      const baseline = path.join(dir, 'baseline.tsv');
      fs.writeFileSync(baseline, '');
      const rel = path.relative(REPO, path.join(scratch, 'probe.sh'));
      fs.writeFileSync(path.join(scratch, 'probe.sh'), sourceFor('sh', PROBE));
      const [classified, gated] = await Promise.all([
        runBounded(['--input-type=module', '-e', libraryScript()], libraryEnv('classify', policyPath), BUDGET_MS),
        runBounded([GATE, '--no-admission', '--files', rel], { ...process.env, EXARCHOS_COMMENT_POLICY: policyPath, EXARCHOS_COMMENT_BASELINE: baseline }, BUDGET_MS),
      ]);
      expect(libraryFinished(classified), classified.out).toBe(true);
      expect(classified.out).toMatch(/FINDINGS [1-9]/);
      expect(gateFinished(gated), gated.out).toBe(true);
      expect(gated.out).toMatch(/lint-comments: findings\b/);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });

  it(
    'NestedQuantifier_InEveryPolicySlot_FinishesOrIsRefused',
    async () => {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'comment-redos-'));
      const scratch = fs.mkdtempSync(path.join(REPO, 'tests/support', '.comment-redos-'));
      const baseline = path.join(dir, 'baseline.tsv');
      fs.writeFileSync(baseline, '');
      const tsSource = sourceFor('ts', PROBE);
      const shellRel = path.relative(REPO, path.join(scratch, 'probe.sh'));
      const tsRel = path.relative(REPO, path.join(scratch, 'probe.ts'));
      fs.writeFileSync(path.join(scratch, 'probe.sh'), sourceFor('sh', PROBE));
      fs.writeFileSync(path.join(scratch, 'probe.ts'), tsSource);
      try {
        const cases: { name: string; run: () => Promise<RunResult>; accept: (result: RunResult) => boolean }[] = [
          {
            name: 'classify forbiddenOrdinals (a+)+$',
            run: () => runBounded(['--input-type=module', '-e', libraryScript()], libraryEnv('classify', writePolicy(dir, 'forbidden.json', { forbidden: '(a+)+$' })), BUDGET_MS),
            accept: libraryFinished,
          },
          {
            name: 'classify changelogPatterns (a+)+b',
            run: () => runBounded(['--input-type=module', '-e', libraryScript()], libraryEnv('classify', writePolicy(dir, 'changelog.json', { changelog: '(a+)+b' })), BUDGET_MS),
            accept: libraryFinished,
          },
          {
            name: 'classify allowedReferences ((a+)+)+$',
            run: () => runBounded(['--input-type=module', '-e', libraryScript()], libraryEnv('classify', writePolicy(dir, 'allowed.json', { allowed: '((a+)+)+$' })), BUDGET_MS),
            accept: libraryFinished,
          },
          {
            name: 'prose pattern exec (a+)+$',
            run: () => runBounded(['--input-type=module', '-e', libraryScript()], libraryEnv('ste', writePolicy(dir, 'prose.json', { prose: '(a+)+$' })), BUDGET_MS),
            accept: libraryFinished,
          },
          {
            name: 'prose filler exec (a+)+b',
            run: () => runBounded(['--input-type=module', '-e', libraryScript()], libraryEnv('ste', writePolicy(dir, 'filler.json', { filler: '(a+)+b' })), BUDGET_MS),
            accept: libraryFinished,
          },
          {
            name: 'analyzeFile content (a+)+$',
            run: () => runBounded(['--input-type=module', '-e', libraryScript()], libraryEnv('analyze', writePolicy(dir, 'analyze-content.json', { forbidden: '(a+)+$' }), tsSource), BUDGET_MS),
            accept: libraryFinished,
          },
          {
            name: 'analyzeFile prose (a+)+$',
            run: () => runBounded(['--input-type=module', '-e', libraryScript()], libraryEnv('analyze', writePolicy(dir, 'analyze-prose.json', { prose: '(a+)+$' }), tsSource), BUDGET_MS),
            accept: libraryFinished,
          },
          {
            name: 'lint-comments shell scan (a+)+$',
            run: () =>
              runBounded(
                [GATE, '--no-admission', '--files', shellRel],
                { ...process.env, EXARCHOS_COMMENT_POLICY: writePolicy(dir, 'gate-shell.json', { forbidden: '(a+)+$' }), EXARCHOS_COMMENT_BASELINE: baseline },
                BUDGET_MS,
              ),
            accept: gateFinished,
          },
          {
            name: 'lint-comments eslint prose (a+)+$',
            run: () =>
              runBounded(
                [GATE, '--no-admission', '--files', tsRel],
                { ...process.env, EXARCHOS_COMMENT_POLICY: writePolicy(dir, 'gate-ts.json', { prose: '(a+)+$' }), EXARCHOS_COMMENT_BASELINE: baseline },
                BUDGET_MS,
              ),
            accept: gateFinished,
          },
        ];
        const results = await Promise.all(cases.map(async (entry) => ({ entry, result: await entry.run() })));
        const stalled = results.filter(({ entry, result }) => !entry.accept(result));
        expect(
          stalled.map(({ entry, result }) => `${entry.name} code=${String(result.code)} signal=${String(result.signal)} out=${result.out.slice(-400)}`),
        ).toEqual([]);
      } finally {
        fs.rmSync(dir, { recursive: true, force: true });
        fs.rmSync(scratch, { recursive: true, force: true });
      }
    },
    20_000,
  );
});
