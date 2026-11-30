import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { ExarchosCapsuleV1Schema } from '../../src/contract/capsule/exarchos-capsule.js';
import { CONTRACT_EXIT_CODES } from '../../src/contract/error-families.js';
import { PreparedCapsuleReceiptData } from '../../src/verbs/prepare/schemas.js';
import { rmrfAsync } from '../../tools/test-helpers/temp-dir.js';
import { execFileAsync } from '../../tools/test-helpers/spawn.js';
import { approvedProfileDigest, task, textOf } from '../helpers/capsule/prepared-authority.js';
import { runCliAction } from '../helpers/cli-runner.js';
import { withHermeticEnv } from '../helpers/hermetic.js';
import { storedRows } from '../helpers/replay/stored-rows.js';
import { scopedRepository } from '../helpers/scoped-repository.js';

const TASK_ID = 'T-01';
const TASK_FILE = 'src/result.cjs';
const TEST_FILE = 'tests/result.test.cjs';
const PLAN_FILE = 'design.md';
const INTEGRATION_REF = 'integration';
const PLAN = textOf([task(TASK_ID, { files: [TASK_FILE], testFiles: [TEST_FILE] })]);
const CHECK = 'node checks.cjs';
const CHECKS = [
  "const assert = require('node:assert/strict');",
  "const fs = require('node:fs');",
  "if (process.argv[2] === 'integration') assert.equal(require('./src/result.cjs'), 42);",
  "if (process.argv[2] === 'probe') assert.ok(process.argv.slice(3).every(file => fs.existsSync(file)));",
].join('\n');

describe('workflow calls through the installed CLI', () => {
  it.each([
    { name: 'normal', firstHigh: 0, expectedCalls: ['prepare', 'settle'] },
    { name: 'critic correction', firstHigh: 1, expectedCalls: ['prepare', 'settle', 'settle'] },
  ])('completes the $name path in the required calls', async ({ name, firstHigh, expectedCalls }) => {
    await withHermeticEnv(async ({ homeDir, stateDir }) => {
      const repository = await scopedRepository({
        integrationBranch: INTEGRATION_REF,
        files: {
          [PLAN_FILE]: PLAN,
          'checks.cjs': CHECKS,
          '.exarchos.yml': JSON.stringify({
            verification: {
              staticAnalysis: { lint: `${CHECK} static` },
              tests: { globs: ['tests/**/*.test.cjs'], probe: { command: `${CHECK} probe`, files: 'as-arguments', failureExitCodes: [1] } },
              integration: { command: `${CHECK} integration` },
            },
          }),
        },
      });
      try {
        const { checkout } = repository;
        const featureId = 'release-candidate-calls';
        const calls: string[] = [];
        const call = async (action: string, input: Readonly<Record<string, unknown>>) => {
          calls.push(action);
          const result = await runCliAction('orchestrate', { action, featureId, ...input }, {
            command: process.env.EXARCHOS_RC_BINARY ?? 'exarchos',
            cwd: checkout,
            env: { HOME: homeDir, USERPROFILE: homeDir, WORKFLOW_STATE_DIR: stateDir, EXARCHOS_TELEMETRY: 'false' },
            timeout: 60_000,
          });
          expect(result.envelope, JSON.stringify(result.envelope)).toMatchObject({ success: true });
          return result;
        };
        const prepared = await call('prepare', {
          repoRoot: checkout,
          intent: { mode: 'bootstrap', workflowType: 'feature', baseRef: INTEGRATION_REF, designRef: PLAN_FILE,
            approval: { decision: 'approved', designDigest: createHash('sha256').update(PLAN).digest('hex'),
              verificationProfileDigest: approvedProfileDigest(checkout) } },
        });
        expect(prepared.exitCode).toBe(0);
        const { capsule: rawCapsule, capsuleVersion } = PreparedCapsuleReceiptData.parse(prepared.envelope.data);
        const capsule = ExarchosCapsuleV1Schema.parse(rawCapsule);
        const criticStage = capsule.graph.stages?.find(stage => stage.kind === 'critic');
        if (criticStage === undefined) throw new Error('The capsule has no critic stage');

        const worktreePath = await repository.worktreeFor(TASK_ID, {
          [TASK_FILE]: 'module.exports = 42;\n',
          [TEST_FILE]: "require('node:assert/strict').equal(require('../src/result.cjs'), 42);\n",
        });
        await repository.land(TASK_ID);
        const head = async () => (await execFileAsync('git', ['rev-parse', 'HEAD'], { cwd: checkout })).trim();
        const dimensionResults = Object.fromEntries((criticStage.reviewContext.auditInvariantIds ?? [])
          .map(id => [id, { passed: true, findingCount: 0 }]));
        const critic = (reviewedTip: string, high: number) => ({
          stageId: criticStage.stepId, reviewedTip, high, medium: 0, low: 0, dimensionResults,
        });
        let tip = await head();
        let settled = await call('settle', { capsuleVersion, batchId: 'first', critic: critic(tip, firstHigh),
          claims: [{ taskId: TASK_ID, fields: { worktreePath, branch: `task/${TASK_ID}` }, evidence: [] }],
        });
        if (firstHigh > 0) {
          expect(settled.exitCode).toBe(CONTRACT_EXIT_CODES.SETTLEMENT_CORRECTIVE);
          expect(settled.envelope.data).toMatchObject({ outcome: 'corrective-capsule', acceptedTasks: [TASK_ID],
            critic: { verdict: 'NEEDS_FIXES' }, phaseMove: { to: 'review' } });
          await execFileAsync('git', ['commit', '-q', '--allow-empty', '-m', 'Record critic correction'], { cwd: checkout });
          tip = await head();
          settled = await call('settle', { capsuleVersion, batchId: 'critique-corrected', critic: critic(tip, 0) });
        }
        expect(settled.exitCode).toBe(0);
        expect(settled.envelope.data).toMatchObject({
          outcome: 'settled', critic: { verdict: 'APPROVED', tip }, boundary: { tip }, phaseMove: { to: 'completed' },
        });
        expect(calls).toEqual(expectedCalls);
        expect(storedRows(stateDir, featureId, 'workflow.prepared')).toHaveLength(1);
        expect(storedRows(stateDir, featureId, 'execution.settled')).toHaveLength(expectedCalls.length - 1);
        if (process.env.EXARCHOS_RC_BINARY) {
          process.stdout.write(`Installed CLI workflow (${name}): ${calls.join(', ')} · settled at ${tip}\n`);
        }
      } finally {
        await rmrfAsync(repository.root);
      }
    });
  }, 180_000);
});
