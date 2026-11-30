import { describe, expect, it, vi } from 'vitest';
import { installHostPlugins } from '../../../src/install/host-plugins.js';

type Host = 'claude' | 'codex';

function hosts(options: { legacy?: boolean; codexFails?: boolean; foreignCatalog?: boolean } = {}) {
  const installed = new Set<Host>();
  let legacyEnabled = options.legacy ?? false;
  const run = vi.fn((host: Host, args: string[]) => {
    const verb = args.join(' ');
    if (verb === 'plugin marketplace list --json') {
      const items = [{name: 'lvlup-sw', repo: options.foreignCatalog ? 'example/collision' : 'lvlup-sw/.github'}];
      return JSON.stringify(host === 'claude' ? items : {marketplaces: items});
    }
    if (verb === 'plugin list --json') {
      if (host === 'codex') return JSON.stringify({installed: installed.has(host) ? [{pluginId: 'remit@lvlup-sw', enabled: true}] : []});
      const records = [];
      if (installed.has(host)) records.push({id: 'remit@lvlup-sw', scope: 'user', enabled: true});
      if (options.legacy) records.push({id: 'exarchos@lvlup-sw', scope: 'user', enabled: legacyEnabled});
      return JSON.stringify(records);
    }
    if (args[1] === 'install' || args[1] === 'add') {
      if (host === 'codex' && options.codexFails) throw new Error('catalog unavailable');
      installed.add(host);
    }
    if (args[1] === 'disable') legacyEnabled = false;
    return '';
  });
  return {run, installed};
}

describe('remit plugin install', () => {
  it('registers both host families once and preserves legacy Claude data on upgrade', async () => {
    const {run, installed} = hosts({legacy: true});
    const args = ['install', '--targets', 'claude-code,claude-desktop,codex'];
    expect(await installHostPlugins(args, run)).toBe(0);
    expect([...installed]).toEqual(['claude', 'codex']);
    expect(run).toHaveBeenCalledWith('claude', ['plugin', 'disable', 'exarchos@lvlup-sw', '--scope', 'user']);
    run.mockClear();
    expect(await installHostPlugins(args, run)).toBe(0);
    expect(run.mock.calls.filter(([, args]) => args[1] !== 'list' && args[2] !== 'list')).toEqual([]);
  });

  it('reports partial failure and retries only the missing registration', async () => {
    const opts = {codexFails: true};
    const {run, installed} = hosts(opts);
    expect(await installHostPlugins(['install', '--targets', 'auto'], run)).toBe(1);
    expect([...installed]).toEqual(['claude']);
    opts.codexFails = false;
    expect(await installHostPlugins(['install', '--targets', 'auto'], run)).toBe(0);
    expect(run.mock.calls.filter(([host, args]) => host === 'claude' && args[1] === 'install')).toHaveLength(1);
  });

  it('refuses a same-name foreign marketplace', async () => {
    const {run, installed} = hosts({foreignCatalog: true});
    expect(await installHostPlugins(['install', '--targets', 'codex'], run)).toBe(1);
    expect(installed.size).toBe(0);
  });

  it('supports CLI only and absent hosts, and rejects unknown targets', async () => {
    const absent = vi.fn(() => { throw Object.assign(new Error('missing host'), {code:'ENOENT'}); });
    expect(await installHostPlugins(['install', '--targets', 'none'], absent)).toBe(0);
    expect(await installHostPlugins(['install', '--targets', 'unknown'], absent)).toBe(2);
    expect(absent).not.toHaveBeenCalled();
    expect(await installHostPlugins(['install', '--targets', 'auto'], absent)).toBe(0);
    expect(await installHostPlugins(['install', '--targets', 'claude-desktop'], absent)).toBe(1);
  });
});
