/** Installs local Claude Code commands, skills, and CLI orientation. */

import { join, dirname } from 'node:path';
import { existsSync as fsExistsSync } from 'node:fs';
import { toPosix } from '../../../utils/paths.js';
import type { WriterDeps, WriterFs } from '../probes.js';
import type { ConfigWriteResult } from '../schema.js';
import type { RuntimeConfigWriter, WriteOptions } from './writer.js';
import { deployOnrampBlocks } from './onramp-block.js';

function isMissingPathError(err: unknown): boolean {
  if (typeof err !== 'object' || err === null || !('code' in err)) return false;
  return err.code === 'ENOENT' || err.code === 'ENOTDIR';
}

/** Check if a directory exists at the given path. */
async function dirExists(fs: WriterFs, p: string): Promise<boolean> {
  try {
    const s = await fs.stat(p);
    return s.isDirectory();
  } catch (err: unknown) {
    if (isMissingPathError(err)) return false;
    throw err;
  }
}

/** Copies the files of `srcDir` into `destDir` recursively, and creates `destDir` when needed. A missing `srcDir` copies nothing. */
async function copyDirRecursive(
  fs: WriterFs,
  srcDir: string,
  destDir: string,
): Promise<void> {
  await fs.mkdir(destDir, { recursive: true });
  let entries: string[];
  try {
    entries = await fs.readdir(srcDir);
  } catch (err: unknown) {
    if (typeof err === 'object' && err !== null && 'code' in err && (err as { code: string }).code === 'ENOENT') return;
    throw err;
  }
  for (const entry of entries) {
    const srcPath = toPosix(join(srcDir, entry));
    const destPath = toPosix(join(destDir, entry));
    let isDir = false;
    try {
      const s = await fs.stat(srcPath);
      isDir = s.isDirectory();
    } catch (err: unknown) {
      if (typeof err === 'object' && err !== null && 'code' in err && (err as { code: string }).code === 'ENOENT') continue;
      throw err;
    }
    if (isDir) {
      await copyDirRecursive(fs, srcPath, destPath);
    } else {
      await fs.mkdir(dirname(destPath), { recursive: true });
      await fs.copyFile(srcPath, destPath);
    }
  }
}

async function deployCommands(
  deps: WriterDeps,
  options: WriteOptions,
): Promise<boolean> {
  const srcDir = toPosix(join(options.projectRoot, 'commands'));
  if (!(await dirExists(deps.fs, srcDir))) return false;

  const destDir = toPosix(join(deps.home(), '.claude', 'commands'));
  await copyDirRecursive(deps.fs, srcDir, destDir);
  return true;
}

async function deploySkills(
  deps: WriterDeps,
  options: WriteOptions,
): Promise<boolean> {
  const srcDir = toPosix(join(options.projectRoot, 'skills', 'claude-code'));
  if (!(await dirExists(deps.fs, srcDir))) return false;

  const destDir = toPosix(join(deps.home(), '.claude', 'skills'));
  await copyDirRecursive(deps.fs, srcDir, destDir);
  return true;
}

/**
 * The on-ramp seam. It writes the runtime-neutral `AGENTS.md` block and the `CLAUDE.md` `@AGENTS.md` shim into the consumer project.
 * Tests inject it to steer or stub it. The default writes real files.
 */
export interface OnrampSeam {
  (projectRoot: string): {
    readonly wrote: boolean;
    /**
     * True when an on-ramp surface is not in place: a write error on the `AGENTS.md` block or the shim, or a missing canonical source.
     * A valid no-op (`wrote: false`, `failed: false`, for example an absent project root) is different.
     * The writer copies it to `onrampFailed` for the onboard convergence check.
     */
    readonly failed: boolean;
    readonly warnings: readonly string[];
  };
}

/**
 * The production on-ramp seam. It writes only into a project directory that exists, because the on-ramp files belong to the consumer project.
 * An absent project root is a valid no-op.
 * The block content comes from `binding/standard/block.md`. A missing asset writes nothing and returns `failed: true` with a warning.
 */
export const defaultOnrampSeam: OnrampSeam = (projectRoot) => {
  if (!projectRoot || !fsExistsSync(projectRoot)) {
    return { wrote: false, failed: false, warnings: [] };
  }
  return deployOnrampBlocks({ projectRoot });
};

/** Writes commands, skills and CLI orientation. */
export async function writeClaudeCode(
  deps: WriterDeps,
  options: WriteOptions,
  onramp: OnrampSeam = defaultOnrampSeam,
): Promise<ConfigWriteResult> {
  const componentsWritten: string[] = [];
  const warnings: string[] = [];

  const commandsDeployed = await deployCommands(deps, options);
  if (commandsDeployed) {
    componentsWritten.push('commands');
  }

  const skillsDeployed = await deploySkills(deps, options);
  if (skillsDeployed) {
    componentsWritten.push('skills');
  }

  const onrampResult = onramp(options.projectRoot);
  if (onrampResult.wrote) {
    componentsWritten.push('onramp');
  }
  warnings.push(...onrampResult.warnings);
  const onrampFailedField = onrampResult.failed ? { onrampFailed: true as const } : {};

  if (componentsWritten.length === 0) {
    return {
      runtime: 'claude-code',
      status: 'skipped',
      componentsWritten: [],
      ...onrampFailedField,
      ...(warnings.length > 0 ? { warnings } : {}),
    };
  }

  return {
    runtime: 'claude-code',
    status: 'written',
    componentsWritten,
    ...onrampFailedField,
    ...(warnings.length > 0 ? { warnings } : {}),
  };
}

export const claudeCodeWriter: RuntimeConfigWriter = {
  runtime: 'claude-code',
  write: writeClaudeCode,
};

/**
 * Class wrapper that `getAllWriters` builds. It delegates to `writeClaudeCode`.
 * Tests can inject the on-ramp seam.
 */
export class ClaudeCodeWriter implements RuntimeConfigWriter {
  readonly runtime = 'claude-code' as const;
  private readonly onramp: OnrampSeam;
  constructor(onramp: OnrampSeam = defaultOnrampSeam) {
    this.onramp = onramp;
  }
  write(deps: WriterDeps, options: WriteOptions): Promise<ConfigWriteResult> {
    return writeClaudeCode(deps, options, this.onramp);
  }
}
