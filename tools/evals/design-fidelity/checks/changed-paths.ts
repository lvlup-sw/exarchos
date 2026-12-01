/**
 * The `changed-paths` check: each changed path is inside the allowed set.
 *
 * The observation is the list of paths that differ from the base tree. A glob decides
 * each path as a whole, so a path that only starts like an allowed directory does not pass.
 */
import type { ChangedPath } from '../schema.js';
import { fail, pass } from './decision.js';
import type { CheckOf, Decision, ObservationOf } from './decision.js';
import { matchesAny } from './glob.js';

/** Returns the observation of a list of changed paths, in sorted order. */
export function observeChangedPaths(paths: readonly ChangedPath[]): ObservationOf<'changed-paths'> {
  const sorted = [...paths].sort((left, right) => (left.path < right.path ? -1 : left.path > right.path ? 1 : 0));
  return { kind: 'changed-paths', paths: sorted.map((entry) => ({ path: entry.path, change: entry.change })) };
}

/** Decides a `changed-paths` check: each path matches an `allow` glob and no `deny` glob. */
export function decideChangedPaths(check: CheckOf<'changed-paths'>, observed: ObservationOf<'changed-paths'>): Decision {
  const outside = observed.paths.filter((entry) => !matchesAny(entry.path, check.allow) || matchesAny(entry.path, check.deny));
  if (outside.length === 0) return pass();
  return fail(`outside the allowed paths: ${outside.map((entry) => `${entry.path} (${entry.change})`).join(', ')}`);
}
