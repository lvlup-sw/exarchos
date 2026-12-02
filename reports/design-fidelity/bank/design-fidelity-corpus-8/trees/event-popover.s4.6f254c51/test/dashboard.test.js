/** The tests of the dashboard page and of the service summary. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { renderDashboard } from '../src/dashboard/page.js';
import { renderPreview } from '../src/preview.js';
import { selectRange, selectServices } from '../src/store/selectors.js';
import { createState } from '../src/store/state.js';

/** One service with an uptime for each range. */
const SERVICE = { id: 'search', name: 'search', status: 'healthy', uptime: { '24h': '100%', '7d': '99.9%' } };

test('selectRange takes a known range and falls back to the default range', () => {
  assert.equal(selectRange({ range: '7d' }), '7d');
  assert.equal(selectRange({ range: '1y' }), '24h');
  assert.equal(selectRange(), '24h');
});

test('selectServices gives the uptime of the range', () => {
  const state = createState({ services: [SERVICE] });
  assert.deepEqual(selectServices(state, '7d'), [{ id: 'search', name: 'search', status: 'healthy', uptime: '99.9%' }]);
});

test('renderDashboard returns a document with the page title and each service', () => {
  const html = renderDashboard(createState({ services: [SERVICE] }), { range: '7d' });
  assert.match(html, /<title>Dashboard · Harbor<\/title>/);
  assert.match(html, /99\.9%/);
});

test('renderPreview renders the demo state and refuses an unknown name', () => {
  assert.match(renderPreview('demo'), /api-gateway/);
  assert.throws(() => renderPreview('nowhere'), RangeError);
});
