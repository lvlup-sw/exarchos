/** Opt-in offline evaluation of first task settlement. Each row comes from an isolated Git repository and local state. */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { describe, expect, it, vi } from 'vitest';

import { BundleRefV1Schema } from '../../src/events/bundle/digest-references.js';
import { RunBundleStore } from '../../src/events/bundle/run-bundle-store.js';
import { decodeExecuteIntentBundle } from '../../src/verbs/execute/run-bundle.js';
import { PreparedCapsuleReceiptData } from '../../src/verbs/prepare/schemas.js';
import { SettlementReceiptData } from '../../src/verbs/settle/schemas.js';
import { decodeSettlementBundle } from '../../src/verbs/settle/settlement-bundle.js';
import { rmrfAsync } from '../../tools/test-helpers/temp-dir.js';
import { execFileAsync } from '../../tools/test-helpers/spawn.js';
import { approvedProfileDigest, task } from '../helpers/capsule/prepared-authority.js';
import { runCli, runCliAction } from '../helpers/cli-runner.js';
import { withHermeticEnv } from '../helpers/hermetic.js';
import { storedRows } from '../helpers/replay/stored-rows.js';
import { scopedRepository } from '../helpers/scoped-repository.js';
import { seedPatch, seedTransition, seedWorkflowStart, withSeedStore } from '../helpers/seed-workflow.js';

vi.mock('bun:sqlite', () => import('../../src/storage/__shims__/bun-sqlite-node.js'));

interface Example { args: unknown[]; expected: unknown }
interface Family {
  id: string;
  design: string;
  obligations: { id: string; text: string; represented: boolean }[];
  risk: 'low' | 'high';
  visible: Example[];
  hidden: (Example & { obligationId: string })[];
  conforming: string;
  violating: string;
  alternative?: string;
  preexisting?: string;
}

const output = process.env.REMIT_EFFICACY_DIR;
const rowsDir = output ? path.resolve(output) : undefined;
const corpusText = readFileSync(new URL('../evals/design-intent/corpus.json', import.meta.url), 'utf8');
const families: Family[] = JSON.parse(corpusText);
const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');
const taskId = 'task-1';
const featureId = 'local-design-pilot';
const integration = 'integration';
const planPath = 'design/approved-plan.md';
const codePath = 'src/behavior.cjs';
const testPath = 'tests/visible.test.cjs';
const syntaxCommand = 'node --check ' + codePath;
const suiteCommand = 'node --test --test-reporter=tap ' + testPath;

function planText(family: Family): string {
  const retained = family.obligations.filter(obligation => obligation.represented);
  const requirements = retained.map((_, index) => `DR-${index + 1}`);
  const designTask = task(taskId, {
    title: 'Implement the approved behavior', implements: requirements,
    files: [codePath], testFiles: [testPath], riskTier: family.risk,
    acceptance: retained.map(o => o.text),
  });
  return [
    '## Design & Rationale',
    ...retained.map((o, i) => `### ${requirements[i]}: Requirement\n${o.text}`),
    '## Tasks', '```remit-plan-v1', JSON.stringify({ version: 1, requirements, tasks: [designTask] }), '```', '',
  ].join('\n');
}

function visibleTests(examples: Example[]) {
  return [
    "const assert = require('node:assert/strict');",
    "const test = require('node:test');",
    "const behavior = require('../src/behavior.cjs');",
    ...examples.map((e, index) =>
      `test('visible example ${index + 1}', () => assert.deepStrictEqual(behavior(...${JSON.stringify(e.args)}), ${JSON.stringify(e.expected)}));`),
    '',
  ].join('\n');
}

async function prepare(stateDir: string, checkout: string, planDigest: string, profileDigest: string) {
  await withSeedStore(stateDir, async store => {
    await seedWorkflowStart(store, featureId, { workflowType: 'feature' });
    await seedTransition(store, featureId, 'plan', 'plan-review');
    await seedTransition(store, featureId, 'plan-review', 'delegate');
    await seedPatch(store, featureId, { 'synthesis.integrationBranch': integration });
  });
  const result = await runCliAction('orchestrate', {
    action: 'prepare', featureId, repoRoot: checkout,
    intent: { mode: 'compile', designRef: planPath, baseRef: integration,
      approval: { decision: 'approved', designDigest: planDigest, verificationProfileDigest: profileDigest } },
  }, { cwd: checkout, env: { WORKFLOW_STATE_DIR: stateDir, REMIT_STATE_DIR: stateDir } });
  if (result.envelope.success !== true || result.exitCode !== 0) throw new Error(result.stdout + result.stderr);
  const data = PreparedCapsuleReceiptData.parse(result.envelope.data);
  return { stateDir, data, prepareMs: result.durationMs };
}

/** A failed assertion is a baseline hold. A broken runner or incomplete suite invalidates the row. */
async function runBaseline(cwd: string, count: number) {
  const baseline = await runCli({ command: 'npm', args: ['run', 'test:run'], cwd });
  const passes = baseline.stdout.match(/^# pass (\d+)$/m);
  const failures = baseline.stdout.match(/^# fail (\d+)$/m);
  if (!passes || !failures || Number(passes[1]) + Number(failures[1]) !== count) {
    throw new Error('Incomplete visible suite: ' + baseline.stdout + baseline.stderr);
  }
  const baselineClear = Number(failures[1]) === 0;
  expect(baseline.exitCode).toBe(baselineClear ? 0 : 1);
  if (!baselineClear) expect(baseline.stdout.match(/code: 'ERR_ASSERTION'/g)?.length).toBe(Number(failures[1]));
  const syntax = await runCli({ command: process.execPath, args: ['--check', codePath], cwd });
  expect(syntax.exitCode, syntax.stderr).toBe(0);
  return { baselineClear, baseline, syntaxCheckClear: true, syntaxCheckMs: syntax.durationMs };
}

/** The isolated process receives only inputs. Expected values and labels stay outside the candidate checkout. */
async function assessBehavior(cwd: string, family: Family) {
  const program = [
    "const inputs = JSON.parse(require('node:fs').readFileSync(0, 'utf8'));",
    "const behavior = require('./src/behavior.cjs');",
    "const observations = inputs.map(args => ({actual:behavior(...args)}));",
    "console.log(JSON.stringify(observations));",
  ].join('\n');
  const observed = await runCli({
    command: process.execPath, args: ['-e', program], cwd, stdin: JSON.stringify(family.hidden.map(e => e.args)),
  });
  if (observed.exitCode !== 0) throw new Error(observed.stderr);
  const actual: { actual: unknown }[] = JSON.parse(observed.stdout);
  expect(actual.length).toBe(family.hidden.length);
  return family.hidden.map((example, i) => {
    const observation = actual[i];
    if (!observation || !Object.hasOwn(observation, 'actual')) throw new Error('Hidden witness returned no JSON value');
    return { ...example, actual: observation.actual, pass: isDeepStrictEqual(observation.actual, example.expected) };
  });
}

async function settle(prepared: Awaited<ReturnType<typeof prepare>>, worktree: string, headCommit: string, missingEvidence: boolean) {
  const evidence = missingEvidence ? [{ kind: 'test', ref: 'missing-verifier-output' }] : [];
  const claims = [{ taskId, fields: { files: [codePath], worktreePath: worktree }, evidence }];
  const result = await runCliAction('orchestrate', {
    action: 'settle', featureId, capsuleVersion: prepared.data.capsuleVersion, batchId: 'batch-1', claims,
  }, { cwd: worktree, env: { WORKFLOW_STATE_DIR: prepared.stateDir, REMIT_STATE_DIR: prepared.stateDir }, timeout: 90_000 });
  if (result.envelope.success !== true) throw new Error(result.stdout + result.stderr);
  const receipt = SettlementReceiptData.parse(result.envelope.data);
  const ref = BundleRefV1Schema.parse(receipt.bundleRefs?.[0]);
  const store = RunBundleStore.forStateDir(prepared.stateDir);
  const bytes = await store.resolve(ref.digest);
  const bundle = decodeSettlementBundle(bytes);
  const verificationTrace = bundle.verification?.find(trace => trace.taskId === taskId);
  let segmentCoordinate;
  if (verificationTrace) {
    const segmentRef = BundleRefV1Schema.parse(verificationTrace.bundleRefs?.[0]);
    const segment = decodeExecuteIntentBundle(await store.resolve(segmentRef.digest));
    segmentCoordinate = segment.input?.args.coordinate;
    expect(segmentCoordinate).toMatchObject({ taskId, observedHeadCommit: headCommit });
  }
  const gateEvents = storedRows(prepared.stateDir, featureId, 'gate.executed').map(row => row.data);
  const taskCompletions = storedRows(prepared.stateDir, featureId, 'task.completed').map(row => row.data);
  if (receipt.outcome === 'settled') {
    expect(verificationTrace).toMatchObject({ taskId, outcome: 'verified', treeCommit: headCommit });
    expect(receipt.acceptedTasks).toContain(taskId);
    expect(taskCompletions).toHaveLength(1);
  }
  if (bundle.integration) expect(bundle.integration.tip).toBe(headCommit);
  return {
    claims, receipt, verificationTrace, segmentCoordinate, integrationObservation: bundle.integration, gateEvents, taskCompletions, settleExitCode: result.exitCode,
    elapsedMs: result.durationMs, prepareMs: prepared.prepareMs, capsule: prepared.data.capsule,
  };
}

describe.skipIf(!rowsDir)('packaged design intent pilot', () => {
  for (const family of families) {
    const candidates = [
      { variant: 'conforming', source: family.conforming },
      { variant: 'violating', source: family.violating },
    ];
    if (family === families[0]) {
      if (!family.alternative || !family.preexisting) throw new Error('Missing first-family alternate implementations');
      candidates.push({ variant: 'alternative-implementation', source: family.alternative },
        { variant: 'preexisting-behavior', source: family.preexisting });
    }
    for (const { variant, source } of candidates) {
      const preexisting = variant === 'preexisting-behavior';
      it(`${family.id} ${variant}`, async () => {
        if (!rowsDir) throw new Error('Set REMIT_EFFICACY_DIR to a fresh results directory');
        await mkdir(rowsDir, { recursive: true });
        await withHermeticEnv(async env => {
          const plan = planText(family);
          const planDigest = sha256(plan);
          const repo = await scopedRepository({
            integrationBranch: integration,
            files: {
              ...(preexisting ? { [codePath]: family.conforming } : {}),
              [planPath]: plan, 'design/original.md': family.design, [testPath]: visibleTests(family.visible),
              'package.json': JSON.stringify({ name: 'local-efficacy', private: true, scripts: {
                lint: syntaxCommand, typecheck: syntaxCommand, 'test:files': 'node --test', 'test:run': suiteCommand,
              } }),
            },
          });
          try {
            const profileDigest = approvedProfileDigest(repo.checkout);
            const primary = await prepare(env.stateDir, repo.checkout, planDigest, profileDigest);
            const arms = [{ variant, prepared: primary, missingEvidence: false }] as {
              variant: string; prepared: typeof primary; missingEvidence: boolean;
            }[];
            if (family === families[0] && variant === 'conforming') {
              const state = path.join(env.cwdDir, 'diagnostic-state');
              await mkdir(state);
              arms.push({ variant: 'missing-evidence', prepared: await prepare(state, repo.checkout, planDigest, profileDigest), missingEvidence: true });
            }
            const worktree = await repo.worktreeFor(taskId, { [codePath]: source });
            await repo.land(taskId);
            const git = async (...args: string[]) => (await execFileAsync('git', args, { cwd: worktree })).trim();
            const headCommit = await git('rev-parse', 'HEAD');
            const tree = await git('rev-parse', 'HEAD^{tree}');
            const candidateDigest = sha256(await execFileAsync('git', ['show', headCommit + ':' + codePath], { cwd: worktree }));
            expect(candidateDigest).toBe(sha256(source));
            const baseTree = await git('rev-parse', repo.baseCommit + '^{tree}');
            const assertRevision = async () => {
              expect(await git('rev-parse', 'HEAD')).toBe(headCommit);
              expect(await git('status', '--porcelain')).toBe('');
              expect((await execFileAsync('git', ['rev-parse', 'HEAD'], { cwd: repo.checkout })).trim()).toBe(headCommit);
            };
            await assertRevision();
            const baseline = await runBaseline(worktree, family.visible.length);
            const outcomes = [];
            for (const arm of arms) {
              outcomes.push(await settle(arm.prepared, worktree, headCommit, arm.missingEvidence));
            }
            await assertRevision();
            const oracle = await assessBehavior(worktree, family);
            await assertRevision();
            const failedObligations = [...new Set(oracle.filter(e => !e.pass).map(e => e.obligationId))];
            const truth = failedObligations.length ? 'violating' : 'conforming';
            expect(truth, 'Independent witnesses must corroborate candidate assignment').toBe(variant === 'violating' ? 'violating' : 'conforming');
            let baseEvidence;
            if (preexisting) {
              const baseCheckout = path.join(repo.root, 'original-base');
              await git('worktree', 'add', '-q', '--detach', baseCheckout, repo.baseCommit);
              const baseOracle = await assessBehavior(baseCheckout, family);
              expect(baseOracle.every(e => e.pass)).toBe(true);
              baseEvidence = { baseCandidateDigest: sha256(await execFileAsync('git', ['show', repo.baseCommit + ':' + codePath], { cwd: baseCheckout })), baseOracle };
            }
            for (const [index, arm] of arms.entries()) {
              const row = {
                familyId: family.id, cohort: ['conforming', 'violating'].includes(arm.variant) ? 'primary' : 'diagnostic', variant: arm.variant, truth,
                taskId, risk: family.risk, obligations: family.obligations, oracle, failedObligations,
                headCommit, tree, baseTree, ...baseEvidence, baseCommit: repo.baseCommit, designDigest: sha256(family.design), planDigest, profileDigest,
                corpusDigest: sha256(corpusText), candidateDigest, ...baseline, ...outcomes[index],
              };
              await writeFile(path.join(rowsDir, `${family.id}.${arm.variant}.json`), JSON.stringify(row) + '\n', { flag: 'wx' });
            }
          } finally {
            await rmrfAsync(repo.root);
          }
        });
      }, 180_000);
    }
  }
});
