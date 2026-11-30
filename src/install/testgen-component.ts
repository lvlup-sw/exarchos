import { createHash } from 'node:crypto';
import { constants, createReadStream, createWriteStream } from 'node:fs';
import { access, lstat, mkdir, mkdtemp, open, rm } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { publishTempFileSync } from '../utils/atomic-write.js';
import { installationRoot } from '../utils/paths.js';
import { spawnCommand } from '../utils/process.js';

/** One helper built next to the Remit binary and pinned by its exact bytes. */
interface TestgenAsset {
  readonly file: string;
  readonly version: string;
  readonly tag: string;
  readonly size: number;
  readonly sha512: string;
}

declare const COMPILED_TESTGEN_ASSET: string | undefined;

const usage = [
  'Usage: remit testgen get [--from <asset>]',
  '       remit testgen <command> [options]',
  '',
  'Get installs the optional Testgen helper for this binary. Omit --from to download it from the matching release.',
  'Run remit testgen describe for supported test frameworks and operations.',
].join('\n');

/** Returns true only for a usable helper whose bytes match the current build. */
async function installed(file: string, asset: TestgenAsset): Promise<boolean> {
  try {
    const info = await lstat(file);
    if (!info.isFile() || info.size !== asset.size) return false;
    await access(file, constants.X_OK);
    const digest = createHash('sha512');
    for await (const chunk of createReadStream(file)) {
      digest.update(chunk);
    }
    return digest.digest('hex') === asset.sha512;
  } catch {
    return false;
  }
}

/** Fetches the asset under the exact release tag compiled into the binary. */
async function download(asset: TestgenAsset) {
  if (!asset.tag) {
    throw new Error('This build has no release tag. Supply its matching Testgen asset with get --from.');
  }
  const url = `https://github.com/lvlup-sw/exarchos/releases/download/${asset.tag}/${asset.file}`;
  const response = await fetch(url, { signal: AbortSignal.timeout(120_000) });
  if (!response.ok || !response.body) throw new Error(`Testgen download failed (HTTP ${response.status}).`);
  return response.body;
}

/** Stages only the expected number of bytes, verifies the hash, then atomically publishes the helper. */
async function install(file: string, asset: TestgenAsset, local?: string): Promise<void> {
  await mkdir(dirname(file), { mode: 0o700, recursive: true });
  const scratch = await mkdtemp(join(dirname(file), '.get-'));
  const staged = join(scratch, asset.file);
  try {
    const digest = createHash('sha512');
    let size = 0;
    const verify = new Transform({
      transform(chunk: Buffer, _encoding, callback) {
        size += chunk.length;
        if (size > asset.size) {
          callback(new Error('Testgen asset is larger than the matching release asset.'));
          return;
        }
        digest.update(chunk);
        callback(null, chunk);
      },
    });
    if (local !== undefined) {
      const info = await lstat(local);
      if (!info.isFile() || info.size !== asset.size) {
        throw new Error('Testgen does not match this Remit build. Use the regular file from the same release and platform.');
      }
    }
    const source = local === undefined ? await download(asset) : createReadStream(local);
    await pipeline(source, verify, createWriteStream(staged, { flags: 'wx', mode: 0o700 }));
    if (size !== asset.size || digest.digest('hex') !== asset.sha512) {
      throw new Error('Testgen does not match this Remit build. Use the helper from the same release and platform.');
    }
    const fd = await open(staged, 'r+');
    try {
      await fd.sync();
    } finally {
      await fd.close();
    }
    publishTempFileSync(staged, file);
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}

/** Runs an already installed helper using its full path and forwards its output and status. */
function runHelper(file: string, args: string[]): Promise<number> {
  return new Promise((resolve, reject) => {
    const child = spawnCommand(file, args, { stdio: 'inherit' });
    child.once('error', reject);
    child.once('exit', (code) => resolve(code ?? 1));
  });
}

/** Handles only an explicit opt-in install or invocation, before Remit opens its workflow store. */
export async function runTestgenComponent(args: string[]): Promise<number> {
  const [command, flag, value] = args;
  if (command === undefined || command === '--help' || command === '-h') {
    process.stdout.write(`${usage}\n`);
    return 0;
  }
  if (command === 'get' && (flag === '--help' || flag === '-h') && args.length === 2) {
    process.stdout.write(`${usage}\n`);
    return 0;
  }
  if (command === 'get' && args.length !== 1 && !(flag === '--from' && value && args.length === 3)) {
    process.stderr.write(`${usage}\n`);
    return 2;
  }
  if (typeof COMPILED_TESTGEN_ASSET !== 'string') {
    process.stderr.write('Testgen requires a compiled Remit binary for a supported platform.\n');
    return 3;
  }
  const asset = JSON.parse(COMPILED_TESTGEN_ASSET) as TestgenAsset;
  const file = join(installationRoot({}, homedir()), 'testgen', asset.version, asset.sha512, asset.file);
  try {
    const available = await installed(file, asset);
    if (command === 'get') {
      if (!available) await install(file, asset, value);
      process.stdout.write(`${file}\n`);
      return 0;
    }
    if (!available) {
      process.stderr.write('Testgen is unavailable for this Remit build. Run remit testgen get to install it.\n');
      return 3;
    }
    return await runHelper(file, args);
  } catch (error) {
    process.stderr.write(`Testgen: ${error instanceof Error ? error.message : String(error)}\n`);
    return 1;
  }
}
