/**
 * A committed ownership glob or test glob reaches the mock-boundary scan.
 * The profile accepts a relative glob of repeated double-star segments.
 * The scan compiles that glob with the JavaScript regular expression engine.
 * A path of many segments that fails the glob makes the engine run without end.
 * These tests fail until that match returns.
 */

import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { resolveVerificationSequence } from '../../../../src/workflow/verification-policy.js';

/** The time in milliseconds for the child to load and print READY. */
const START_BUDGET_MS = 20_000;

/** The time in milliseconds for a match that has started. A hang exceeds it. */
const MATCH_BUDGET_MS = 2_000;

const CHILD = fileURLToPath(new URL('./mock-boundary-glob-redos-child.ts', import.meta.url));

interface ChildResult {
  readonly code: number | null;
  readonly signal: NodeJS.Signals | null;
  readonly stdout: string;
  readonly stderr: string;
}

function runChild(mode: string): Promise<ChildResult> {
  const env = { ...process.env };
  delete env.NODE_OPTIONS;
  return new Promise((resolve) => {
    const child = spawn(process.execPath, ['--import', 'tsx', CHILD, mode], {
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    let phase: 'start' | 'match' = 'start';
    let timer = setTimeout(() => {
      child.kill('SIGKILL');
    }, START_BUDGET_MS);

    const armMatch = (): void => {
      if (phase === 'match') return;
      phase = 'match';
      clearTimeout(timer);
      timer = setTimeout(() => {
        child.kill('SIGKILL');
      }, MATCH_BUDGET_MS);
    };

    child.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString('utf8');
      if (stdout.includes('READY\n')) armMatch();
    });
    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf8');
    });
    child.on('exit', (code, signal) => {
      clearTimeout(timer);
      resolve({ code, signal, stdout, stderr });
    });
  });
}

async function expectMatchReturns(mode: string): Promise<void> {
  const result = await runChild(mode);
  const detail = `${result.stdout}\n${result.stderr}`;
  expect(result.signal, detail).toBeNull();
  expect(result.code, detail).toBe(0);
}

describe('mock-boundary glob backtracking', () => {
  it('includes the mock-boundary gate for a boundary-touching medium task and a high task', () => {
    expect(resolveVerificationSequence('medium', true)).toContain('check_mock_boundary');
    expect(resolveVerificationSequence('high', true)).toContain('check_mock_boundary');
  });

  it('finishes the ownership match for a glob that the profile accepts', async () => {
    await expectMatchReturns('ownership');
  });

  it('finishes the test-file match for a glob that the profile accepts', async () => {
    await expectMatchReturns('test-file');
  });

  it('finishes the declared test-path match for a glob that the profile accepts', async () => {
    await expectMatchReturns('test-path');
  });
});
