/**
 * Packaging consistency checks that run with no network access.
 *
 *  1. Version fan-out. The root `package.json` is the single source of the version.
 *     `tools/release/sync-versions.sh` writes it to both plugin manifests and `manifest.json`.
 *  2. Plugin manifest coherence. Each path that `plugin.json` declares exists on disk.
 *     Each shipped `SKILL.md` has YAML frontmatter with a `name` and a `description`.
 */

import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { load as yamlLoad } from 'js-yaml';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '../../..');

/**
 * The version of the release tag for this tree. `sync-versions.sh` does not write this constant.
 * On each version bump, update it together with `package.json` and create the `v<version>` git tag.
 */
const PREVIEW_VERSION = '3.0.0-rc.1';

const readJson = (rel: string): Record<string, unknown> =>
  JSON.parse(readFileSync(join(repoRoot, rel), 'utf-8')) as Record<string, unknown>;

const rootVersion = readJson('package.json').version as string;

describe('versioned packaging (Task 022, DR-4)', () => {
  it('versionCheck_AllSinksMatchRootPackageJson', () => {
    const plugin = readJson('.claude-plugin/plugin.json');
    const manifest = readJson('manifest.json');
    const portable = readJson('plugin.json');

    const metadata = plugin.metadata as { compat?: { minBinaryVersion?: string } } | undefined;

    expect(plugin.version, 'plugin.json .version').toBe(rootVersion);
    expect(
      metadata?.compat?.minBinaryVersion,
      'plugin.json .metadata.compat.minBinaryVersion',
    ).toBe(rootVersion);
    expect(manifest.version, 'manifest.json .version').toBe(rootVersion);
    expect(portable.version, 'portable plugin.json .version').toBe(rootVersion);
  });

  it('versionCheck_RootMatchesPreviewReleaseTag', () => {
    expect(rootVersion).toBe(PREVIEW_VERSION);
  });

  /** The test does not assert build artifacts, because they do not exist before a build. */
  it('pluginManifest_PathsExistInTree', () => {
    const plugin = readJson('.claude-plugin/plugin.json');

    const agents = plugin.agents as string[];
    expect(Array.isArray(agents) && agents.length > 0).toBe(true);
    for (const rel of agents) {
      const p = join(repoRoot, rel);
      expect(existsSync(p), `plugin.json agent path missing: ${rel}`).toBe(true);
    }

    expect(plugin.commands).toBeUndefined();
    expect(plugin.skills).toBe('./skills/');
    const skills = join(repoRoot, 'skills');
    expect(statSync(skills).isDirectory()).toBe(true);
  });

  it('pluginManifest_SkillDeclarationsParse_Locally', () => {
    const skillsDir = join(repoRoot, 'skills');
    const skillFiles = readdirSync(skillsDir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => join(skillsDir, entry.name, 'SKILL.md'));

    expect(skillFiles.length).toBeGreaterThan(10);

    for (const file of skillFiles) {
      const raw = readFileSync(file, 'utf-8');
      const fm = raw.match(/^---\n([\s\S]*?)\n---/);
      expect(fm, `SKILL.md missing YAML frontmatter: ${file}`).not.toBeNull();

      const parsed = yamlLoad(fm![1]);
      expect(
        parsed !== null && typeof parsed === 'object',
        `SKILL.md frontmatter did not parse to an object: ${file}`,
      ).toBe(true);

      const decl = parsed as Record<string, unknown>;
      expect(typeof decl.name, `SKILL.md frontmatter missing string 'name': ${file}`).toBe('string');
      expect(
        typeof decl.description,
        `SKILL.md frontmatter missing string 'description': ${file}`,
      ).toBe('string');
    }
  });
});
