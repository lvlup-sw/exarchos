/**
 * Outcome test for harness attribution, run through the compiled binary.
 *
 * Prepare records the harness that its environment names. Settle records the executor that the batch claims.
 * The receipt, the signed receipt and `inspect` keep the two in separate fields.
 * A batch with no executor settles to the same verdict.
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

const EXECUTOR = { harness: { id: 'codex', version: '0.9.1' }, models: [{ taskId: 'alpha', model: 'gpt-5-codex' }] };

describe('harness attribution outcome', () => {
  /** A claimed codex batch prepared under Claude Code keeps both names apart in every read. */
  it('Settle_WithAClaimedExecutor_RecordsTheClaimBesideTheDetectedHarness', async () => {
    await withOutcomeWorkspace(async (ws) => {
      const featureId = 'outcome-attribution';
      const prepared = await prepareApprovedFeature(ws, featureId, { CLAUDECODE: '1' });
      expect(prepared.result.status, `${prepared.result.stdout}\n${prepared.result.stderr}`).toBe(0);
      const { capsule, capsuleVersion } = prepared.result.json?.data as { capsuleVersion: number; capsule: Record<string, unknown> };

      const { result } = await implementAndSettleFeature(ws, featureId, capsuleVersion, capsule, undefined, { executor: EXECUTOR });
      expect(result.status, `${result.stdout}\n${result.stderr}`).toBe(0);
      expect(result.json).toMatchObject({
        success: true,
        data: { outcome: 'settled', executor: EXECUTOR, detectedHarness: 'claude' },
      });

      const inspected = await runCli(ws, ['inspect', '-f', featureId, '--json']);
      expect(inspected.json).toMatchObject({
        data: {
          attribution: {
            workflowType: 'feature',
            rows: [{
              claimedHarness: 'codex', claimedVersion: '0.9.1', models: ['gpt-5-codex'], detectedHarness: 'claude',
              settlements: 1, outcomes: { settled: 1 }, correctiveRounds: 0, decisionRequired: 0,
            }],
          },
        },
      });

      const receiptPath = path.join(ws.root, 'receipt.json');
      const written = await runCli(ws, ['receipt', '-f', featureId, '--file', receiptPath, '--json']);
      expect(written.status, `${written.stdout}\n${written.stderr}`).toBe(0);
      const receipt = JSON.parse(fs.readFileSync(receiptPath, 'utf8')) as {
        body: { claimedExecutor: unknown; detectedHarness: unknown };
        chain: { payload: string }[];
      };
      expect(receipt.body).toMatchObject({ claimedExecutor: EXECUTOR, detectedHarness: 'claude' });
      const settledRow = receipt.chain.map((row) => JSON.parse(row.payload) as { type: string; agentId?: string })
        .find((row) => row.type === 'execution.settled');
      expect(settledRow?.agentId).toBe('codex@0.9.1');
      const verified = await runCli(ws, ['verify-receipt', receiptPath, '--json']);
      expect(verified.status, `${verified.stdout}\n${verified.stderr}`).toBe(0);
    });
  });

  /** With no harness variable and no claim, the receipt carries neither field and the verdict is unchanged. */
  it('Settle_WithoutAnExecutor_SettlesTheSameWay', async () => {
    await withOutcomeWorkspace(async (ws) => {
      const featureId = 'outcome-attribution-none';
      const prepared = await prepareApprovedFeature(ws, featureId);
      const { capsule, capsuleVersion } = prepared.result.json?.data as { capsuleVersion: number; capsule: Record<string, unknown> };
      const { result } = await implementAndSettleFeature(ws, featureId, capsuleVersion, capsule);
      expect(result.json).toMatchObject({ success: true, data: { outcome: 'settled', acceptedTasks: ['alpha'] } });
      const data = result.json?.data as Record<string, unknown>;
      expect(data).not.toHaveProperty('executor');
      expect(data).not.toHaveProperty('detectedHarness');
    });
  });
});
