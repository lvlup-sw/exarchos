import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

declare const EXARCHOS_SKILL_LIBRARY: string | undefined;

type Library = Readonly<Record<string, Readonly<Record<string, string>>>>;

/** Reads the one standard projection, including the runtime-neutral render of orchestration skills. */
export function readSkillLibrary(repoRoot: string): Library {
  const library: Record<string, Record<string, string>> = {};
  const rendered = join(repoRoot, 'rendered', 'skills');
  for (const tree of ['standard', 'generic']) {
    const root = join(rendered, tree);
    for (const entry of readdirSync(root, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const skill = join(root, entry.name);
      const files = Object.fromEntries(readdirSync(skill, { recursive: true, encoding: 'utf8' })
        .filter((file) => statSync(join(skill, file)).isFile())
        .map((file) => [file.replaceAll('\\', '/'), readFileSync(join(skill, file), 'utf8')]));
      if (files['SKILL.md'] !== undefined) library[entry.name] = files;
    }
  }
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
  const library = typeof EXARCHOS_SKILL_LIBRARY === 'string'
    ? JSON.parse(EXARCHOS_SKILL_LIBRARY) as Library
    : readSkillLibrary(fileURLToPath(new URL('../../', import.meta.url)));
  if (command === 'list' && args.length === 1) {
    process.stdout.write(`${Object.keys(library).sort().join('\n')}\n`);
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
