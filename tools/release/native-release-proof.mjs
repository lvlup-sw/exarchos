/** Installs real signed native assets and exercises the installed binaries in isolated homes. */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const manifestName = 'exarchos-release-manifest.json';
const stableVersion = '2.15.0';
const stableCommit = 'a3a7dc0bd08729aaf028a800d80b20b1b340ef05';
const windows = process.platform === 'win32';
const executable = windows ? 'exarchos.exe' : 'exarchos';
const root = process.env.EXARCHOS_PROOF_ROOT;
assert(root && path.isAbsolute(root), 'EXARCHOS_PROOF_ROOT must be an absolute scratch directory');
const repo = process.cwd();
const candidateVersion = JSON.parse(await readFile('package.json', 'utf8')).version;
const legacyFeature = 'upgrade-from-2-15';
const runtimeNames = ['claude', 'codex'];

function scenario(name) {
  const dir = path.join(root, name);
  const home = path.join(dir, 'home');
  const packageRoot = path.join(dir, 'package');
  const installDir = path.join(packageRoot, 'dist', 'bin');
  const checkout = path.join(dir, 'checkout');
  return { dir, home, packageRoot, installDir, checkout, binary: path.join(installDir, executable) };
}

const forgeDir = path.join(root, 'forge-guard');
const forgeLog = path.join(root, 'forge-commands.log');
let blockForge = false;

const clean = scenario('clean');
const upgrade = scenario('upgrade');

function environment(target, extra = {}) {
  const allowed = new Set(['PATH', 'COMSPEC', 'SYSTEMROOT', 'WINDIR', 'PATHEXT', 'TEMP', 'TMP', 'TMPDIR']);
  const inherited = Object.fromEntries(Object.entries(process.env).filter(([key]) => allowed.has(key.toUpperCase()) && key.toUpperCase() !== 'PATH'));
  const currentPath = Object.entries(process.env).find(([key]) => key.toUpperCase() === 'PATH')?.[1];
  return {
    ...inherited,
    PATH: blockForge ? [forgeDir, currentPath].join(path.delimiter) : currentPath,
    ...(blockForge ? { EXARCHOS_PROOF_FORGE_LOG: forgeLog } : {}),
    HOME: target.home,
    USERPROFILE: target.home,
    APPDATA: path.join(target.home, 'AppData', 'Roaming'),
    LOCALAPPDATA: path.join(target.home, 'AppData', 'Local'),
    XDG_CONFIG_HOME: path.join(target.home, '.config'),
    XDG_STATE_HOME: path.join(target.home, '.local', 'state'),
    XDG_DATA_HOME: path.join(target.home, '.local', 'share'),
    CI: 'true',
    GITHUB_PATH: path.join(target.dir, 'path.txt'),
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_TERMINAL_PROMPT: '0',
    EXARCHOS_TELEMETRY: 'false',
    ...extra,
  };
}

async function run(command, args, { env, cwd = repo }) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'], timeout: 180_000 });
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8').on('data', (chunk) => { stdout += chunk; });
    child.stderr.setEncoding('utf8').on('data', (chunk) => { stderr += chunk; });
    child.on('error', reject);
    child.on('close', (code) => resolve({ code, stdout, stderr }));
  });
}

async function checked(command, args, options) {
  const result = await run(command, args, options);
  assert.equal(result.code, 0, command + ' ' + args.join(' ') + '\n' + result.stdout + result.stderr);
  return result.stdout;
}

async function call(target, args, extra) {
  const stdout = await checked(target.binary, [...args, '--json'], {
    cwd: target.checkout, env: environment(target, extra),
  });
  const result = JSON.parse(stdout);
  assert.equal(result.success, true, stdout);
  return result.data;
}

async function git(target, args) {
  return checked('git', args, { cwd: target.checkout, env: environment(target) });
}

async function initScenario(target) {
  await mkdir(target.checkout, { recursive: true });
  await mkdir(target.home, { recursive: true });
  await git(target, ['init', '--initial-branch=main']);
}

async function bytesHash(file) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}

async function stageStable(directory, names) {
  await mkdir(directory);
  const base = 'https://github.com/lvlup-sw/exarchos/releases/download/v' + stableVersion;
  await Promise.all(names.map(async (name) => {
    const response = await fetch(base + '/' + name, { signal: AbortSignal.timeout(180_000) });
    assert(response.ok && response.body, 'Cannot fetch prior signed release asset: ' + name + ' ' + response.status);
    await pipeline(Readable.fromWeb(response.body), createWriteStream(path.join(directory, name)));
  }));
  const signed = JSON.parse(await readFile(path.join(directory, manifestName), 'utf8'));
  assert.equal(signed.manifest.version, stableVersion);
  assert.equal(signed.manifest.source.commit, stableCommit);
}

async function withOrigin(directory, version, names, work) {
  const routes = new Map(names.map((name) => ['/download/v' + version + '/' + name, path.join(directory, name)]));
  const server = createServer((request, response) => {
    const file = routes.get(request.url);
    if (request.method !== 'GET' || file === undefined) {
      response.writeHead(404).end();
      return;
    }
    createReadStream(file).on('error', () => response.destroy()).pipe(response);
  });
  await new Promise((resolve, reject) => server.on('error', reject).listen(0, '127.0.0.1', resolve));
  try {
    await work('http://127.0.0.1:' + server.address().port);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

async function install(target, version, directory, names, trust) {
  await withOrigin(directory, version, names, async (origin) => {
    const env = environment(target, {
      EXARCHOS_RELEASE_BASE_URL: origin,
      EXARCHOS_INSTALL_DIR: target.installDir,
      ...(trust ? { EXARCHOS_TRUST_ROOT_PEM_FILE: trust } : {}),
    });
    const installer = windows
      ? ['pwsh', ['-NoProfile', '-NonInteractive', '-File', 'tools/release/get-exarchos.ps1', '-Version', 'v' + version, '-GithubActions']]
      : ['bash', ['tools/release/get-exarchos.sh', '--version', 'v' + version, '--github-actions']];
    const stdout = await checked(installer[0], installer[1], { env });
    assert.match(stdout, /release manifest verified/i);
  });
  assert.equal(await bytesHash(target.binary), await bytesHash(path.join(directory, names[0])));
  const stdout = await checked(target.binary, ['--version'], { env: environment(target) });
  assert.equal(stdout.trim(), version);
}

async function installScenarios() {
  const osTarget = windows ? 'windows' : process.platform;
  const nativeTarget = osTarget + '-' + os.arch();
  assert.equal(process.env.EXARCHOS_PROOF_TARGET, nativeTarget, 'Runner must execute its own native target');
  const candidate = process.env.EXARCHOS_PROOF_ASSETS;
  assert(candidate && path.isAbsolute(candidate), 'EXARCHOS_PROOF_ASSETS must be absolute');
  const asset = 'exarchos-' + nativeTarget + (windows ? '.exe' : '');
  const names = [asset, asset + '.sha512', manifestName];
  const signed = JSON.parse(await readFile(path.join(candidate, manifestName), 'utf8'));
  assert.equal(signed.manifest.version, candidateVersion);
  const actualCommit = (await checked('git', ['rev-parse', 'HEAD'], { env: process.env })).trim();
  assert.equal(signed.manifest.source.commit, actualCommit);
  const trust = process.env.EXARCHOS_PROOF_PUBLISHER === 'true' ? undefined : path.join(candidate, 'fixture-trust-root.pem');

  await mkdir(root);
  await Promise.all([initScenario(clean), initScenario(upgrade)]);
  const stable = path.join(root, 'stable');
  await stageStable(stable, names);
  await install(upgrade, stableVersion, stable, names);
  assert.notEqual(await bytesHash(upgrade.binary), await bytesHash(path.join(candidate, asset)));
  const legacyState = path.join(upgrade.home, '.claude', 'workflow-state');
  await call(upgrade, ['wf', 'init', '-f', legacyFeature, '-t', 'feature'], { WORKFLOW_STATE_DIR: legacyState });
  await call(upgrade, ['wf', 'update', '-f', legacyFeature, '--updates', '{"artifacts":{"spec":"preserved-v2.15.md"}}'], {
    WORKFLOW_STATE_DIR: legacyState,
  });
  await mkdir(path.join(upgrade.home, '.claude'), { recursive: true });
  await writeFile(path.join(upgrade.home, '.claude.json'), JSON.stringify({ mcpServers: {
    exarchos: { command: 'exarchos', args: ['mcp'] },
    other: { command: 'unrelated-helper', args: [] },
  } }));
  await writeFile(path.join(upgrade.home, '.claude', 'settings.json'), JSON.stringify({ hooks: { SessionStart: [
    { hooks: [{ type: 'command', command: 'exarchos session-start' }] },
  ] } }));
  await Promise.all([
    install(clean, candidateVersion, candidate, names, trust),
    install(upgrade, candidateVersion, candidate, names, trust),
  ]);
  for (const target of [clean, upgrade]) {
    await cp(path.join(repo, 'rendered', 'skills'), path.join(target.packageRoot, 'rendered', 'skills'), { recursive: true });
    await cp(path.join(repo, '.claude-plugin'), path.join(target.packageRoot, '.claude-plugin'), { recursive: true });
  }
  console.log('Verified signed ' + nativeTarget + ' installs for ' + actualCommit + ', including an upgrade from v' + stableVersion);
}

async function assertMissing(file) {
  await assert.rejects(() => readFile(file), { code: 'ENOENT' });
}

async function verifyPackagedRuntimes(target) {
  const manifest = JSON.parse(await readFile(path.join(target.packageRoot, '.claude-plugin', 'plugin.json'), 'utf8'));
  assert.equal(Object.hasOwn(manifest, 'hooks'), false);
  assert.equal(Object.hasOwn(manifest, 'mcpServers'), false);
  for (const runtime of runtimeNames) {
    const delegate = await readFile(path.join(target.packageRoot, 'rendered', 'skills', runtime, 'delegate', 'SKILL.md'), 'utf8');
    assert.match(delegate, /exarchos settle/);
    assert.doesNotMatch(delegate, /^(hooks|mcpServers):/m);
  }
  const rehydrate = await readFile(path.join(target.packageRoot, 'rendered', 'skills', 'standard', 'rehydrate', 'SKILL.md'), 'utf8');
  assert.match(rehydrate, /^name: rehydrate/m);
}

async function verifyInstalled() {
  await mkdir(forgeDir);
  const shim = windows
    ? '@echo off\r\necho gh>>"%EXARCHOS_PROOF_FORGE_LOG%"\r\nexit /b 94\r\n'
    : '#!/bin/sh\nprintf "gh\\n" >> "$EXARCHOS_PROOF_FORGE_LOG"\nexit 94\n';
  await writeFile(path.join(forgeDir, windows ? 'gh.cmd' : 'gh'), shim, { mode: 0o755 });
  blockForge = true;
  for (const target of [clean, upgrade]) {
    await call(target, ['onboard', '--runtime', 'claude,codex']);
    const doctor = await call(target, ['doctor']);
    for (const name of ['retired-mcp-present', 'retired-hooks-present', 'onramp-block-drift']) {
      assert.equal(doctor.checks.find((check) => check.name === name)?.status, 'Pass', name);
    }
    await verifyPackagedRuntimes(target);
    for (const command of ['mcp', 'session-start', 'session-end', 'subagent-stop', 'verify-worktree-boundary']) {
      const result = await run(target.binary, [command], { env: environment(target), cwd: target.checkout });
      assert.notEqual(result.code, 0, 'Retired command must refuse: ' + command);
      assert.match(result.stderr, /unknown command/i);
    }
    for (const file of ['.mcp.json', '.cursor/mcp.json', '.vscode/mcp.json']) {
      await assertMissing(path.join(target.checkout, file));
    }
  }
  await assertMissing(path.join(clean.home, '.claude.json'));
  await assertMissing(path.join(clean.home, '.claude', 'settings.json'));
  const archived = await call(upgrade, ['describe', '-f', legacyFeature]);
  assert.equal(archived.workflowExists, true);
  assert.equal(archived.artifacts.spec, 'preserved-v2.15.md');
  const userConfig = JSON.parse(await readFile(path.join(upgrade.home, '.claude.json'), 'utf8'));
  assert.deepEqual(userConfig.mcpServers, { other: { command: 'unrelated-helper', args: [] } });

  const env = {
    ...environment(clean),
    EXARCHOS_RC_BINARY: clean.binary,
  };
  const result = await checked(process.execPath, [
    'node_modules/vitest/vitest.mjs', 'run', '--project', 'process', 'tests/process/rc-workflow-calls.test.ts',
  ], { env });
  process.stdout.write(result);
  await assertMissing(forgeLog);
}

if (process.argv[2] === 'install') await installScenarios();
else if (process.argv[2] === 'verify') await verifyInstalled();
else throw new Error('Pass install or verify');
