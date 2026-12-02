/**
 * Black-box CLI helpers for outcome tests of prepare, settle, receipt, export and doctor.
 *
 * Every call invokes the compiled platform binary against a temporary repository, HOME and state directory.
 * No helper imports product modules from `src/`.
 */

import { createHash } from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as yauzl from 'yauzl';
import { execFileAsync, SpawnFailure } from '../../../tools/test-helpers/spawn.js';
import { rmrfAsync } from '../../../tools/test-helpers/temp-dir.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..', '..', '..');

/** Returns the compiled platform binary name under `dist/bin/`. */
export function platformBinaryPath(): string {
  const platform = os.platform();
  const arch = os.arch();
  const ext = platform === 'win32' ? '.exe' : '';
  const osPart = platform === 'darwin' ? 'darwin' : platform === 'win32' ? 'windows' : 'linux';
  const archPart = arch === 'arm64' ? 'arm64' : 'x64';
  return path.join(REPO_ROOT, 'dist', 'bin', `remit-${osPart}-${archPart}${ext}`);
}

/** Parsed result of one CLI binary spawn. */
export interface CliRunResult {
  readonly status: number;
  readonly stdout: string;
  readonly stderr: string;
  readonly json: Record<string, unknown> | undefined;
}

/** Isolated filesystem roots for one outcome test run. */
export interface OutcomeWorkspace {
  readonly root: string;
  readonly home: string;
  readonly stateDir: string;
  readonly repo: string;
  readonly planText: string;
  readonly planDigest: string;
}

/** Runs `git` inside `cwd` with a deterministic author identity. */
export async function runGit(cwd: string, args: readonly string[]): Promise<string> {
  const out = await execFileAsync('git', [...args], {
    cwd,
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: 'test',
      GIT_AUTHOR_EMAIL: 'test@example.com',
      GIT_COMMITTER_NAME: 'test',
      GIT_COMMITTER_EMAIL: 'test@example.com',
    },
  });
  return out.trim();
}

/** Builds a minimal typed design document with one task (`alpha`) for `remit-plan-v1`. */
export function buildTypedDesignText(): string {
  const plan = {
    version: 1,
    requirements: ['DR-1'],
    tasks: [
      {
        id: 'alpha',
        title: 'Return the answer module',
        implements: ['DR-1'],
        blockedBy: [],
        files: ['src/answer.cjs'],
        testFiles: ['tests/answer.test.cjs'],
        riskTier: 'medium',
        boundaryTouching: false,
        testLayer: 'unit',
        acceptance: ['src/answer.cjs exports 42 and the unit check passes'],
        instructions: 'Write src/answer.cjs and tests/answer.test.cjs.',
        parallelizable: true,
      },
    ],
  };
  return [
    '## Design & Rationale',
    '',
    '### DR-1: Export the constant answer',
    '',
    'The module exports 42 and the test verifies it.',
    '',
    '## Tasks',
    '',
    '```remit-plan-v1',
    JSON.stringify(plan, null, 2),
    '```',
    '',
  ].join('\n');
}

/** Creates an isolated git repository, HOME and state directory, then runs `fn` and cleans up. */
export async function withOutcomeWorkspace<T>(
  fn: (ws: OutcomeWorkspace) => Promise<T>,
): Promise<T> {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'remit-outcome-ws-'));
  const home = path.join(root, 'home');
  const stateDir = path.join(root, 'state');
  const repo = path.join(root, 'repo');
  fs.mkdirSync(home, { recursive: true });
  fs.mkdirSync(stateDir, { recursive: true });
  fs.mkdirSync(repo, { recursive: true });

  const planText = buildTypedDesignText();
  const planDigest = createHash('sha256').update(planText, 'utf8').digest('hex');

  try {
    await runGit(repo, ['init', '-q', '-b', 'integration']);
    await runGit(repo, ['config', 'user.name', 'test']);
    await runGit(repo, ['config', 'user.email', 'test@example.com']);

    const checksScript = [
      "const assert = require('node:assert/strict');",
      "const fs = require('node:fs');",
      "if (process.argv[2] === 'integration') assert.equal(require('./src/answer.cjs'), 42);",
      "if (process.argv[2] === 'probe') assert.ok(process.argv.slice(3).every(f => fs.existsSync(f)));",
      '',
    ].join('\n');

    const remitConfig = {
      verification: {
        staticAnalysis: {
          lint: 'node checks.cjs static',
          typecheck: 'node checks.cjs typecheck',
        },
        tests: {
          globs: ['tests/**/*.test.cjs'],
          probe: {
            command: 'node checks.cjs probe',
            files: 'as-arguments',
            failureExitCodes: [1],
          },
        },
        integration: {
          command: 'node checks.cjs integration',
        },
      },
    };

    const pkgJson = {
      name: 'outcome-fixture',
      private: true,
      scripts: {
        'test:run': 'node checks.cjs integration',
        typecheck: 'node checks.cjs typecheck',
        lint: 'node checks.cjs static',
      },
    };

    fs.writeFileSync(path.join(repo, 'design.md'), planText, 'utf8');
    fs.writeFileSync(path.join(repo, 'checks.cjs'), checksScript, 'utf8');
    fs.writeFileSync(path.join(repo, '.remit.yml'), JSON.stringify(remitConfig, null, 2), 'utf8');
    fs.writeFileSync(path.join(repo, 'package.json'), JSON.stringify(pkgJson, null, 2), 'utf8');

    await runGit(repo, ['add', '.']);
    await runGit(repo, ['commit', '-q', '-m', 'seed fixture']);

    return await fn({ root, home, stateDir, repo, planText, planDigest });
  } finally {
    await rmrfAsync(root);
  }
}

/** Harness variables of the host. The child does not inherit them, so harness detection sees only what a test sets. */
const HOST_HARNESS_ENV = new Set(['CLAUDECODE', 'CLAUDE_CODE_ENTRYPOINT']);

/**
 * Spawns the compiled `remit` binary with isolated environment variables and parses JSON output when present.
 * `extraEnv` adds variables, such as a harness variable for detection.
 */
export async function runCli(
  ws: OutcomeWorkspace,
  args: readonly string[],
  extraEnv: Readonly<Record<string, string>> = {},
): Promise<CliRunResult> {
  const baseEnv = Object.fromEntries(
    Object.entries(process.env).filter(([key]) => !key.startsWith('REMIT_') && !HOST_HARNESS_ENV.has(key)),
  );
  const env: NodeJS.ProcessEnv = {
    ...baseEnv,
    HOME: ws.home,
    USERPROFILE: ws.home,
    WORKFLOW_STATE_DIR: ws.stateDir,
    REMIT_TELEMETRY: 'false',
    NON_INTERACTIVE: '1',
    CI: 'true',
    FORCE_COLOR: '0',
    GIT_AUTHOR_NAME: 'test',
    GIT_AUTHOR_EMAIL: 'test@example.com',
    GIT_COMMITTER_NAME: 'test',
    GIT_COMMITTER_EMAIL: 'test@example.com',
    ...extraEnv,
  };
  let status = 0;
  let stdout = '';
  let stderr = '';
  try {
    stdout = await execFileAsync(platformBinaryPath(), [...args], {
      cwd: ws.repo,
      env,
      timeout: 60_000,
    });
  } catch (err) {
    if (err instanceof SpawnFailure) {
      status = err.status ?? 1;
      stdout = err.stdout;
      stderr = err.stderr;
    } else {
      throw err;
    }
  }
  const trimmed = stdout.trim();
  let json: Record<string, unknown> | undefined;
  if (trimmed.startsWith('{')) {
    try {
      json = JSON.parse(trimmed) as Record<string, unknown>;
    } catch {
      json = undefined;
    }
  }
  return { status, stdout, stderr, json };
}

/** Writes `payload` as a JSON file in the workspace scratch root and returns its path. */
export function writeInputJson(ws: OutcomeWorkspace, name: string, payload: unknown): string {
  const filePath = path.join(ws.root, name);
  fs.writeFileSync(filePath, JSON.stringify(payload, null, 2), 'utf8');
  return filePath;
}

/**
 * Runs the two-step operator approval handshake and prepares a feature capsule via `remit prepare`.
 * Returns both the approved request file path and the CLI result.
 */
export async function prepareApprovedFeature(
  ws: OutcomeWorkspace,
  featureId: string,
  extraEnv: Readonly<Record<string, string>> = {},
): Promise<{ readonly requestPath: string; readonly result: CliRunResult }> {
  const baseIntent = {
    mode: 'bootstrap',
    workflowType: 'feature',
    baseRef: 'integration',
    designRef: 'design.md',
  };
  const previewPath = writeInputJson(ws, `${featureId}-prepare-preview.json`, {
    featureId,
    repoRoot: ws.repo,
    intent: {
      ...baseIntent,
      approval: {
        decision: 'approved',
        designDigest: ws.planDigest,
      },
    },
  });
  const preview = await runCli(ws, ['prepare', '--input', previewPath, '--json'], extraEnv);
  const errorObj = preview.json?.error as { message?: string } | undefined;
  const message = errorObj?.message ?? `${preview.stdout}\n${preview.stderr}`;
  const profileDigest = /verificationProfileDigest:\s*([a-f0-9]{64})/.exec(message)?.[1];
  if (profileDigest === undefined) {
    throw new Error(`Preview prepare did not report verificationProfileDigest: ${message}`);
  }
  const policyDigest = /invariantPolicyDigest:\s*([a-f0-9]{64})/.exec(message)?.[1];

  const requestPath = writeInputJson(ws, `${featureId}-prepare.json`, {
    featureId,
    repoRoot: ws.repo,
    intent: {
      ...baseIntent,
      approval: {
        decision: 'approved',
        designDigest: ws.planDigest,
        verificationProfileDigest: profileDigest,
        ...(policyDigest === undefined ? {} : { invariantPolicyDigest: policyDigest }),
      },
    },
  });
  const result = await runCli(ws, ['prepare', '--input', requestPath, '--json'], extraEnv);
  return { requestPath, result };
}

/**
 * Commits the `alpha` task in a real git worktree, merges it onto `integration`, and settles the capsule.
 */
export async function implementAndSettleFeature(
  ws: OutcomeWorkspace,
  featureId: string,
  capsuleVersion: number,
  capsule: Record<string, unknown>,
  source = 'module.exports = 42;\n',
  settleExtra: Readonly<Record<string, unknown>> = {},
): Promise<{ readonly settlePath: string; readonly tip: string; readonly result: CliRunResult }> {
  const worktreePath = path.join(ws.root, 'wt-alpha');
  await runGit(ws.repo, ['worktree', 'add', '-q', '-b', 'task/alpha', worktreePath, 'integration']);
  fs.mkdirSync(path.join(worktreePath, 'src'), { recursive: true });
  fs.mkdirSync(path.join(worktreePath, 'tests'), { recursive: true });
  fs.writeFileSync(path.join(worktreePath, 'src', 'answer.cjs'), source, 'utf8');
  fs.writeFileSync(
    path.join(worktreePath, 'tests', 'answer.test.cjs'),
    "require('node:assert/strict').equal(require('../src/answer.cjs'), 42);\n",
    'utf8',
  );
  await runGit(worktreePath, ['add', '.']);
  await runGit(worktreePath, ['commit', '-q', '-m', 'implement alpha']);
  await runGit(ws.repo, ['merge', '-q', '--no-edit', 'task/alpha']);
  const tip = await runGit(ws.repo, ['rev-parse', 'HEAD']);

  const graph = capsule.graph as { stages?: readonly Record<string, unknown>[] } | undefined;
  const criticStage = graph?.stages?.find((stage) => stage.kind === 'critic');
  const reviewContext = criticStage?.reviewContext as { auditInvariantIds?: readonly string[] } | undefined;
  const auditIds = reviewContext?.auditInvariantIds ?? [];
  const dimensionResults = Object.fromEntries(
    auditIds.map((id) => [id, { passed: true, findingCount: 0 }]),
  );

  const settlePath = writeInputJson(ws, `${featureId}-settle.json`, {
    featureId,
    capsuleVersion,
    batchId: 'batch-1',
    claims: [
      {
        taskId: 'alpha',
        fields: { worktreePath, branch: 'task/alpha' },
        evidence: [],
      },
    ],
    critic: {
      stageId: typeof criticStage?.stepId === 'string' ? criticStage.stepId : 'review',
      reviewedTip: tip,
      high: 0,
      medium: 0,
      low: 0,
      dimensionResults,
    },
    ...settleExtra,
  });
  const result = await runCli(ws, ['settle', '--input', settlePath, '--json']);
  return { settlePath, tip, result };
}

/** Lists all entry file names inside a zip archive at `zipPath`. */
export async function listZipEntries(zipPath: string): Promise<string[]> {
  return await new Promise<string[]>((resolve, reject) => {
    yauzl.open(zipPath, { lazyEntries: true }, (openErr, zipfile) => {
      if (openErr !== null || zipfile === undefined) {
        reject(openErr ?? new Error('Failed to open zip file'));
        return;
      }
      const names: string[] = [];
      zipfile.readEntry();
      zipfile.on('entry', (entry: yauzl.Entry) => {
        names.push(entry.fileName);
        zipfile.readEntry();
      });
      zipfile.on('end', () => {
        zipfile.close();
        resolve(names.sort());
      });
      zipfile.on('error', (err: Error) => {
        reject(err);
      });
    });
  });
}
