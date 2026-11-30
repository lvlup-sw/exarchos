/**
 * The risk tier and the boundary flag of one plan task, for the verification terms that prepare freezes.
 * A planner stamp wins over the file heuristics.
 */
import { compileGlob } from '../../glob-to-regexp.js';
import type { RiskTier } from '../../workflow/verification-policy.js';

export type { RiskTier };

/** The plan facts of one task that the risk derivation reads. */
export interface TaskInput {
  readonly id: string;
  readonly title: string;
  readonly blockedBy?: readonly string[];
  readonly files?: readonly string[];
  readonly testLayer?: 'acceptance' | 'integration' | 'unit' | 'property';
  /** The risk tier from the planner. When present, it wins over the heuristic in {@link deriveRiskTier}. */
  readonly riskTier?: RiskTier;
  /** The boundary flag from the planner. When present, it wins over the heuristic in {@link deriveBoundaryTouching}. */
  readonly boundaryTouching?: boolean;
}

/**
 * File globs whose presence marks a task HIGH risk — schema/type/API/
 * shared-contract surfaces whose blast radius spans the codebase.
 */
export const HIGH_RISK_GLOBS: readonly string[] = [
  '**/*schema*',
  '**/types/**',
  '**/*.d.ts',
  '**/api/**',
  '**/contracts/**',
  /**
   * Schema and contract artifacts are high risk even when a low-risk YAML glob also matches them, because the high rules run first.
   * They also mark a task boundary-touching through {@link BOUNDARY_GLOBS}.
   */
  '**/*.proto',
  '**/openapi.*',
  '**/*.graphql',
];

/**
 * File globs that, when ALL of a task's files match, mark it LOW risk —
 * documentation / configuration / rename-only surfaces.
 */
export const LOW_RISK_GLOBS: readonly string[] = [
  '**/*.md',
  '**/*.json',
  '**/*.yml',
  '**/*.yaml',
  'docs/**',
];

/**
 * File globs that mark a task BOUNDARY-TOUCHING — I/O adapters, clients,
 * transport, and schema artifacts that define a cross-process contract.
 */
export const BOUNDARY_GLOBS: readonly string[] = [
  '**/adapters/**',
  '**/clients/**',
  '**/io/**',
  '**/http/**',
  '**/*.proto',
  '**/openapi.*',
  '**/*.graphql',
];

/**
 * The size bound of the compiled-glob cache. It protects against a caller of the exported API that passes arbitrary patterns.
 * On overflow the cache clears, because recompilation is cheap.
 */
const GLOB_MATCHER_CACHE_MAX = 256;
const globMatcherCache = new Map<string, (path: string) => boolean>();

function cachedGlob(pattern: string): (path: string) => boolean {
  const cached = globMatcherCache.get(pattern);
  if (cached) return cached;
  const compiled = compileGlob(pattern);
  if (globMatcherCache.size >= GLOB_MATCHER_CACHE_MAX) globMatcherCache.clear();
  globMatcherCache.set(pattern, compiled);
  return compiled;
}

function fileMatchesAny(file: string, globs: readonly string[]): boolean {
  return globs.some((g) => cachedGlob(g)(file));
}

/**
 * Derives the risk tier of a task for the verification ladder. The first match wins:
 * 1. The planner stamp `task.riskTier`.
 * 2. High: a file matches {@link HIGH_RISK_GLOBS}, or `testLayer` is `acceptance`, or the task has 2 or more blockers or 3 or more files.
 * 3. Low: the task has files, and each file matches {@link LOW_RISK_GLOBS}.
 * 4. Medium in each other case.
 */
export function deriveRiskTier(task: TaskInput): RiskTier {
  if (task.riskTier !== undefined) return task.riskTier;

  const files = task.files ?? [];

  if (files.some((f) => fileMatchesAny(f, HIGH_RISK_GLOBS))) return 'high';
  if (task.testLayer === 'acceptance') return 'high';
  if ((task.blockedBy?.length ?? 0) >= 2) return 'high';
  if (files.length >= 3) return 'high';

  if (files.length > 0 && files.every((f) => fileMatchesAny(f, LOW_RISK_GLOBS))) {
    return 'low';
  }

  return 'medium';
}

/**
 * Derives whether a task crosses an I/O or schema boundary. The first match wins:
 * 1. The planner stamp `task.boundaryTouching`.
 * 2. `testLayer` is `integration` or `acceptance`.
 * 3. A file matches {@link BOUNDARY_GLOBS}.
 *
 * The result is independent of {@link deriveRiskTier}.
 */
export function deriveBoundaryTouching(task: TaskInput): boolean {
  if (task.boundaryTouching !== undefined) return task.boundaryTouching;

  if (task.testLayer === 'integration' || task.testLayer === 'acceptance') {
    return true;
  }

  const files = task.files ?? [];
  return files.some((f) => fileMatchesAny(f, BOUNDARY_GLOBS));
}
