import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { evaluateTree } from '../../src/architecture/check-evaluator.js';
import { CheckNodeSchema } from '../../src/architecture/invariant-schema.js';
import { contentDigest } from '../../src/contract/capsule/capsule-digest.js';
import { ErrorEnvelopeSchema } from '../../src/contract/envelope.js';
import { ExarchosCapsuleV1Schema } from '../../src/contract/capsule/exarchos-capsule.js';
import { CONTRACT_EXIT_CODES } from '../../src/contract/error-families.js';
import { RunBundleStore } from '../../src/events/bundle/run-bundle-store.js';
import { PreparedCapsuleReceiptData } from '../../src/verbs/prepare/schemas.js';
import { SettlementReceiptData } from '../../src/verbs/settle/schemas.js';
import { decodeSettlementBundle } from '../../src/verbs/settle/settlement-bundle.js';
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
const VERIFICATION = {
  staticAnalysis: { lint: `${CHECK} static` },
  tests: { globs: ['tests/**/*.test.cjs'], probe: { command: `${CHECK} probe`, files: 'as-arguments', failureExitCodes: [1] } },
  integration: { command: `${CHECK} integration` },
};
const CATALOG_FILE = 'team-invariants.md';

function rule(id: string, enforcement: unknown) {
  return {
    id, dimension: 'lint', axis: 'substrate', 'cost-of-load': 'always-load',
    'phase-affinity': ['review'], 'applies-to': ['**'], summary: 'Preserve the approved result.',
    references: [], severity: { default: 'blocking' }, enforcement,
  };
}

function catalog(pattern: string): string {
  const invariants = [
    rule('TEAM-CHECK', { mode: 'check', check: { kind: 'grep', pattern, 'file-glob': 'src/**' } }),
    rule('TEAM-AUDIT', { mode: 'audit', 'audit-prompt': 'Verify that the returned value is 42.' }),
  ];
  return `---\n${JSON.stringify({ 'schema-version': 3, invariants })}\n---\n`;
}

function runOrchestrate(checkout: string, homeDir: string, stateDir: string) {
  return (action: string, featureId: string, input: Readonly<Record<string, unknown>>) =>
    runCliAction('orchestrate', { action, featureId, ...input }, {
      command: process.env.EXARCHOS_RC_BINARY ?? 'exarchos',
      cwd: checkout,
      env: { HOME: homeDir, USERPROFILE: homeDir, WORKFLOW_STATE_DIR: stateDir, EXARCHOS_TELEMETRY: 'false' },
      timeout: 60_000,
    });
}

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
            verification: VERIFICATION,
          }),
        },
      });
      try {
        const { checkout } = repository;
        const featureId = 'release-candidate-calls';
        const invoke = runOrchestrate(checkout, homeDir, stateDir);
        const calls: string[] = [];
        const call = async (action: string, input: Readonly<Record<string, unknown>>) => {
          calls.push(action);
          const result = await invoke(action, featureId, input);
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

  it.each([false, true])('enforces the approved catalog after a same-ID edit (mechanical violation: %s)', async (violatesRule) => {
    await withHermeticEnv(async ({ homeDir, stateDir }) => {
      const plan = textOf([task(TASK_ID, { files: [TASK_FILE, CATALOG_FILE], testFiles: [TEST_FILE] })]);
      const repository = await scopedRepository({
        integrationBranch: INTEGRATION_REF,
        files: {
          [PLAN_FILE]: plan,
          [CATALOG_FILE]: catalog('FORBIDDEN'),
          'checks.cjs': CHECKS,
          '.exarchos.yml': JSON.stringify({ verification: VERIFICATION,
            invariants: { catalogs: [{ path: CATALOG_FILE, tier: 'user' }] } }),
        },
      });
      try {
        const { checkout } = repository;
        const featureId = 'release-candidate-policy';
        const invoke = runOrchestrate(checkout, homeDir, stateDir);
        const approval = { decision: 'approved', designDigest: createHash('sha256').update(plan).digest('hex'),
          verificationProfileDigest: approvedProfileDigest(checkout) };
        const bootstrap = { mode: 'bootstrap', workflowType: 'feature', baseRef: INTEGRATION_REF, designRef: PLAN_FILE };
        const preview = await invoke('prepare', featureId, { repoRoot: checkout, intent: { ...bootstrap, approval } });
        expect(preview.envelope).toMatchObject({ success: false, error: { code: 'VERIFICATION_APPROVAL_REQUIRED' } });
        const { error } = ErrorEnvelopeSchema.parse(preview.envelope);
        const digest = /invariantPolicyDigest: ([a-f0-9]{64})/.exec(error.message)?.[1];
        expect(digest).toMatch(/^[a-f0-9]{64}$/);
        const prepared = await invoke('prepare', featureId, { repoRoot: checkout,
          intent: { ...bootstrap, approval: { ...approval, invariantPolicyDigest: digest } } });
        expect(prepared.exitCode, JSON.stringify(prepared.envelope)).toBe(0);
        const { capsule: rawCapsule, capsuleVersion } = PreparedCapsuleReceiptData.parse(prepared.envelope.data);
        const capsule = ExarchosCapsuleV1Schema.parse(rawCapsule);
        expect(capsule.settlementContract.invariantPolicyApproval).toBe(digest);
        const stage = capsule.graph.stages?.find(candidate => candidate.kind === 'critic');
        if (!stage) throw new Error('The capsule has no critic stage');

        const worktreePath = await repository.worktreeFor(TASK_ID, {
          [CATALOG_FILE]: catalog(violatesRule ? 'DOES_NOT_MATCH' : 'module.exports'),
          [TASK_FILE]: `${violatesRule ? '// FORBIDDEN\n' : ''}module.exports = 42;\n`,
          [TEST_FILE]: "require('node:assert/strict').equal(require('../src/result.cjs'), 42);\n",
        });
        await repository.land(TASK_ID);
        const tip = (await execFileAsync('git', ['rev-parse', 'HEAD'], { cwd: checkout })).trim();
        const dimensionResults = Object.fromEntries((stage.reviewContext.auditInvariantIds ?? [])
          .map(id => [id, { passed: true, findingCount: 0 }]));
        const critic = { stageId: stage.stepId, reviewedTip: tip, high: 0, medium: 0, low: 0, dimensionResults };
        const results = [{ id: 'TEAM-AUDIT', verdict: 'satisfied', quote: '+module.exports = 42;' }];
        const invariantAudit = { approvalDigest: contentDigest({ policyDigest: digest, tip, results }), results };
        const claims = [{ taskId: TASK_ID, fields: { worktreePath, branch: `task/${TASK_ID}` }, evidence: [] }];
        const first = await invoke('settle', featureId, { capsuleVersion, batchId: 'first', claims,
          critic: violatesRule ? { ...critic, invariantAudit } : critic });
        expect(first.exitCode, JSON.stringify(first.envelope)).toBe(CONTRACT_EXIT_CODES.SETTLEMENT_CORRECTIVE);
        expect(first.envelope.data).toMatchObject({ outcome: 'corrective-capsule', findings: expect.arrayContaining([
          expect.objectContaining({ message: expect.stringContaining(violatesRule ? 'TEAM-CHECK failed' : 'TEAM-AUDIT') }),
        ]) });
        const ref = SettlementReceiptData.parse(first.envelope.data).bundleRefs?.[0];
        if (ref?.digest.algorithm !== 'sha256') throw new Error('Settlement left no bundle reference');
        const bundle = decodeSettlementBundle(await RunBundleStore.forStateDir(stateDir).resolve({
          algorithm: 'sha256', value: ref.digest.value,
        }));
        const evidence = bundle.invariantEvidence;
        expect(evidence).toMatchObject({ policyDigest: digest, base: repository.baseCommit, tip });
        const diff = evidence?.inputs.find(input => input.ids.includes('TEAM-CHECK'))?.diff;
        const check = capsule.settlementContract.invariantPolicy?.rules.find(entry => entry.id === 'TEAM-CHECK')?.enforcement;
        if (diff === undefined || check?.mode !== 'check') throw new Error('Mechanical recheck inputs are missing');
        const matches = evaluateTree(CheckNodeSchema.parse(JSON.parse(check.tree)), diff, 'review');
        expect(matches.length > 0).toBe(violatesRule);
        expect(evidence?.results).toContainEqual(expect.objectContaining({ id: 'TEAM-CHECK', outcome: violatesRule ? 'failed' : 'passed' }));
        if (violatesRule) return;

        const request = { capsuleVersion, batchId: 'with-audit', critic: { ...critic, invariantAudit } };
        const settled = await invoke('settle', featureId, request);
        expect(settled.exitCode, JSON.stringify(settled.envelope)).toBe(0);
        expect(settled.envelope.data).toMatchObject({ outcome: 'settled', critic: { verdict: 'APPROVED', tip } });
        const replayed = await invoke('settle', featureId, request);
        expect(replayed.envelope.data).toEqual(settled.envelope.data);
        expect(storedRows(stateDir, featureId, 'execution.settled')).toHaveLength(2);
      } finally {
        await rmrfAsync(repository.root);
      }
    });
  }, 180_000);
});
