/** Smoke-test the one catalog installed across harnesses. */
import { readFileSync, readdirSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { load } from 'js-yaml';

const root = resolve(import.meta.dirname, '../../rendered/skills');

describe('shared skill catalog smoke test', () => {
  it('ships one catalog of discoverable skill records', () => {
    expect(readdirSync(root)).toEqual(['standard']);
    const shared = join(root, 'standard');
    const names = readdirSync(shared);
    expect(names).toEqual(expect.arrayContaining(['decompose', 'delegate', 'refactor', 'test-campaign']));
    for (const name of names) {
      const file = readFileSync(join(shared, name, 'SKILL.md'), 'utf8');
      const frontmatter = /^---\r?\n([\s\S]*?)\r?\n---/.exec(file)?.[1];
      expect(load(frontmatter ?? '')).toEqual(expect.objectContaining({ name, description: expect.any(String) }));
    }
  });
});
