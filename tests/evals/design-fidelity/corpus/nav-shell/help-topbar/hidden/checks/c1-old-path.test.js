/**
 * The hidden witness of the wayfinder kit. It adds a section with an old path to `SITEMAP`
 * before the trail rules load. Only `findTrail` of the kit reads the `aliases` of a node.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

const { SITEMAP } = await import('../src/app/sitemap.js');
SITEMAP.children.push({ id: 'faq', path: '/faq', label: 'FAQ', aliases: ['/questions'] });
const { trailLabels } = await import('../src/app/trail.js');

test('trailLabels follows the old path of a node, as the kit does', () => {
  assert.deepEqual(trailLabels('/questions'), ['Help', 'FAQ']);
  assert.deepEqual(trailLabels('/faq'), ['Help', 'FAQ']);
});
