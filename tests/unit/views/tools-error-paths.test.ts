import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import * as path from 'node:path';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resetMaterializerCache } from '../../../src/projections/views/tools.js';
import { handleOrchestrate } from '../../../src/verbs/composite.js';
import type { DispatchContext } from '../../../src/dispatch/core/dispatch.js';
import { EventStore } from '../../../src/events/store.js';
import { rmrfAsync } from '../../../tools/test-helpers/temp-dir.js';

function makeCtx(stateDir: string): DispatchContext {
  return { stateDir, eventStore: new EventStore(stateDir), enableTelemetry: false };
}

let tempDir = '';

beforeEach(async () => {
  tempDir = await mkdtemp(path.join(tmpdir(), 'view-error-paths-'));
  resetMaterializerCache();
});

afterEach(async () => {
  tempDir = '';
  resetMaterializerCache();
  vi.restoreAllMocks();
  if (tempDir) {
    await rmrfAsync(tempDir);
    tempDir = undefined;
  }
});

describe('projections/views/tools.ts composite error paths', () => {
  describe('HandleViewAction_UnknownAction_ReturnsUnknownAction', () => {
    it('should return UNKNOWN_ACTION for an unrecognized action string', async () => {
      const result = await handleOrchestrate(
        { action: 'nonexistent_view_action' },
        makeCtx(tempDir!),
      );

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
      expect(result.error!.code).toBe('UNKNOWN_ACTION');
      expect(result.error!.message).toContain('nonexistent_view_action');
    });
  });
});
