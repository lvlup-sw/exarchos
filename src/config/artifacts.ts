/**
 * The directories that hold the authored artifacts of a workflow. A project can configure them,
 * because a repository can keep its specs elsewhere or mount the directory as a symlink.
 * The directories do not determine whether a workflow exists. The event projection does.
 */
export interface ArtifactDirs {
  /** Directory under which the flow writes its one unified spec. */
  readonly specDir: string;
  /**
   * Configured directory for design documents from the separate design and plan layout.
   */
  readonly legacyDesignDir: string;
}

/** The default unified-spec directory. */
export const DEFAULT_SPEC_DIR = 'docs/specs/';

/** The default directory for separate design documents. */
export const DEFAULT_LEGACY_DESIGN_DIR = 'docs/designs/';

export const DEFAULT_ARTIFACT_DIRS: ArtifactDirs = Object.freeze({
  specDir: DEFAULT_SPEC_DIR,
  legacyDesignDir: DEFAULT_LEGACY_DESIGN_DIR,
});

/**
 * Puts a configured directory into the form that the match expects: POSIX separators, no
 * duplicate slashes, no leading `./`, and exactly one trailing slash. Thus a Windows-authored
 * `docs\specs` matches a recorded POSIX path.
 *
 * The trailing slash prevents `docs/spec` from matching `docs/specifications/`. A blank or
 * separator-only input gives the empty string, and `resolveArtifactDirs` replaces it with the
 * default.
 */
export function normalizeArtifactDir(raw: string): string {
  const posix = raw.trim().replace(/\\/g, '/');
  const collapsed = posix.replace(/\/{2,}/g, '/').replace(/^\.\//, '');
  const bare = collapsed.replace(/\/+$/, '');
  return bare === '' || bare === '.' ? '' : `${bare}/`;
}

/** The `.remit.yml` `artifacts:` block, as the schema hands it over. */
export interface ArtifactsConfigInput {
  readonly 'spec-dir'?: string | undefined;
  readonly 'legacy-design-dir'?: string | undefined;
}

/**
 * Layers the `artifacts:` block over the built-in defaults. Empty directory values use the defaults.
 */
export function resolveArtifactDirs(config?: ArtifactsConfigInput): ArtifactDirs {
  const specDir = normalizeArtifactDir(config?.['spec-dir'] ?? '');
  const legacyDesignDir = normalizeArtifactDir(config?.['legacy-design-dir'] ?? '');
  return Object.freeze({
    specDir: specDir === '' ? DEFAULT_SPEC_DIR : specDir,
    legacyDesignDir: legacyDesignDir === '' ? DEFAULT_LEGACY_DESIGN_DIR : legacyDesignDir,
  });
}
