import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const REFERENCES_LINK = /references\/([A-Za-z0-9._\-/]+)/g;

/** Walk local references once, including indirect links. Skip files that a skill never reaches. */
export function collectReferencedFiles(entry: string, root: string): Map<string, Buffer> {
  const files = new Map<string, Buffer>();
  const pending = [entry];
  for (const body of pending) {
    for (const match of body.matchAll(REFERENCES_LINK)) {
      const name = match[1]?.replace(/\.+$/, '');
      if (name === undefined || files.has(name) || name.split('/').some((segment) => !segment || segment === '.' || segment === '..')) continue;
      const file = join(root, name);
      if (!existsSync(file) || !statSync(file).isFile()) continue;
      const bytes = readFileSync(file);
      files.set(name, bytes);
      if (/\.md(?:arkdown)?$/i.test(name)) pending.push(bytes.toString('utf8'));
    }
  }
  return files;
}
