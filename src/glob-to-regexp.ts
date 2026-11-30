/**
 * Compiles a glob pattern to a RegExp anchored to the whole path (`^…$`). The architecture
 * catalog, the check evaluator, the verification gates and the plan checks share this one compiler.
 *
 * The JavaScript engine backtracks. Repeated `**` and `*` segments make it run without end on a
 * long path that fails the glob. A caller that matches a path uses {@link compileGlob}, which runs
 * the linear-time RE2 engine. Only the source of {@link globToRegExp} goes to another engine.
 */
import { RE2JS } from 're2js';

/** Regex-special chars escaped to literals (excludes `*` and `/`, handled below). */
const REGEX_SPECIAL = '\\^$.|?+()[]{}';

/**
 * The maximum number of characters in a glob that {@link compileGlob} compiles. The time of one
 * match is the path length multiplied by the size of the compiled glob, so the cap limits that time.
 */
export const MAX_GLOB_LENGTH = 256;

/** Thrown when a glob has more than {@link MAX_GLOB_LENGTH} characters. */
export class GlobTooLongError extends Error {
  constructor(length: number) {
    super(`A glob has ${length} characters. The maximum is ${MAX_GLOB_LENGTH}.`);
    this.name = 'GlobTooLongError';
  }
}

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
 * Compiles a regular-expression source with the linear-time RE2 engine. The returned test runs in
 * time linear in the length of its input. The source uses only syntax that RE2 and JavaScript read
 * the same way.
 */
export function compileLinearTest(source: string): (text: string) => boolean {
  const re = RE2JS.compile(source);
  return (text) => re.test(text);
}

/**
 * Compiles a glob with the rules of {@link globToRegExp} and the linear-time RE2 engine. The
 * returned test runs in time linear in the path length. A glob with more than
 * {@link MAX_GLOB_LENGTH} characters throws {@link GlobTooLongError}.
 */
export function compileGlob(pattern: string): (path: string) => boolean {
  if (pattern.length > MAX_GLOB_LENGTH) throw new GlobTooLongError(pattern.length);
  return compileLinearTest(globToRegExp(pattern).source);
}
