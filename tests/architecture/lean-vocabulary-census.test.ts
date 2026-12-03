/**
 * The lean v3 vocabulary census of lvlup-sw/remit#2348.
 * `src/` holds none of these tokens: legacy, migrat, retired, RESERVED(, modelcontextprotocol, mcp: and the four composite tool names.
 * `tests/` and `tools/` hold none of the four composite tool names.
 * The census reads comments too, because a comment that names a removed shape keeps the old surface alive.
 * It reads only the files that git tracks. Each rule is proven on a planted line.
 */

import { beforeAll, describe, expect, it } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { execFileAsync } from '../../tools/test-helpers/spawn.js';

const ROOT = path.resolve(__dirname, '../..');

/** The four composite tool names. The census builds them, so this file does not hold them literally. */
const COMPOSITE_NAMES: readonly string[] = ['workflow', 'event', 'orchestrate', 'view'].map((name) => ['remit', name].join('_'));

/** The forbidden tokens of `src/`, matched without case. */
const SOURCE_TOKENS: readonly string[] = [
  'legacy', 'migrat', 'retired', 'RESERVED(', 'modelcontextprotocol', 'mcp:',
  ...COMPOSITE_NAMES,
];

/** Generated files. A generator writes them, so the census reads their generator instead. */
const SOURCE_EXEMPT: ReadonlySet<string> = new Set([
  'src/install/runtimes/embedded.ts',
]);

/** The files of `tests/` and `tools/` that keep a composite tool name, each with the reason. */
const TREE_EXEMPT: ReadonlyMap<string, string> = new Map([
  ['tests/unit/verbs/settle/handler-decisions.test.ts', 'owned by #2356'],
]);

/** The tracked files under one top-level directory, as repo-relative paths with forward slashes. */
async function tracked(dir: string): Promise<string[]> {
  const out = await execFileAsync('git', ['ls-files', '-z', '--', dir], { cwd: ROOT });
  return out.split('\0').filter((file) => file !== '' && fs.existsSync(path.join(ROOT, file))).sort();
}

/** The hits of each token in one text, as `file:line token`. */
function hits(file: string, text: string, tokens: readonly string[]): string[] {
  const found: string[] = [];
  text.split('\n').forEach((line, index) => {
    const lower = line.toLowerCase();
    for (const token of tokens) if (lower.includes(token.toLowerCase())) found.push(`${file}:${index + 1} ${token}`);
  });
  return found;
}

/** The hits in each file of a list, minus the exempt files. */
function scan(files: readonly string[], tokens: readonly string[], exempt: { has(file: string): boolean }): string[] {
  return files.filter((file) => !exempt.has(file))
    .flatMap((file) => hits(file, fs.readFileSync(path.join(ROOT, file), 'utf8'), tokens));
}

describe('lean v3 vocabulary census', () => {
  let source: string[] = [];
  let tests: string[] = [];
  let tools: string[] = [];

  beforeAll(async () => {
    [source, tests, tools] = await Promise.all([tracked('src'), tracked('tests'), tracked('tools')]);
  });

  /** The census reads real trees, so an empty walk cannot pass. */
  it('Census_ReadsTheSourceTestAndToolTrees', () => {
    expect(source.length).toBeGreaterThan(300);
    expect(tests.length).toBeGreaterThan(500);
    expect(tools.length).toBeGreaterThan(100);
  });

  /** No source file holds a forbidden token. */
  it('Source_HoldsNoForbiddenToken', () => {
    expect(scan(source, SOURCE_TOKENS, SOURCE_EXEMPT)).toEqual([]);
  });

  /** No test or tool file holds a composite tool name. */
  it('TestsAndTools_HoldNoCompositeToolName', () => {
    expect(scan([...tests, ...tools], COMPOSITE_NAMES, TREE_EXEMPT)).toEqual([]);
  });

  /** Each exemption names a tracked file, so a stale exemption fails here. */
  it('EachExemption_NamesATrackedFile', () => {
    for (const file of SOURCE_EXEMPT) expect(source, file).toContain(file);
    for (const file of TREE_EXEMPT.keys()) expect([...tests, ...tools], file).toContain(file);
  });

  /** Each token fires on a planted line, in any case. */
  it('EachToken_FiresOnAPlantedLine', () => {
    expect(COMPOSITE_NAMES).toHaveLength(4);
    for (const token of SOURCE_TOKENS) {
      expect(hits('planted.ts', `const x = '${token.toUpperCase()}';`, SOURCE_TOKENS), token).toHaveLength(1);
    }
  });
});
