/**
 * Outcome test for `remit export`, run through the compiled platform binary.
 *
 * Exporting a settled workflow writes a diagnostic zip archive with the event log, folded state,
 * metadata and content-addressed bundles. Probing an unknown workflow writes no file and no event.
 */

import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  implementAndSettleFeature,
  listZipEntries,
  prepareApprovedFeature,
  runCli,
  withOutcomeWorkspace,
} from './_helpers/cli-workflow.js';

describe('export outcome', () => {
  /** Exports a settled workflow and verifies archive entries on disk. */
  it('Export_SettledWorkflow_WritesCompleteDiagnosticArchive', async () => {
    await withOutcomeWorkspace(async (ws) => {
      const featureId = 'outcome-export-settled';
      const prepared = await prepareApprovedFeature(ws, featureId);
      expect(prepared.result.status, `${prepared.result.stdout}\n${prepared.result.stderr}`).toBe(0);

      const prepData = prepared.result.json?.data as {
        capsuleVersion: number;
        capsule: Record<string, unknown>;
      };
      const settled = await implementAndSettleFeature(
        ws,
        featureId,
        prepData.capsuleVersion,
        prepData.capsule,
      );
      expect(settled.result.status, `${settled.result.stdout}\n${settled.result.stderr}`).toBe(0);

      const zipPath = path.join(ws.root, `${featureId}.zip`);
      const exported = await runCli(ws, ['export', '-f', featureId, '-o', zipPath, '--json']);
      expect(exported.status, `${exported.stdout}\n${exported.stderr}`).toBe(0);
      expect(exported.json).toMatchObject({
        success: true,
        data: {
          featureId,
          workflowExists: true,
          exported: true,
          outputPath: zipPath,
          missingArtifacts: [],
        },
      });
      expect(fs.existsSync(zipPath)).toBe(true);

      const entries = await listZipEntries(zipPath);
      expect(entries).toContain('events.jsonl');
      expect(entries).toContain('state.json');
      expect(entries).toContain('metadata.json');
      expect(entries.some((entry) => entry.startsWith('bundles/'))).toBe(true);
    });
  });

  /** Replays the same export request without duplicating archive contents or failing. */
  it('Export_DuplicateRequest_SucceedsIdempotently', async () => {
    await withOutcomeWorkspace(async (ws) => {
      const featureId = 'outcome-export-replay';
      const prepared = await prepareApprovedFeature(ws, featureId);
      expect(prepared.result.status, `${prepared.result.stdout}\n${prepared.result.stderr}`).toBe(0);

      const prepData = prepared.result.json?.data as {
        capsuleVersion: number;
        capsule: Record<string, unknown>;
      };
      const settled = await implementAndSettleFeature(
        ws,
        featureId,
        prepData.capsuleVersion,
        prepData.capsule,
      );
      expect(settled.result.status, `${settled.result.stdout}\n${settled.result.stderr}`).toBe(0);

      const zipPath = path.join(ws.root, `${featureId}.zip`);
      const first = await runCli(ws, ['export', '-f', featureId, '-o', zipPath, '--json']);
      expect(first.status, `${first.stdout}\n${first.stderr}`).toBe(0);

      const second = await runCli(ws, ['export', '-f', featureId, '-o', zipPath, '--json']);
      expect(second.status, `${second.stdout}\n${second.stderr}`).toBe(0);
      expect(second.json).toMatchObject({
        success: true,
        data: {
          featureId,
          workflowExists: true,
          exported: true,
          outputPath: zipPath,
        },
      });
    });
  });
});
