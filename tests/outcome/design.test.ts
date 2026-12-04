/**
 * Outcome test for `remit design`, run through the compiled binary.
 * A record under 4 KB on disk makes a text read point to the file of the record. Each unit then has no intent part.
 * With no record file, the context of a task, a find with the full-text index and a unit read return units.
 * The flags of a current read, a history read and an export reach the handler.
 * No read writes an event.
 */

import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { prepareApprovedFeature, runCli, withOutcomeWorkspace } from './_helpers/cli-workflow.js';

describe('design outcome', () => {
  /**
   * A prepared feature with its small record on disk gives a pointer to the file. With the file removed, it gives a context,
   * a find hit, a unit, its current units, a history and an export from the bundle store. The reads append no event.
   */
  it('Design_EachReadThroughTheBinary_ReturnsUnitsAndWritesNothing', async () => {
    await withOutcomeWorkspace(async (ws) => {
      const featureId = 'outcome-design';
      const prepared = await prepareApprovedFeature(ws, featureId);
      expect(prepared.result.status, `${prepared.result.stdout}\n${prepared.result.stderr}`).toBe(0);
      const before = await runCli(ws, ['inspect', '-f', featureId, '--json']);
      const eventCount = (before.json?.data as { eventCount: number }).eventCount;

      const pointer = await runCli(ws, ['design', '-f', featureId, '-t', 'alpha', '--json']);
      expect(pointer.status, `${pointer.stdout}\n${pointer.stderr}`).toBe(0);
      expect(pointer.json).toMatchObject({ success: true, data: { read: 'context', empty: false,
        fileRead: { path: 'design.md', digest: `sha256:${ws.planDigest}`, reason: 'small-record' } } });
      const pointed = (pointer.json?.data as { units: Record<string, unknown>[] }).units;
      expect(pointed.map(unit => unit.reference)).toEqual([`${featureId}#alpha@1`, `${featureId}#DR-1@1`]);
      for (const unit of pointed) expect(unit).not.toHaveProperty('intent');

      fs.rmSync(path.join(ws.repo, 'design.md'));

      const context = await runCli(ws, ['design', '-f', featureId, '-t', 'alpha', '--json']);
      expect(context.status, `${context.stdout}\n${context.stderr}`).toBe(0);
      expect(context.json).toMatchObject({ success: true, data: { read: 'context', empty: false,
        units: [{ reference: `${featureId}#alpha@1`, kind: 'task' }, { reference: `${featureId}#DR-1@1`, kind: 'requirement' }] } });

      const found = await runCli(ws, ['design', '-q', 'exports 42', '--json']);
      expect(found.json, `${found.stdout}\n${found.stderr}`).toMatchObject({ success: true, data: { read: 'find', empty: false } });
      const heads = (found.json?.data as { heads: { reference: string }[] }).heads.map(head => head.reference);
      expect(heads).toContain(`${featureId}#DR-1@1`);

      const unit = await runCli(ws, ['design', '--id', `${featureId}#DR-1`, '--parts', 'intent', '--json']);
      expect(unit.json).toMatchObject({ success: true, data: { read: 'unit',
        units: [{ reference: `${featureId}#DR-1@1`, intent: { text: 'The module exports 42 and the test verifies it.' } }] } });

      const empty = await runCli(ws, ['design', '-q', 'kubernetes', '--json']);
      expect(empty.json).toMatchObject({ success: true, data: { empty: true, heads: [] } });

      const current = await runCli(ws, ['design', '--current', '--path', 'src/', '--json']);
      expect(current.json, `${current.stdout}\n${current.stderr}`).toMatchObject({ success: true, data: { read: 'current',
        units: [{ reference: `${featureId}#alpha@1` }, { reference: `${featureId}#DR-1@1` }] } });

      const history = await runCli(ws, ['design', '--history', `${featureId}#DR-1`, '--json']);
      expect(history.json, `${history.stdout}\n${history.stderr}`).toMatchObject({ success: true, data: { read: 'history',
        versions: [{ reference: `${featureId}#DR-1@1`, changes: [{ state: 'approved' }] }] } });

      const exported = await runCli(ws, ['design', '-f', featureId, '--export', 'record', '--json']);
      expect(exported.json, `${exported.stdout}\n${exported.stderr}`).toMatchObject({ success: true, data: { read: 'export', export: 'record' } });
      expect((exported.json?.data as { markdown: string }).markdown).toContain('The module exports 42 and the test verifies it.');

      const after = await runCli(ws, ['inspect', '-f', featureId, '--json']);
      expect((after.json?.data as { eventCount: number }).eventCount).toBe(eventCount);
    });
  });
});
