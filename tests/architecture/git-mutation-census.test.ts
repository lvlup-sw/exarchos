/**
 * Remit observes Git and never writes to it. It stores capsules in its own state directory and searches envelope fields only.
 * The census scans `src/` for a Git hook installer, a `refs/remit/` ref, a trailer writer and a Git write command.
 * It also checks that the capsule search reads no body field.
 * Each rule is proven non-vacuous on a planted line.
 */

import { describe, expect, it } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';

const SRC = path.resolve(__dirname, '../../src');

/** The search module. It must read no task instructions, bound knowledge or design-record text. */
const SEARCH_MODULE = 'projections/views/lifecycle/find.ts';

/** One forbidden pattern and its reason. */
interface CensusRule {
  readonly id: string;
  readonly pattern: RegExp;
  readonly reason: string;
}

const GIT_RULES: readonly CensusRule[] = [
  { id: 'hook-installer', pattern: /\.git[\\/]+hooks\b|['"`]hooks[\\/]+(?:pre|post)-[a-z-]+['"`]/u, reason: 'installs a Git hook' },
  { id: 'remit-ref', pattern: /refs\/remit\//u, reason: 'names a Remit ref in the product repository' },
  { id: 'trailer', pattern: /interpret-trailers|--trailer\b/u, reason: 'writes a commit trailer' },
  {
    id: 'git-write',
    pattern: /\[\s*['"](?:commit|update-ref|push|notes|tag|merge|rebase|cherry-pick|am|apply)['"]\s*,/u,
    reason: 'runs a Git command that writes',
  },
];

const BODY_FIELDS: readonly CensusRule[] = [
  { id: 'instructions', pattern: /\binstructions\b/u, reason: 'reads task instructions' },
  { id: 'bound-knowledge', pattern: /\bboundKnowledge\b|\bknowledgeSlice\b|\bknowledge\.(?:rationale|patterns|glossary)\b/u, reason: 'reads bound knowledge text' },
  { id: 'design-record', pattern: /\bdesignRecord\b|\brawBytes\b/u, reason: 'reads design-record text' },
];

/** Every TypeScript module under `dir`, as repository-relative paths below `src/`. */
function modules(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...modules(full));
    else if (entry.name.endsWith('.ts') && !entry.name.endsWith('.d.ts')) out.push(path.relative(SRC, full).split(path.sep).join('/'));
  }
  return out.sort();
}

/** A line that is only comment text. A comment cannot read a field or run a command. */
const COMMENT_LINE = /^\s*(?:\/\/|\/\*\*?|\*)/u;

/** The violations of `rules` in one source text, as `file:line rule`. Comment lines do not count. */
function violations(file: string, text: string, rules: readonly CensusRule[]): string[] {
  const found: string[] = [];
  text.split('\n').forEach((line, index) => {
    if (COMMENT_LINE.test(line)) return;
    for (const rule of rules) if (rule.pattern.test(line)) found.push(`${file}:${index + 1} ${rule.id}`);
  });
  return found;
}

describe('Git and discovery census', () => {
  const files = modules(SRC);

  /** The scan reads a real population, so an empty walk cannot pass. */
  it('Census_ScansTheSourceTree', () => {
    expect(files.length).toBeGreaterThan(300);
    expect(files).toContain(SEARCH_MODULE);
  });

  /** No module installs a hook, names a Remit ref, writes a trailer or runs a Git write command. */
  it('Source_HasNoGitMutation', () => {
    const found = files.flatMap((file) => violations(file, fs.readFileSync(path.join(SRC, file), 'utf8'), GIT_RULES));
    expect(found).toEqual([]);
  });

  /** The capsule search reads envelope fields only. */
  it('Search_ReadsNoBodyField', () => {
    expect(violations(SEARCH_MODULE, fs.readFileSync(path.join(SRC, SEARCH_MODULE), 'utf8'), BODY_FIELDS)).toEqual([]);
  });

  /** Each rule fires on a planted line, so a broken pattern cannot pass the census. */
  it('EachRule_FiresOnAPlantedLine', () => {
    const planted: Record<string, string> = {
      'hook-installer': "fs.writeFileSync(path.join(root, '.git/hooks/post-commit'), script);",
      'remit-ref': "git(['update-ref', 'refs/remit/capsules/1', sha]);",
      trailer: "git(['interpret-trailers', '--trailer', 'Remit-Capsule: x']);",
      'git-write': "run(['commit', '-m', 'capsule']);",
      instructions: 'const text = task.taskContext.instructions;',
      'bound-knowledge': 'const text = task.taskContext.boundKnowledge;',
      'design-record': 'const text = bundle.designRecord.text;',
    };
    for (const rule of [...GIT_RULES, ...BODY_FIELDS]) {
      expect(violations('planted.ts', planted[rule.id] ?? '', [rule]), rule.id).toHaveLength(1);
    }
  });
});
