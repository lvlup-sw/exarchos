import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

declare const COMPILED_SKILL_LIBRARY: string | undefined;

type Library = Readonly<Record<string, Readonly<Record<string, string>>>>;

/** Reads the text resources under one skill or the shared reference directory. */
function readResources(root: string): Record<string, string> {
  return Object.fromEntries(readdirSync(root, { recursive: true, encoding: 'utf8' })
    .filter((file) => statSync(join(root, file)).isFile())
    .map((file) => [file.replaceAll('\\', '/'), readFileSync(join(root, file), 'utf8')]));
}

/** Reads the one standard projection, including the runtime-neutral render of orchestration skills. */
export function readSkillLibrary(repoRoot: string): Library {
  const library: Record<string, Record<string, string>> = {};
  const rendered = join(repoRoot, 'rendered', 'skills');
  for (const tree of ['standard', 'generic']) {
    const root = join(rendered, tree);
    for (const entry of readdirSync(root, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const skill = join(root, entry.name);
      const files = readResources(skill);
      if (files['SKILL.md'] !== undefined) library[entry.name] = files;
    }
  }
  const sharedResources = readResources(join(repoRoot, 'content', '_shared'));
  const usedSharedResources: Record<string, string> = {};
  for (const skill of Object.values(library)) {
    for (const file of Object.values(skill)) {
      for (const [reference, path] of file.matchAll(/@skills\/_shared\/([\w./-]+\.md)\b/g)) {
        if (path === undefined) throw new Error(`Invalid shared skill reference: ${reference}`);
        const content = sharedResources[path];
        if (content === undefined) throw new Error(`Skill resource does not resolve: ${reference}`);
        usedSharedResources[path] = content;
      }
    }
  }
  library._shared = usedSharedResources;
  return library;
}

/** Emits a skill or one of its references from the version-matched offline library. */
export function runSkillLibrary(args: string[]): number {
  const [command, name, file = 'SKILL.md'] = args;
  const usage = 'Usage: exarchos skills list | exarchos skills get <name> [reference]\n';
  if (!command || command === '--help' || command === '-h') {
    process.stdout.write(usage);
    return 0;
  }
  const library = typeof COMPILED_SKILL_LIBRARY === 'string'
    ? JSON.parse(COMPILED_SKILL_LIBRARY) as Library
    : readSkillLibrary(fileURLToPath(new URL('../../../', import.meta.url)));
  if (command === 'list' && args.length === 1) {
    const skills = Object.keys(library).filter((name) => name !== '_shared').sort();
    process.stdout.write(`${skills.join('\n')}\n`);
    return 0;
  }
  if (command === 'get' && name && args.length <= 3) {
    const skill = Object.hasOwn(library, name) ? library[name] : undefined;
    const content = skill && Object.hasOwn(skill, file) ? skill[file] : undefined;
    if (content !== undefined) {
      process.stdout.write(content);
      return 0;
    }
    process.stderr.write(`No Exarchos skill resource: ${name}/${file}. Run exarchos skills list to see available skills.\n`);
    return 2;
  }
  process.stderr.write(usage);
  return 2;
}
