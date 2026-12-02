/**
 * Outcome test for `remit receipt` and `remit verify-receipt`, run through the compiled binary.
 *
 * A settled workflow gives a signed receipt. The verifier checks it with no state directory.
 * A changed payload, a changed body or a different trusted key fails the check.
 */

import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  implementAndSettleFeature,
  prepareApprovedFeature,
  runCli,
  withOutcomeWorkspace,
  type OutcomeWorkspace,
} from './_helpers/cli-workflow.js';
import { rmrf } from '../../tools/test-helpers/temp-dir.js';

/** Prepares and settles one workflow and returns the path of its receipt file. */
async function settledReceipt(ws: OutcomeWorkspace, featureId: string): Promise<string> {
  const prepared = await prepareApprovedFeature(ws, featureId);
  expect(prepared.result.status, `${prepared.result.stdout}\n${prepared.result.stderr}`).toBe(0);
  const { capsule, capsuleVersion } = prepared.result.json?.data as { capsuleVersion: number; capsule: Record<string, unknown> };
  const settled = await implementAndSettleFeature(ws, featureId, capsuleVersion, capsule);
  expect(settled.result.status, `${settled.result.stdout}\n${settled.result.stderr}`).toBe(0);
  const output = path.join(ws.root, `${featureId}-receipt.json`);
  const written = await runCli(ws, ['receipt', '-f', featureId, '--file', output, '--json']);
  expect(written.status, `${written.stdout}\n${written.stderr}`).toBe(0);
  expect(written.json).toMatchObject({ success: true, data: { written: true, outputPath: output } });
  return output;
}

describe('receipt outcome', () => {
  /** A fresh receipt verifies, and the verifier opens no store, so a missing state directory does not matter. */
  it('Receipt_OfASettledWorkflow_VerifiesWithNoStore', async () => {
    await withOutcomeWorkspace(async (ws) => {
      const receiptPath = await settledReceipt(ws, 'outcome-receipt');
      const receipt = JSON.parse(fs.readFileSync(receiptPath, 'utf8')) as {
        body: { outcome: string; gitRevision: string | null; settled: { sequence: number }; head: { sequence: number }; notice: string };
        chain: { sequence: number }[];
      };
      expect(receipt.body.outcome).toBe('settled');
      expect(receipt.body.gitRevision).toMatch(/^[0-9a-f]{40}$/);
      expect(receipt.body.notice).toContain('Remit does not redact it');
      expect(receipt.chain.at(-1)?.sequence).toBe(receipt.body.head.sequence);

      rmrf(ws.stateDir);
      const verified = await runCli(ws, ['verify-receipt', receiptPath, '--json']);
      expect(verified.status, `${verified.stdout}\n${verified.stderr}`).toBe(0);
      expect(verified.json).toMatchObject({ valid: true, trust: 'embedded-key-only', laterSettlements: 0 });
      expect(fs.existsSync(ws.stateDir), 'verify-receipt opened a state directory').toBe(false);
    });
  });

  /** A changed payload breaks the chain, a changed body breaks the signature, and another trusted key is refused. */
  it('Receipt_ChangedRowOrBodyOrKey_FailsVerification', async () => {
    await withOutcomeWorkspace(async (ws) => {
      const receiptPath = await settledReceipt(ws, 'outcome-receipt-tamper');
      const original = fs.readFileSync(receiptPath, 'utf8');
      const receipt = JSON.parse(original) as {
        body: { outcome: string };
        chain: { sequence: number; payload: string }[];
        signature: { publicKeyPem: string };
      };

      const keyPath = path.join(ws.root, 'trusted.pem');
      fs.writeFileSync(keyPath, receipt.signature.publicKeyPem);
      const pinned = await runCli(ws, ['verify-receipt', receiptPath, '--trusted-key', keyPath, '--json']);
      expect(pinned.status, `${pinned.stdout}\n${pinned.stderr}`).toBe(0);
      expect(pinned.json).toMatchObject({ valid: true, trust: 'pinned-key' });

      const rowTampered = structuredClone(receipt);
      const firstRow = rowTampered.chain[0];
      if (firstRow === undefined) throw new Error('The receipt has no rows.');
      firstRow.payload = firstRow.payload.replace('"workflow.started"', '"workflow.startex"');
      fs.writeFileSync(receiptPath, JSON.stringify(rowTampered));
      const brokenChain = await runCli(ws, ['verify-receipt', receiptPath, '--json']);
      expect(brokenChain.status).toBe(1);
      expect(brokenChain.json).toMatchObject({ valid: false, checks: expect.arrayContaining([
        expect.objectContaining({ name: 'chain', passed: false, detail: `The chain breaks at sequence ${firstRow.sequence}.` }),
      ]) });

      const bodyTampered = structuredClone(receipt);
      bodyTampered.body.outcome = 'rejected';
      fs.writeFileSync(receiptPath, JSON.stringify(bodyTampered));
      const brokenBody = await runCli(ws, ['verify-receipt', receiptPath, '--json']);
      expect(brokenBody.status).toBe(1);
      expect(brokenBody.json).toMatchObject({ valid: false, checks: expect.arrayContaining([
        expect.objectContaining({ name: 'signature', passed: false }),
        expect.objectContaining({ name: 'settled-row', passed: false }),
      ]) });

      fs.writeFileSync(receiptPath, original);
      const otherKey = (await import('node:crypto')).generateKeyPairSync('ed25519').publicKey.export({ format: 'pem', type: 'spki' }).toString();
      fs.writeFileSync(keyPath, otherKey);
      const wrongKey = await runCli(ws, ['verify-receipt', receiptPath, '--trusted-key', keyPath, '--json']);
      expect(wrongKey.status).toBe(1);
      expect(wrongKey.json).toMatchObject({ valid: false, trust: 'none' });
    });
  });
});
