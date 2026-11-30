/** Generates the local CLI orientation block shipped with Exarchos. */

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { BINDING_SOURCE_FILE, renderBindingBlock } from './binding.js';
import { isMainModule } from '../utils/main-module.js';

export const BINDING_BLOCK = 'binding/standard/block.md';

export function readRenderedBinding(root: string): string {
  const source = join(root, 'content', 'harness', 'binding', BINDING_SOURCE_FILE);
  return renderBindingBlock(readFileSync(source, 'utf8'));
}

if (isMainModule(import.meta.url)) {
  const root = process.cwd();
  const target = join(root, BINDING_BLOCK);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, readRenderedBinding(root));
}
