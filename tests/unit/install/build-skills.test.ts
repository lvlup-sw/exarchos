import { afterEach, describe, expect, it } from 'vitest';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { buildAllSkills } from '../../../src/install/build-skills.js';
import { rmrf } from '../../../tools/test-helpers/temp-dir.js';

const sandboxes: string[] = [];

function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'portable-skills-'));
  sandboxes.push(root);
  const srcDir = join(root, 'content');
  const outDir = join(root, 'rendered', 'skills');
  const skill = join(srcDir, 'design', 'skills', 'decompose');
  return { skill, outDir, build: () => buildAllSkills({ srcDir, outDir }) };
}

function write(file: string, data: string | Buffer): void {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, data);
}

afterEach(() => {
  for (const root of sandboxes.splice(0)) rmrf(root);
});

describe('shared skill projection', () => {
  it('copies one entry point and only its reachable references, pruning the old harness trees', () => {
    const { skill, outDir, build } = fixture();
    const body = '# Decompose\n\nRead [the guide](references/guide.md).\n';
    write(join(skill, 'SKILL.md'), body);
    write(join(skill, 'references', 'guide.md'), 'See [the fixture](references/case.bin).');
    const bytes = Buffer.from([0, 19, 255]);
    write(join(skill, 'references', 'case.bin'), bytes);
    write(join(skill, 'references', 'unused.md'), 'Discarded draft.');
    write(join(outDir, 'claude', 'decompose', 'SKILL.md'), 'old variant');
    write(join(outDir, 'standard', 'old-skill', 'SKILL.md'), 'removed skill');

    expect(build()).toBe(1);
    expect(readdirSync(outDir)).toEqual(['standard']);
    expect(readdirSync(join(outDir, 'standard'))).toEqual(['decompose']);
    const dir = join(outDir, 'standard', 'decompose');
    expect(readFileSync(join(dir, 'SKILL.md'), 'utf8')).toBe(body);
    expect(readdirSync(join(dir, 'references')).sort()).toEqual(['case.bin', 'guide.md']);
    expect(readFileSync(join(dir, 'references', 'case.bin'))).toEqual(bytes);
  });

  it('rejects a host override and leaves the generated catalog untouched', () => {
    const { skill, outDir, build } = fixture();
    write(join(skill, 'SKILL.md'), 'Shared instructions.');
    write(join(skill, 'SKILL.claude.md'), 'Host-specific instructions.');
    const existing = join(outDir, 'standard', 'decompose', 'SKILL.md');
    write(existing, 'Previously generated instructions.');
    expect(build).toThrow(/harness override.*SKILL\.claude\.md/);
    expect(readFileSync(existing, 'utf8')).toBe('Previously generated instructions.');
  });

  it('rejects a host-specific directive in a reachable reference', () => {
    const { skill, build } = fixture();
    write(join(skill, 'SKILL.md'), 'Read references/guide.md.');
    write(join(skill, 'references', 'guide.md'), 'Collect results with {{SUBAGENT_RESULT_API}}.');
    expect(build).toThrow(/guide\.md:1:.*harness-specific/);
  });

  it('refuses to project an empty catalog', () => {
    expect(fixture().build).toThrow(/no SKILL\.md files/);
  });
});
