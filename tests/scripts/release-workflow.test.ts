/**
 * Shape tests for `.github/workflows/release.yml`.
 *
 * The tests parse the workflow with `js-yaml`, so a formatting edit does not break
 * them. They do not run `bun build --compile`. The CI `binary-matrix` job and the
 * release pipeline do that.
 *
 * The expected matrix targets and release assets come from `TARGETS`, the one list of
 * cross-compile targets. A change to `TARGETS` without a matching `release.yml` edit
 * fails here. `tests/scripts/ci-binary-matrix.test.ts` holds the same matrix shape for
 * the pull-request CI job.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';
import { TARGETS } from '../../tools/release/build-binary-targets.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const REPO_ROOT = resolve(__dirname, '../..');
const RELEASE_WORKFLOW_PATH = join(
  REPO_ROOT,
  '.github',
  'workflows',
  'release.yml',
);
const NATIVE_PROOF_PATH = join(REPO_ROOT, '.github', 'workflows', 'signed-native-proof.yml');

interface StepShape {
  uses?: string;
  name?: string;
  run?: string;
  if?: string;
  'continue-on-error'?: boolean | string;
  with?: Record<string, unknown>;
}

interface JobShape {
  if?: string;
  needs?: string | string[];
  strategy?: {
    matrix?: Record<string, unknown>;
  };
  steps?: StepShape[];
}

interface WorkflowShape {
  on?:
    | string
    | string[]
    | {
        push?: { tags?: string[] };
        [k: string]: unknown;
      };
  jobs?: Record<string, JobShape>;
}

function loadReleaseWorkflow(): WorkflowShape {
  const raw = readFileSync(RELEASE_WORKFLOW_PATH, 'utf-8');
  return yaml.load(raw) as WorkflowShape;
}

function loadReleaseWorkflowRaw(): string {
  return readFileSync(RELEASE_WORKFLOW_PATH, 'utf-8');
}

describe('Release workflow (task 2.7)', () => {
  it('ReleaseWorkflow_HasBinaryMatrixJob', () => {
    const wf = loadReleaseWorkflow();
    expect(wf.jobs).toBeDefined();
    expect(wf.jobs?.['binary-matrix']).toBeDefined();
  });

  /**
   * The test accepts a `target` list of names or an `include` list of objects with a
   * `target` key. The expected names come from `TARGETS`.
   */
  it('ReleaseWorkflow_BinaryMatrix_FiveTargets', () => {
    const wf = loadReleaseWorkflow();
    const job = wf.jobs?.['binary-matrix'];
    expect(job).toBeDefined();

    const matrix = job?.strategy?.matrix;
    expect(matrix).toBeDefined();

    const targetList = (matrix as Record<string, unknown>)['target'];
    const includeList = (matrix as Record<string, unknown>)['include'];

    const entries: unknown[] = Array.isArray(targetList)
      ? targetList
      : Array.isArray(includeList)
        ? includeList
        : [];

    const names = entries.map((e) => {
      if (typeof e === 'string') return e;
      if (e && typeof e === 'object' && 'target' in e) {
        return String((e as { target: unknown }).target);
      }
      return '';
    });

    const expectedNames = TARGETS.map((t) => `${t.os}-${t.arch}`);
    expect(names.slice().sort()).toEqual(expectedNames.slice().sort());
  });

  /**
   * The `files` lists of the gh-release steps must hold one binary and one `.sha512`
   * sidecar for each `TARGETS` entry, plus the signed release manifest. The manifest
   * pins the source and contract identity of the published bytes. The test compares the
   * exact path set, because a count check accepts a wrong sidecar name. The comparison
   * ignores order and rejects duplicates. Only the Windows binary has the `.exe` extension.
   */
  it('ReleaseWorkflow_UploadsBinariesAndChecksums', () => {
    const wf = loadReleaseWorkflow();
    const jobs = wf.jobs ?? {};

    const allSteps: StepShape[] = [];
    for (const job of Object.values(jobs)) {
      for (const s of job.steps ?? []) {
        allSteps.push(s);
      }
    }

    const ghReleaseSteps = allSteps.filter((s) =>
      (s.uses ?? '').startsWith('softprops/action-gh-release@'),
    );

    expect(ghReleaseSteps.length).toBeGreaterThan(0);

    const advertisedAssets: string[] = [];
    for (const step of ghReleaseSteps) {
      const files = step.with?.['files'];
      if (typeof files === 'string') {
        for (const line of files.split('\n')) {
          const trimmed = line.trim();
          if (trimmed.length > 0 && !trimmed.startsWith('#')) {
            advertisedAssets.push(trimmed);
          }
        }
      } else if (Array.isArray(files)) {
        for (const f of files) advertisedAssets.push(String(f).trim());
      }
    }

    const expectedAssets = [
      ...TARGETS.flatMap((t) => {
        const ext = t.os === 'windows' ? '.exe' : '';
        const binary = `dist/release/exarchos-${t.os}-${t.arch}${ext}`;
        const alias = binary.replace('/exarchos-', '/remit-');
        return [alias, `${alias}.sha512`, binary, `${binary}.sha512`, binary.replace('/exarchos-', '/testgen-')];
      }),
      'dist/release/exarchos-release-manifest.json',
    ];
    expect(advertisedAssets.slice().sort()).toEqual(expectedAssets.slice().sort());
    expect(new Set(advertisedAssets).size).toBe(advertisedAssets.length);
  });

  /**
   * `js-yaml` version 4 keeps `on` as a string key, although `on` is a boolean literal
   * in YAML 1.1. The test requires the semver pattern `v*.*.*`, because `v*` also
   * matches tags that are not semver.
   */
  it('ReleaseWorkflow_TriggersOnTagPush', () => {
    const wf = loadReleaseWorkflow();
    const on = wf.on;
    expect(on).toBeDefined();

    if (typeof on !== 'object' || Array.isArray(on) || on === null) {
      throw new Error('release.yml `on` must be a mapping with push.tags');
    }

    const pushTrigger = (on as { push?: { tags?: unknown } }).push;
    expect(pushTrigger).toBeDefined();

    const tags = pushTrigger?.tags;
    expect(Array.isArray(tags)).toBe(true);

    const tagPatterns = Array.isArray(tags) ? tags.map(String) : [];
    expect(tagPatterns).toContain('v*.*.*');
  });

  it('ReleaseWorkflow_RequiresCoverageBeforeSigningAndPublishing', () => {
    const jobs = loadReleaseWorkflow().jobs;
    const coverage = jobs?.['candidate-coverage'];
    const steps = coverage?.steps ?? [];
    const measureIndex = steps.findIndex(({ run }) => run === 'npm run test:coverage');
    const enforceIndex = steps.findIndex(({ run }) =>
      run === 'node tools/audit/gates/check-coverage-ratchet.mjs --release-ref "$GITHUB_REF"');
    expect(measureIndex).toBeGreaterThanOrEqual(0);
    expect(enforceIndex).toBeGreaterThan(measureIndex);
    for (const index of [measureIndex, enforceIndex]) {
      expect(steps[index]?.if).toBeUndefined();
      expect(steps[index]?.['continue-on-error']).toBeUndefined();
    }
    expect(coverage?.if).toBeUndefined();
    expect(jobs?.['stage-signed-release']?.needs).toContain('candidate-coverage');
    expect(jobs?.['signed-native-proof']?.needs).toBe('stage-signed-release');
    expect(jobs?.['publish-release']?.needs).toBe('signed-native-proof');
    expect(jobs?.['release']?.needs).toBe('signed-native-proof');
  });

  it('ReleaseWorkflow_SigningDownloadsOnlyBinaryMatrixArtifacts', () => {
    const jobs = loadReleaseWorkflow().jobs;
    const uploads = jobs?.['binary-matrix']?.steps?.filter(
      ({ uses }) => uses?.startsWith('actions/upload-artifact@'),
    ) ?? [];
    expect(uploads.map((step) => step.with?.['name'])).toEqual(['exarchos-${{ matrix.target }}']);

    const downloads = jobs?.['stage-signed-release']?.steps?.filter(
      ({ uses }) => uses?.startsWith('actions/download-artifact@'),
    ) ?? [];
    expect(downloads.map((step) => step.with)).toEqual([
      { pattern: 'exarchos-*', path: 'release-assets' },
    ]);
  });

  /** npm packages the binaries from the signed candidate that passed native proof. */
  it('ReleaseWorkflow_NpmPublish_ShipsTheProvenBinaries', () => {
    const steps = loadReleaseWorkflow().jobs?.['release']?.steps ?? [];
    const checkouts = steps.filter((s) => (s.uses ?? '').startsWith('actions/checkout@'));
    const downloadIndex = steps.findIndex((step) => step.with?.['name'] === 'signed-release-candidate');
    const copyIndex = steps.findIndex((step) => step.name === 'Carry the exact proven binaries in the npm package');
    const publishIndex = steps.findIndex((s) => (s.run ?? '').includes('npm publish'));
    const pkg = JSON.parse(readFileSync(join(REPO_ROOT, 'package.json'), 'utf-8')) as {
      files?: string[];
      scripts?: Record<string, string>;
    };

    expect(checkouts).toHaveLength(1);
    expect(checkouts[0]?.with?.['ref']).toBeUndefined();
    expect(downloadIndex).toBeGreaterThanOrEqual(0);
    expect(copyIndex).toBeGreaterThan(downloadIndex);
    expect(publishIndex).toBeGreaterThan(copyIndex);
    expect(steps[copyIndex]?.run).toContain('-name "${PACKAGE_NAME##*/}-*"');
    expect(loadReleaseWorkflow().jobs?.['release']?.strategy?.matrix?.['package']).toEqual([
      '@lvlup-sw/remit', '@lvlup-sw/exarchos',
    ]);
    expect(steps[copyIndex]?.run).not.toContain('testgen-');
    expect(pkg.scripts?.['build']).toContain('npm run build:binary');
    expect(pkg.scripts?.['build:binary']).toContain('tools/release/build-binary.ts');
    expect(pkg.files).toContain('dist/bin');
  });

  it('stages only binary-matrix artifacts for signing', () => {
    const steps = Object.values(loadReleaseWorkflow().jobs ?? {}).flatMap(job => job.steps ?? []);
    const stage = steps.find(step => step.with?.['path'] === 'release-assets');
    expect(stage?.with?.['pattern']).toBe('exarchos-*');
  });

  it('ReleaseWorkflow_NativeProof_CoversEveryReleaseTarget', () => {
    const proof = yaml.load(readFileSync(NATIVE_PROOF_PATH, 'utf8')) as WorkflowShape;
    const include = proof.jobs?.['native-proof']?.strategy?.matrix?.['include'];
    expect(include).toEqual(expect.arrayContaining(TARGETS.map(({ os, arch }) =>
      expect.objectContaining({ target: `${os}-${arch}` }))));
    expect(include).toHaveLength(TARGETS.length);
  });

  it('ReleaseWorkflow_PublishesPrereleasesOutsideTheStableChannel', () => {
    const step = loadReleaseWorkflow().jobs?.['publish-release']?.steps?.find(
      ({ uses }) => uses?.startsWith('softprops/action-gh-release@'),
    );
    expect(step?.with?.['prerelease']).toContain("contains(github.ref_name, '-')");
    expect(step?.with?.['make_latest']).toContain("&& 'false'");
  });

  /**
   * The release body must give the install command for each installer script. The check
   * only searches the full workflow text for the two script names, and that text includes
   * comments.
   */
  it('ReleaseWorkflow_BodyMentionsBootstrapUrls', () => {
    const raw = loadReleaseWorkflowRaw();
    expect(raw).toContain('get-exarchos.sh');
    expect(raw).toContain('get-exarchos.ps1');
  });
});
