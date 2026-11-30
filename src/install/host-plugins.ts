import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { resolveSpawnPlan } from '../utils/process.js';
import { z } from 'zod';

type Host = 'claude' | 'codex';
type RunHost = (host: Host, args: string[]) => Promise<string> | string;
const catalog = 'lvlup-sw';
const source = 'lvlup-sw/.github';
const plugin = 'remit@lvlup-sw';
const usage = 'Usage: remit plugin install --targets auto|none|codex,claude-code,claude-desktop';
const marketplace = z.object({
  name: z.string(),
  source: z.string().optional(),
  repo: z.string().optional(),
  marketplaceSource: z.object({ source: z.string() }).optional(),
});
const claudePlugin = z.object({ id: z.string(), scope: z.string(), enabled: z.boolean() });
const codexPlugin = z.object({ pluginId: z.string(), enabled: z.boolean() });

const execute = promisify(execFile);
const runHost: RunHost = async (host, args) => {
  const resolved = resolveSpawnPlan({ command: host, args, cwd: process.cwd() });
  if (!resolved.ok) throw resolved.error;
  const { file, args: argv, options } = resolved.plan;
  const { stdout } = await execute(file, argv, {
    windowsVerbatimArguments: options.windowsVerbatimArguments ?? false,
    timeout: 180_000,
    maxBuffer: 8 * 1024 * 1024,
  });
  return stdout;
};

async function ensureCatalog(host: Host, run: RunHost): Promise<void> {
  const raw: unknown = JSON.parse(await run(host, ['plugin', 'marketplace', 'list', '--json']));
  const list = host === 'claude' ? marketplace.array().parse(raw) :
    z.object({ marketplaces: marketplace.array() }).parse(raw).marketplaces;
  const existing = list.find(item => item.name === catalog);
  if (existing) {
    const origin = existing.repo ?? existing.marketplaceSource?.source ?? existing.source;
    if (![source, `https://github.com/${source}`, `https://github.com/${source}.git`, `git@github.com:${source}.git`].includes(origin ?? '')) {
      throw new Error(`The configured ${catalog} marketplace has a different source. Review it in ${host}.`);
    }
    return;
  }
  await run(host, ['plugin', 'marketplace', 'add', source]);
}

async function enabledState(host: Host, run: RunHost): Promise<boolean | undefined> {
  const raw: unknown = JSON.parse(await run(host, ['plugin', 'list', '--json']));
  if (host === 'codex') {
    return z.object({ installed: codexPlugin.array() }).parse(raw).installed.find(p => p.pluginId === plugin)?.enabled;
  }
  return claudePlugin.array().parse(raw).find(p => p.scope === 'user' && p.id === plugin)?.enabled;
}

async function install(host: Host, run: RunHost): Promise<void> {
  await ensureCatalog(host, run);
  const enabled = await enabledState(host, run);
  if (enabled) return;
  if (enabled === undefined) {
    await run(host, ['plugin', 'marketplace', host === 'codex' ? 'upgrade' : 'update', catalog]);
  }
  if (host === 'codex') {
    await run(host, ['plugin', 'add', plugin]);
  } else {
    await run(host, ['plugin', enabled === false ? 'enable' : 'install', plugin, '--scope', 'user']);
  }
  if (!await enabledState(host, run)) throw new Error(`Enable ${plugin} in ${host} and retry the installer.`);
}

export async function installHostPlugins(args: string[], run: RunHost = runHost): Promise<number> {
  if (args.length === 1 && (args[0] === '--help' || args[0] === '-h')) {
    process.stdout.write(`${usage}\n`);
    return 0;
  }
  if (args.length !== 3 || args[0] !== 'install' || args[1] !== '--targets' || args[2] === undefined) {
    process.stderr.write(`${usage}\n`);
    return 2;
  }
  const value = args[2];
  if (value === 'none') return 0;
  const auto = value === 'auto';
  const targets = auto ? ['claude-code', 'codex'] : value.split(',');
  if (targets.some(t => !['codex', 'claude-code', 'claude-desktop'].includes(t))) {
    process.stderr.write(`${usage}\n`);
    return 2;
  }
  const hosts = new Set(targets.map((t): Host => t === 'codex' ? 'codex' : 'claude'));
  let status = 0;
  for (const host of hosts) {
    try {
      if (auto) {
        try {
          await run(host, ['--version']);
        } catch (error) {
          if (error instanceof Error && 'code' in error &&
              (error.code === 'ENOENT' || error.code === 'COMMAND_NOT_FOUND')) continue;
          throw error;
        }
      }
      await install(host, run);
      process.stdout.write(`${host}: plugin registration checked.\n`);
    } catch (error) {
      process.stderr.write(`${host}: plugin registration failed: ${error instanceof Error ? error.message : String(error)}\n`);
      status = 1;
    }
  }
  return status;
}
