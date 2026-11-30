/**
 * Compiles a glob pattern to a RegExp anchored to the whole path (`^…$`). The architecture
 * catalog, the check evaluator and the team verbs share this one compiler.
 *
 * A glob from project config or a plan is matched only with {@link linearGlobMatcher}. The
 * JavaScript engine backtracks, so a repeated double-star glob against a long path does not finish.
 */
import { RE2JS } from 're2js';

/** Regex-special chars escaped to literals (excludes `*` and `/`, handled below). */
const REGEX_SPECIAL = '\\^$.|?+()[]{}';

/** The maximum number of characters in a glob that a linear matcher compiles. A longer glob matches no path. */
export const MAX_GLOB_LENGTH = 256;

/** The maximum number of characters in a path that a linear matcher tests. A longer path matches no glob. */
export const MAX_GLOB_PATH_LENGTH = 1_024;

/**
 * Converts a glob pattern to an anchored RegExp:
 *
 *   - A double-star followed by a slash matches zero or more leading path segments. Thus the
 *     pattern `servers/`, double-star, `/*.ts` also matches `servers/foo.ts`.
 *   - A double-star not followed by a slash matches across path separators.
 *   - `*` matches within one path segment.
 *   - `/` and every other regex-special character become literals.
 */
export function globToRegExp(pattern: string): RegExp {
  let out = '';
  for (let i = 0; i < pattern.length; i++) {
    const ch = pattern[i] ?? '';
    if (ch === '*') {
      if (pattern[i + 1] === '*') {
        i++;
        if (pattern[i + 1] === '/') {
          i++;
          out += '(?:.*\\/)?';
        } else {
          out += '.*';
        }
      } else {
        out += '[^/]*';
      }
    } else if (REGEX_SPECIAL.includes(ch)) {
      out += `\\${ch}`;
    } else if (ch === '/') {
      out += '\\/';
    } else {
      out += ch;
    }
  }
  return new RegExp(`^${out}$`);
}

/**
 * The maximum number of compiled programs that the matcher cache holds. A compile costs much more
 * than a test, and a caller can pass many globs. On overflow the cache clears.
 */
const COMPILED_CACHE_MAX = 256;

const compiledCache = new Map<string, RE2JS>();

/**
 * Compiles the anchored regular-expression `source` of `glob` with the linear-time RE2 engine.
 * A test takes time linear in the path length. A glob longer than {@link MAX_GLOB_LENGTH} matches
 * no path, and a path longer than {@link MAX_GLOB_PATH_LENGTH} matches no glob.
 */
export function linearRegExpMatcher(glob: string, source: string): (path: string) => boolean {
  if (glob.length > MAX_GLOB_LENGTH) return () => false;
  let re = compiledCache.get(source);
  if (re === undefined) {
    re = RE2JS.compile(source);
    if (compiledCache.size >= COMPILED_CACHE_MAX) compiledCache.clear();
    compiledCache.set(source, re);
  }
  const compiled = re;
  return (path) => path.length <= MAX_GLOB_PATH_LENGTH && compiled.test(path);
}

/** Compiles `glob` with the rules of {@link globToRegExp} and the limits of {@link linearRegExpMatcher}. */
export function linearGlobMatcher(glob: string): (path: string) => boolean {
  return linearRegExpMatcher(glob, globToRegExp(glob).source);
}
