#!/usr/bin/env node
/**
 * Reject production modules with zero production importers.
 * The refgraph scan is supplemented by imports from other roots and real package scripts.
 * Exit 0 for a clean scan, 1 for a violation and 2 for an invalid or failed scan.
 * Flags: --src-root <path> (repeatable, default src), --refgraph <path>.
 */
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import * as path from 'node:path';
import process from 'node:process';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(SCRIPT_DIR, '..', '..', '..');
/** The default scanned roots, relative to `REPO_ROOT`. */
const DEFAULT_SRC_ROOTS = ['src'];
const DEFAULT_REFGRAPH = path.join(REPO_ROOT, 'tools', 'audit', 'refgraph.mjs');

/**
 * Product and release-build sources can reach shipped modules through edges
 * the per-root TypeScript walk misses. Repository audits are consumers of
 * source under test, so they do not supply production edges.
 */
const IMPORTER_ROOTS = ['src', 'tools/release'];
const PACKAGE_DIRS = [''];

const EXIT_CLEAN = 0;
const EXIT_VIOLATION = 1;
const EXIT_FAILCLOSED = 2;

const toPosix = (p) => p.split(path.sep).join('/');

/** Strip ANSI color codes so parsing is TTY-independent. */
function stripAnsi(s) {
  // eslint-disable-next-line no-control-regex
  return s.replace(/\x1b\[[0-9;]*m/g, '');
}

/** A fail-closed scan condition: a spawn failure, a non-zero exit, or unparseable output. */
class ScanError extends Error {}

/**
 * Runs the reachability detector and returns the dead-in-prod paths, forward-slashed and
 * relative to `srcRoot`. The list ends at a blank line or at the next section. Throws `ScanError`.
 */
function detectDeadInProd(refgraphPath, srcRoot) {
  let result;
  try {
    result = spawnSync('node', [refgraphPath, srcRoot], { encoding: 'utf8' });
  } catch (err) {
    throw new ScanError(`reachability detector could not be spawned: ${err.message}`);
  }
  if (result.error) {
    throw new ScanError(`reachability detector could not be spawned: ${result.error.message}`);
  }
  if (result.status !== 0) {
    const detail = (result.stderr || result.stdout || '').trim().split('\n').slice(-5).join('\n');
    throw new ScanError(
      `reachability detector (${path.relative(REPO_ROOT, refgraphPath)}) exited ${result.status}` +
        (detail ? `:\n${detail}` : ''),
    );
  }

  const out = stripAnsi(result.stdout || '');
  const lines = out.split('\n');
  const markerIdx = lines.findIndex((l) => l.includes('ALL DEAD-IN-PROD'));
  if (markerIdx === -1) {
    throw new ScanError(
      'could not locate the "ALL DEAD-IN-PROD" section in reachability output — detector contract changed?',
    );
  }

  const dead = [];
  for (let i = markerIdx + 1; i < lines.length; i++) {
    const line = lines[i].trim();
    if (line === '') break;
    if (line.startsWith('--') || line.startsWith('====')) break;
    dead.push(line);
  }
  return dead;
}

/** Source extensions swept for import edges — `.js` included, unlike refgraph's walk. */
const IMPORTER_EXTENSIONS = /\.(ts|tsx|mts|cts|js|mjs|cjs)$/;
/** refgraph's own test/eval exclusion, mirrored so both sides count the same importers. */
const IMPORTER_TEST_RE =
  /(\.(test|spec|bench)\.[cm]?[jt]sx?$)|([\\/](__tests__|__fixtures__|test-fixtures|evals)[\\/])/;
/** Static `import`/`export … from`, dynamic `import(…)`, and `require(…)` specifiers. */
const IMPORT_SPECIFIER_RE =
  /(?:import|export)\s+(?:[^'"]*?\sfrom\s+)?['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)|require\(\s*['"]([^'"]+)['"]\s*\)/g;

function walkFiles(dir, out) {
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name === '.git') continue;
      walkFiles(full, out);
    } else if (entry.isFile() && IMPORTER_EXTENSIONS.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

/** Resolves a relative specifier to an existing file in the refgraph candidate order. It skips an unreadable candidate. */
function resolveRelativeImport(fromFile, spec) {
  if (!spec.startsWith('.')) return null;
  const abs = path.resolve(path.dirname(fromFile), spec);
  const stripped = abs.replace(/\.(js|mjs|cjs|jsx)$/, '');
  const bases = stripped === abs ? [abs] : [abs, stripped];
  for (const base of bases) {
    for (const ext of ['', '.ts', '.tsx', '.mts', '.cts', '.js', '.mjs']) {
      const candidate = base + ext;
      try {
        if (existsSync(candidate) && statSync(candidate).isFile()) return path.resolve(candidate);
      } catch {
      }
    }
    const indexed = path.join(base, 'index.ts');
    try {
      if (existsSync(indexed) && statSync(indexed).isFile()) return path.resolve(indexed);
    } catch {
    }
  }
  return null;
}

/**
 * Absolute paths imported by at least one NON-TEST first-party file, swept across
 * every tree in {@link IMPORTER_ROOTS} regardless of extension.
 *
 * refgraph is scoped to one root and walks `.ts` only, so a cross-package edge —
 * or any edge from a `.js` file — is invisible to it. `install-skills-bridge.js`
 * is both at once, and it is the static import that puts `src/runtimes/embedded.ts`
 * inside the shipped binary.
 */
function collectCrossRootImporters(repoRoot) {
  const imported = new Set();
  for (const root of IMPORTER_ROOTS) {
    for (const file of walkFiles(path.join(repoRoot, root), [])) {
      const rel = toPosix(path.relative(repoRoot, file));
      if (IMPORTER_TEST_RE.test(`/${rel}`)) continue;
      let source;
      try {
        source = readFileSync(file, 'utf8');
      } catch {
        continue;
      }
      for (const match of source.matchAll(IMPORT_SPECIFIER_RE)) {
        const spec = match[1] || match[2] || match[3];
        if (!spec) continue;
        const target = resolveRelativeImport(file, spec);
        if (target && target !== path.resolve(file)) imported.add(target);
      }
    }
  }
  return imported;
}

/**
 * Absolute paths of the source modules that an npm script runs, directly or through the build
 * output. refgraph finds entry points with a filename regex, which can miss a script subject.
 * This sweep reads the script tables and maps a path under `outDir` to its source under `rootDir`.
 * A new `node dist/<x>.js` script needs no edit.
 */
function collectScriptEntrypoints(repoRoot) {
  const entrypoints = new Set();
  const readJson = (file) => {
    try {
      return JSON.parse(readFileSync(file, 'utf8').replace(/^\s*\/\/.*$/gm, ''));
    } catch {
      return null;
    }
  };
  for (const pkgDir of PACKAGE_DIRS) {
    const pkgPath = path.join(repoRoot, pkgDir, 'package.json');
    const pkg = readJson(pkgPath);
    const scripts = pkg && typeof pkg.scripts === 'object' ? pkg.scripts : {};
    const tsconfig = readJson(path.join(repoRoot, pkgDir, 'tsconfig.json'));
    const opts = (tsconfig && tsconfig.compilerOptions) || {};
    const outDir = toPosix(String(opts.outDir ?? './dist')).replace(/^\.\//, '').replace(/\/$/, '');
    const rootDir = toPosix(String(opts.rootDir ?? './src')).replace(/^\.\//, '').replace(/\/$/, '');
    for (const body of Object.values(scripts)) {
      if (typeof body !== 'string') continue;
      for (const token of body.match(/[\w./@-]+\.(?:js|mjs|cjs|ts|mts|cts)\b/g) ?? []) {
        const rel = toPosix(token).replace(/^\.\//, '');
        const sourceRel = rel.startsWith(`${outDir}/`)
          ? `${rootDir}/${rel.slice(outDir.length + 1).replace(/\.js$/, '.ts')}`
          : rel;
        for (const candidate of [path.join(repoRoot, pkgDir, sourceRel), path.join(repoRoot, sourceRel)]) {
          try {
            if (existsSync(candidate) && statSync(candidate).isFile()) entrypoints.add(path.resolve(candidate));
          } catch {
          }
        }
      }
    }
  }
  return entrypoints;
}

function printUsage() {
  process.stderr.write(
    'Usage: check-module-intent.mjs [--src-root <path>]... [--refgraph <path>]\n',
  );
}

function parseArgs(argv) {
  const args = { srcRoots: [], refgraph: DEFAULT_REFGRAPH };
  for (let i = 2; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      printUsage();
      process.exit(EXIT_CLEAN);
    } else if (arg === '--src-root') {
      const value = argv[++i];
      if (!value) fail('--src-root requires a path argument');
      args.srcRoots.push(path.resolve(value));
    } else if (arg === '--refgraph') {
      const value = argv[++i];
      if (!value) fail('--refgraph requires a path argument');
      args.refgraph = path.resolve(value);
    } else {
      fail(`Unknown argument: ${arg}`);
    }
  }
  if (args.srcRoots.length === 0) {
    args.srcRoots = DEFAULT_SRC_ROOTS.map((rel) => path.join(REPO_ROOT, ...rel.split('/')));
  }
  return args;
}

function fail(msg) {
  process.stderr.write(`${msg}\n`);
  printUsage();
  process.exit(EXIT_FAILCLOSED);
}

function main() {
  const args = parseArgs(process.argv);

  for (const srcRoot of args.srcRoots) {
    let stat;
    try {
      stat = statSync(srcRoot);
    } catch (err) {
      if (err.code === 'ENOENT') {
        process.stderr.write(`check-module-intent: src-root does not exist: ${srcRoot}\n`);
        process.exit(EXIT_FAILCLOSED);
      }
      throw err;
    }
    if (!stat.isDirectory()) {
      process.stderr.write(`check-module-intent: src-root is not a directory: ${srcRoot}\n`);
      process.exit(EXIT_FAILCLOSED);
    }
  }

  const crossRootImporters = collectCrossRootImporters(REPO_ROOT);
  const scriptEntrypoints = collectScriptEntrypoints(REPO_ROOT);

  const violations = [];
  for (const srcRoot of args.srcRoots) {
    let dead;
    try {
      dead = detectDeadInProd(args.refgraph, srcRoot);
    } catch (err) {
      if (err instanceof ScanError) {
        process.stderr.write(`check-module-intent: reachability scan failed (fail-closed):\n  ${err.message}\n`);
        process.exit(EXIT_FAILCLOSED);
      }
      throw err;
    }

    for (const rel of dead) {
      const full = path.join(srcRoot, ...rel.split('/'));
      const resolved = path.resolve(full);

      if (crossRootImporters.has(resolved) || scriptEntrypoints.has(resolved)) continue;

      try {
        readFileSync(full, 'utf8');
      } catch (err) {
        process.stderr.write(
          `check-module-intent: failed to read dead-in-prod module ${rel} (fail-closed): ${err.message}\n`,
        );
        process.exit(EXIT_FAILCLOSED);
      }

      const label = resolved.startsWith(`${REPO_ROOT}${path.sep}`)
        ? toPosix(path.relative(REPO_ROOT, resolved))
        : `${toPosix(srcRoot)}/${rel}`;

      violations.push(label);
    }
  }

  if (violations.length === 0) {
    process.exit(EXIT_CLEAN);
  }

  process.stderr.write(
    `check-module-intent: ${violations.length} dead-in-prod module(s) have zero production importers.\n\n`,
  );
  for (const rel of violations) process.stderr.write(`  ${rel}\n`);
  process.exit(EXIT_VIOLATION);
}

main();
