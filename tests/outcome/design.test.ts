/**
 * Outcome test for `remit design`, run through the compiled binary.
 * The context of a task, a find with the full-text index and a unit read return units.
 * No read writes an event.
 */

import { describe, expect, it } from 'vitest';
import { prepareApprovedFeature, runCli, withOutcomeWorkspace } from './_helpers/cli-workflow.js';

describe('design outcome', () => {
  /** A prepared feature gives its task context, a find hit and a requirement by reference, and the reads append no event. */
  it('Design_ContextFindAndUnit_ReturnUnitsAndWriteNothing', async () => {
    await withOutcomeWorkspace(async (ws) => {
      const featureId = 'outcome-design';
      const prepared = await prepareApprovedFeature(ws, featureId);
      expect(prepared.result.status, `${prepared.result.stdout}\n${prepared.result.stderr}`).toBe(0);
      const before = await runCli(ws, ['inspect', '-f', featureId, '--json']);
      const eventCount = (before.json?.data as { eventCount: number }).eventCount;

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

      const after = await runCli(ws, ['inspect', '-f', featureId, '--json']);
      expect((after.json?.data as { eventCount: number }).eventCount).toBe(eventCount);
    });
  });
});
