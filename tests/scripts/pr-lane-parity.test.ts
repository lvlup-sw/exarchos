/**
 * Holds the Buildkite pull request lane in step with `ci.yml`.
 *
 * Each `run` step of `ci.yml` must map to a lane step in `tools/ci/pr-lane.json`, or carry a reason in its `diagnosticsOnly` table.
 * Thus a new `ci.yml` step fails here until someone decides where it runs before merge.
 * The lane leaves coverage collection to manual diagnostics and the release workflow.
 */
import { describe, it, expect } from 'vitest';
import { spawnAsync } from '../../tools/test-helpers/spawn.js';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';
import {
  forcedCoreFiles,
  globToRegExp,
  loadManifest,
  parseArgs,
  relativeImports,
  resolveMode,
  selectSelfTests,
  staticPlan,
  testsPlan,
  workerCount,
} from '../../tools/ci/pr-lane.mjs';
import { ADVISORY_REGISTRY } from '../../tools/conformance/src/install/advisory-registry.js';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const CI_TEXT = readFileSync(join(REPO_ROOT, '.github', 'workflows', 'ci.yml'), 'utf8');
const RUNNER_TEXT = readFileSync(join(REPO_ROOT, 'tools', 'ci', 'pr-lane.mjs'), 'utf8');

/** The `tests:` targets that the runner implements. */
const TEST_TARGETS = new Set(['unit', 'acceptance', 'binary', 'process', 'outcome', 'core-forced']);

/** The shape of the lane manifest that these checks read. */
interface LaneManifest {
  static: {
    build: Array<{ id: string; run: string }>;
    gates: Array<{ id: string; run: string; exclusive?: boolean }>;
    selfTests: Array<{ id: string; run: string; paths: string[] }>;
    selfTestSharedTriggers: string[];
  };
  tests: { forcedCore: string[]; gates?: Array<{ id: string; run: string }> };
  diagnosticsOnly: Record<string, string>;
  ciCoverage: Record<string, string>;
}

/** A `ci.yml` step with the key that the manifest uses for it and its first command. */
interface CiStep {
  key: string;
  command: string;
}

/**
 * Normalizes one command line of `ci.yml` to the form of the manifest keys.
 */
function normalize(line: string): string {
  return line
    .replaceAll('"$GITHUB_WORKSPACE/', '')
    .replaceAll('$GITHUB_WORKSPACE/', '')
    .replaceAll('"', '')
    .replace(/^npx (--no-install )?/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Lists every `run` step of `ci.yml`. A step with one command line uses that line as its key. A longer step uses its name.
 */
function ciSteps(text: string): CiStep[] {
  const doc = yaml.load(text) as { jobs: Record<string, { steps?: Array<{ name?: string; run?: string }> }> };
  const out: CiStep[] = [];
  for (const [job, body] of Object.entries(doc.jobs)) {
    for (const step of body.steps ?? []) {
      if (typeof step.run !== 'string') continue;
      const lines = step.run.split('\n').map((line) => line.trim()).filter((line) => line.length > 0 && !line.startsWith('#'));
      const first = lines[0];
      if (first === undefined) continue;
      const command = normalize(first);
      const label = lines.length > 1 && step.name !== undefined ? step.name : command;
      out.push({ key: `${job}: ${label}`, command });
    }
  }
  return out;
}

/**
 * Returns each mismatch between `ci.yml` and the manifest. An empty list means the two agree.
 */
function parityProblems(text: string, manifest: LaneManifest): string[] {
  const problems: string[] = [];
  const steps = ciSteps(text);
  const keys = new Set(steps.map((step) => step.key));
  const gateIds = new Set([...manifest.static.build, ...manifest.static.gates].map((step) => step.id));
  const selfTests = new Map(manifest.static.selfTests.map((selfTest) => [selfTest.id, selfTest]));
  const testGateIds = new Set((manifest.tests.gates ?? []).map((gate) => gate.id));
  for (const step of steps) {
    const target = manifest.ciCoverage[step.key];
    const reason = manifest.diagnosticsOnly[step.key];
    if (target === undefined && reason === undefined) problems.push(`unmapped ci.yml step: ${step.key}`);
    if (target !== undefined && reason !== undefined) problems.push(`diagnostic step has both a lane and an exception: ${step.key}`);
    if (/^bash tests\/scripts\/.*\.test\.sh$/.test(step.command)) {
      const selfTest = target?.startsWith('selftest:') ? selfTests.get(target.slice('selftest:'.length)) : undefined;
      if (selfTest === undefined || selfTest.run !== step.command) problems.push(`self-test without a matching lane self-test: ${step.key}`);
    }
  }
  for (const key of [...Object.keys(manifest.ciCoverage), ...Object.keys(manifest.diagnosticsOnly)]) {
    if (!keys.has(key)) problems.push(`stale manifest entry: ${key}`);
  }
  for (const [key, target] of Object.entries(manifest.ciCoverage)) {
    const [kind, id = ''] = target.split(':');
    const known =
      (kind === 'install' && id === '') ||
      (kind === 'static' && gateIds.has(id)) ||
      (kind === 'selftest' && selfTests.has(id)) ||
      (kind === 'tests' && (TEST_TARGETS.has(id) || testGateIds.has(id)));
    if (!known) problems.push(`unknown lane target ${target} for ${key}`);
  }
  return problems;
}

/** The manifest as checked in. */
const MANIFEST = loadManifest() as LaneManifest;

/** Resource limits of a 4-vCPU, 16 GiB agent. */
const MEDIUM = { cpus: 4, memoryBytes: 16 * 1024 ** 3 };

/** Resource limits of a 2-vCPU, 4 GiB agent. */
const SMALL = { cpus: 2, memoryBytes: 4 * 1024 ** 3 };

describe('Buildkite PR gate ordering', () => {
  it('starts the tests lane only after the always-selected static proof succeeds', () => {
    const pipeline = yaml.load(readFileSync(join(REPO_ROOT, '.buildkite', 'pipeline.yml'), 'utf8')) as {
      steps: Array<{ key: string; if?: string; 'if_changed'?: unknown; depends_on?: unknown; allow_dependency_failure?: boolean; soft_fail?: unknown }>;
    };
    const staticStep = pipeline.steps.find((step) => step.key === 'static');
    const testsStep = pipeline.steps.find((step) => step.key === 'tests');
    expect(staticStep).toBeDefined();
    expect(staticStep?.if).toBeUndefined();
    expect(staticStep?.if_changed).toBeUndefined();
    expect(staticStep?.soft_fail).toBeUndefined();
    expect(testsStep?.depends_on).toBe('static');
    expect(testsStep?.allow_dependency_failure).toBeUndefined();
  });
});

describe('pull request lane parity with ci.yml', () => {
  it('maps every CI diagnostic step to a lane step or an exception, with no stale entries', () => {
    expect(parityProblems(CI_TEXT, MANIFEST)).toEqual([]);
  });

  it('reports a seeded unmapped step, a stale entry, and an unknown target', () => {
    const seeded = structuredClone(MANIFEST);
    delete seeded.ciCoverage['grep-gates: node tools/audit/gates/check-no-state-json.mjs'];
    seeded.ciCoverage['grep-gates: node tools/audit/gates/check-removed.mjs'] = 'static:no-state-json';
    seeded.ciCoverage['test-root: npm run render:guard'] = 'static:no-such-step';
    const problems = parityProblems(CI_TEXT, seeded);
    expect(problems).toContain('unmapped ci.yml step: grep-gates: node tools/audit/gates/check-no-state-json.mjs');
    expect(problems).toContain('stale manifest entry: grep-gates: node tools/audit/gates/check-removed.mjs');
    expect(problems).toContain('unknown lane target static:no-such-step for test-root: npm run render:guard');
  });

  it('reports a self-test that maps to a lane step that runs another command', () => {
    const seeded = structuredClone(MANIFEST);
    seeded.ciCoverage['grep-gates: bash tests/scripts/lint-comments.test.sh'] = 'selftest:coverage-ratchet-self-test';
    expect(parityProblems(CI_TEXT, seeded)).toContain('self-test without a matching lane self-test: grep-gates: bash tests/scripts/lint-comments.test.sh');
  });

  it('runs every core file that a ci.yml step re-asserts in the forced core list', () => {
    const forced = new Set(forcedCoreFiles(MANIFEST));
    const files = ciSteps(CI_TEXT)
      .filter((step) => MANIFEST.ciCoverage[step.key] === 'tests:core-forced')
      .flatMap((step) => step.command.split(' ').filter((token) => token.endsWith('.test.ts')));
    expect(files.length).toBeGreaterThan(5);
    expect(files.filter((file) => !existsSync(join(REPO_ROOT, file)))).toEqual([]);
    expect(files.filter((file) => !forced.has(file))).toEqual([]);
  });

  it('names only existing unit test files, each with a reason, in the network-only list', () => {
    const networkOnly = (loadManifest() as { tests: { networkOnly?: Record<string, string> } }).tests.networkOnly ?? {};
    const entries = Object.entries(networkOnly);
    expect(entries.length).toBeGreaterThan(0);
    for (const [file, reason] of entries) {
      expect(existsSync(join(REPO_ROOT, file)), file).toBe(true);
      expect(file, file).toMatch(/^tests\/scripts\/.*\.test\.ts$/);
      expect(reason.length, file).toBeGreaterThan(20);
    }
  });
});

describe('pull request lane never collects coverage', () => {
  it('keeps --coverage out of the manifest and the runner', () => {
    expect(JSON.stringify(MANIFEST.static)).not.toContain('--coverage');
    expect(JSON.stringify(MANIFEST.tests)).not.toContain('--coverage');
    expect(RUNNER_TEXT).not.toMatch(/--coverage\b/);
  });

  it('keeps coverage available in CI Diagnostics', () => {
    expect(CI_TEXT).toMatch(/run: npm run test:coverage/);
    expect(CI_TEXT).toMatch(/check-coverage-ratchet\.mjs/);
    expect(MANIFEST.diagnosticsOnly['test-coverage: npm run test:coverage']).toBeDefined();
  });

  it('plans no coverage and stops at the first failure in both modes of the tests suite', () => {
    for (const mode of ['selected', 'full'] as const) {
      const steps = testsPlan(MANIFEST, {
        base: 'base',
        mode,
        changed: ['src/index.ts'],
        present: ['src/index.ts'],
        limits: MEDIUM,
        binDir: '/tmp/bin',
        scratch: '/tmp/scratch',
        forced: ['tests/unit/install/advisory-registry.test.ts'],
      });
      const vitestSteps = steps.filter((step) => step.run.includes('vitest'));
      expect(vitestSteps.length).toBeGreaterThan(3);
      for (const step of vitestSteps) {
        expect(step.run).not.toContain('--coverage');
        expect(step.run).toContain('--bail=1');
      }
    }
  });
});

describe('pull request lane selection', () => {
  it('matches globs by path segment', () => {
    expect(globToRegExp('tests/unit/install/**').test('tests/unit/install/a/b.test.ts')).toBe(true);
    expect(globToRegExp('tsconfig*.json').test('tsconfig.scripts.json')).toBe(true);
    expect(globToRegExp('tsconfig*.json').test('tests/tsconfig.json')).toBe(false);
    expect(globToRegExp('vitest.config.*').test('vitest.config.ts')).toBe(true);
  });

  it('resolves auto mode to full for a lockfile, config or runner change, and to selected otherwise', () => {
    const globs = (loadManifest() as { fullModeGlobs: string[] }).fullModeGlobs;
    expect(resolveMode('auto', ['package-lock.json'], globs)).toBe('full');
    expect(resolveMode('auto', ['tools/ci/pr-lane.mjs'], globs)).toBe('full');
    expect(resolveMode('auto', ['src/index.ts', 'docs/a.md'], globs)).toBe('selected');
    expect(resolveMode('selected', ['package-lock.json'], globs)).toBe('selected');
  });

  it('runs a self-test only when its gate, its test or a shared trigger changes, and all of them in full mode', () => {
    expect(selectSelfTests(MANIFEST, 'selected', ['src/index.ts'])).toEqual([]);
    const byGate = selectSelfTests(MANIFEST, 'selected', ['tools/audit/gates/check-coverage-ratchet.mjs']).map((s) => s.id);
    expect(byGate).toEqual(['coverage-ratchet-self-test']);
    expect(selectSelfTests(MANIFEST, 'selected', ['tools/audit/lib/git-base.mjs'])).toHaveLength(MANIFEST.static.selfTests.length);
    expect(selectSelfTests(MANIFEST, 'full', [])).toHaveLength(MANIFEST.static.selfTests.length);
  });

  it('runs the acceptance suite in full when shipped content changes, and the process tiers only for binary inputs', () => {
    const plan = (changed: string[]) =>
      testsPlan(MANIFEST, { base: 'b', mode: 'selected', changed, present: changed, limits: MEDIUM, binDir: '/b', scratch: '/s', forced: [] });
    const content = plan(['content/skills/x/SKILL.md']).map((s) => s.id + ':' + (s.run.includes(' related ') ? 'related' : 'run'));
    expect(content).toContain('acceptance:run');
    expect(content.some((entry) => entry.startsWith('process'))).toBe(false);
    const source = plan(['src/index.ts']).map((s) => s.id);
    expect(source).toEqual(expect.arrayContaining(['process', 'outcome', 'core']));
    expect(plan(['src/index.ts']).find((step) => step.id === 'process')?.run).toContain('--maxWorkers=4');
  });

  it('scopes signed installer coverage and skips binary tiers for release site changes', () => {
    const installer = 'tests/scripts/installer-verify.test.ts';
    const plan = (changed: string[], present = changed, mode: 'selected' | 'full' = 'selected') =>
      testsPlan(MANIFEST, {
        base: 'b', mode, changed, present, limits: MEDIUM, binDir: '/b', scratch: '/s', forced: [],
        unitFiles: [installer, 'tests/scripts/release-workflow.test.ts'],
      });
    const releaseSite = plan(['tools/release/mount-docs.mjs', 'tools/release/remit-site/build.sh']);
    expect(releaseSite.map((step) => step.id)).not.toContain('process');
    expect(releaseSite.map((step) => step.id)).not.toContain('outcome');
    expect(releaseSite.find((step) => step.id === 'unit')?.run).not.toContain(installer);
    expect(releaseSite.find((step) => step.id === 'unit')?.run).toContain('tests/scripts/release-workflow.test.ts');
    for (const input of ['tools/release/get-remit.sh', 'tools/release/get-remit.ps1', 'src/install/release/installer-verify.ts']) {
      const selected = plan([input], []);
      expect(selected.find((step) => step.id === 'unit')?.run).toContain(installer);
    }
    expect(plan(['tools/release/build-binary.ts']).map((step) => step.id)).toContain('process');
    expect(plan([], [], 'full').find((step) => step.id === 'unit')?.run).toContain(installer);
  });

  it('passes the base to the comment lint and sizes vitest workers from the agent limits', () => {
    const plan = staticPlan(MANIFEST, { base: 'abc123', mode: 'selected', changed: [], limits: SMALL });
    expect(plan.exclusive.find((step) => step.id === 'lint-comments')?.run).toContain('--base abc123');
    expect(plan.exclusive.find((step) => step.id === 'architecture')?.run).toContain('--maxWorkers=2');
    expect(workerCount(MEDIUM, 3)).toBe(4);
    expect(workerCount(SMALL, 3)).toBe(1);
  });

  it('builds the site only for changes to site inputs', () => {
    const docsBuild = (mode: 'selected' | 'full', changed: string[]) =>
      staticPlan(MANIFEST, { base: 'b', mode, changed, limits: SMALL }).parallel
        .find((step) => step.id === 'docs-build')?.run;
    expect(docsBuild('selected', ['src/storage/import-store.ts'])).toBeUndefined();
    expect(docsBuild('full', ['tsconfig.json'])).toBeUndefined();
    for (const file of ['docs/src/content/docs/docs/install.mdx', 'tools/release/get-remit.sh', 'README.md', 'package-lock.json']) {
      expect(docsBuild('selected', [file])).toBe('ASTRO_TELEMETRY_DISABLED=1 npm run docs:build');
    }
  });

  it('limits the comment lint to the changed files unless the diff changes a comment rule input', () => {
    const lint = (mode: 'selected' | 'full', changed: string[], present: string[] = changed) =>
      staticPlan(MANIFEST, { base: 'b', mode, changed, present, limits: SMALL }).exclusive.find((step) => step.id === 'lint-comments')?.run ?? '';
    expect(lint('selected', ['src/a.ts', "src/it's.ts"])).toBe(`node tools/audit/gates/lint-comments.mjs --base b --files 'src/a.ts' --files 'src/it'\\''s.ts'`);
    expect(lint('selected', ['src/a.ts', 'tools/eslint-rules/comment-prose.js'])).not.toContain('--files');
    expect(lint('selected', ['src/a.ts', '.remit/comment-policy.json'])).not.toContain('--files');
    expect(lint('selected', ['src/a.ts', 'tools/audit/comment-quality/baseline.tsv'])).not.toContain('--files');
    expect(lint('full', ['src/a.ts'])).not.toContain('--files');
    expect(lint('selected', ['src/gone.ts'], [])).not.toContain('--files');
    const many = Array.from({ length: 301 }, (_, index) => `src/f${index}.ts`);
    expect(lint('selected', many)).not.toContain('--files');
    expect(staticPlan(MANIFEST, { base: 'b', mode: 'selected', changed: ['src/a.ts'], present: ['src/a.ts'], limits: SMALL }).exclusive.find((step) => step.id === 'architecture')?.run).not.toContain('--files');
  });

  it('refuses a missing base, an unknown suite and an unknown mode', () => {
    expect(() => parseArgs(['static'])).toThrow(/--base is required/);
    expect(() => parseArgs(['lint', '--base', 'x'])).toThrow(/usage/);
    expect(() => parseArgs(['tests', '--base', 'x', '--mode', 'fast'])).toThrow(/unknown mode/);
    expect(parseArgs(['tests', '--base', 'x']).mode).toBe('auto');
  });

  it('prints the same unit file list in a dry run as in a real run', async () => {
    const run = await spawnAsync(process.execPath, [join(REPO_ROOT, 'tools', 'ci', 'pr-lane.mjs'), 'tests', '--base', 'HEAD', '--dry-run'], {
      cwd: REPO_ROOT,
      timeout: 25_000,
    });
    expect(run.status, run.stderr).toBe(0);
    const unit = run.stdout.split('\n').find((line) => line.startsWith('- unit: ')) ?? '';
    expect(unit).toMatch(/--project unit '/);
    expect(unit).not.toContain('tests/architecture/');
  }, 30_000);

  it('forces a core test that reads the tree through a helper module, such as the suite-invariants corpus', () => {
    const forced = forcedCoreFiles(MANIFEST);
    expect(forced).toContain('tests/core/integration/suite-invariants.test.ts');
  });

  it('resolves relative imports to the .ts source and the index module', () => {
    const text = "import { a } from './corpus.js';\nconst b = await import('../lib');\nimport c from 'node:fs';";
    const targets = relativeImports('tests/core/integration/x.test.ts', text);
    expect(targets).toContain('tests/core/integration/corpus.ts');
    expect(targets).toContain('tests/core/lib/index.ts');
    expect(targets.some((target) => target.includes('node:fs'))).toBe(false);
  });

  it('runs the knip sweep on the 16 GiB tests agent and not on the 4 GiB static agent', () => {
    const plan = staticPlan(MANIFEST, { base: 'b', mode: 'full', changed: [], limits: SMALL });
    const staticIds = [...plan.build, ...plan.parallel, ...plan.selfTests, ...plan.exclusive].map((step) => step.id);
    expect(staticIds).not.toContain('validate-no-legacy');
    const testIds = testsPlan(MANIFEST, { base: 'b', mode: 'selected', changed: [], present: [], limits: MEDIUM, binDir: '/b', scratch: '/s', forced: [] }).map((step) => step.id);
    expect(testIds).toContain('validate-no-legacy');
  });
});

/**
 * Gates that run outside the pull request lane, each with the reason. A gate that is in no lane
 * step and not in this map fails the wiring check.
 */
const OFF_LANE_GATES: Readonly<Record<string, string>> = {
  'tools/audit/gates/check-benchmark-regression.sh': 'benchmark-gate.yml runs it on its own trigger.',
  'tools/audit/gates/check-golden-fixture-note.mjs': 'pr-body-check.yml reads the pull request body.',
  'tools/audit/gates/check-coverage-ratchet.mjs': 'The release workflow and CI Diagnostics collect coverage.',
};

/** The gate scripts and guard modules that a lane step must name. */
function gatePopulation(): string[] {
  const gates = readdirSync(join(REPO_ROOT, 'tools/audit/gates'))
    .filter((name) => /^(check|lint)-.*\.(mjs|sh)$/.test(name) && !name.includes('.test.'))
    .map((name) => `tools/audit/gates/${name}`);
  const guards = readdirSync(join(REPO_ROOT, 'tools/audit/core'))
    .filter((name) => name.endsWith('-guard.ts'))
    .map((name) => `tools/audit/core/${name}`);
  return [...gates, ...guards];
}

/** The `package.json` scripts, by name. */
const SCRIPTS = (JSON.parse(readFileSync(join(REPO_ROOT, 'package.json'), 'utf8')) as { scripts: Record<string, string> }).scripts;

/** A command term whose exit code `|| true` or `|| :` swallows. */
const SOFTENED = /([^()&|;]+?)\s*\|\|\s*(?:true|:)(?=\s|$|;|\))/g;

/**
 * The files whose exit code a line swallows. A softened `npm run` term resolves to the text of
 * its script, so the result names the gate and not the script.
 */
function softenedTargets(line: string): string[] {
  return [...line.matchAll(SOFTENED)].flatMap((match) => {
    const term = match[1] ?? '';
    const script = /npm run(?: -s| --silent)? ([\w:.-]+)/.exec(term)?.[1];
    const text = script === undefined ? term : SCRIPTS[script] ?? term;
    return [...text.matchAll(/\b(?:tools|tests|scripts|src)\/[\w./-]+\.(?:mjs|cjs|js|ts|sh)\b/g)].map((m) => m[0]);
  });
}

/** Every command of a full-mode lane, with each `npm run` script expanded to its text, transitively. */
function fullLaneText(): string {
  const scripts = SCRIPTS;
  const plan = staticPlan(MANIFEST, { base: 'b', mode: 'full', changed: [], limits: SMALL });
  const tests = testsPlan(MANIFEST, { base: 'b', mode: 'full', changed: [], present: [], limits: MEDIUM, binDir: '/b', scratch: '/s', forced: [] });
  const commands = [
    ...plan.build, ...plan.selfTests, ...MANIFEST.static.gates, ...tests,
  ].map((step) => step.run);
  const paths = MANIFEST.static.selfTests.flatMap((test) => test.paths);
  const seen = new Set<string>();
  const queue = [...commands];
  const out: string[] = [...commands, ...paths];
  while (queue.length > 0) {
    const command = queue.pop() ?? '';
    for (const match of command.matchAll(/npm run(?: -s| --silent)? ([\w:.-]+)/g)) {
      const name = match[1] ?? '';
      const text = scripts[name];
      if (text === undefined || seen.has(name)) continue;
      seen.add(name);
      out.push(text);
      queue.push(text);
    }
  }
  return out.join('\n');
}

describe('Lane wiring', () => {
  const lane = fullLaneText();

  /** A gate that nothing runs passes forever, so each gate needs a lane step or an off-lane reason. */
  it('names every gate script and guard module in a lane step', () => {
    const population = gatePopulation();
    expect(population.length).toBeGreaterThan(10);
    expect(population.filter((gate) => !lane.includes(gate) && OFF_LANE_GATES[gate] === undefined)).toEqual([]);
    expect(Object.keys(OFF_LANE_GATES).filter((gate) => !existsSync(join(REPO_ROOT, gate)))).toEqual([]);
  });

  /**
   * A softened exit code turns a gate into a warning. The lane allows it only for an advisory
   * that the advisory registry governs with an owner, an expiry and a kill fixture.
   */
  it('swallows an exit code only for a governed advisory', () => {
    const claimed = new Set(ADVISORY_REGISTRY.flatMap((entry) => entry.softening.map((ref) => ref.target)));
    const softened = lane.split('\n').flatMap(softenedTargets);
    expect(softened.length).toBeGreaterThan(0);
    expect(softened.filter((target) => !claimed.has(target))).toEqual([]);
    expect(softenedTargets('(node tools/audit/gates/x.mjs || true) && y')).toEqual(['tools/audit/gates/x.mjs']);
  });

  /** A step that names a deleted file fails only when it runs, so each named file must exist now. */
  it('names only files that exist', () => {
    const named = [...new Set([...lane.matchAll(/\b(?:tools|tests|scripts|src)\/[\w./-]+\.(?:mjs|cjs|js|ts|sh|json)\b/g)].map((m) => m[0]))];
    expect(named.length).toBeGreaterThan(20);
    expect(named.filter((file) => !existsSync(join(REPO_ROOT, file)))).toEqual([]);
  });

  /** A vitest project that no step runs passes because it never runs. */
  it('runs every vitest project', () => {
    const projects = [...readFileSync(join(REPO_ROOT, 'vitest.config.ts'), 'utf8').matchAll(/^\s+name: '([\w-]+)',$/gm)].map((m) => m[1]);
    expect(projects.length).toBeGreaterThan(4);
    expect(projects.filter((name) => !new RegExp(`--project ${name}\\b`).test(lane))).toEqual([]);
  });
});
