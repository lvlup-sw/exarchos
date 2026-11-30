/**
 * Tests for the CLI refusal of a retired action. A call names the group and the action word, and the action word is the
 * action name or a CLI alias of the row. The refusal carries the code and the message of the row, and exit code 2.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { refuseRetiredCliCall } from '../../../../src/adapters/cli/retired-call.js';
import { ACTION_RETIRED, retiredActionOf } from '../../../../src/registry/retired-actions.js';

let stdout: string[];
let stderr: string[];
let exitCode: typeof process.exitCode;

beforeEach(() => {
  stdout = [];
  stderr = [];
  exitCode = process.exitCode;
  vi.spyOn(process.stdout, 'write').mockImplementation((chunk: string | Uint8Array) => {
    stdout.push(String(chunk));
    return true;
  });
  vi.spyOn(process.stderr, 'write').mockImplementation((chunk: string | Uint8Array) => {
    stderr.push(String(chunk));
    return true;
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  process.exitCode = exitCode;
});

describe('refuseRetiredCliCall', () => {
  /** The published `remit wf status` command was the alias of the retired workflow get. */
  it.each([['wf'], ['workflow']])('RetiredAlias_%sStatus_RefusesWithTheGetRow', async (group) => {
    const row = retiredActionOf('remit_workflow', { action: 'get' });
    expect(row?.aliases).toEqual(['status']);

    const refused = await refuseRetiredCliCall(['node', 'remit', group, 'status', '--feature-id', 'f', '--json']);

    expect(refused).toBe(true);
    expect(process.exitCode).toBe(2);
    expect(JSON.parse(stdout.join(''))).toMatchObject({
      success: false,
      error: { code: ACTION_RETIRED, message: row?.message },
    });
  });

  it('RetiredName_WfInit_RefusesOnStderrWithoutJson', async () => {
    const row = retiredActionOf('remit_workflow', { action: 'init' });

    const refused = await refuseRetiredCliCall(['node', 'remit', 'wf', 'init', '--feature-id', 'f']);

    expect(refused).toBe(true);
    expect(stdout).toEqual([]);
    expect(stderr.join('')).toContain(`Error [${ACTION_RETIRED}]: ${row?.message ?? ''}`);
  });

  /** The deleted sync tool keeps its group name and its old alias, and a retired view row refuses under the view group. */
  it.each([
    ['sy', 'remit_sync', 'now'],
    ['sync', 'remit_sync', 'now'],
    ['vw', 'remit_view', 'telemetry'],
    ['view', 'remit_view', 'code_quality'],
    ['vw', 'remit_view', 'pipeline', 'ls'],
  ])('RetiredRow_%sCall_RefusesWithItsRow', async (group, tool, action, word = action) => {
    const row = retiredActionOf(tool, { action });
    expect(row?.code).toBe(ACTION_RETIRED);

    const refused = await refuseRetiredCliCall(['node', 'remit', group, word, '--json']);

    expect(refused).toBe(true);
    expect(process.exitCode).toBe(2);
    expect(JSON.parse(stdout.join(''))).toMatchObject({
      success: false,
      error: { code: ACTION_RETIRED, message: row?.message },
    });
  });

  /** An alias counts only in the group of its row, and a kept action passes through. */
  it.each([
    [['node', 'remit', 'ev', 'status']],
    [['node', 'remit', 'orch', 'status']],
    [['node', 'remit', 'wf', 'feedback']],
    [['node', 'remit', 'wf']],
    [['node', 'remit', 'sy', 'later']],
    [['node', 'remit', 'vw', 'inspect']],
  ])('KeptOrUnknownCall_%j_PassesThrough', async (argv) => {
    expect(await refuseRetiredCliCall(argv)).toBe(false);
    expect(stdout).toEqual([]);
    expect(stderr).toEqual([]);
  });
});
