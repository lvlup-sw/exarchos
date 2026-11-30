// The move table that dissolves `servers/remit-mcp` into the repo root.
//
// `move-tree.mjs` uses it to move files and rewrite import specifiers. Five
// `retarget-*.mjs` codemods use it to rewrite the repo-relative path strings
// that `tsc` cannot see. One table keeps the two halves of a move in agreement.
// Two copies can disagree, and then a config silently matches nothing.
//
// Destinations follow `tools/audit/layer-map.json`. A directory that it maps to
// a layer lands under `src/`. A stated exception lands in its tool tree.

/** [oldRepoRelativePrefix, newRepoRelativePrefix], longest match wins. */
export const PREFIX_MOVES = [
  /**
   * Moves the root installer and renderer toolchain to `src/install/`, the
   * `install` peer of the layer map. This removes the `config/` and `runtimes/`
   * name clashes with the core.
   */
  ['src/', 'src/install/'],

  /** Stated exceptions: first-party tooling, not product code. */
  ['servers/remit-mcp/src/bench/', 'tools/evals/bench/'],
  ['servers/remit-mcp/src/benchmarks/', 'tools/evals/benchmarks/'],
  ['servers/remit-mcp/src/evals/', 'tools/evals/evals/'],
  ['servers/remit-mcp/src/ctk/', 'tools/conformance/src/ctk/'],
  ['servers/remit-mcp/src/parity/', 'tools/conformance/src/parity/'],
  ['servers/remit-mcp/src/test-helpers/', 'tools/test-helpers/'],

  /** Layer L9, the runtime. */
  ['servers/remit-mcp/src/agents/', 'src/runtime/agents/'],
  ['servers/remit-mcp/src/capabilities/', 'src/runtime/capabilities/'],
  ['servers/remit-mcp/src/channel/', 'src/runtime/channel/'],
  ['servers/remit-mcp/src/extensions/', 'src/runtime/extensions/'],
  ['servers/remit-mcp/src/launcher/', 'src/runtime/launcher/'],
  ['servers/remit-mcp/src/lib/', 'src/runtime/lib/'],
  ['servers/remit-mcp/src/workspace/', 'src/runtime/workspace/'],
  ['servers/remit-mcp/src/runtimes/', 'src/runtime/runtimes/'],
  ['servers/remit-mcp/src/runtime/', 'src/runtime/'],

  /** The `install` peer, which also receives the root installer toolchain. */
  ['servers/remit-mcp/src/onramp/', 'src/install/onramp/'],
  ['servers/remit-mcp/src/release/', 'src/install/release/'],
  ['servers/remit-mcp/src/install/', 'src/install/'],

  /** The rest of the core keeps its name one level up. */
  ['servers/remit-mcp/src/', 'src/'],

  /**
   * The core test and guard tiers stay apart from the root tiers, because both
   * sides hold a `process/` directory.
   */
  ['servers/remit-mcp/test/', 'tests/core/'],
  ['servers/remit-mcp/tests/', 'tests/core/'],
  ['servers/remit-mcp/scripts/', 'scripts/core/'],
  /**
   * Both trees hold an `unknown-unknown.trace.jsonl`. One shared directory
   * silently drops one of them.
   */
  ['servers/remit-mcp/evals/captured/', 'evals/captured/core/'],
  ['servers/remit-mcp/evals-pkg/', 'tools/evals-pkg/'],
];

/**
 * Files of the dissolved package that merged into the root file of the same
 * name. A literal that names one of them names the root file.
 */
export const FILE_ALIASES = [
  ['servers/remit-mcp/package-lock.json', 'package-lock.json'],
];

/**
 * Aliases for path arithmetic only, never for text substitution.
 *
 * As a resolved directory, `servers/remit-mcp` is the repo root. `servers/` is
 * gone, so a walk into it also aims at the root. Some of those walks were one level
 * short before the move. A short walk still lands on a real directory, so nothing
 * reported them. Applied to a string, the same mapping deletes the text.
 */
export const PATH_ONLY_ALIASES = [
  ['servers/remit-mcp/', ''],
  ['servers/remit-mcp', ''],
  ['servers/', ''],
  ['servers', ''],
  ['servers/remit-mcp/package.json', 'package.json'],
  ['servers/remit-mcp/vitest.config.ts', 'vitest.config.ts'],
  ['servers/remit-mcp/tsconfig.scripts.json', 'tsconfig.scripts.json'],
  ['servers/remit-mcp/tsconfig.json', 'tsconfig.json'],
  ['servers/remit-mcp/stryker.conf.mjs', 'stryker.conf.mjs'],
  ['servers/remit-mcp/bunfig.toml', 'bunfig.toml'],
  ['servers/remit-mcp/bun.lock', 'bun.lock'],
];

const SORTED = [...PREFIX_MOVES].sort((a, b) => b[0].length - a[0].length);

/** Map a repo-relative path through the table. Unmoved paths return unchanged. */
export function mapRel(rel) {
  for (const [from, to] of SORTED) if (rel.startsWith(from)) return to + rel.slice(from.length);
  return rel;
}

/** Both tables, longest prefix first, so a file alias wins over a shorter directory prefix. */
const LITERAL_SORTED = [...FILE_ALIASES, ...PREFIX_MOVES].sort((a, b) => b[0].length - a[0].length);

/** Maps a repo-relative path string, the files of the dissolved package included. */
export function mapLiteral(rel) {
  for (const [from, to] of LITERAL_SORTED) if (rel.startsWith(from)) return to + rel.slice(from.length);
  return rel;
}

/**
 * The literal tables plus {@link PATH_ONLY_ALIASES}, longest prefix first. The
 * codemods use the result for path computation, not as replacement text.
 */
const PATH_SORTED = [...PATH_ONLY_ALIASES, ...FILE_ALIASES, ...PREFIX_MOVES].sort(
  (a, b) => b[0].length - a[0].length,
);

/** Maps a resolved directory path for the codemods that recompute a relative walk. */
export function mapPathTarget(rel) {
  for (const [from, to] of PATH_SORTED) if (rel.startsWith(from)) return to + rel.slice(from.length);
  return rel;
}
