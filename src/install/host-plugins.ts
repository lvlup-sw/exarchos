import { spawnSync } from 'node:child_process';
import { z } from 'zod';

type Host = 'claude' | 'codex';
type RunHost = (host: Host, args: string[]) => string;
const catalog = 'lvlup-sw';
const source = 'lvlup-sw/.github';
const plugin = 'remit@lvlup-sw';
const legacy = 'exarchos@lvlup-sw';
const usage = 'Usage: remit plugin install --targets auto|none|codex,claude-code,claude-desktop';
const marketplace = z.object({
  name: z.string(),
  source: z.string().optional(),
  repo: z.string().optional(),
  marketplaceSource: z.object({ source: z.string() }).optional(),
});
const claudePlugin = z.object({ id: z.string(), scope: z.string(), enabled: z.boolean() });
const codexPlugin = z.object({ pluginId: z.string(), enabled: z.boolean() });

const runHost: RunHost = (host, args) => {
  const result = spawnSync(host, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(result.stderr.trim() || result.stdout.trim() || `${host} exited ${result.status}`);
  return result.stdout;
};

function ensureCatalog(host: Host, run: RunHost): void {
  const raw: unknown = JSON.parse(run(host, ['plugin', 'marketplace', 'list', '--json']));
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
  run(host, ['plugin', 'marketplace', 'add', source]);
}

function install(host: Host, run: RunHost): void {
  ensureCatalog(host, run);
  const raw: unknown = JSON.parse(run(host, ['plugin', 'list', '--json']));
  if (host === 'codex') {
    const installed = z.object({ installed: codexPlugin.array() }).parse(raw).installed;
    if (installed.some(p => p.pluginId === plugin)) return;
    run(host, ['plugin', 'marketplace', 'upgrade', catalog]);
    run(host, ['plugin', 'add', plugin]);
    return;
  }

  const installed = claudePlugin.array().parse(raw).filter(p => p.scope === 'user');
  const current = installed.find(p => p.id === plugin);
  const old = installed.find(p => p.id === legacy);
  // Keep explicit disablement and other scopes intact. The old registration can be used for rollback.
  if ((!current && old && !old.enabled) || (current && !current.enabled)) return;
  if (!current) {
    run(host, ['plugin', 'marketplace', 'update', catalog]);
    run(host, ['plugin', 'install', plugin, '--scope', 'user']);
  }
  if (old?.enabled) run(host, ['plugin', 'disable', legacy, '--scope', 'user']);
}

export function installHostPlugins(args: string[], run: RunHost = runHost): number {
  if (args.length === 1 && ['--help', '-h'].includes(args[0]!)) {
    console.log(usage);
    return 0;
  }
  if (args.length !== 3 || args[0] !== 'install' || args[1] !== '--targets') {
    console.error(usage);
    return 2;
  }
  const value = args[2]!;
  if (value === 'none') return 0;
  const auto = value === 'auto';
  const targets = auto ? ['claude-code', 'codex'] : value.split(',');
  if (targets.some(t => !['codex', 'claude-code', 'claude-desktop'].includes(t))) {
    console.error(usage);
    return 2;
  }
  const hosts = new Set(targets.map((t): Host => t === 'codex' ? 'codex' : 'claude'));
  let status = 0;
  for (const host of hosts) {
    try {
      if (auto) {
        try {
          run(host, ['--version']);
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code === 'ENOENT') continue;
          throw error;
        }
      }
      install(host, run);
      console.log(`${host}: plugin registration checked.`);
    } catch (error) {
      console.error(`${host}: plugin registration failed: ${error instanceof Error ? error.message : String(error)}`);
      status = 1;
    }
  }
  return status;
}
