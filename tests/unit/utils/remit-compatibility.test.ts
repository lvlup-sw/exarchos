import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { loadRemitConfigOutcome } from '../../../src/config/load-remit-config.js';
import { resolveCacheDir, resolveStateDir } from '../../../src/utils/paths.js';
import { rmrf } from '../../../tools/test-helpers/temp-dir.js';

let root: string;
beforeEach(() => { root = mkdtempSync(path.join(tmpdir(), 'remit-config-')); });
afterEach(() => { rmrf(root); });

it('uses the configured state and cache directories when provided', () => {
  expect(resolveStateDir({ env: {}, homedir: root })).toBe(path.join(root, '.remit', 'state').replaceAll('\\', '/'));
  expect(resolveStateDir({ env: { WORKFLOW_STATE_DIR: '/chosen' } })).toBe('/chosen');
  expect(resolveCacheDir({ env: { REMIT_CACHE_DIR: '/cache' } })).toBe('/cache');
});

it('loads the nearest config, then refuses ambiguous configuration before verification', () => {
  const nested = path.join(root, 'nested');
  mkdirSync(nested);
  writeFileSync(path.join(root, '.remit.yml'), 'test: root');
  writeFileSync(path.join(nested, '.remit.yml'), 'test: local');
  const options = { findRepoRoot: () => root };
  expect(loadRemitConfigOutcome(nested, options)).toMatchObject({ kind: 'loaded', result: { config: { test: 'local' } } });
  writeFileSync(path.join(nested, '.remit.yaml'), 'test: ambiguous');
  expect(loadRemitConfigOutcome(nested, options)).toMatchObject({ kind: 'invalid', source: nested });
});
