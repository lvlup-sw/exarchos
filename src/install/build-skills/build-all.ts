import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { collectReferencedFiles } from './reference-links.js';
import { assertPortableSkill } from '../vocabulary-lint.js';

function findSkills(content: string): string[] {
  if (!existsSync(content)) return [];
  return readdirSync(content, { withFileTypes: true }).flatMap((domain) => {
    if (!domain.isDirectory()) return [];
    const skills = join(content, domain.name, 'skills');
    if (!existsSync(skills)) return [];
    return readdirSync(skills, { withFileTypes: true })
      .filter((skill) => skill.isDirectory() && existsSync(join(skills, skill.name, 'SKILL.md')))
      .map((skill) => join(skills, skill.name));
  }).sort();
}

/** Remove stale files and directories from the generated tree without following symlinks. */
function prune(root: string, output: ReadonlyMap<string, Buffer>): boolean {
  let hasOutput = false;
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    const path = join(root, entry.name);
    const kept = entry.isDirectory() ? prune(path, output) : output.has(path);
    if (kept) hasOutput = true;
    else rmSync(path, { recursive: entry.isDirectory() });
  }
  return hasOutput;
}

/** Copy one portable entry point and its reachable references per authored skill. */
export function buildAllSkills({ srcDir, outDir }: { srcDir: string; outDir: string }): number {
  const skills = findSkills(srcDir);
  if (skills.length === 0) throw new Error(`[build:skills] no SKILL.md files found under ${srcDir}`);

  const sources = new Map<string, string>();
  const output = new Map<string, Buffer>();
  const root = resolve(outDir);
  for (const skill of skills) {
    const name = basename(skill);
    const previous = sources.get(name);
    if (previous !== undefined) throw new Error(`[build:skills] duplicate skill ${name}: ${previous} and ${skill}`);
    sources.set(name, skill);

    const override = readdirSync(skill).find((file) => /^SKILL\..+\.md$/.test(file));
    if (override !== undefined) throw new Error(`[build:skills] harness override ${join(skill, override)}; author one shared SKILL.md`);

    const entry = join(skill, 'SKILL.md');
    const body = readFileSync(entry);
    assertPortableSkill(body.toString('utf8'), entry);
    const dest = join(root, 'standard', name);
    output.set(join(dest, 'SKILL.md'), body);

    const references = join(skill, 'references');
    for (const [ref, bytes] of collectReferencedFiles(body.toString('utf8'), references)) {
      if (/\.md(?:arkdown)?$/i.test(ref)) assertPortableSkill(bytes.toString('utf8'), join(references, ref));
      output.set(join(dest, 'references', ref), bytes);
    }
  }

  for (const [path, bytes] of output) {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, bytes);
  }
  prune(root, output);
  return skills.length;
}
