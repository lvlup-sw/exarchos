/**
 * The CLI client addresses a verb by name and calls the action request in process.
 * An unknown name returns UNKNOWN_ACTION and reads no contract file.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import fs from 'node:fs';

import { getActions } from '../../../../src/registry.js';
import { contractActionIds, invokeContractAction } from '../../../../src/contract/cli/generated-client.js';
import type { DispatchContext } from '../../../../src/dispatch/core/dispatch.js';

function enoent(path: unknown): Error {
  const err = new Error(`ENOENT: no such file or directory, open '${String(path)}'`);
  (err as NodeJS.ErrnoException).code = 'ENOENT';
  return err;
}

function mockPackagedFilesystem(): { attempts: string[] } {
  const attempts: string[] = [];
  const record = (p: unknown): never => {
    attempts.push(String(p));
    throw enoent(p);
  };
  vi.spyOn(fs, 'readFileSync').mockImplementation(record);
  vi.spyOn(fs, 'readdirSync').mockImplementation(record);
  vi.spyOn(fs, 'statSync').mockImplementation(record);
  vi.spyOn(fs, 'existsSync').mockImplementation((p) => {
    attempts.push(String(p));
    return false;
  });
  return { attempts };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Runtime addressing (packaged-binary environment)', () => {
  /**
   * An unknown verb returns UNKNOWN_ACTION before dispatch.
   * A known verb reaches dispatch and fails on a missing required input.
   * The attempt log stays empty, so a swallowed read cannot hide.
   */
  it('DispatchPathAddressing_InAPackagedBinary_ReadsNoFilesystem', async () => {
    const fsMock = mockPackagedFilesystem();

    const known = await contractActionIds();
    expect(known.size).toBeGreaterThan(0);

    const ctx = { stateDir: '/tmp/remit-packaged-guard' } as unknown as DispatchContext;
    const unaddressable = await invokeContractAction('no_such_action', {}, ctx);
    expect(unaddressable.success).toBe(false);
    expect(unaddressable.error?.code).toBe('UNKNOWN_ACTION');

    const knownId = 'feedback';
    expect(known.has(knownId)).toBe(true);
    const invalid = await invokeContractAction(knownId, {}, ctx);
    expect(invalid.success).toBe(false);
    expect(invalid.error?.code).not.toBe('UNKNOWN_ACTION');

    expect(fsMock.attempts).toEqual([]);
  });

  /** The runtime set is the public verb list. */
  it('DispatchPathAddressing_UsesTheVerbRegistry', async () => {
    const known = await contractActionIds();
    expect([...known].sort()).toEqual(getActions().map((action) => action.name).sort());
  });
});

describe('Runtime addressing completeness', () => {
  /** Each public verb is addressable by its own name. */
  it('EveryRegistryServedActionId_IsAddressableAtRuntime', async () => {
    const known = await contractActionIds();
    for (const action of getActions()) {
      expect(known.has(action.name), `${action.name} is not addressable`).toBe(true);
    }
  });
});
