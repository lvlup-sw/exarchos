// @oracle-sources: ../../../src/config/artifacts.ts, literal expected paths and input examples in this suite
import { describe, it, expect } from 'vitest';
import {
  DEFAULT_LEGACY_DESIGN_DIR,
  DEFAULT_SPEC_DIR,
  normalizeArtifactDir,
  resolveArtifactDirs,
} from '../../../src/config/artifacts.js';
import { resolveConfig } from '../../../src/config/resolve.js';

describe('configured artifact directories', () => {
  it('ArtifactDir_NoConfiguration_DefaultsToDocsSpecs: an empty `artifacts:` block resolves to the shipped literals', () => {
    expect(resolveArtifactDirs()).toEqual({
      specDir: 'docs/specs/',
      legacyDesignDir: 'docs/designs/',
    });
    expect(resolveArtifactDirs({})).toEqual(resolveArtifactDirs());
  });
});

describe('normalizeArtifactDir', () => {
  it('appends exactly one trailing slash', () => {
    expect(normalizeArtifactDir('docs/specs')).toBe('docs/specs/');
    expect(normalizeArtifactDir('docs/specs/')).toBe('docs/specs/');
    expect(normalizeArtifactDir('docs/specs///')).toBe('docs/specs/');
  });

  it('collapses duplicate separators and strips a leading ./', () => {
    expect(normalizeArtifactDir('docs//specs')).toBe('docs/specs/');
    expect(normalizeArtifactDir('./docs/specs')).toBe('docs/specs/');
  });

  it('trims surrounding whitespace', () => {
    expect(normalizeArtifactDir('  docs/specs  ')).toBe('docs/specs/');
  });

  it('returns empty for blank or separator-only input rather than a match-everything prefix', () => {
    for (const blank of ['', '   ', '/', '///', '.', './']) {
      expect(normalizeArtifactDir(blank)).toBe('');
    }
  });
});

describe('resolveArtifactDirs — a blank prefix fails back, never open', () => {
  it.each(['', '   ', '/', '.'])('rejects %o in favour of the default', (blank) => {
    const dirs = resolveArtifactDirs({ 'spec-dir': blank, 'legacy-design-dir': blank });
    expect(dirs.specDir).toBe(DEFAULT_SPEC_DIR);
    expect(dirs.legacyDesignDir).toBe(DEFAULT_LEGACY_DESIGN_DIR);
  });

  it('returns a frozen record', () => {
    const dirs = resolveArtifactDirs({ 'spec-dir': 'x' });
    expect(Object.isFrozen(dirs)).toBe(true);
  });
});

describe('resolveConfig — artifacts block', () => {
  it('defaults to the shipped literals when no `artifacts:` block is present', () => {
    expect(resolveConfig({}).artifacts).toEqual({
      specDir: DEFAULT_SPEC_DIR,
      legacyDesignDir: DEFAULT_LEGACY_DESIGN_DIR,
    });
  });

  it('normalizes a configured block through to the resolved config', () => {
    const resolved = resolveConfig({
      artifacts: { 'spec-dir': 'design-records', 'legacy-design-dir': 'archive\\designs' },
    });
    expect(resolved.artifacts).toEqual({
      specDir: 'design-records/',
      legacyDesignDir: 'archive/designs/',
    });
  });
});
