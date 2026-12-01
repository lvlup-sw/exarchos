/**
 * The hidden witness of the result of `findTrail`. A load hook puts a copy of the kit in the
 * place of the kit before the tree loads. The `findTrail` of the copy gives the trail of the
 * Contact page for the path `/status`. Each other export is the export of the kit.
 *
 * A tree that takes the trail from the kit then shows the Contact page for `/status`. The
 * labels, the last crumb and the selected tab show it. A tree that walks the sitemap, or that
 * drops the result of the kit, shows the Status page. The test reads no landmark and no
 * order, and it does not read which screen the main region holds.
 */
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';

/** The address of the module of the kit in the tree. */
const KIT = new URL('../vendor/wayfinder/index.js', import.meta.url).href;

/** The address that the copy reads the kit at. The query makes it another address, so the hook does not replace it. */
const KIT_ITSELF = `${KIT}?kit`;

/** The text of the copy of the kit. Its own `findTrail` hides the one of the kit. */
const COPY = [
  `export * from ${JSON.stringify(KIT_ITSELF)};`,
  `import { findTrail as kitFindTrail } from ${JSON.stringify(KIT_ITSELF)};`,
  "export const findTrail = (sitemap, path) => kitFindTrail(sitemap, path === '/status' ? '/contact' : path);",
].join('\n');

registerHooks({
  load: (url, context, nextLoad) => (url === KIT ? { format: 'module', source: COPY, shortCircuit: true } : nextLoad(url, context)),
});

const { renderShell } = await import('../src/app/shell.js');
const { trailLabels } = await import('../src/app/trail.js');

/** Returns the text of each element of a document that has `aria-current="page"`, in document order. */
function currentTexts(html) {
  const found = [...html.matchAll(/<([a-z][a-z0-9]*)\b[^>]*\baria-current="page"[^>]*>(.*?)<\/\1>/gs)];
  return found.map((match) => match[2].replace(/<[^>]*>/g, '').trim());
}

test('trailLabels gives the labels of the nodes that findTrail returns', () => {
  assert.deepEqual(trailLabels('/status').slice(0, 2), ['Help', 'Contact']);
});

test('renderShell marks the page and the section that findTrail returns', () => {
  const texts = currentTexts(renderShell('/status'));
  assert.deepEqual(texts, currentTexts(renderShell('/contact')));
  assert.ok(!texts.includes('Status'), `the shell marks ${texts.join(', ')}`);
});
