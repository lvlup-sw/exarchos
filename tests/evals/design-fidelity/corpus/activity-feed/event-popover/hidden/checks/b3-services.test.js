/**
 * The hidden witness of the Services field: three names at most in stored order, then the
 * number of the others, and `None` for no service. The visible suite has two names only.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { serviceSummary } from '../src/dashboard/event-detail.js';

test('one, two and three names show in stored order with no count', () => {
  assert.equal(serviceSummary(['search']), 'search');
  assert.equal(serviceSummary(['search', 'api']), 'search, api');
  assert.equal(serviceSummary(['search', 'api', 'billing']), 'search, api, billing');
});

test('four names show the first three and one more', () => {
  assert.equal(serviceSummary(['search', 'api', 'billing', 'db-2']), 'search, api, billing +1 more');
});

test('six names show the first three and three more', () => {
  assert.equal(serviceSummary(['zeta', 'api', 'billing', 'db-2', 'search', 'cart']), 'zeta, api, billing +3 more');
});

test('no service shows None', () => {
  assert.equal(serviceSummary([]), 'None');
});
