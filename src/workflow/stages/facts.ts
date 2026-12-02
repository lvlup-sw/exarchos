/**
 * The fact record that a stage guarantee reads.
 * The record uses the names of the stage golden. It is derived from the folded workflow state.
 */

import type { FactValue } from './evaluate.js';

const PASSED_STATUSES: ReadonlySet<string> = new Set(['pass', 'passed', 'approved', 'fixes-applied']);

/** True when the value is a plain object. */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Reads a dotted path from a record. */
function readPath(state: Record<string, unknown>, path: string): unknown {
  let current: unknown = state;
  for (const part of path.split('.')) {
    if (!isRecord(current) || !Object.hasOwn(current, part)) return undefined;
    current = current[part];
  }
  return current;
}

/** True when a path is the boolean true. */
function isTrue(state: Record<string, unknown>, path: string): boolean {
  return readPath(state, path) === true;
}

/** The status text of one review entry. */
function statusOf(entry: Record<string, unknown>): string | undefined {
  const raw = entry.status ?? entry.verdict;
  return typeof raw === 'string' ? raw.toLowerCase() : undefined;
}

/** The recognized review statuses of a reviews record. */
function reviewStatuses(reviews: Record<string, unknown>): string[] {
  const statuses: string[] = [];
  const push = (entry: Record<string, unknown>): boolean => {
    const status = statusOf(entry);
    if (status !== undefined) {
      statuses.push(status);
      return true;
    }
    if (typeof entry.passed === 'boolean') {
      statuses.push(entry.passed ? 'passed' : 'failed');
      return true;
    }
    return false;
  };
  for (const value of Object.values(reviews)) {
    if (!isRecord(value)) continue;
    if (push(value)) continue;
    for (const sub of Object.values(value)) {
      if (isRecord(sub)) push(sub);
    }
  }
  return statuses;
}

/**
 * The facts of one folded state. Task and review summaries follow the settlement fold.
 * A string artifact is present. An empty or missing artifact is null.
 */
export function completionFactsOf(state: Record<string, unknown>): Record<string, FactValue> {
  const tasks = Array.isArray(state.tasks) ? state.tasks.filter(isRecord) : [];
  const reviews = isRecord(state.reviews) ? state.reviews : {};
  const statuses = reviewStatuses(reviews);
  const sources = readPath(state, 'artifacts.sources');
  const report = readPath(state, 'artifacts.report');
  const track = state.track;
  const policy = readPath(state, 'oneshot.synthesisPolicy');
  return {
    'tasks.count': tasks.length,
    'tasks.allComplete': tasks.length > 0 && tasks.every((task) => task.status === 'complete'),
    'implementation.complete': isTrue(state, 'implementation.complete'),
    'validation.testsPass': isTrue(state, 'validation.testsPass'),
    'validation.docsUpdated': isTrue(state, 'validation.docsUpdated'),
    'reviews.allPassed': statuses.length > 0 && statuses.every((status) => PASSED_STATUSES.has(status)),
    'synthesis.boundaryReached': isTrue(state, 'synthesis.boundaryReached'),
    'synthesis.requested': isTrue(state, 'synthesis.requested'),
    'artifacts.sources.count': Array.isArray(sources) ? sources.length : 0,
    'artifacts.report': typeof report === 'string' && report.trim().length > 0 ? report : null,
    track: typeof track === 'string' ? track : '',
    'oneshot.synthesisPolicy': typeof policy === 'string' ? policy : '',
  };
}

/** The count of rework rows that name one stage. */
export function reworkCountOf(rows: readonly { readonly type: string; readonly data?: unknown }[], stepId: string): number {
  return rows.filter((row) => row.type === 'workflow.fix-cycle' && isRecord(row.data) && row.data.compoundStateId === stepId).length;
}
