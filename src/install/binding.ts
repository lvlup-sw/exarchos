/**
 * Renders the binding directive. The directive source is
 * `content/harness/binding/binding.md`. One marker-fenced block serves every runtime.
 * The markers let a later render replace the block without a change to the text around it.
 * `build-binding.ts` writes the block to `binding/standard/block.md`.
 */

import { assertPortableSkill } from './vocabulary-lint.js';

/** Source-of-truth directive filename under `content/harness/binding/`. */
export const BINDING_SOURCE_FILE = 'binding.md';

/** Fence opening the generated binding region. */
export const BINDING_MARKER_START = '<!-- remit:binding:start -->';

/** Fence closing the generated binding region. */
export const BINDING_MARKER_END = '<!-- remit:binding:end -->';

/**
 * Wrap the binding directive `body` in the marker fence.
 * The same portability check as for shared skills rejects stale rendering directives.
 */
export function renderBindingBlock(body: string): string {
  assertPortableSkill(body, BINDING_SOURCE_FILE);
  return `${BINDING_MARKER_START}\n${body.trim()}\n${BINDING_MARKER_END}\n`;
}
