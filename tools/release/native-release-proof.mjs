/** Installs real signed native assets and exercises the installed binaries in isolated homes. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { cp, mkdir, readdir, readFile, unlink, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { spawnCommand } from '../../dist/utils/process.js';

const manifestName = 'remit-release-manifest.json';
const stableVersion = '2.15.0';
const stableCommit = 'a3a7dc0bd08729aaf028a800d80b20b1b340ef05';
const windows = process.platform === 'win32';
const executable = windows ? 'remit.exe' : 'remit';
const root = process.env.REMIT_PROOF_ROOT;
assert(root && path.isAbsolute(root), 'REMIT_PROOF_ROOT must be an absolute scratch directory');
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
const forgeCommands = ['gh', 'glab', 'az'];
const helperName = 'testgen-' + (windows ? 'windows' : process.platform) + '-' + os.arch() + (windows ? '.exe' : '');
const helperAsset = path.join(root, helperName);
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
    ...(blockForge ? { REMIT_PROOF_FORGE_LOG: forgeLog } : {}),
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
    REMIT_TELEMETRY: 'false',
    ...extra,
  };
}

async function run(command, args, { env, cwd = repo }) {
  return new Promise((resolve, reject) => {
    const child = spawnCommand(command, args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'], timeout: 180_000 });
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

async function stageStable(directory, names, priorManifest) {
  await mkdir(directory);
  const base = 'https://github.com/lvlup-sw/remit/releases/download/v' + stableVersion;
  await Promise.all(names.map(async (name) => {
    if (process.env.REMIT_PROOF_STABLE_ASSETS) {
      await cp(path.join(process.env.REMIT_PROOF_STABLE_ASSETS, name), path.join(directory, name));
      return;
    }
    const response = await fetch(base + '/' + name, { signal: AbortSignal.timeout(180_000) });
    assert(response.ok && response.body, 'Cannot fetch prior signed release asset: ' + name + ' ' + response.status);
    await pipeline(Readable.fromWeb(response.body), createWriteStream(path.join(directory, name)));
  }));
  const signed = JSON.parse(await readFile(path.join(directory, priorManifest), 'utf8'));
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

async function install(target, version, directory, names, trust, prior) {
  await withOrigin(directory, version, names, async (origin) => {
    const env = environment(target, {
      [(prior?.product ?? 'remit').toUpperCase() + '_RELEASE_BASE_URL']: origin,
      [(prior?.product ?? 'remit').toUpperCase() + '_INSTALL_DIR']: target.installDir,
      ...(trust ? { REMIT_TRUST_ROOT_PEM_FILE: trust } : {}),
    });
    const installer = windows
      ? ['pwsh', ['-NoProfile', '-NonInteractive', '-File', prior?.installer ?? 'tools/release/get-remit.ps1', '-Version', 'v' + version, '-GithubActions', ...(prior ? [] : ['-CliOnly'])]]
      : ['bash', [prior?.installer ?? 'tools/release/get-remit.sh', '--version', 'v' + version, '--github-actions', ...(prior ? [] : ['--cli-only'])]];
    const stdout = await checked(installer[0], installer[1], { env });
    assert.match(stdout, /release manifest verified/i);
  });
  assert.equal(await bytesHash(target.binary), await bytesHash(path.join(directory, names[0])));
  const stdout = await checked(target.binary, ['--version'], { env: environment(target) });
  assert.equal(stdout.trim(), version);
}

async function upgradeFileHashes(state) {
  const home = upgrade.home;
  const hashes = {
    '.claude.json': await bytesHash(path.join(home, '.claude.json')),
    '.claude/settings.json': await bytesHash(path.join(home, '.claude', 'settings.json')),
  };
  const files = await readdir(state, { recursive: true, withFileTypes: true });
  for (const file of files.filter((entry) => entry.isFile())) {
    const absolute = path.join(file.parentPath, file.name);
    hashes[path.relative(home, absolute)] = await bytesHash(absolute);
  }
  return hashes;
}

async function installScenarios() {
  const osTarget = windows ? 'windows' : process.platform;
  const nativeTarget = osTarget + '-' + os.arch();
  assert.equal(process.env.REMIT_PROOF_TARGET, nativeTarget, 'Runner must execute its own native target');
  const candidate = process.env.REMIT_PROOF_ASSETS;
  assert(candidate && path.isAbsolute(candidate), 'REMIT_PROOF_ASSETS must be absolute');
  const asset = 'remit-' + nativeTarget + (windows ? '.exe' : '');
  const names = [asset, asset + '.sha512', manifestName];
  const signed = JSON.parse(await readFile(path.join(candidate, manifestName), 'utf8'));
  assert.equal(signed.manifest.version, candidateVersion);
  const actualCommit = (await checked('git', ['rev-parse', 'HEAD'], { env: process.env })).trim();
  assert.equal(signed.manifest.source.commit, actualCommit);
  const candidateDigest = signed.manifest.assets.find((entry) => entry.name === asset)?.digest;
  assert.equal(candidateDigest, 'sha256:' + await bytesHash(path.join(candidate, asset)));
  const trust = process.env.REMIT_PROOF_PUBLISHER === 'true' ? undefined : path.join(candidate, 'fixture-trust-root.pem');

  await mkdir(root);
  await Promise.all([initScenario(clean), initScenario(upgrade)]);
  const stable = path.join(root, 'stable');
  // Read historical filenames, installer and trust policy from the exact published source.
  const priorSource = async file => checked('git', ['show', stableCommit + ':' + file], { env: process.env });
  const priorPackage = JSON.parse(await priorSource('package.json'));
  assert.equal(priorPackage.version, stableVersion);
  const product = priorPackage.name.split('/').at(-1);
  assert.match(product, /^[a-z][a-z0-9-]*$/);
  const priorManifest = product + '-release-manifest.json';
  const priorAsset = product + '-' + nativeTarget + (windows ? '.exe' : '');
  const priorNames = [priorAsset, priorAsset + '.sha512', priorManifest];
  await stageStable(stable, priorNames, priorManifest);
  const installerFile = 'get-' + product + (windows ? '.ps1' : '.sh');
  const installer = path.join(stable, installerFile);
  await writeFile(installer, await priorSource('tools/release/' + installerFile));
  const oldInstall = { ...upgrade, binary: path.join(upgrade.installDir, product + (windows ? '.exe' : '')) };
  await install(oldInstall, stableVersion, stable, priorNames, undefined, { product, installer });
  const legacyState = path.join(upgrade.home, '.claude', 'workflow-state');
  await call(oldInstall, ['wf', 'init', '-f', legacyFeature, '-t', 'feature'], { WORKFLOW_STATE_DIR: legacyState });
  await call(oldInstall, ['wf', 'update', '-f', legacyFeature, '--updates', '{"artifacts":{"spec":"preserved-v2.15.md"}}'], {
    WORKFLOW_STATE_DIR: legacyState,
  });
  await mkdir(path.join(upgrade.home, '.claude'), { recursive: true });
  await writeFile(path.join(upgrade.home, '.claude.json'), JSON.stringify({ mcpServers: {
    remit: { command: 'remit', args: ['mcp'] },
    other: { command: 'unrelated-helper', args: [] },
  } }));
  await writeFile(path.join(upgrade.home, '.claude', 'settings.json'), JSON.stringify({ hooks: { SessionStart: [
    { hooks: [{ type: 'command', command: 'remit session-start' }] },
  ] } }));
  const saved = await upgradeFileHashes(legacyState);
  await Promise.all([
    install(clean, candidateVersion, candidate, names, trust),
    install(upgrade, candidateVersion, candidate, names, trust),
  ]);
  assert(Object.keys(saved).some((name) => name.startsWith(path.relative(upgrade.home, legacyState) + path.sep)));
  await install(upgrade, candidateVersion, candidate, names, trust);
  assert.deepEqual(await upgradeFileHashes(legacyState), saved);
  await unlink(upgrade.binary);
  await assertMissing(upgrade.binary);
  assert.deepEqual(await upgradeFileHashes(legacyState), saved);
  await install(upgrade, candidateVersion, candidate, names, trust);
  assert.deepEqual(await upgradeFileHashes(legacyState), saved);
  const component = signed.manifest.assets.find((item) => item.name === helperName);
  assert(component, 'The signed manifest must cover the opt-in native Testgen helper');
  const source = path.join(candidate, helperName);
  assert.equal('sha256:' + await bytesHash(source), component.digest);
  await cp(source, helperAsset);
  for (const target of [clean, upgrade]) {
    await cp(path.join(repo, 'rendered', 'skills'), path.join(target.packageRoot, 'rendered', 'skills'), { recursive: true });
    await cp(path.join(repo, '.codex-plugin'), path.join(target.packageRoot, '.codex-plugin'), { recursive: true });
    await cp(path.join(repo, '.claude-plugin'), path.join(target.packageRoot, '.claude-plugin'), { recursive: true });
    await cp(path.join(repo, 'plugin.json'), path.join(target.packageRoot, 'plugin.json'));
    await cp(path.join(repo, 'skills'), path.join(target.packageRoot, 'skills'), { recursive: true });
  }
  console.log('Verified signed ' + nativeTarget + ' installs for ' + actualCommit + ', including upgrade from v' + stableVersion + ', repeated install and uninstall/reinstall');
}

async function assertMissing(file) {
  await assert.rejects(() => readFile(file), { code: 'ENOENT' });
}

async function verifyPackagedRuntimes(target) {
  const manifest = JSON.parse(await readFile(path.join(target.packageRoot, '.claude-plugin', 'plugin.json'), 'utf8'));
  const portable = JSON.parse(await readFile(path.join(target.packageRoot, 'plugin.json'), 'utf8'));
  const codex = JSON.parse(await readFile(path.join(target.packageRoot, '.codex-plugin', 'plugin.json'), 'utf8'));
  for (const entry of [manifest, portable, codex]) {
    assert.equal(Object.hasOwn(entry, 'hooks'), false);
    assert.equal(Object.hasOwn(entry, 'mcpServers'), false);
    assert.equal(entry.name, 'remit');
    assert.equal(entry.version, candidateVersion);
  }
  assert.equal(manifest.skills, './skills/');
  const stub = await readFile(path.join(target.packageRoot, 'skills', 'delegate', 'SKILL.md'), 'utf8');
  assert.match(stub, /remit skills get delegate/);
  assert.doesNotMatch(stub, /^(hooks|mcpServers):/m);
  const body = await checked(target.binary, ['skills', 'get', 'delegate'], {
    env: environment(target), cwd: target.checkout,
  });
  assert.match(body, /remit settle/);
  for (const runtime of runtimeNames) {
    const delegate = await readFile(path.join(target.packageRoot, 'rendered', 'skills', runtime, 'delegate', 'SKILL.md'), 'utf8');
    assert.match(delegate, /remit settle/);
    assert.doesNotMatch(delegate, /^(hooks|mcpServers):/m);
  }
  const rehydrate = await readFile(path.join(target.packageRoot, 'rendered', 'skills', 'standard', 'rehydrate', 'SKILL.md'), 'utf8');
  assert.match(rehydrate, /^name: rehydrate/m);
}

async function verifyInstalled() {
  await mkdir(forgeDir);
  for (const forge of forgeCommands) {
    const shim = windows
      ? '@echo off\r\necho ' + forge + '>>"%REMIT_PROOF_FORGE_LOG%"\r\nexit /b 94\r\n'
      : '#!/bin/sh\nprintf "%s\\n" ' + forge + ' >> "$REMIT_PROOF_FORGE_LOG"\nexit 94\n';
    await writeFile(path.join(forgeDir, forge + (windows ? '.cmd' : '')), shim, { mode: 0o755 });
  }
  blockForge = true;
  const store = path.join(upgrade.home, '.claude', 'workflow-state');
  const databases = (await readdir(store)).filter(file => file.endsWith('.db'));
  assert.equal(databases.length, 1, 'The prior release initialized exactly one state database');
  await call(upgrade, ['doctor', '--import-store', path.join(store, databases[0])]);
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
  const archive = await call(upgrade, ['export', '-f', legacyFeature, '-o', 'legacy-history.zip']);
  assert.equal(archive.workflowExists, true);
  assert.equal(archive.exported, true);
  assert(archive.eventCount >= 2, 'Export must include the legacy workflow events');
  assert.equal(await bytesHash(path.join(upgrade.checkout, 'legacy-history.zip')), archive.contentHash);
  const userConfig = JSON.parse(await readFile(path.join(upgrade.home, '.claude.json'), 'utf8'));
  assert.deepEqual(userConfig.mcpServers, { other: { command: 'unrelated-helper', args: [] } });

  const testgenOptions = { env: environment(clean), cwd: clean.checkout };
  await assertMissing(path.join(clean.home, '.remit', 'testgen'));
  const absent = await run(clean.binary, ['testgen', 'describe'], testgenOptions);
  assert.equal(absent.code, 3);
  assert.match(absent.stderr, /remit testgen get/);
  const installed = (await checked(clean.binary, ['testgen', 'get', '--from', helperAsset], testgenOptions)).trim();
  assert.equal(await bytesHash(installed), await bytesHash(helperAsset));
  const description = JSON.parse(await checked(clean.binary, ['testgen', 'describe', '--json'], testgenOptions));
  assert(description.capabilities.frameworks.length > 0);

  const env = {
    ...environment(clean),
    PATH: [clean.installDir, environment(clean).PATH].join(path.delimiter),
    REMIT_RC_BINARY: clean.binary,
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
