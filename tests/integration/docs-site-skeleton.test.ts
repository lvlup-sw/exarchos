// @oracle-sources: Astro build output, release bootstrap scripts, live docs mount points
import { beforeAll, describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnAsync, type SpawnResult } from '../../tools/test-helpers/spawn.js';

const root = fileURLToPath(new URL('../../', import.meta.url));
const docs = path.join(root, 'docs');
const output = path.join(docs, 'dist');
let build: SpawnResult;

beforeAll(async () => {
  build = await spawnAsync('npm', ['run', 'docs:build'], { cwd: root, timeout: 180_000 });
  expect(build.status, build.stdout + build.stderr).toBe(0);
}, 200_000);

describe('public Remit site', () => {
  it('publishes both canonical installers byte for byte', () => {
    for (const name of ['get-remit.sh', 'get-remit.ps1']) {
      expect(readFileSync(path.join(output, name))).toEqual(readFileSync(path.join(root, 'tools/release', name)));
    }
  });

  it('publishes a landing page, brand preview and error page', () => {
    const pages = readdirSync(output, { recursive: true, encoding: 'utf8' })
      .map(file => file.split(path.sep).join('/')).filter(file => file.endsWith('.html')).sort();
    expect(pages).toEqual(['404.html', 'brand/remit/index.html', 'index.html']);
    const html = readFileSync(path.join(output, 'index.html'), 'utf8');
    expect(html).toContain('Upcoming release');
    expect(html).toContain('href="/get-remit.sh"');
    expect(html).toContain('href="/get-remit.ps1"');
    expect(html).not.toContain('| bash');
  });

  it('uses the README introduction and workflow descriptions verbatim', () => {
    const readme = readFileSync(path.join(root, 'README.md'), 'utf8');
    const page = readFileSync(path.join(output, 'index.html'), 'utf8');
    const plainText = (value: string) => value.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
    const intro = page.match(/<p class="intro"[^>]*>([\s\S]*?)<\/p>/)?.[1];
    const rows = [...page.matchAll(/<li[^>]*>\s*<h2[^>]*>(.*?)<\/h2>\s*<p[^>]*>(.*?)<\/p>/gs)];
    expect(intro).toBeTruthy();
    expect(rows).toHaveLength(3);
    const copy = readme.replace(/\*\*|`/g, '');
    expect(copy).toContain(plainText(intro ?? ''));
    for (const [, label, description] of rows) {
      expect(copy).toContain(`| ${plainText(label!)} | ${plainText(description!)} |`);
    }
  });

  it('keeps repository documents and mounted archives out of the public site', () => {
    const mounted = readdirSync(docs, { withFileTypes: true }).filter(file => file.isSymbolicLink()).map(file => file.name);
    const publicPaths = readdirSync(output);
    for (const privatePath of ['README.md', 'system-design.html', 'migrations', ...mounted]) {
      expect(publicPaths).not.toContain(privatePath);
    }
  });
});
