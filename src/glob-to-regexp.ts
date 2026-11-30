/** Shared path-glob translation and matching. */
import { RE2JS } from 're2js';

/** Regex-special chars escaped to literals (excludes `*` and `/`, handled below). */
const REGEX_SPECIAL = '\\^$.|?+()[]{}';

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
  return new RegExp(globSource(pattern, '.*', false));
}

function globSource(pattern: string, globstar: string, singleExtension: boolean): string {
  let out = '';
  for (let i = 0; i < pattern.length; i++) {
    const ch = pattern[i] ?? '';
    if (ch === '*') {
      if (pattern[i + 1] === '*') {
        i++;
        if (pattern[i + 1] === '/') {
          i++;
          out += `(?:${globstar}\\/)?`;
        } else {
          out += globstar;
        }
      } else {
        out += singleExtension && i === pattern.length - 1 ? '[^/.]*' : '[^/]*';
      }
    } else if (REGEX_SPECIAL.includes(ch)) {
      out += `\\${ch}`;
    } else if (ch === '/') {
      out += '\\/';
    } else {
      out += ch;
    }
  }
  return `^${out}$`;
}

const MAX_CACHED_PROGRAMS = 256;
const MAX_CACHED_SOURCE_LENGTH = 4_096;
const programs = new Map<string, RE2JS>();

/** Compile generated regex syntax for glob matching with no backtracking. Cache small programs. */
export function compileLinearGlobSource(source: string): (path: string) => boolean {
  const cached = programs.get(source);
  if (cached !== undefined) return (path) => cached.test(path);

  const compiled = RE2JS.compile(source);
  if (source.length <= MAX_CACHED_SOURCE_LENGTH) {
    if (programs.size >= MAX_CACHED_PROGRAMS) programs.clear();
    programs.set(source, compiled);
  }
  return (path) => compiled.test(path);
}

/**
 * Match a whole path. The double star excludes the same line endings as the JavaScript dot wildcard.
 * With singleExtension, a trailing single star also stops at a dot.
 */
export function compileGlob(pattern: string, { singleExtension = false } = {}): (path: string) => boolean {
  return compileLinearGlobSource(globSource(pattern, '[^\\r\\n\u2028\u2029]*', singleExtension));
}
