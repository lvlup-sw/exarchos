import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import matter from 'gray-matter';
import { readSkillLibrary } from '../../src/install/build-skills/library.js';

const root = fileURLToPath(new URL('../../', import.meta.url));
const output = join(root, 'skills');
const check = process.argv.includes('--check');
const library = readSkillLibrary(root);
const stale = new Set(existsSync(output) ? readdirSync(output) : []);

for (const [name, files] of Object.entries(library)) {
  if (name === '_shared') continue;
  const source = files['SKILL.md'];
  if (source === undefined) throw new Error(`Skill ${name} lacks SKILL.md.`);
  const { data } = matter(source);
  if (data.name !== name || typeof data.description !== 'string' || !data.description.trim()) {
    throw new Error(`Skill ${name} lacks valid discovery metadata.`);
  }
  const content = [
    '---',
    `name: ${name}`,
    `description: ${JSON.stringify(data.description)}`,
    '---',
    '',
    `Run \`exarchos skills get ${name}\` and follow the returned skill.`,
    `Read its relative references with \`exarchos skills get ${name} <relative-path>\`, for example \`references/example.md\`.`,
    'For a path like `@skills/<skill>/<path>`, run `exarchos skills get <skill> <path>`. Use `_shared` as the skill name for shared references.',
    'If the CLI is unavailable, use the Exarchos installation instructions before continuing.',
    '',
  ].join('\n');
  const path = join(output, name, 'SKILL.md');
  if (check) {
    if (!existsSync(path) || readFileSync(path, 'utf8').replaceAll('\r\n', '\n') !== content) {
      process.stderr.write(`${name}: plugin stub differs from its rendered source.\n`);
      process.exitCode = 1;
    }
  } else {
    mkdirSync(join(output, name), { recursive: true });
    writeFileSync(path, content);
  }
  stale.delete(name);
}
for (const name of stale) {
  if (check) {
    process.stderr.write(`${name}: plugin stub has no rendered source.\n`);
    process.exitCode = 1;
  } else {
    rmSync(join(output, name), { recursive: true, force: true });
  }
}
