/**
 * RemitConfig types and persistence for the installer.
 *
 * The config file (`~/.claude/remit.json`) records what was installed,
 * which selections the user made, and content hashes for drift detection.
 */

import * as fs from 'node:fs';
import * as path from 'node:path';
import { readJsonConfig, writeJsonConfigAtomic } from './atomic-json.js';

/**
 * User selections from the installation wizard.
 *
 * Captures which optional components the user chose to install
 * and their preferred model.
 */
export interface WizardSelections {
  /** IDs of selected MCP servers (excludes required servers). */
  readonly mcpServers: readonly string[];
  /** IDs of selected plugins. */
  readonly plugins: readonly string[];
  /** IDs of selected rule sets. */
  readonly ruleSets: readonly string[];
  /** Selected Claude model identifier. */
  readonly model: string;
}

/**
 * Persisted installer configuration.
 *
 * Written to `~/.claude/remit.json` after each install or update.
 * Used for drift detection, upgrade diffing, and uninstall tracking.
 */
export interface RemitConfig {
  /** Config schema version (semver). */
  readonly version: string;
  /** ISO-8601 timestamp of the last install/update. */
  readonly installedAt: string;
  /** Installation mode: standard (copy) or dev (symlink). */
  readonly mode: 'standard' | 'dev';
  /** Absolute path to the Remit repo (only set in dev mode). */
  readonly repoPath?: string;
  /** The user's component selections. */
  readonly selections: WizardSelections;
  /** Content hashes for drift detection (relative path -> SHA-256 hex). */
  readonly hashes: Record<string, string>;
}

/**
 * Read the Remit config file from disk.
 *
 * @param filePath - Absolute path to the config JSON file.
 * @returns The parsed config, or `null` if the file does not exist.
 * @throws If the file exists but contains invalid JSON.
 */
export function readConfig(filePath: string): RemitConfig | null {
  return readJsonConfig<RemitConfig>(filePath);
}

/**
 * Write the Remit config file to disk.
 *
 * Creates parent directories if they do not exist. The replacement is atomic
 * (EFF-008): a failed write leaves the previous configuration intact rather
 * than a truncated file the next read cannot parse.
 *
 * @param filePath - Absolute path to the config JSON file.
 * @param config - The config to persist.
 */
export function writeConfig(filePath: string, config: RemitConfig): void {
  writeJsonConfigAtomic(filePath, config);
}
