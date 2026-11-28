import { describe, it, expect } from 'vitest';
import { generateHints } from '../../../../src/projections/telemetry/hints.js';
import type { Hint } from '../../../../src/projections/telemetry/hints.js';
import type { TelemetryViewState, ToolMetrics } from '../../../../src/projections/telemetry/telemetry-projection.js';
import { initToolMetrics } from '../../../../src/projections/telemetry/telemetry-projection.js';

function makeState(tools: Record<string, Partial<ToolMetrics>>): TelemetryViewState {
  const fullTools: Record<string, ToolMetrics> = {};
  for (const [name, partial] of Object.entries(tools)) {
    fullTools[name] = { ...initToolMetrics(), ...partial };
  }
  return {
    tools: fullTools,
    sessionStart: new Date().toISOString(),
    totalInvocations: 0,
    totalTokens: 0,
    windowSize: 1000,
  };
}

describe('generateHints', () => {
  describe('view_tasks hints', () => {
    it('should suggest fields projection when p95Bytes > 1200', () => {
      const state = makeState({ view_tasks: { p95Bytes: 1500 } });
      const hints = generateHints(state);
      expect(hints).toHaveLength(1);
      expect(hints[0].tool).toBe('view_tasks');
      expect(hints[0].hint).toContain('fields');
    });

    it('should not hint when p95Bytes < 800', () => {
      const state = makeState({ view_tasks: { p95Bytes: 600 } });
      const hints = generateHints(state);
      expect(hints).toHaveLength(0);
    });
  });

  describe('generic error rate hints', () => {
    it('should warn when error rate > 20%', () => {
      const state = makeState({ some_tool: { invocations: 10, errors: 3 } });
      const hints = generateHints(state);
      expect(hints).toHaveLength(1);
      expect(hints[0].tool).toBe('some_tool');
      expect(hints[0].hint).toContain('Tool `some_tool` is failing frequently');
      expect(hints[0].hint).toContain('check parameters');
    });

    it('should not hint when error rate is 10%', () => {
      const state = makeState({ some_tool: { invocations: 10, errors: 1 } });
      const hints = generateHints(state);
      expect(hints).toHaveLength(0);
    });

    it('should not hint when invocations is 0 (avoids division by zero)', () => {
      const state = makeState({ some_tool: { invocations: 0, errors: 0 } });
      const hints = generateHints(state);
      expect(hints).toHaveLength(0);
    });
  });

  describe('team_status hints', () => {
    it('should suggest summary mode when invocations > 10', () => {
      const state = makeState({ team_status: { invocations: 15 } });
      const hints = generateHints(state);
      expect(hints).toHaveLength(1);
      expect(hints[0].tool).toBe('team_status');
      expect(hints[0].hint).toContain('Use `summary: true` for counts-only during orchestration');
    });

    it('should not hint when invocations <= 10', () => {
      const state = makeState({ team_status: { invocations: 8 } });
      const hints = generateHints(state);
      expect(hints).toHaveLength(0);
    });
  });

  describe('edge cases', () => {
    it('should return empty array for empty tools map', () => {
      const state = makeState({});
      const hints = generateHints(state);
      expect(hints).toEqual([]);
    });

    it('should return empty array when all tools have low metrics', () => {
      const state = makeState({
        view_tasks: { p95Bytes: 100 },
        workflow_get: { p95Bytes: 50 },
        event_query: { p95Bytes: 200 },
      });
      const hints = generateHints(state);
      expect(hints).toEqual([]);
    });

    it('should return hints for multiple tools at once', () => {
      const state = makeState({
        view_tasks: { p95Bytes: 1500 },
        team_status: { invocations: 15 },
      });
      const hints = generateHints(state);
      expect(hints).toHaveLength(2);
    });

    /** The retired workflow get, workflow update and event query actions get no hint, because no call can reach them. */
    it('should not hint on a retired workflow or event action', () => {
      const state = makeState({
        workflow_get: { p95Bytes: 800 },
        workflow_set: { p95DurationMs: 250 },
        event_query: { p95Bytes: 2500, invocations: 30 },
      });
      expect(generateHints(state)).toEqual([]);
    });
  });
});
