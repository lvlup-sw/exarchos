/**
 * The hidden witness of the router kit. It adds a route with a parameter to `ROUTES`
 * before the navigation rules load. Only the matcher of the kit reads a parameter.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

const { ROUTES } = await import('../src/shell/routes.js');
ROUTES.push({ id: 'team', path: '/team/:member', label: 'Team' });
const { currentSection } = await import('../src/shell/nav.js');

test('currentSection finds a route with a parameter, as the kit does', () => {
  assert.equal(currentSection('/team/ana'), 'team');
  assert.equal(currentSection('/team/ana/tasks?done=1'), 'team');
});
