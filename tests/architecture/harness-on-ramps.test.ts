/**
 * The harness on-ramps are authored content under `content/harness/`: the
 * runtime maps and the binding directive.
 *
 * The codegen that embeds the runtime maps in the binary must find its inputs
 * there.
 */

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, '../../');
const HARNESS_ROOT = join(REPO_ROOT, 'content/harness');

describe('HarnessOnRamps', () => {
  /**
   * `embedded.ts` is the only output of the codegen, and it names each runtime
   * that it embeds. The comparison proves that the codegen read these maps.
   */
  it('AfterMove_RuntimeCodegenStillResolves', () => {
    const runtimesDir = join(HARNESS_ROOT, 'runtimes');
    expect(existsSync(runtimesDir)).toBe(true);

    const maps = readdirSync(runtimesDir).filter((f) => f.endsWith('.yaml'));
    expect(maps.length, 'no runtime maps under the harness root').toBeGreaterThan(0);

    const embedded = readFileSync(
      join(REPO_ROOT, 'src/install/runtimes/embedded.ts'),
      'utf8',
    );
    for (const map of maps) {
      const id = map.replace(/\.yaml$/, '');
      expect(embedded, `embedded.ts does not carry runtime '${id}'`).toContain(
        `"name": "${id}"`,
      );
    }
  });

  it('BindingSourceAndOutput_ResolveWithoutHooks', () => {
    expect(existsSync(join(HARNESS_ROOT, 'binding/binding.md'))).toBe(true);
    expect(existsSync(join(REPO_ROOT, 'binding/standard/block.md'))).toBe(true);
    expect(existsSync(join(REPO_ROOT, 'hooks/hooks.json'))).toBe(false);
  });

  /** A retired root that stays on disk invites an edit of a copy that nothing reads. */
  it('RetiredSourceRoots_AreGone', () => {
    for (const stale of ['runtimes', 'hooks-src', 'binding-src']) {
      expect(existsSync(join(REPO_ROOT, stale)), `${stale}/ still exists`).toBe(false);
    }
  });
});
