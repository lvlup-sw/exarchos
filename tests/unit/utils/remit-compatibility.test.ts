import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { loadExarchosConfigOutcome } from '../../../src/config/load-exarchos-config.js';
import { resolveCacheDir, resolveStateDir } from '../../../src/utils/paths.js';
import { rmrf } from '../../../tools/test-helpers/temp-dir.js';
import { applyRemitEnvironment } from '../../../src/utils/remit-environment.js';

let root: string;
beforeEach(() => { root = mkdtempSync(path.join(tmpdir(), 'remit-config-')); });
afterEach(() => { rmrf(root); });

it('uses an existing store through both names and rejects two distinct default roots', () => {
  const inputs = { env: {}, homedir: root };
  expect(resolveStateDir(inputs)).toBe(path.join(root, '.remit', 'state').replaceAll('\\', '/'));
  mkdirSync(path.join(root, '.exarchos'));
  expect(resolveStateDir(inputs)).toBe(path.join(root, '.exarchos', 'state').replaceAll('\\', '/'));
  mkdirSync(path.join(root, '.remit'));
  expect(() => resolveStateDir(inputs)).toThrow('Conflicting installation roots');
  expect(resolveStateDir({ ...inputs, env: { WORKFLOW_STATE_DIR: '/chosen' } })).toBe('/chosen');
});

it('gives even an explicitly empty new setting priority over its prior spelling', () => {
  const env = { REMIT_CLI_ENVELOPE: '', EXARCHOS_CLI_ENVELOPE: '0', REMIT_BUILD_VERSION: 'override' };
  applyRemitEnvironment(env);
  expect(env.EXARCHOS_CLI_ENVELOPE).toBe('');
  expect(env).not.toHaveProperty('EXARCHOS_BUILD_VERSION');
  expect(resolveCacheDir({ env: { REMIT_CACHE_DIR: '/new', EXARCHOS_CACHE_DIR: '/old' } })).toBe('/new');
});

it('loads the nearest config, then refuses ambiguous configuration before verification', () => {
  const nested = path.join(root, 'nested');
  mkdirSync(nested);
  writeFileSync(path.join(root, '.exarchos.yml'), 'test: root');
  writeFileSync(path.join(nested, '.remit.yml'), 'test: local');
  const options = { findRepoRoot: () => root };
  expect(loadExarchosConfigOutcome(nested, options)).toMatchObject({ kind: 'loaded', result: { config: { test: 'local' } } });
  writeFileSync(path.join(nested, '.exarchos.yml'), 'test: ambiguous');
  expect(loadExarchosConfigOutcome(nested, options)).toMatchObject({ kind: 'invalid', source: nested });
});
