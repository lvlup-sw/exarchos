/**
 * The lean v3 vocabulary census of lvlup-sw/remit#2348.
 * `src/` holds none of these tokens: legacy, migrat, retired, RESERVED(, modelcontextprotocol, mcp: and the four composite tool names.
 * The census reads comments too, because a comment that names a removed shape keeps the old surface alive.
 * Generated files are the only exemption. Each rule is proven on a planted line.
 */

import { describe, expect, it } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';

const SRC = path.resolve(__dirname, '../../src');

/** The forbidden tokens, matched without case. */
const TOKENS: readonly string[] = [
  'legacy', 'migrat', 'retired', 'RESERVED(', 'modelcontextprotocol', 'mcp:',
  'remit_workflow', 'remit_event', 'remit_orchestrate', 'remit_view',
];

/** Generated files. A generator writes them, so the census reads their generator instead. */
const EXEMPT: ReadonlySet<string> = new Set([
  'install/runtimes/embedded.ts',
]);

/** Every file under `dir`, as a path below `src/` with forward slashes. */
function files(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...files(full));
    else out.push(path.relative(SRC, full).split(path.sep).join('/'));
  }
  return out.sort();
}

/** The hits of each token in one text, as `file:line token`. */
function hits(file: string, text: string): string[] {
  const found: string[] = [];
  text.split('\n').forEach((line, index) => {
    const lower = line.toLowerCase();
    for (const token of TOKENS) if (lower.includes(token.toLowerCase())) found.push(`${file}:${index + 1} ${token}`);
  });
  return found;
}

describe('lean v3 vocabulary census', () => {
  const tree = files(SRC);

  /** The census reads a real tree, so an empty walk cannot pass. */
  it('Census_ReadsTheSourceTree', () => {
    expect(tree.length).toBeGreaterThan(300);
  });

  /** No source file holds a forbidden token. */
  it('Source_HoldsNoForbiddenToken', () => {
    const found = tree.filter((file) => !EXEMPT.has(file))
      .flatMap((file) => hits(file, fs.readFileSync(path.join(SRC, file), 'utf8')));
    expect(found).toEqual([]);
  });

  /** Each token fires on a planted line, in any case. */
  it('EachToken_FiresOnAPlantedLine', () => {
    for (const token of TOKENS) {
      expect(hits('planted.ts', `const x = '${token.toUpperCase()}';`), token).toHaveLength(1);
    }
  });
});
