/** Runs the public signed installer on glibc and checks the explicit refusal on musl. */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

import { spawnAsync } from '../../tools/test-helpers/spawn.js';

const BOOTSTRAP_SCRIPT = fileURLToPath(new URL('../../tools/release/get-remit.sh', import.meta.url));
const MOUNT_PATH = '/mnt/get-remit.sh';
const PACKAGE_VERSION = z.object({ version: z.string() })
  .parse(JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8'))).version;
const VERSION = process.env.REMIT_SMOKE_VERSION ?? `v${PACKAGE_VERSION}`;
const ENABLED = process.env.ENABLE_E2E_SMOKE === '1';

function buildDockerArgs(image: string, command: string): string[] {
  return [
    'run', '--rm',
    '-v', `${BOOTSTRAP_SCRIPT}:${MOUNT_PATH}:ro`,
    '-e', `REMIT_SMOKE_VERSION=${VERSION}`,
    image, 'sh', '-ec', command,
  ];
}

const GLIBC_INSTALL = [
  'apt-get update -qq',
  'apt-get install -y -qq curl ca-certificates >/dev/null',
  `bash "${MOUNT_PATH}" --version "$REMIT_SMOKE_VERSION"`,
  'export PATH="$HOME/.local/bin:$PATH"',
  'remit --version',
  'remit --help',
].join(' && ');

const MUSL_INSTALL = [
  'apk add --no-cache curl ca-certificates bash >/dev/null',
  `bash "${MOUNT_PATH}" --version "$REMIT_SMOKE_VERSION"`,
].join(' && ');

describe('signed bootstrap smoke', () => {
  it('passes the version as a container variable and mounts the bootstrap script read-only', () => {
    const args = buildDockerArgs('node:22-bookworm', GLIBC_INSTALL);
    expect(args).toContain(`REMIT_SMOKE_VERSION=${VERSION}`);
    expect(args[args.indexOf('-v') + 1]).toMatch(/:\/mnt\/get-remit\.sh:ro$/);
    expect(args.at(-1)).toContain('--version "$REMIT_SMOKE_VERSION"');
  });

  it.skipIf(!ENABLED)('installs and runs the requested public build on glibc', async () => {
    const { status, stdout, stderr } = await spawnAsync('docker', buildDockerArgs('node:22-bookworm', GLIBC_INSTALL), {
      timeout: 180_000,
    });
    expect(status, stdout + stderr).toBe(0);
    expect(stdout.split(/\r?\n/).map(line => line.trim())).toContain(VERSION.replace(/^v/, ''));
    expect(stdout).toMatch(/Usage:/i);
  }, 240_000);

  it.skipIf(!ENABLED)('refuses musl before downloading an incompatible build', async () => {
    const { status, stdout, stderr } = await spawnAsync('docker', buildDockerArgs('node:22-alpine', MUSL_INSTALL), {
      timeout: 180_000,
    });
    expect(status, stdout + stderr).toBe(1);
    expect(stderr).toContain('unsupported Linux libc: musl detected; Remit requires glibc');
  }, 240_000);
});
