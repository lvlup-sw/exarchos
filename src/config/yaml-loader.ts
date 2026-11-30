import { parse as parseYaml } from 'yaml';
import { readFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { projectConfigNames, LEGACY_CONFIG_NAMES, REMIT_CONFIG_NAMES } from './project-names.js';
import { walkToRepoRoot } from './load-exarchos-config.js';
import { ProjectConfigSchema, FullExarchosConfigSchema, type ProjectConfig } from './yaml-schema.js';
import { logger } from '../logger.js';

const configLogger = logger.child({ subsystem: 'config' });

/** Project config names in load and digest order. */
export const PROJECT_CONFIG_FILENAMES: readonly string[] = [...REMIT_CONFIG_NAMES, ...LEGACY_CONFIG_NAMES];

/** Top-level sections that the fallback parser validates one at a time. */
const SECTION_KEYS = ['agents', 'artifacts', 'review', 'workflow', 'tools', 'hooks', 'plugins'] as const;

/**
 * Loads and validates `.exarchos.yml` (or `.exarchos.yaml`) from the project root.
 * It returns an empty config if no file is found, or if the file cannot be read or parsed.
 */
export function loadProjectConfig(projectRoot: string): ProjectConfig {
  for (const filename of projectConfigNames(projectRoot)) {
    const configPath = resolve(projectRoot, filename);
    if (existsSync(configPath)) {
      try {
        return parseProjectConfig(readFileSync(configPath, 'utf-8'), configPath);
      } catch (err) {
        configLogger.warn({ error: err instanceof Error ? err.message : String(err), path: configPath }, 'Failed to read .exarchos.yml');
        return {};
      }
    }
  }
  return {};
}

/**
 * Parses a captured config with the shared full schema for both config readers.
 * If validation fails, keep only the project sections that pass alone.
 */
export function parseProjectConfig(raw: string, configPath: string): ProjectConfig {
  let parsed: unknown;
  try {
    parsed = parseYaml(raw);
  } catch (err) {
    configLogger.warn({ error: err instanceof Error ? err.message : String(err), path: configPath }, 'Failed to parse YAML in .exarchos.yml — using defaults');
    return {};
  }

  if (parsed === null || parsed === undefined) return {};

  const result = FullExarchosConfigSchema.safeParse(parsed);
  if (result.success) return projectSliceOf(result.data);

  configLogger.warn({ issues: result.error.issues }, '.exarchos.yml validation errors');
  return parseSections(parsed);
}

/**
 * Narrows a validated full-config document to the project-config slice.
 * The keys come from the shape of `ProjectConfigSchema`, so the slice cannot drift from the schema.
 */
function projectSliceOf(full: Record<string, unknown>): ProjectConfig {
  const slice: Record<string, unknown> = {};
  for (const key of Object.keys(ProjectConfigSchema.shape)) {
    if (key in full && full[key] !== undefined) slice[key] = full[key];
  }
  return slice as ProjectConfig;
}

/** Validates each top-level section alone against `ProjectConfigSchema` and returns the sections that pass. */
function parseSections(parsed: unknown): ProjectConfig {
  if (typeof parsed !== 'object' || parsed === null) return {};

  const raw = parsed as Record<string, unknown>;
  const partial: Record<string, unknown> = {};

  for (const key of SECTION_KEYS) {
    if (key in raw) {
      const sectionResult = ProjectConfigSchema.safeParse({ [key]: raw[key] });
      if (sectionResult.success) {
        partial[key] = sectionResult.data[key];
      }
    }
  }

  return partial as ProjectConfig;
}

/**
 * Discovers the project root directory using the following precedence:
 *
 * 1. `EXARCHOS_PROJECT_ROOT` environment variable
 * 2. Walk up from `cwd` looking for `.exarchos.yml` / `.exarchos.yaml`
 * 3. Git repository root, found by a walk up to a `.git` entry that starts no process
 * 4. Fall back to the provided `cwd` (or `process.cwd()`)
 */
export function discoverProjectRoot(cwd?: string): string {
  const startDir = cwd ?? process.cwd();

  if (process.env.EXARCHOS_PROJECT_ROOT) {
    return process.env.EXARCHOS_PROJECT_ROOT;
  }

  let dir = startDir;
  while (true) {
    for (const filename of PROJECT_CONFIG_FILENAMES) {
      if (existsSync(resolve(dir, filename))) return dir;
    }
    const parent = dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }

  return walkToRepoRoot(startDir) ?? startDir;
}
