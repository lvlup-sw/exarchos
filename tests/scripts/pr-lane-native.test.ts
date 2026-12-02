/**
 * Proves the step that makes the static lane wait for the background build of the native SQLite module.
 * The step must pass only when the build wrote a zero status, and it must stop when the build process ends with no status.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawnAsync } from '../../tools/test-helpers/spawn.js';
import { makeTempDir, rmrf } from '../../tools/test-helpers/temp-dir.js';
import { nativeWaitStep } from '../../tools/ci/pr-lane.mjs';

/** A scratch directory that holds the status file and the log of one case. */
let dir = '';

beforeEach(() => {
  dir = makeTempDir('remit-pr-lane-native-');
});

afterEach(() => {
  rmrf(dir);
});

/** Runs the wait step for a build process `pid` and returns its exit status and output. */
async function runWait(pid: number): Promise<{ status: number | null; output: string }> {
  const env = {
    ...process.env,
    REMIT_PR_NATIVE_STATUS: join(dir, 'native.status'),
    REMIT_PR_NATIVE_LOG: join(dir, 'native.log'),
    REMIT_PR_NATIVE_PID: String(pid),
  };
  const step = nativeWaitStep(env);
  if (step === undefined) throw new Error('the wait step is absent with a complete environment');
  const result = await spawnAsync('bash', ['-o', 'pipefail', '-c', step.run], { env, timeout: 20_000 });
  return { status: result.status, output: `${result.stdout}${result.stderr}` };
}

describe('nativeWaitStep', () => {
  it('is absent when the lane runs no background build', () => {
    expect(nativeWaitStep({})).toBeUndefined();
    expect(nativeWaitStep({ REMIT_PR_NATIVE_STATUS: '/s', REMIT_PR_NATIVE_LOG: '/l' })).toBeUndefined();
  });

  it('waits for a running build and passes on a zero status', async () => {
    writeFileSync(join(dir, 'native.log'), 'rebuilt dependencies successfully\n');
    const build = spawn('bash', ['-c', `sleep 2; echo 0 > '${join(dir, 'native.status')}'`]);
    const result = await runWait(build.pid ?? 0);
    expect(result.status).toBe(0);
    expect(result.output).toContain('rebuilt dependencies successfully');
  });

  it('fails with the exit status of a failed build', async () => {
    writeFileSync(join(dir, 'native.log'), 'gyp ERR! build error\n');
    writeFileSync(join(dir, 'native.status'), '1\n');
    const result = await runWait(process.pid);
    expect(result.status).toBe(1);
    expect(result.output).toContain('gyp ERR! build error');
  });

  it('fails when the build process ends with no status', async () => {
    writeFileSync(join(dir, 'native.log'), '');
    const build = spawn('bash', ['-c', 'exit 0']);
    await new Promise((resolve) => build.on('exit', resolve));
    const result = await runWait(build.pid ?? 0);
    expect(result.status).toBe(1);
    expect(result.output).toContain('ended with no status');
  });
});
