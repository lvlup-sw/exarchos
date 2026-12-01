/**
 * Globs over relative POSIX paths.
 *
 * `*` matches inside one segment. `**` matches across segments, and a `**` with a
 * slash after it also matches no segment. Each other character is literal.
 */

/** The compiled form of each glob that a check used. */
const COMPILED = new Map<string, RegExp>();

/** Returns the regular expression of one glob. */
function compile(glob: string): RegExp {
  let source = '';
  let index = 0;
  while (index < glob.length) {
    if (glob.startsWith('**/', index)) {
      source += '(?:.*/)?';
      index += 3;
    } else if (glob.startsWith('**', index)) {
      source += '.*';
      index += 2;
    } else if (glob[index] === '*') {
      source += '[^/]*';
      index += 1;
    } else {
      source += (glob[index] ?? '').replace(/[\\^$.*+?()[\]{}|]/g, '\\$&');
      index += 1;
    }
  }
  return new RegExp(`^${source}$`);
}

/** Tells if a relative POSIX path matches one glob. */
export function matchesGlob(file: string, glob: string): boolean {
  let pattern = COMPILED.get(glob);
  if (pattern === undefined) {
    pattern = compile(glob);
    COMPILED.set(glob, pattern);
  }
  return pattern.test(file);
}

/** Tells if a relative POSIX path matches one glob or more of a list. */
export function matchesAny(file: string, globs: readonly string[]): boolean {
  return globs.some((glob) => matchesGlob(file, glob));
}
