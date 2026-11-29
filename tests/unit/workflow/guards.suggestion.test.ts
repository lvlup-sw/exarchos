/**
 * Every `suggestedFix.params` payload in `guards.ts` that targets `exarchos_workflow` must use
 * `action: 'update'`. The `set` action is not registered, so a `set` payload gives the agent an
 * unknown-action error. The test scans the source text, because a call to each failure path needs
 * many state shapes.
 */

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const GUARDS_FILE = join(__dirname, '../../../src/workflow/guards.ts');

describe('Guards suggestedFix migration (Wave 5 / Task 5.1, #1341)', () => {
  /**
   * The ten update payloads remain. The completion guard points to settle in its diagnostic.
   * It cannot construct a settle payload without the capsule and the batch.
   */
  it('GuardsSuggestedFix_PointsAtCanonicalUpdateAction', () => {
    const source = readFileSync(GUARDS_FILE, 'utf-8');

    const setPattern = /action:\s*['"]set['"]/g;
    const setMatches = source.match(setPattern) ?? [];

    expect(
      setMatches.length,
      `guards.ts must not emit \`action: 'set'\` in any suggestedFix payload. ` +
        `Found ${setMatches.length} occurrence(s). Action 'set' was removed in v2.11's ` +
        `DR-4 substrate cut (#1332); use canonical 'update' (#1340 / Wave 0).`,
    ).toBe(0);

    const updatePattern = /action:\s*['"]update['"]/g;
    const updateMatches = source.match(updatePattern) ?? [];
    expect(source.match(/action:\s*['"]task_complete['"]/g) ?? [], 'no guard suggests the retired task_complete').toEqual([]);
    expect(source).toContain('Settle the batch that holds each task');
    expect(updateMatches.length).toBeGreaterThanOrEqual(10);
  });
});
