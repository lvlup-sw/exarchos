/**
 * A repeated double-star glob from project config must not stall the checkers that compile it
 * with the JavaScript regular-expression engine.
 */
import { spawn } from 'node:child_process';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { resolvePlanDepthPolicy } from '../../../../src/workflow/plan-depth-policy.js';

const REPO_ROOT = path.resolve(import.meta.dirname, '../../../..');
const SUBJECT = path.join(import.meta.dirname, 'plan-glob-backtrack-subject.ts');

/** Enough repeated double-star segments to stall a backtracking match, and still a short config string. */
const REPEATS = 18;

/** A linear matcher finishes well inside this budget. A backtracking match does not. */
const DEADLINE_MS = 2_000;

interface SubjectResult {
  readonly timedOut: boolean;
  readonly code: number | null;
  readonly stdout: string;
  readonly stderr: string;
}

function runCase(caseName: string, repeats = REPEATS): Promise<SubjectResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['--import', 'tsx', SUBJECT, caseName, String(repeats)], {
      cwd: REPO_ROOT,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill('SIGKILL');
    }, DEADLINE_MS);
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (chunk: string) => {
      stdout += chunk;
    });
    child.stderr.on('data', (chunk: string) => {
      stderr += chunk;
    });
    child.on('error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on('exit', (code) => {
      clearTimeout(timer);
      resolve({ timedOut, code, stdout, stderr });
    });
  });
}

function expectPromptRefusal(result: SubjectResult): void {
  const detail = result.stderr || result.stdout;
  expect(result.timedOut, `the checker did not finish within ${DEADLINE_MS}ms\n${detail}`).toBe(false);
  expect(result.code, result.stderr || result.stdout).toBe(0);
  const line = result.stdout.trim().split('\n').at(-1);
  expect(line, result.stderr).toBeTruthy();
  const message = JSON.parse(line ?? '') as { phase?: string; ok?: boolean };
  if (message.phase === 'refused') return;
  expect(message).toEqual({ phase: 'done', ok: true });
}

describe('plan glob backtracking', () => {
  it('keeps the test-path check on the default design depth', () => {
    expect(resolvePlanDepthPolicy('standard').sequence).toContain('spec_coverage_check');
  });

  it('rejects a short non-matching test path without stalling', async () => {
    expectPromptRefusal(await runCase('plan', 2));
  });

  it('finishes the plan test-path check for a repeated double-star glob', async () => {
    expectPromptRefusal(await runCase('plan'));
  });

  it('finishes diff classification for a repeated double-star test glob', async () => {
    expectPromptRefusal(await runCase('split'));
  });

  it('finishes first-party ownership matching for a repeated double-star glob', async () => {
    expectPromptRefusal(await runCase('owner'));
  });

  it('finishes test-name matching for a repeated double-star glob', async () => {
    expectPromptRefusal(await runCase('name'));
  });
});
