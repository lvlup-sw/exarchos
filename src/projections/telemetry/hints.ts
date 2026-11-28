import type { TelemetryViewState, ToolMetrics } from './telemetry-projection.js';
import {
  VIEW_TASKS_BYTES_THRESHOLD,
  ERROR_RATE_THRESHOLD,
  TEAM_STATUS_INVOCATION_THRESHOLD,
} from './constants.js';

export interface Hint {
  readonly tool: string;
  readonly hint: string;
}

type HintRule = (metrics: ToolMetrics, toolName: string) => Hint | null;

const rules: readonly HintRule[] = [
  (metrics, toolName) => {
    if (toolName === 'view_tasks' && metrics.p95Bytes > VIEW_TASKS_BYTES_THRESHOLD) {
      return { tool: toolName, hint: 'Consider using fields projection to reduce response size' };
    }
    return null;
  },
  (metrics, toolName) => {
    if (metrics.invocations > 0 && (metrics.errors / metrics.invocations) > ERROR_RATE_THRESHOLD) {
      return { tool: toolName, hint: `Tool \`${toolName}\` is failing frequently — check parameters` };
    }
    return null;
  },
  (metrics, toolName) => {
    if (toolName === 'team_status' && metrics.invocations > TEAM_STATUS_INVOCATION_THRESHOLD) {
      return { tool: toolName, hint: 'Use `summary: true` for counts-only during orchestration' };
    }
    return null;
  },
];

export function generateHints(state: TelemetryViewState): Hint[] {
  const hints: Hint[] = [];
  for (const [toolName, metrics] of Object.entries(state.tools)) {
    for (const rule of rules) {
      const hint = rule(metrics, toolName);
      if (hint) hints.push(hint);
    }
  }
  return hints;
}
