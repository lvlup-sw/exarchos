/**
 * Outcome test for `remit doctor`, run through the compiled platform binary against an isolated workspace.
 *
 * After onboarding, doctor exits zero and reports passing health checks across runtime, storage,
 * environment, version control, invariants and verification toolchains.
 */

import { describe, expect, it } from 'vitest';
import { runCli, withOutcomeWorkspace } from './_helpers/cli-workflow.js';

describe('doctor outcome', () => {
  /** Onboards a clean workspace and verifies `remit doctor --json` passes core health checks. */
  it('Doctor_OnboardedWorkspace_PassesCoreHealthChecks', async () => {
    await withOutcomeWorkspace(async (ws) => {
      const onboard = await runCli(ws, ['onboard', '--runtime', 'claude']);
      expect(onboard.status, `${onboard.stdout}\n${onboard.stderr}`).toBe(0);

      const doctor = await runCli(ws, ['doctor', '--json']);
      expect(doctor.status, `${doctor.stdout}\n${doctor.stderr}`).toBe(0);
      expect(doctor.json).toMatchObject({
        success: true,
        data: {
          summary: {
            failed: 0,
          },
        },
      });

      const data = doctor.json?.data as {
        checks: readonly { name: string; status: string }[];
      };
      const statusByName = new Map(data.checks.map((check) => [check.name, check.status]));

      const coreChecks = [
        'node-version',
        'state-dir',
        'storage-sqlite-health',
        'run-bundle-integrity',
        'variables',
        'git-available',
        'verification-toolchain',
      ];
      for (const name of coreChecks) {
        expect(statusByName.get(name), `expected ${name} to Pass`).toBe('Pass');
      }
      expect(['Pass', 'Skipped']).toContain(statusByName.get('invariants-catalog'));
    });
  });
});
