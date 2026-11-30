import { existsSync } from 'node:fs';
import { join } from 'node:path';

export const REMIT_CONFIG_NAMES: readonly string[] = ['.remit.yml', '.remit.yaml'];

/** Reject ambiguous project configuration before choosing the design terms. */
export function projectConfigNames(root: string, exists: (p: string) => boolean = existsSync) {
  if (REMIT_CONFIG_NAMES.every(name => exists(join(root, name)))) {
    throw new Error(`Both .remit.yml and .remit.yaml exist in ${root}. Choose one before proceeding.`);
  }
  return REMIT_CONFIG_NAMES;
}
