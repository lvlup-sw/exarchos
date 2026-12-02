/**
 * Outcome test for `remit settle` and its persisted settlement receipt, run through the compiled binary.
 *
 * Settlement verifies a real task worktree and integration branch, and records a receipt with bundle custody.
 * It advances the workflow to completion and replays duplicate requests idempotently.
 */

import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  implementAndSettleFeature,
  prepareApprovedFeature,
  runCli,
  withOutcomeWorkspace,
} from './_helpers/cli-workflow.js';

describe('settle and receipt outcome', () => {
  /** Settles a completed task batch, verifies receipt fields and bundle custody on disk, and replays idempotently. */
  it('Settle_CompletedFeatureBatch_WritesVerifiedReceiptAndBundle', async () => {
    await withOutcomeWorkspace(async (ws) => {
      const featureId = 'outcome-settle-receipt';
      const prepared = await prepareApprovedFeature(ws, featureId);
      expect(prepared.result.status, `${prepared.result.stdout}\n${prepared.result.stderr}`).toBe(0);

      const prepData = prepared.result.json?.data as {
        capsuleVersion: number;
        capsule: Record<string, unknown>;
      };

      const { settlePath, tip, result } = await implementAndSettleFeature(
        ws,
        featureId,
        prepData.capsuleVersion,
        prepData.capsule,
      );

      expect(result.status, `${result.stdout}\n${result.stderr}`).toBe(0);
      expect(result.json).toMatchObject({
        success: true,
        data: {
          streamId: featureId,
          outcome: 'settled',
          acceptedTasks: ['alpha'],
          invariantResults: [
            { id: 'SDLC-2', outcome: 'passed' },
            { id: 'SDLC-3', outcome: 'passed' },
          ],
          critic: { verdict: 'APPROVED', tip },
          boundary: { tip },
          phaseMove: { kind: 'moved', to: 'completed' },
        },
      });

      const receipt = result.json?.data as {
        requestDigest: string;
        adjudicated: { claims: number; requiredResults: number };
        bundleRefs?: readonly { digest: { algorithm: string; value: string } }[];
      };
      expect(receipt.requestDigest).toMatch(/^(sha256:)?[a-f0-9]{64}$/);
      expect(receipt.adjudicated).toMatchObject({ claims: 1, requiredResults: 1 });

      const bundleRefs = receipt.bundleRefs ?? [];
      expect(bundleRefs.length).toBeGreaterThan(0);
      const primaryHex = bundleRefs[0]?.digest.value ?? '';
      expect(primaryHex).toMatch(/^[a-f0-9]{64}$/);

      const bundlePath = path.join(
        ws.stateDir,
        'run-bundles',
        'sha256',
        primaryHex.slice(0, 2),
        primaryHex.slice(2),
      );
      expect(fs.existsSync(bundlePath), `missing settlement bundle ${bundlePath}`).toBe(true);
      const bundleJson = JSON.parse(fs.readFileSync(bundlePath, 'utf8')) as Record<string, unknown>;
      expect(bundleJson).toMatchObject({
        streamId: featureId,
        outcome: 'settled',
        integration: { ref: 'refs/heads/integration', tip },
      });

      const replay = await runCli(ws, ['settle', '--input', settlePath, '--json']);
      expect(replay.status, `${replay.stdout}\n${replay.stderr}`).toBe(0);
      expect(replay.json?.data).toEqual(result.json?.data);
    });
  });

  it('Settle_AConflictMarker_NamesTheFailedShippedCheckInTheVerdict', async () => {
    await withOutcomeWorkspace(async (ws) => {
      const featureId = 'outcome-settle-policy';
      const prepared = await prepareApprovedFeature(ws, featureId);
      expect(prepared.result.status, `${prepared.result.stdout}\n${prepared.result.stderr}`).toBe(0);
      const { capsule, capsuleVersion } = prepared.result.json?.data as {
        capsuleVersion: number;
        capsule: Record<string, unknown>;
      };
      const { result } = await implementAndSettleFeature(
        ws, featureId, capsuleVersion, capsule, '/*\n<<<<<<< side\n*/\nmodule.exports = 42;\n',
      );
      expect(result.json, `${result.stdout}\n${result.stderr}`).toMatchObject({
        success: true,
        data: {
          outcome: 'corrective-capsule',
          critic: { verdict: 'NEEDS_FIXES' },
          findings: expect.arrayContaining([expect.objectContaining({
            message: expect.stringContaining('SDLC-3 failed'),
          })]),
          invariantResults: [
            { id: 'SDLC-2', outcome: 'passed' },
            { id: 'SDLC-3', outcome: 'failed' },
          ],
        },
      });
    });
  });
});
