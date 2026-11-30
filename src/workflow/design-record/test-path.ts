/** Syntax checks for declared test paths. */
import { linearGlobMatcher, MAX_GLOB_PATH_LENGTH } from '../../glob-to-regexp.js';

const WHITESPACE = /\s/;

/** True when a glob of `globs` matches the repo-relative path. The match takes time linear in the path length. */
export function matchesAnyGlob(file: string, globs: readonly string[]): boolean {
  return globs.some((glob) => linearGlobMatcher(glob)(file));
}

/**
 * Returns a reason if a test path is malformed or matches no resolved glob.
 * A valid forward declaration returns null without checking the file system.
 */
export function testPathWellFormednessError(
  testPath: string,
  globs: readonly string[],
): string | null {
  if (testPath.trim().length === 0) {
    return 'Empty test path';
  }
  if (testPath.length > MAX_GLOB_PATH_LENGTH) {
    return `Test path has ${testPath.length} characters. The maximum is ${MAX_GLOB_PATH_LENGTH}.`;
  }
  if (/^(?:[a-zA-Z]:[\\/]|[\\/])/.test(testPath)) {
    return 'Absolute path — declare a repo-relative test path instead';
  }
  if (testPath.split(/[\\/]/).includes('..')) {
    return 'Path escapes the repo root via a ".." segment';
  }
  if (WHITESPACE.test(testPath)) {
    return 'Does not name a test file (a test path holds no whitespace)';
  }
  if (!matchesAnyGlob(testPath, globs)) {
    return 'Does not name a test file (no glob of tests.globs matches the path)';
  }
  return null;
}
