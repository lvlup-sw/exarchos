import { existsSync } from 'node:fs';
import { join } from 'node:path';

export const LEGACY_CONFIG_NAMES = ['.exarchos.yml', '.exarchos.yaml'] as const;
export const REMIT_CONFIG_NAMES = ['.remit.yml', '.remit.yaml'] as const;

/** Select one generation before reading any of its files. An ambiguous checkout cannot supply verified terms. */
export function projectConfigNames(root: string, exists: (p: string) => boolean = existsSync) {
  if (!REMIT_CONFIG_NAMES.some(name => exists(join(root, name)))) return LEGACY_CONFIG_NAMES;
  if (LEGACY_CONFIG_NAMES.some(name => exists(join(root, name)))) {
    throw new Error(`Both Remit and Exarchos configuration files exist in ${root}. Choose one before proceeding.`);
  }
  return REMIT_CONFIG_NAMES;
}
