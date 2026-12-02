/**
 * Outcome test for `remit find`, run through the compiled binary.
 *
 * A search over envelope fields returns pins and appends no event. The pin opens with `capsule`.
 * `export` carries the bound-knowledge notice.
 */

import { describe, expect, it } from 'vitest';
import { prepareApprovedFeature, runCli, withOutcomeWorkspace } from './_helpers/cli-workflow.js';

describe('find outcome', () => {
  /** A task id finds its capsule, an unknown term finds nothing, and neither search writes an event. */
  it('Find_ByTaskId_ReturnsThePinAndWritesNothing', async () => {
    await withOutcomeWorkspace(async (ws) => {
      const featureId = 'outcome-find';
      const prepared = await prepareApprovedFeature(ws, featureId);
      expect(prepared.result.status, `${prepared.result.stdout}\n${prepared.result.stderr}`).toBe(0);
      const before = await runCli(ws, ['inspect', '-f', featureId, '--json']);
      const eventCount = (before.json?.data as { eventCount: number }).eventCount;

      const found = await runCli(ws, ['find', '-q', 'alpha', '--all', '--json']);
      expect(found.status, `${found.stdout}\n${found.stderr}`).toBe(0);
      expect(found.json).toMatchObject({
        success: true,
        data: { scope: 'all', total: 1, hits: [{ streamId: featureId, capsuleVersion: 1, custody: 'ok', matched: expect.arrayContaining(['taskIds']) }] },
      });

      const missing = await runCli(ws, ['find', '-q', 'kubernetes', '-f', featureId, '--json']);
      expect(missing.json).toMatchObject({ success: true, data: { total: 0, hits: [] } });

      const opened = await runCli(ws, ['capsule', '--stream-id', featureId, '--capsule-version', '1', '--json']);
      expect(opened.json, `${opened.stdout}\n${opened.stderr}`).toMatchObject({ success: true });

      const after = await runCli(ws, ['inspect', '-f', featureId, '--json']);
      expect((after.json?.data as { eventCount: number }).eventCount).toBe(eventCount);

      const exported = await runCli(ws, ['export', '-f', featureId, '-o', `${ws.root}/find-export.zip`, '--json']);
      expect(exported.json).toMatchObject({ success: true, data: { notice: expect.stringContaining('Remit does not redact it') } });
    });
  });
});
