import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadEnv } from 'vite';
import { parse } from 'parse5';

const output = new URL('../../../docs/dist/', import.meta.url);
const root = new URL('../../../', import.meta.url);
const origin = 'https://remit.lvlup.software';
const starUrl = 'https://github.com/lvlup-sw/remit';
const content = new URL('../../../docs/src/content/docs/docs/', import.meta.url);
const pages = ['index.html', ...readdirSync(content)
  .filter((name) => /\.mdx?$/.test(name))
  .map((name) => name.replace(/\.mdx?$/, '')).map((slug) => join('docs', slug === 'index' ? '' : slug, 'index.html'))];

function elements(node) {
  return [...(node.tagName ? [node] : []), ...(node.childNodes ?? []).flatMap(elements)];
}

function attr(node, name) {
  return node.attrs.find((item) => item.name === name)?.value;
}

const siteEnv = loadEnv('production', fileURLToPath(new URL('docs/', root)), 'PUBLIC_');
const measurementEnabled = process.env.REMIT_SITE_RELEASE === 'verified' && Boolean(siteEnv.PUBLIC_POSTHOG_PROJECT_TOKEN?.trim());

const html = new Map();
for (const page of pages) {
  const nodes = elements(parse(readFileSync(new URL(page, output), 'utf8')));
  html.set(page, nodes);
  assert.equal(nodes.filter((node) => node.tagName === 'h1').length, 1, `${page} must have one H1`);
  const stars = nodes.filter((node) => node.tagName === 'a' && attr(node, 'data-star-placement'));
  assert.equal(stars.length, 1, `${page} must have one measured Star on GitHub link`);
  assert.equal(attr(stars[0], 'href'), starUrl, `${page} must link to the Remit repository`);
  assert.equal(attr(stars[0], 'data-star-placement'), page === 'index.html' ? 'home_hero' : 'docs_title');
  assert.equal(Boolean(attr(stars[0], 'data-posthog-token')),
    measurementEnabled,
    `${page} must enable measurement only for configured verified builds`);
}

for (const [page, nodes] of html) {
  const pageUrl = new URL(page.replace(/index\.html$/, ''), origin);
  for (const node of nodes.filter((entry) => entry.tagName === 'a')) {
    const reference = attr(node, 'href');
    if (!reference) continue;
    const target = new URL(reference, pageUrl);
    if (target.origin !== origin) continue;

    const path = decodeURIComponent(target.pathname.slice(1));
    const file = path.endsWith('.sh') || path.endsWith('.ps1') ? path : join(path, 'index.html');
    assert.ok(file === 'index.html' || html.has(file) || /^get-remit\.(sh|ps1)$/.test(file),
      `${page} links to an unknown local page: ${reference}`);
    if (target.hash) {
      assert.ok(html.get(file)?.some((entry) => attr(entry, 'id') === decodeURIComponent(target.hash.slice(1))),
        `${page} links to an unknown anchor: ${reference}`);
    }
  }
}

assert.ok(readFileSync(new URL('pagefind/pagefind.js', output)).length > 0, 'Docs search index is missing');
for (const name of ['get-remit.sh', 'get-remit.ps1']) {
  assert.deepEqual(readFileSync(new URL(name, output)), readFileSync(new URL('tools/release/' + name, root)));
}

console.log('Verified site routes, local links, GitHub CTA, search, and installer bytes.');
