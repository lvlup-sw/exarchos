/**
 * Outcome test for `remit prepare`, run through the compiled platform binary against a real git repository.
 *
 * Preparation compiles one immutable capsule from an approved typed plan, persists its content-addressed bundle,
 * and replays the committed receipt on a duplicate bootstrap request.
 */

import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  prepareApprovedFeature,
  runCli,
  withOutcomeWorkspace,
  writeInputJson,
} from './_helpers/cli-workflow.js';

describe('prepare outcome', () => {
  /** Prepares a typed plan through the binary, checks bundle custody on disk, and replays the request idempotently. */
  it('Prepare_ApprovedTypedPlan_CommitsCapsuleBundleAndReplaysReceipt', async () => {
    await withOutcomeWorkspace(async (ws) => {
      const featureId = 'outcome-prepare-feature';
      const { requestPath, result } = await prepareApprovedFeature(ws, featureId);

      expect(result.status, `${result.stdout}\n${result.stderr}`).toBe(0);
      expect(result.json).toMatchObject({ success: true });

      const data = result.json?.data as Record<string, unknown>;
      expect(data.capsuleVersion).toBe(1);

      const capsule = data.capsule as Record<string, unknown>;
      const provenance = capsule.provenance as Record<string, unknown>;
      expect(provenance.compilerVersion).toBe('remit-prepare-10');

      const bundleRefs = data.bundleRefs as readonly { digest: { value: string } }[];
      expect(bundleRefs.length).toBeGreaterThan(0);
      for (const ref of bundleRefs) {
        const hex = ref.digest.value;
        const blobPath = path.join(ws.stateDir, 'run-bundles', 'sha256', hex.slice(0, 2), hex.slice(2));
        expect(fs.existsSync(blobPath), `missing bundle blob ${blobPath}`).toBe(true);
      }

      const replay = await runCli(ws, ['prepare', '--input', requestPath, '--json']);
      expect(replay.status, `${replay.stdout}\n${replay.stderr}`).toBe(0);
      expect(replay.json?.data).toEqual(data);
    });
  });

  /** Refuses preparation when no typed plan exists in the referenced design file. */
  it('Prepare_DesignWithoutTypedPlan_RefusesPreparation', async () => {
    await withOutcomeWorkspace(async (ws) => {
      const proseOnly = '# Plain prose design\n\nNo typed plan fence appears here.\n';
      fs.writeFileSync(path.join(ws.repo, 'prose.md'), proseOnly, 'utf8');
      const reqPath = writeInputJson(ws, 'prose-prepare.json', {
        featureId: 'outcome-prose-refusal',
        repoRoot: ws.repo,
        intent: {
          mode: 'bootstrap',
          workflowType: 'feature',
          baseRef: 'integration',
          designRef: 'prose.md',
          approval: {
            decision: 'approved',
            designDigest: '0'.repeat(64),
          },
        },
      });
      const result = await runCli(ws, ['prepare', '--input', reqPath, '--json']);
      expect(result.status).not.toBe(0);
      expect(result.json).toMatchObject({ success: false });
    });
  });
});
