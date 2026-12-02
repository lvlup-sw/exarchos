/** Exercises the production module reachability gate through its CLI. */
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runScriptCheck, makeFixtureSrc } from '../../tools/audit/gates/test-utils.js';
import { makeRepoSandbox } from '../../tools/test-helpers/repo-sandbox.js';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const GATE = 'tools/audit/gates/check-module-intent.mjs';
const SCRIPT = path.join(REPO_ROOT, GATE);
const COPIED_TOOLS = [GATE, 'tools/audit/refgraph.mjs'];

function runCheck(extraArgs: string[] = []) {
  return runScriptCheck(SCRIPT, REPO_ROOT, extraArgs);
}

describe('check-module-intent CLI (DR-7/DR-8)', () => {
  it('Script_Exists', () => {
    expect(existsSync(SCRIPT)).toBe(true);
  });

  it('SyntheticOrphan_NoHeaderNoClass_Fails', () => {
    const { srcRoot, cleanup } = makeFixtureSrc('module-intent-', {
      'widgets/orphan-widget.ts': 'export const orphan = () => 1;\n',
    });
    try {
      const { status, stderr } = runCheck(['--src-root', srcRoot]);
      expect(status).toBe(1);
      expect(stderr).toMatch(/widgets\/orphan-widget\.ts/);
      expect(stderr).toMatch(/zero production importers/);
    } finally {
      cleanup();
    }
  });

  it('FormerExemptions_DoNotHideOrphans', () => {
    const files = {
      'keep/reserved-thing.ts':
        '// RESERVED(issue: #1590, owner: remit, expires: 2099-01-01)\nexport const kept = 1;\n',
      'workflow/test-helpers/util.ts': 'export const helper = 1;\n',
      'event-store/decide-fixtures.ts': 'export const fixture = {};\n',
      'storage/__shims__/bun-sqlite-node.ts': 'export const shim = 1;\n',
      'launcher/harness-registry.type-test.ts': 'export type Contract = 1;\n',
      'benchmarks/event-factories.ts': 'export const make = () => ({});\n',
      'projections/gwt.ts': 'export const given = 1;\n',
      'install/wizard/wizard.ts': 'export const run = () => 1;\n',
    };
    const { srcRoot, cleanup } = makeFixtureSrc('module-intent-', files);
    try {
      const { status, stderr } = runCheck(['--src-root', srcRoot]);
      expect(status).toBe(1);
      for (const name of Object.keys(files)) expect(stderr).toContain(name);
    } finally {
      cleanup();
    }
  });

  it('ScanCrash_FailsClosed', () => {
    const { srcRoot, cleanup } = makeFixtureSrc('module-intent-', {
      'placeholder.ts': 'export const x = 1;\n',
      'boom.mjs': 'throw new Error("refgraph exploded");\n',
    });
    try {
      const { status, stderr } = runCheck([
        '--src-root', srcRoot, '--refgraph', path.join(srcRoot, 'boom.mjs'),
      ]);
      expect(status).toBe(2);
      expect(stderr).toMatch(/reachability scan failed \(fail-closed\)/);
    } finally {
      cleanup();
    }
  });

  it('ConformingRealTree_Pass', () => {
    const { status, stderr } = runCheck();
    expect(status, stderr).toBe(0);
  });

  it('DefaultRootSet_CoversRootSrc_NotOnlyTheMcpPackage', async () => {
    const sandbox = await makeRepoSandbox({
      prefix: 'module-intent-root',
      copy: COPIED_TOOLS,
      files: { 'src/index.ts': 'export const entry = 1;\n' },
    });
    try {
      const script = sandbox.path(GATE);
      expect(runScriptCheck(script, sandbox.root).status).toBe(0);
      sandbox.write('src/dr9-root-src-probe.ts', 'export const probe = () => 1;\n');
      const { status, stderr } = runScriptCheck(script, sandbox.root);
      expect(status).toBe(1);
      expect(stderr).toMatch(/src\/dr9-root-src-probe\.ts/);
    } finally {
      sandbox.remove();
    }
  });

  it('CrossRootImporter_KeepsAModuleOutOfTheDeadSet', async () => {
    const sandbox = await makeRepoSandbox({
      prefix: 'module-intent-cross-root',
      copy: COPIED_TOOLS,
      files: {
        'src/install/embedded.ts': 'export const embedded = 1;\n',
        'tools/conformance/binding.js': "import '../../src/install/embedded.js';\n",
      },
    });
    try {
      const script = sandbox.path(GATE);
      const absent = runScriptCheck(script, sandbox.root);
      expect(absent.status).toBe(1);
      expect(absent.stderr).toContain('src/install/embedded.ts');
      sandbox.write('tools/release/copy.js', "import '../../src/install/embedded.js';\n");
      expect(runScriptCheck(script, sandbox.root).status).toBe(0);
    } finally {
      sandbox.remove();
    }
  });

  it('NpmScriptEntrypoint_KeepsAModuleOutOfTheDeadSet', async () => {
    const sandbox = await makeRepoSandbox({
      prefix: 'module-intent-script',
      copy: COPIED_TOOLS,
      files: { 'src/install/render-guard.ts': 'export const render = 1;\n' },
    });
    try {
      const script = sandbox.path(GATE);
      expect(runScriptCheck(script, sandbox.root).status).toBe(1);
      sandbox.write('package.json', JSON.stringify({
        scripts: { 'render:guard': 'node dist/install/render-guard.js' },
      }));
      expect(runScriptCheck(script, sandbox.root).status).toBe(0);
    } finally {
      sandbox.remove();
    }
  });

  it('SeamFilenameAlone_NoLongerGrantsAnExemption', () => {
    const { srcRoot, cleanup } = makeFixtureSrc('module-intent-', {
      'architecture/brand-new-seam.ts': 'export const lint = () => [];\n',
    });
    try {
      const { status, stderr } = runCheck(['--src-root', srcRoot]);
      expect(status).toBe(1);
      expect(stderr).toMatch(/architecture\/brand-new-seam\.ts/);
    } finally {
      cleanup();
    }
  });

  it('Wired_Into_GrepGates_CI', () => {
    const ci = readFileSync(path.join(REPO_ROOT, '.github/workflows/ci.yml'), 'utf8');
    expect(ci).toMatch(/node tools\/audit\/gates\/check-module-intent\.mjs/);
  });
});
