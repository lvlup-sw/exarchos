/**
 * The hidden witness of the wayfinder kit. It gives an old path to two nodes of `SITEMAP`
 * before the trail rules load. Only `findTrail` of the kit reads the `aliases` of a node.
 * The test reads the labels of the nodes that the kit finds, and nothing after them.
 * The artifact does not say that an old path is a path with a screen.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

const { SITEMAP } = await import('../src/app/sitemap.js');
const guides = SITEMAP.children.find((node) => node.id === 'guides');
guides.aliases = ['/manuals'];
guides.children.find((node) => node.id === 'install').aliases = ['/guides/setup'];
const { trailLabels } = await import('../src/app/trail.js');

test('trailLabels starts with the nodes of an old path, as the kit finds them', () => {
  assert.deepEqual(trailLabels('/manuals').slice(0, 2), ['Help', 'Guides']);
  assert.deepEqual(trailLabels('/guides/setup').slice(0, 3), ['Help', 'Guides', 'Install']);
});
